/* Real browser-local persistence for the standalone prototype. No AI simulation. */
(() => {
  'use strict';
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('forge-studio-local-v1', 2);
    request.onupgradeneeded = () => {
      for (const [name, keyPath] of [['intakes', 'id'], ['cards', 'key'], ['activity', 'id'], ['canvas', 'id']]) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('浏览器不允许保存本地项目：' + request.error.message));
    request.onblocked = () => reject(new Error('请关闭其他 FORGE 页面后刷新，完成画布存储升级。'));
  });
  const options = ['proxy', 'production', 'experimental'];
  const uuid = () => crypto.randomUUID();
  const all = async store => {
    const db = await database;
    return new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  async function transaction(stores, action) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      let result; let error;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(error || tx.error || new Error('本地保存失败'));
      tx.onerror = () => {}; // onabort owns the single error result
      try {
        action(tx, value => { result = value; }, reason => { error = reason; tx.abort(); });
      } catch (reason) { error = reason; tx.abort(); }
    });
  }
  const getIntake = async id => {
    const intake = (await all('intakes')).find(row => row.id === id);
    if (!intake) throw new Error('找不到这份创作资料');
    return intake;
  };
  const publicIntake = row => { const { image_data, ...intake } = row; return intake; };
  const latest = rows => {
    const cards = new Map();
    for (const { card } of rows) {
      if (!cards.has(card.card_id) || cards.get(card.card_id).revision < card.revision) cards.set(card.card_id, card);
    }
    return [...cards.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  };
  async function cardHistory(id) {
    if (!/^CARD-\d+$/.test(id || '')) throw new Error('制作卡 ID 无效');
    const rows = (await all('cards')).filter(row => row.card?.card_id === id);
    if (!rows.length) throw new Error('找不到制作卡');
    if (rows.some(row => !Number.isSafeInteger(row.card.revision) || row.card.revision < 1 || row.key !== `${id}:${row.card.revision}`)) throw new Error('制作卡历史版本格式无效');
    const revisions = rows.map(row => row.card).sort((a, b) => b.revision - a.revision);
    return { card_id: id, latest_revision: revisions[0].revision, revisions };
  }
  function required(value, label) {
    if (typeof value !== 'string' || !value.trim() || value.length > 12000) throw new Error(label + '不能为空，最多 12000 字');
    return value.trim();
  }
  function imageBytes(data) {
    if (typeof data !== 'string' || data.length > 22 * 1024 * 1024 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new Error('图片格式不正确');
    const [header, encoded] = data.split(',');
    const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
    if (bytes.length > 15 * 1024 * 1024) throw new Error('图片不能超过 15 MB');
    const mime = header.slice(5).split(';')[0];
    const valid = mime === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)
      : mime === 'image/jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
    if (!valid) throw new Error('图片内容与声明格式不匹配');
    return { bytes, mime };
  }
  async function sha256(bytes) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function event(tx, action, reference) {
    const record = { id: uuid(), run_id: uuid(), kind: 'local_human_action', route: '本机人工操作 · 非 AI 执行', status: action, reference, checked_at: new Date().toISOString(), artifacts: [], limitations: '仅记录真实的本地保存和人工决定；不代表制作任务或模型已执行。' };
    tx.objectStore('activity').add(record);
  }
  async function createIntake(request) {
    const idea = typeof request.idea === 'string' ? request.idea.trim() : '';
    if ((!request.image && idea.length < 3) || idea.length > 12000) throw new Error('输入至少三个字，或者加入一张草图');
    let image = null; let data = null;
    if (request.image) {
      const decoded = imageBytes(request.image.data);
      image = { filename: String(request.image.name || 'sketch').slice(0, 150), mime: decoded.mime, bytes: decoded.bytes.length, sha256: await sha256(decoded.bytes) };
      data = request.image.data;
    }
    const record = { id: uuid(), revision: 1, idea, image, image_data: data, status: 'draft', creator_decision: null, analysis: null, created_at: new Date().toISOString() };
    await transaction(['intakes', 'activity'], (tx, result) => {
      tx.objectStore('intakes').add(record); event(tx, 'material_saved', record.id); result(record.id);
    });
    return { intake: publicIntake(record) };
  }
  async function saveCard(request) {
    if (!options.includes(request.option)) throw new Error('请选择一种制作路径');
    const fields = { intent: required(request.intent, '制作意图'), player_value: required(request.player_value, '玩家价值'), gdd_text: required(request.gdd_text, '相关规则'), selected_option: request.option, acceptance: required(request.acceptance, '验收方式').split('\n').map(line => line.trim()).filter(Boolean) };
    const intake = await getIntake(request.intake_id);
    return transaction(['cards', 'activity'], (tx, result, abort) => {
      const store = tx.objectStore('cards');
      const read = store.getAll();
      read.onsuccess = () => {
        try {
          const previous = request.card_id ? latest(read.result).find(card => card.card_id === request.card_id) : null;
          if (request.card_id && (!previous || previous.revision !== request.revision)) throw new Error('制作卡已经变化，请重新打开最新版本');
          if (previous && previous.intake_id !== request.intake_id) throw new Error('请通过新卡关联另一份创意资料');
          const id = previous?.card_id || `CARD-${Date.now()}${Math.floor(Math.random() * 10000)}`;
          const card = { ...(previous || {}), ...fields, schema_version: 1, card_id: id, revision: (previous?.revision || 0) + 1, project_id: 'creative', source: 'human_authored', created_at: previous?.created_at || new Date().toISOString(), updated_at: new Date().toISOString(), intake_id: intake.id, input_versions: [{ id: intake.id, revision: intake.revision }], options, constraints: { new_paid_spend: 0 }, approved_option: null, approval: null, evidence: [], status: 'draft', allowed_outputs: [`production/${id}/`], limitations: ['人工填写的制作卡；此独立原型未连接 AI 和执行工具。'] };
          store.add({ key: `${id}:${card.revision}`, card }); event(tx, 'card_saved', `${id}:r${card.revision}`); result({ card });
        } catch (error) { abort(error); }
      };
    });
  }
  async function reviewCard(request) {
    return transaction(['cards', 'activity'], (tx, result, abort) => {
      const store = tx.objectStore('cards'); const read = store.getAll();
      read.onsuccess = () => {
        try {
          const card = latest(read.result).find(row => row.card_id === request.card_id);
          if (!card || card.revision !== request.revision) throw new Error('制作卡版本已变化，请重新打开');
          const next = { ...card, revision: card.revision + 1, updated_at: new Date().toISOString() };
          if (request.action === 'review' && card.status === 'draft') next.status = 'reviewed';
          else if (request.action === 'approve' && card.status === 'reviewed') {
            next.status = 'approved'; next.approved_option = card.selected_option;
            next.approval = { by: 'local_creator', revision: next.revision, reviewed_revision: card.revision, at: next.updated_at };
          } else if (request.action === 'revise' || request.action === 'reject') {
            next.status = request.action === 'revise' ? 'draft' : 'rejected'; next.approved_option = null; next.approval = null;
          } else throw new Error('请先审查当前草稿，再批准此版本');
          store.add({ key: `${next.card_id}:${next.revision}`, card: next }); event(tx, next.status, `${next.card_id}:r${next.revision}`); result({ card: next });
        } catch (error) { abort(error); }
      };
    });
  }
  async function request(url, payload) {
    const parsed = new URL(url, 'https://forge.local');
    const route = parsed.pathname;
    if (route === '/api/status') return { account: { connected: false, inference_verified: false }, intakes: (await all('intakes')).map(publicIntake).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
    if (route === '/api/intakes' && payload) return createIntake(payload);
    if (route === '/api/intake') return { intake: publicIntake(await getIntake(parsed.searchParams.get('id'))) };
    if (route === '/api/cards') return payload ? saveCard(payload) : { cards: latest(await all('cards')) };
    if (route === '/api/cards/history' && !payload) return cardHistory(parsed.searchParams.get('id'));
    if (route === '/api/cards/review') return reviewCard(payload);
    if (route === '/api/context') {
      const intake = await getIntake(parsed.searchParams.get('id'));
      return { text: '独立本机原型尚未连接 AI。没有内容发送到外部服务。\n\n原始想法：\n' + intake.idea, image_attached: Boolean(intake.image) };
    }
    if (route === '/api/studio') return { projects: [{ id: 'creative', name: '我的创作项目' }], cards: latest(await all('cards')), concept: '独立本机原型不包含自动制作样例。创作输入由你提供。', gdd: '在制作卡里填写这次变更遵守的规则，保存后可重新打开。', sample_card: { status: 'unavailable', reason: '连接本地执行服务后才可以运行 E00。' } };
    if (route === '/api/evidence') return { records: (await all('activity')).sort((a, b) => b.checked_at.localeCompare(a.checked_at)), gate: '这里只记录真实的本机保存和人工审查。尚无 AI 推理、生产执行或游戏验证证据。' };
    if (route === '/api/fixture' && !payload) return { run: null };
    throw new Error('独立原型未连接 AI 或执行服务。你的本机资料已经保留；此操作尚不可用。');
  }
  async function loadCanvas() {
    const [canvas] = await all('canvas');
    return canvas ? forgeCanvasModel.validated(canvas) : null;
  }
  async function saveCanvas(canvas, expectedRevision) {
    const next = forgeCanvasModel.validated({ ...canvas, revision: expectedRevision + 1 });
    return transaction(['canvas'], (tx, result, abort) => {
      const store = tx.objectStore('canvas');
      const request = store.get(next.id);
      request.onsuccess = () => {
        if ((request.result?.revision || 0) !== expectedRevision) {
          return abort(new Error('另一个 FORGE 页面修改了画布。请先导出这次编辑或刷新。'));
        }
        store.put(next);
        result(next);
      };
    });
  }
  async function exportProject() {
    const db = await database;
    return new Promise((resolve, reject) => {
      const records = { format: 'FORGE-browser-project', version: 1, exported_at: new Date().toISOString() };
      const stores = ['intakes', 'cards', 'activity', 'canvas'];
      const tx = db.transaction(stores);
      tx.oncomplete = () => resolve(records);
      tx.onabort = () => reject(tx.error);
      for (const name of stores) {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => {
          records[name] = name === 'canvas' ? request.result[0] || null : request.result;
        };
      }
    });
  }
  async function importProject(bundle) {
    if (bundle?.format !== 'FORGE-browser-project' || bundle.version !== 1 || !Array.isArray(bundle.intakes) || !Array.isArray(bundle.cards) || !Array.isArray(bundle.activity) || bundle.intakes.length > 200 || bundle.cards.length > 5000 || bundle.activity.length > 10000) throw new Error('不是支持的 FORGE 项目文件，或项目过大');
    const ids = new Set();
    for (const intake of bundle.intakes) {
      if (!/^[\da-f-]{36}$/i.test(intake.id) || typeof intake.idea !== 'string' || intake.idea.length > 12000 || intake.revision !== 1 || typeof intake.created_at !== 'string' || intake.analysis !== null) throw new Error('创作资料格式无效');
      if (intake.image_data) {
        const decoded = imageBytes(intake.image_data);
        if (!intake.image || await sha256(decoded.bytes) !== intake.image.sha256 || decoded.mime !== intake.image.mime) throw new Error('草图校验失败');
      } else if (intake.image) throw new Error('项目缺少草图数据');
      ids.add(intake.id);
    }
    for (const row of bundle.cards) {
      const card = row?.card;
      if (!card || !/^CARD-\d+$/.test(card.card_id) || !Number.isSafeInteger(card.revision) || card.revision < 1 || row.key !== `${card.card_id}:${card.revision}` || !ids.has(card.intake_id) || !options.includes(card.selected_option) || !['draft', 'reviewed', 'approved', 'rejected'].includes(card.status) || typeof card.created_at !== 'string') throw new Error('制作卡或引用无效');
      required(card.intent, '制作意图'); required(card.player_value, '玩家价值'); required(card.gdd_text, '相关规则');
      if (!Array.isArray(card.acceptance) || !card.acceptance.length || !card.acceptance.every(item => typeof item === 'string')) throw new Error('验收条件格式无效');
      if (card.status === 'approved' && (card.approval?.revision !== card.revision || card.approved_option !== card.selected_option)) throw new Error('制作卡审批无效');
    }
    const canvas = bundle.canvas == null ? null : forgeCanvasModel.validated(bundle.canvas, ids);
    // Imported logs cannot establish execution or model verification.
    const importedActivity = bundle.activity.filter(item => item?.kind === 'local_human_action' && typeof item.id === 'string').map(item => ({ id: item.id, run_id: item.run_id, kind: 'local_human_action', route: '导入的人工操作记录 · 非 AI 执行', status: String(item.status).slice(0, 80), reference: String(item.reference).slice(0, 120), checked_at: String(item.checked_at), artifacts: [] }));
    await transaction(['intakes', 'cards', 'activity', 'canvas'], (tx, result) => {
      // Add-only import prevents overwriting local originals or approval history.
      for (const intake of bundle.intakes) tx.objectStore('intakes').add(intake);
      for (const row of bundle.cards) tx.objectStore('cards').add(row);
      for (const item of importedActivity) tx.objectStore('activity').add(item);
      if (canvas) tx.objectStore('canvas').add({ ...canvas, revision: Math.max(1, canvas.revision) });
      event(tx, 'project_imported', `${bundle.intakes.length} materials`);
      result(true);
    });
    return true;
  }
  globalThis.forgeBrowserStore = { request, export: exportProject, import: importProject, loadCanvas, saveCanvas, image: async id => {
    const record = await getIntake(id);
    if (!record.image_data) throw new Error('这份资料没有草图');
    const { bytes, mime } = imageBytes(record.image_data);
    return new Blob([bytes], { type: mime });
  } };
})();
