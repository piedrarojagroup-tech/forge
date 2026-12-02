import { computeForgeReview, projectCameraPreference } from './review.js';

const originalStages = ['direction','art','gameplay','camera','platform','audience','goal'];

export function gameDiscoveryStages(board) {
  return board.discoveryOrder === 'chat-first'
    ? ['genre','art','gameplay','direction','camera','platform','audience','goal']
    : originalStages;
}
const fieldNames = {
  genre:['游戏类型','Game type'],
  direction:['世界与题材','World'], art:['美术表现','Art direction'], gameplay:['核心玩法','Gameplay'],
  camera:['游戏视角','Camera'], platform:['平台','Platform'], audience:['目标观众','Audience'],
  goal:['作品要证明的能力','Portfolio goal']
};

export function preparedForgeStep(board, selection, selectedParts) {
  const discoveryStages = gameDiscoveryStages(board);
  const strings = {};
  function bilingual(zh, en) { strings[zh]=en; return zh; }
  function option(zh,en,detail,englishDetail) {
    return {label:bilingual(zh,en),description:bilingual(detail,englishDetail)};
  }
  const stage = board.preparedStage || (/你想做.*游戏|what kind of game/i.test(board.question) ? 'direction' : '');
  if (!stage) return null;
  const nodes = (board.nodes || []).filter(node => !['thinking', 'assets'].includes(node.stage));
  const answers = {...board.answers};
  const answerParts = {...board.answerParts};
  const synthesisByStage = {...board.synthesisByStage};
  let creativeSynthesis = '';
  // The original preview recorded direction, art, gameplay and camera in that order, without stage IDs.
  const legacyCount = ['deliverable','brief'].includes(stage) ? 4 : Math.max(0,discoveryStages.indexOf(stage));
  originalStages.slice(0, Math.min(4,legacyCount)).forEach((key,index) => {
    if (!answers[key] && nodes[index] && !nodes[index].stage) answers[key]=nodes[index].text;
  });
  for (const node of nodes) if (node.stage && !answers[node.stage]) answers[node.stage]=node.text;
  if (stage==='brief' && !answers.deliverable && nodes[4]) answers.deliverable=nodes[4].text;
  for (const [key, value] of Object.entries(answers)) {
    if (!Array.isArray(answerParts[key]) && value) answerParts[key]=[value];
  }
  const en = value => strings[value] || board.translations?.en?.[value] || value || '';
  function extraDirections() {
    return [
      option('暗黑奇幻','Dark fantasy','像《暗黑破坏神 IV》，让危险的魔法渗进日常生活。','Like Diablo IV, let dangerous magic seep into daily life.'),
      option('东方奇幻','Eastern fantasy','像《黑神话：悟空》，从山路、古庙和志怪传说中发现异象。','Like Black Myth: Wukong, discover legends through mountain paths and temples.'),
      option('灾后废土','Post-apocalyptic wasteland','像《辐射 4》，走过损毁的聚落，为眼前的资源做取舍。','Like Fallout 4, explore ruined settlements and make hard choices about resources.'),
      option('诡异悬疑','Uncanny mystery','像《奥伯拉丁的回归》，从不合常理的细节拼出事件经过。','Like Return of the Obra Dinn, piece together events from disturbing details.'),
      option('西部','Western','边疆聚落与荒野交通，像《荒野大镖客 2》。','Frontier towns and wilderness trails, as in Red Dead Redemption 2.'),
      option('黑色侦探','Detective noir','在阴影、证词和利益冲突间追查真相，像《黑色洛城》。','Trace testimony and conflicting motives, as in L.A. Noire.'),
      option('蒸汽朋克','Steampunk','用蒸汽动力重构工业时代的城市，像《蒸汽世界：建设》。','Reimagine an industrial society around steam power, as in SteamWorld Build.'),
      option('哥特恐怖','Gothic horror','压迫性的建筑和古老家族秘密，像《层层恐惧》。','Explore oppressive architecture and family secrets, as in Layers of Fear.'),
      option('海盗传奇','Pirate fantasy','海岛、港口和传说中的宝藏，像《盗贼之海》。','Island ports and legendary treasure, as in Sea of Thieves.'),
      option('超级英雄','Superhero fiction','超常能力改变城市的日常秩序，像《漫威蜘蛛侠》。','Superhuman powers change everyday city life, as in Marvel’s Spider-Man.'),
      option('武侠','Wuxia','门派、江湖义气与人物恩怨，像《侠客风云传》。','A world shaped by martial schools and personal loyalties, as in Tale of Wuxia.'),
      option('童话','Fairy tale','寓言规则和超现实生物，像《童话森林》。','Fable-like rules and fantastical creatures, as in Märchen Forest.'),
      option('古典神话','Classical mythology','以古代诸神与英雄的传说构成世界，像《哈迪斯》。','Build on myths of ancient gods and heroes, as in Hades.'),
      option('间谍谍战','Espionage','隐秘身份与相互猜疑的阵营，像《细胞分裂》。','Hidden identities and competing factions, as in Splinter Cell.')
    ];
  }
  function artOptions() {
    return [
      option('写实质感','Grounded realism','从磨损、潮气和光照读出环境经历了什么，参考《黑神话：悟空》。','Read wear, moisture and lighting, as in Black Myth: Wukong.'),
      option('手绘动画','Hand-drawn animation','用清晰的剪影读懂动作，参考《茶杯头》的手绘动画。','Make action legible with expressive silhouettes, as in Cuphead.'),
      option('水墨留白','Ink and wash','用浓淡、留白引导视线，参考《大神》的笔触。','Use bold ink and negative space to guide the eye, as in Ōkami.'),
      option('剪纸拼贴','Paper collage','用纸边和叠层搭出纸剧场，参考《撕纸小邮差》。','Build a paper stage from cut edges and layers, as in Tearaway.'),
      option('像素美术','Pixel art','用少量像素勾出清晰轮廓，参考《渎神》。','Define dark, readable silhouettes in pixels, as in Blasphemous.'),
      option('低多边形','Low poly','用简明体块区分空间，参考《Crow Country》的低模场景。','Define spaces with simple forms, as in Crow Country.')
    ];
  }
  function gameplayOptions() {
    return [
      option('调查推理','Investigate','找第二条线索验证反常细节，像《奥伯拉丁的回归》。','Check a contradiction against another clue, as in Return of the Obra Dinn.'),
      option('平台跳跃与闯关','Platforming and traversal','通过奔跑、跳跃和落脚的时机越过障碍。','Time runs, jumps and landings to get past obstacles.'),
      option('规划路线','Plan routes','看地形决定从哪走、带什么，像《死亡搁浅》。','Read terrain and plan what to carry, as in Death Stranding.'),
      option('组合制作','Build and combine','组合物件再测试用途，像《塞尔达传说 王国之泪》。','Combine objects and test their uses, as in Tears of the Kingdom.'),
      option('动作对抗','Action combat','根据对手起手决定闪避或反击，像《只狼》。','Read an opponent’s windup before dodging or countering, as in Sekiro.'),
      option('人物交涉','Negotiate','根据人物诉求决定怎么谈下去，像《极乐迪斯科》。','Use a character’s motives to guide the conversation, as in Disco Elysium.'),
      option('小队战术','Squad tactics','安排站位和行动顺序，配合队友，像《XCOM 2》。','Coordinate positions and actions across a team, as in XCOM 2.')
    ];
  }
  // Each selected part remains an editable source choice. Synthesis is a proposed reading
  // of the combination, not another user decision.
  function worldMotif(label) {
    const motifs={
      '暗黑奇幻':['禁忌仪式留下的诅咒','a curse left by a forbidden rite'],
      '东方奇幻':['山神庙里失踪的供品','offerings disappearing from a mountain shrine'],
      '东方志怪':['古庙里的一本志怪簿','a book of strange tales in a ruined temple'],
      '灾后废土':['废城中最后一处水源','the last water source in a ruined city'],
      '废土求生':['幸存者赖以过冬的仓库','a storehouse that survivors need for winter'],
      '诡异悬疑':['每次调查都会改变的不在场证明','an alibi that changes each time it is checked'],
      '都市怪谈':['封闭楼层里的一间亮灯房','a lit room on a sealed floor'],
      '海上冒险':['被搁浅的船和潮汐','a stranded ship and a turning tide'],
      '科幻探索':['向外发送信号的星际遗迹','a ruin transmitting a signal into space'],
      '怪兽生态':['每天迁移一次的兽群','a herd that moves every day'],
      '奇幻生活':['镇民共同照看的小农场','a farm tended by a whole town'],
      '童话手作':['用一根线悬起的花园小径','a garden path suspended from one thread'],
      '法庭推理':['一份被人换过的证词','a witness statement someone has replaced'],
      '机械工厂':['一条无故停转的传送带','a conveyor that stops for no apparent reason'],
      '历史潜行':['换班前才会打开的城门','a gate unlocked just before the guard changes']
    };
    return motifs[label] || ['「'+label+'」中的一个代表性场景','a scene that represents '+en(label)];
  }
  function combine(stage, parts) {
    const names=parts.join('＋'), translated=parts.map(en), [main,...support]=parts;
    const rest=support.join('、'), restEn=translated.slice(1).join(' and ');
    if (stage==='direction') {
      const base=worldMotif(main), motifs=support.map(worldMotif);
      const detail=motifs.map(m=>m[0]).join('、'), detailEn=motifs.map(m=>m[1]).join(' and ');
      if (parts.some(p=>p==='东方奇幻'||p==='东方志怪') && parts.some(p=>p==='灾后废土'||p==='废土求生') && parts.includes('暗黑奇幻')) {
        const others=parts.filter(p=>!['东方奇幻','东方志怪','灾后废土','废土求生','暗黑奇幻'].includes(p));
        return bilingual('可以让幸存者住在坍塌的山神庙里。井水每天少一寸，香案上的供品却越来越湿，玩家由此发现灾后的水源和庙里的禁忌相连。'+(others.length?'「'+others.join('、')+'」可以沿着这条线索展开。':''),
          'Survivors shelter in a collapsed mountain shrine. Each morning the well is lower and the offerings are wetter, giving the player a clue that the water supply is bound to an old taboo.'+(others.length?' Develop '+others.map(en).join(' and ')+' through that clue.':''));
      }
      return bilingual('可以用'+base[0]+'开场，再用'+detail+'丰富同一个场景。确定玩家会做什么后，挑一个最能体现这些题材组合的行动来试。',
        'Start with '+base[1]+' and use '+detailEn+' to develop the same scene. Once the player action is clear, test one moment that shows how the themes work together.');
    }
    if (stage==='art') {
      if (parts.includes('写实质感') && parts.includes('水墨留白')) {
        const other=parts.filter(p=>p!=='写实质感'&&p!=='水墨留白');
        return bilingual('可以把玩家近处能碰到的表面画得写实，把远处的雾和异常痕迹处理成晕开的墨。玩家先辨出物件，再注意到哪里不对。'+(other.length?'再用'+other.join('、')+'处理交互时的变化。':''),
          'Render touchable surfaces realistically and let distant fog and strange marks bleed like ink. Players recognize the object first, then spot what is wrong.'+(other.length?' Use '+other.map(en).join(' and ')+' for its response to interaction.':''));
      }
      return bilingual('可以先用'+main+'统一场景的大形，把'+rest+'留给正在变化的物件。这样，玩家从游戏镜头也能认出哪里可以操作。',
        'Use '+translated[0]+' for the broad shapes and reserve '+restEn+' for objects that are changing. Interactive elements should stand out even at gameplay distance.');
    }
    if (stage==='gameplay') {
      if (parts.includes('调查推理') && parts.includes('小队战术')) {
        const other=parts.filter(p=>p!=='调查推理'&&p!=='小队战术');
        return bilingual('可以让侦察员从一串脚印推断敌方埋伏的位置。这个发现会改变队员从哪条路接近、谁先行动。'+(other.length?'再用'+other.join('、')+'解决改道遇到的障碍。':''),
          'A scout uses a trail of footprints to locate an ambush. That deduction changes where the squad approaches and who moves first.'+(other.length?' Use '+other.map(en).join(' and ')+' to overcome an obstacle on the new route.':''));
      }
      return bilingual('可以让玩家先用'+main+'发现一个限制，再通过'+rest+'改变局面。小样中可以对照玩家行动前后，看看第二步是否真的影响了结果。',
        'Have '+translated[0]+' reveal a constraint, then use '+restEn+' to change the situation. Compare the outcome before and after the second action in a small test.');
    }
    if (stage==='camera') {
      const wide=parts.find(p=>/俯视|top.down|isometric/i.test(p));
      const close=parts.find(p=>/近景|第一人称|特写|eye.level|first.person|close/i.test(p));
      if (wide && close && wide!==close) return bilingual(
        '可以从同一个目标试两个镜头：用'+wide+'看抵达的路线，再用'+close+'看清操作细节或反馈。比较切换前后，观众是否还认得目标的位置。',
        'Try two shots of one objective: use '+en(wide)+' to read the route and '+en(close)+' to see action details or feedback. Check whether viewers still recognize the objective’s location after the cut.');
      return bilingual('可以用'+parts.join('和')+'各拍一次相同的玩家动作。先看哪一镜能读到行动目标，再看另一镜补充了什么细节。',
        'Frame the same action with '+translated.join(' and ')+'. Check which view makes the objective legible and what detail the other view adds.');
    }
    return names;
  }
  function recordAnswer(key,value,parts) {
    answers[key]=value;
    const mixable=['genre','direction','art','gameplay','camera'].includes(key);
    const choices=mixable && Array.isArray(parts) ? [...new Set(parts.filter(p=>typeof p==='string' && p.trim()))] : [];
    answerParts[key]=choices.length?choices:[value];
    delete synthesisByStage[key];
    if(answerParts[key].length>1) {
      bilingual(value,answerParts[key].map(en).join(' + '));
      creativeSynthesis=combine(key,answerParts[key]);
      synthesisByStage[key]=creativeSynthesis;
    }
  }
  function brief() {
    const platform = answers.platform==='待定' ? '平台待定' : '面向'+answers.platform;
    const audience = answers.audience==='待定' ? '目标观众待定' : '给'+answers.audience+'看';
    const goal = answers.goal==='待定' ? '呈现目标待定' : '重点展示「'+answers.goal+'」';
    const mixed=key=>answerParts[key]?.length>1;
    const axis=(key,lang)=>{
      const values=mixed(key)?answerParts[key]:[answers[key]];
      return lang==='en'?values.map(en).join(' and '):values.join('与');
    };
    const investigationTactics=(answerParts.gameplay || []).includes('调查推理') && answerParts.gameplay.includes('小队战术');
    const test=investigationTactics?'，可以用一条会改变小队路线的线索验证两种玩法怎样配合':'';
    const testEn=investigationTactics?', with a possible test in which a clue changes the squad’s route':'';
    return bilingual(
      platform+'的「'+axis('direction')+'」'+(answers.genre ? axis('genre') : '')+'游戏采用'+axis('art')+'表现，玩家以'+axis('camera')+'体验'+axis('gameplay')+'，作品'+audience+'，'+goal+test+'。',
      'A '+axis('direction','en')+(answers.genre ? ' '+axis('genre','en') : '')+' game '+(answers.platform==='待定'?'for a platform to be decided':'for '+en(answers.platform))+', with '+axis('art','en')+' art, '+axis('camera','en')+' cameras and '+axis('gameplay','en')+' gameplay. The piece is for '+(answers.audience==='待定'?'an audience to be decided':en(answers.audience))+' and highlights '+(answers.goal==='待定'?'a goal to be decided':en(answers.goal))+testEn+'.'
    );
  }
  function cameraOptions() {
    const overview=option('45° 斜俯视','Isometric view','同时看清行动路线、角色站位和遮挡，像《博德之门 3》的战术视角。','See routes, party positions and cover together, as in Baldur’s Gate 3.');
    const close=option('近景平视','Eye-level close view','靠近表情、物证或表面痕迹，再判断它意味着什么。','Read faces, evidence or marks up close before drawing a conclusion.');
    const follow=option('第三人称跟随','Third-person follow','看清角色的轮廓和接触距离，像《怪物猎人：世界》的狩猎镜头。','See your character and the distance to a target, as in Monster Hunter: World.');
    const top=option('正俯视','Top-down','看清平面分布与方向，牺牲部分高度和侧面细节。','Read a flat layout quickly, at the cost of vertical detail.');
    const side=option('侧视','Side view','让前进方向、落脚点与跳跃高度一眼可读，像《蔚蓝》。','Read jump height, landing spots and forward progress as in Celeste.');
    const first=option('第一人称','First person','直接从角色眼睛看房间。玩家主动转头搜索，身后的情况可能看不到。','Look through the character’s eyes. Turning to search a room leaves what is behind you out of frame.');
    const dual=option('主视角加观察特写','Main view with inspection close-ups','平时保持路线和方位可读，查看线索时再切近。','Keep the route readable during play and cut closer to inspect clues.');
    const preferred = projectCameraPreference(answers);
    if (preferred === 'side') return [side,follow,first,overview,top,close,dual];
    if (preferred === 'follow') return [follow,side,first,overview,top,close,dual];
    if (preferred === 'first') return [first,follow,side,overview,top,close,dual];
    if (answerParts.gameplay?.includes('调查推理') && answerParts.gameplay.includes('小队战术')) return [dual,overview,close,follow,first,top,side];
    if (/推理|调查|人物|investigat|negotiat/i.test(answers.gameplay)) return [close,dual,first,follow,overview,top,side];
    if (/动作|战斗|combat|action/i.test(answers.gameplay)) return [follow,side,overview,first,close,dual,top];
    return [overview,top,follow,dual,close,side,first];
  }
  function view(key,changes={}) {
    let question, options=[], extra={};
    const pending=()=>option('暂时待定','Leave open','保留这个问题，先按已经确定的部分继续。','Keep this decision open and continue with the settled choices.');
    switch(key) {
      case 'genre':
        question=bilingual("你想做哪一类游戏？可以选一项、组合几项，或者写自己的类型。","What kind of game would you like to make? Pick one, combine a few, or describe your own.");
        options=[
          option("动作冒险","Action adventure","动作冒险","Action adventure"),
          option("角色扮演","Role-playing","角色扮演","Role-playing"),
          option("调查推理","Investigation mystery","调查推理","Investigation mystery"),
          option("策略战术","Strategy and tactics","策略战术","Strategy and tactics"),
          option("生存建造","Survival crafting","生存建造","Survival crafting"),
          option("模拟经营","Management simulation","模拟经营","Management simulation"),
          option("平台跳跃","Platformer","平台跳跃","Platformer"),
          option("解谜","Puzzle","解谜","Puzzle"),
          option("卡牌构筑","Deckbuilding","卡牌构筑","Deckbuilding"),
          option("竞速","Racing","竞速","Racing"),
        ]; break;
      case 'direction':
        question=board.discoveryOrder === 'chat-first'
          ? bilingual('你想把这个玩法放进什么题材和世界？','What setting would you like for this gameplay?')
          : bilingual('你想做一个什么样的游戏？','What kind of game would you like to make?');
        options=extraDirections(); break;
      case 'art':
        const game=answers.direction || answers.genre;
        question=bilingual('你希望「'+game+'」在屏幕上看起来是什么样？','What should '+en(game)+' look like on screen?');
        options=artOptions(); break;
      case 'gameplay':
        question=bilingual('玩家最常做的那件事，你想让它是什么？','What should players spend most of their time doing?');
        options=gameplayOptions(); break;
      case 'camera':
        options=cameraOptions();
        question=bilingual('玩「'+answers.gameplay+'」时，'+options[0].label+'能帮助玩家读到关键信息。你想从哪个视角表现？','For '+en(answers.gameplay)+', '+en(options[0].label)+' helps players read the action. Which viewpoint fits?');
        break;
      case 'platform':
        question=bilingual('这个游戏你想先在哪个平台上试？','Which platform would you test this game on first?');
        options=[option('电脑','PC','先用键盘和鼠标试手感。','Test keyboard and mouse controls first.'),option('主机','Console','按手柄操作和电视观看距离设计。','Design for a controller and TV viewing distance.'),option('手机','Mobile','用触控和小屏幕检验可读性。','Test touch input and small-screen readability.'),option('网页','Web','让人用浏览器直接试一小段。','Let someone try a short scene in their browser.'),pending()]; break;
      case 'audience':
        question=bilingual('做出这一段之后，你最想先给谁看？','Who would you like to show the first sample to?');
        options=[option('游戏工作室','Game studios','让招聘或评审人员看清你的设计判断。','Show an art team or recruiter how you make design decisions.'),option('目标玩家','Target players','观察玩家第一次碰到这个机制时怎么做。','Watch how players respond to the mechanic for the first time.'),option('开发团队','Development team','让美术、策划和开发对同一段体验形成共识。','Help artists, designers and developers agree on one experience.'),pending()]; break;
      case 'goal':
        question=bilingual('你希望看完作品的人具体看懂哪一点？','What should someone understand after seeing the work?');
        options=[option('美术线索怎样引导一次选择','How a visual clue guides a choice','让观众指出线索在哪，以及它如何改变下一步行动。','Ask viewers to point out a clue and say how it changes their next action.'),option('角色动作怎样传出意图','How an action communicates intent','在动作落下前，观众能从姿势读出角色要做什么。','See whether viewers can anticipate an action from its pose.'),option('场景结构怎样让路线读得清','How layout makes a route readable','让人只看镜头就指出目的地和至少一条可行路线。','Use one view to identify a destination and a possible route.'),option('模块怎样拼出不同空间','How a kit supports different spaces','用同一组零件做两种布局，比较它们支持的选择。','Compare two layouts made from the same kit and the choices each allows.'),pending()]; break;
      case 'reviewBrief':
        extra.briefSummary=brief(); extra.review=null;
        question=bilingual('这句话把你的设计说准了吗？','Does this brief capture your design?');
        options=[option('确认简报并评分','Confirm brief and score','按刚才确定的内容，评估吸引力、匹配度和小样验证的可行性。','Assess the agreed choices for appeal, fit and small-sample feasibility.'),option('修改一个选择','Revise a decision','只改有偏差的那一项。','Change just the decision that feels off.')];break;
      case 'revise':
        question=bilingual('你想回头改哪一项？','Which decision would you like to revise?');
        options=discoveryStages.filter(k=>answers[k]).map(k=>option(...fieldNames[k],answers[k],en(answers[k])));break;
      case 'result': {
        const review=changes.review || board.review;
        if (!review) return null;
        question=bilingual('这次 Demo 想做到什么程度？','How far should this Demo go?');
        options=[
          option('关卡白盒','Level blockout','先用玩家路线、镜头和互动点证明空间与核心动作。','Prove the space and core action with the player route, camera and interaction points.'),
          option('可玩原型','Playable prototype','用占位资产做一段有操作、结果和重试的完整循环。','Make one complete loop with controls, outcomes and retry using placeholder assets.'),
          option('作品集切片','Portfolio slice','做一段可玩内容，再打磨服务关键体验的概念图、资产和展示镜头。','Build a playable segment and polish only the art and shots that support its key experience.'),
          option('提取三组关键词','Extract visual keywords','先单独整理感受、形式与材质。','Work on feeling, form and texture first.'),
          option('修改一个选择','Revise a decision','保留其他选择，修改后重新确认简报和评分。','Keep the other decisions and review the revised brief and score.')
        ];
        for (const s of review.suggestions || []) options.push({label:s.choice,description:s.reason+' '+s.tradeoff});
        break;
      }
      case 'demoPlanning': {
        question=bilingual('先看关卡路线和互动，再决定做哪些资产。','Review the level route and interactions before committing assets.');
        options=[option('重新生成制作提案','Regenerate draft plan','保留已选完成程度，重新整理路线和工作量。','Keep the selected scope and retry the layout and budget.'),
          option('调整 Demo 完成程度','Change Demo fidelity','回到白盒、可玩原型或作品集切片三个选项。','Return to the blockout, playable or portfolio options.')];
        const plan = Object.hasOwn(changes,'demoProduction') ? changes.demoProduction : board.demoProduction;
        if (plan?.status === 'proposal') options.unshift(
          option('确认制作提案','Confirm production plan','采用这份路线和资产范围。','Adopt this route and asset scope.'));
        break;
      }
      case 'keywords':
        question=bilingual('从已确认的简报提取感受、形式、材质与内容，再按组整理参考图。','Extract feeling, form and texture from the approved brief, then organize references by group.');
        options=[option('修改一个选择','Revise a decision','返回已确认的设计选择。','Return to your design decisions.')];break;
      case 'deliverable':
        question=bilingual('你想用哪个小样验证这个判断？','What small sample will test this assumption?');
        options=[option('核心场景草图','Scene sketch','画出一个玩家目标和一个会改变行动的视觉线索。','Show a player goal and a visual clue that changes the next action.'),option('角色动作草图','Action sketch','用连续三帧表现起手、判断点和反馈。','Use three frames for the windup, decision point and feedback.'),option('空间白盒','Layout blockout','搭出一条可行路线，用刚选的视角检查读图。','Block out a route and test readability from the chosen view.')];break;
      case 'check':
        question=bilingual('看「'+answers.deliverable+'」的人做出什么反应，算这次验证通过？','What observable response would make this '+en(answers.deliverable)+' test pass?');
        options=[option('第一次就指出目标和路线','Identify the goal and route on first viewing','记录观众第一次指向的位置和路线。','Record the first destination and route they point to.'),option('读出线索并解释自己的选择','Explain a choice using the clue','请对方指出证据，再观察下一步行动。','Ask the viewer to identify the clue and observe their next move.'),option('从动作预判接下来的结果','Predict the result from the action','先隐藏结果，记录对方的判断，再播放最后一帧。','Hide the result, record the prediction, then reveal the final frame.')];break;
      case 'complete':
        question=bilingual('验证样本：'+answers.deliverable+'。通过条件：'+answers.check+'。接下来想调整哪一部分？','Test sample: '+en(answers.deliverable)+'. Pass condition: '+en(answers.check)+'. What would you like to adjust?');
        options=[option('调整验证样本','Change the sample','换个更小或更容易观察的样本。','Pick a smaller or easier-to-observe sample.'),option('修改一个选择','Revise a decision','回到设计选择，保留其它内容。','Revisit one design decision.')];break;
      default:return null;
    }
    const primaryCount=key==='direction' ? 10 : options.length;
    return {answers,answerParts,synthesisByStage,creativeSynthesis,preparedStage:key,question,options:options.slice(0,primaryCount),optionBatches:options.length>primaryCount?[options.slice(primaryCount)]:[],translations:{en:strings},decisionStage:null,...extra,...changes};
  }
  if (!selection) {
    if (stage!=='direction') return null;
    const seen=new Set([...(board.shownOptions || []),...(board.options || [])].map(o=>o.label || o));
    const choices=extraDirections().filter(o=>!seen.has(o.label));
    return {optionBatches:Array.from({length:Math.floor(choices.length/10)},(_,i)=>choices.slice(i*10,i*10+10)),translations:{en:strings}};
  }
  if (stage==='reviewBrief') {
    if (selection==='修改一个选择') return view('revise');
    if (selection!=='确认简报并评分') return null;
    const briefSummary=brief();
    const review=computeForgeReview({...board,answers,briefSummary});
    return view('result',{briefSummary,review});
  }
  if (stage==='demoPlanning') {
    if (selection==='调整 Demo 完成程度') return view('result');
    if (selection==='重新生成制作提案' && board.demoScope) return view('demoPlanning');
    if (selection==='确认制作提案' && board.demoProduction?.status==='proposal') {
      return view('demoPlanning',{demoProduction:{...board.demoProduction,status:'accepted'}});
    }
    return null;
  }
  if (stage==='result') {
    const tiers = {'关卡白盒':'blockout','可玩原型':'playable','作品集切片':'portfolio'};
    if (Object.hasOwn(tiers,selection)) return view('demoPlanning',{
      demoScope:{tier:tiers[selection],label:selection}, demoProduction:null,
      previousDemoProduction:board.demoProduction ?? board.previousDemoProduction ?? null
    });
  }
  if (stage==='result' || stage==='complete' || stage==='keywords') {
    if (stage==='result' && selection==='提取三组关键词') return view('keywords');
    if (selection==='修改一个选择') return view('revise');
    if (selection==='先做一个验证样本' || selection==='调整验证样本') return view('deliverable');
    const suggestion=board.review?.suggestions?.find(s=>s.choice===selection);
    if (!suggestion || !discoveryStages.includes(suggestion.axis)) return null;
    recordAnswer(suggestion.axis,selection);
    return view('reviewBrief',{decisionStage:suggestion.axis,replaceDecision:true});
  }
  if (stage==='revise') {
    const key=discoveryStages.find(k=>fieldNames[k].includes(selection));
    return key ? view(key,{revisingStage:key,review:null,briefSummary:''}) : null;
  }
  const answeredStage=stage==='brief'?'check':stage;
  if (!discoveryStages.includes(answeredStage) && !['deliverable','check'].includes(answeredStage)) return null;
  const pending=selection==='暂时待定' || selection==='Leave open';
  recordAnswer(answeredStage,pending?'待定':selection,selectedParts);
  const missing=discoveryStages.find(key=>!answers[key]);
  let next=missing || 'reviewBrief';
  if (!missing && !board.revisingStage && !discoveryStages.includes(answeredStage)) next=answeredStage==='deliverable'?'check':'complete';
  return view(next,{decisionStage:answeredStage,replaceDecision:Boolean(board.revisingStage),revisingStage:null});
}
