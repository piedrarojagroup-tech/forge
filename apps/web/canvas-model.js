const forgeCanvasModel = (() => {
  const fields = {
    genre: {
      label: '游戏类型',
      question: '你想做哪类游戏？先选最接近的一项，也可以写自己的类型。',
      choices: ['动作冒险', '角色扮演', '调查推理', '策略战术', '生存建造', '模拟经营', '平台跳跃', '解谜', '卡牌构筑', '竞速']
    },
    style: {
      label: '视觉风格',
      question: '你希望游戏的画面是什么风格？',
      choices: ['写实电影感', '手绘插画感', '简洁的风格化 3D', '像素美术']
    },
    gameplay: {
      label: '核心玩法',
      question: '玩家进入游戏后，你最想让他们反复做什么？',
      choices: ['探索并发现线索', '做选择并承担后果', '组合工具解决问题', '在压力下行动']
    },
    setting: {
      label: '题材与背景',
      question: '你想把这些动作放进一个什么样的世界？',
      choices: ['有秘密的日常世界', '奇幻文明', '近未来城市', '陌生自然环境']
    },
    camera: {
      label: '游戏视角',
      question: '你希望玩家用什么视角看这个游戏？',
      choices: ['第一人称', '第三人称', '俯视', '斜 45°', '横版']
    }
  };

  const labels = {
    note: '你的想法', question: 'FORGE', answer: '你的选择', asset: '参考图',
    draft: '方向草稿', check: '待补充', ai: 'ChatGPT · 候选',
    palette: '色板', memo: '笔记', location: '地点', character: '角色', event: '事件', task: '制作稿'
  };

  function empty() {
    return { version: 1, id: 'creative', revision: 0, active: null, nodes: [] };
  }

  function trail(board, id) {
    const byId = new Map(board.nodes.map(node => [node.id, node]));
    const path = [];
    for (let node = byId.get(id); node; node = byId.get(node.parent)) path.push(node);
    return path.reverse();
  }

  function direction(board, id) {
    const path = trail(board, id);
    return {
      origin: path.find(node => node.kind === 'note')?.text || '',
      answers: Object.fromEntries(path.filter(node => node.kind === 'answer').map(node => [node.field, node.text])),
      drafted: path.some(node => node.kind === 'draft')
    };
  }

  function draftText(board, id) {
    const { origin, answers } = direction(board, id);
    const parts = Object.entries(fields).map(([key, field]) => field.label + ' · ' + (answers[key] || '待定'));
    if (origin) parts.unshift('起点 · ' + origin);
    return parts.join('\n\n');
  }

  function validated(value, assetIds) {
    if (!value || value.version !== 1 || value.id !== 'creative' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !Array.isArray(value.nodes) || value.nodes.length > 500) throw new Error('创作画布格式无效');
    const seen = new Set();
    const nodes = value.nodes.map(node => {
      if (!node || typeof node.id !== 'string' || !/^[\da-f-]{36}$/i.test(node.id) || seen.has(node.id) ||
        (node.parent !== null && !seen.has(node.parent)) || !Object.hasOwn(labels, node.kind) ||
        typeof node.text !== 'string' || !node.text.trim() || node.text.length > 12000 ||
        ![node.x, node.y].every(point => Number.isFinite(point) && Math.abs(point) <= 1000000) ||
        (['question', 'answer'].includes(node.kind) && !Object.hasOwn(fields, node.field)) ||
        (node.kind === 'asset' && (typeof node.assetId !== 'string' || !/^[\da-f-]{36}$/i.test(node.assetId) || (assetIds && !assetIds.has(node.assetId))))) {
        throw new Error('画布节点或素材引用无效');
      }
      if (node.body !== undefined && (typeof node.body !== 'string' || node.body.length > 12000)) throw new Error('制作正文格式无效');
      if (node.kind === 'palette' && (!Array.isArray(node.colors) || !node.colors.length || node.colors.length > 12 ||
        node.colors.some(color => typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)))) throw new Error('色板格式无效');
      seen.add(node.id);
      return {
        id: node.id, parent: node.parent, kind: node.kind, text: node.text, x: node.x, y: node.y,
        ...(node.field ? { field: node.field } : {}), ...(node.assetId ? { assetId: node.assetId } : {}),
        ...(node.body !== undefined ? { body: node.body } : {}),
        ...(node.kind === 'palette' ? {colors: node.colors.slice()} : {}),
        ...(node.edited === true ? { edited: true } : {}), ...(node.stale === true ? { stale: true } : {})
      };
    });
    if (value.active !== null && !seen.has(value.active)) throw new Error('画布当前节点无效');
    const links = value.links ?? [];
    if (!Array.isArray(links) || links.length > 10000) throw new Error('关联数量无效');
    const pairs = new Set();
    for (const pair of links) {
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || !pair.every(id => seen.has(id))) throw new Error('关联对象无效');
      const key = [...pair].sort().join(':');
      if (pairs.has(key)) throw new Error('重复的关联');
      pairs.add(key);
    }
    return { version: 1, id: 'creative', revision: value.revision, active: value.active, nodes, ...(links.length ? { links } : {}) };
  }

  return { fields, labels, empty, trail, direction, draftText, validated };
})();
