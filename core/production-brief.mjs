const deliverables = {
  level: { label: '一段小关卡', hint: '先定玩家做什么，再定入口、发现点和出口。' },
  mechanic: { label: '一个玩法原型', hint: '先定按什么、状态怎么变、反馈是什么。' },
  portfolio: { label: '一组作品集镜头', hint: '先定观众要从每张图读懂哪个设计决定。' }
};
const cameras = {
  tactical: '斜俯视', first: '第一人称', third: '第三人称', flat: '2D 顶视', side: '2D 横版', sequence: '镜头组'
};
const fields = ['idea', 'type', 'goal', 'camera', 'look', 'check', 'sources', 'kit'];
const blank = Object.freeze({ idea: '', type: '', goal: '', camera: '', look: '', check: '', sources: '', kit: '' });
const sample = Object.freeze({
  idea: '灰线庭院 · 一段调查改变走位的关卡',
  type: 'level',
  goal: '走出折巷后找到前庭的岔口。调查中庭脚印，决定直走还是绕廊；两条路在门台汇合。',
  camera: 'tactical',
  look: '东方遗址，湿石、干灰、黑色脚印。先做白盒，再检查冷雾和脚印对比。',
  check: '从入口能辨认岔口。调查时能看出脚印停在灰带前。用同一批模块拼出第二段不同动线。',
  sources: '沿用灰线庭院的 2D 分区和 45° 评审。墙、台阶、门沿用现有资产清单的 ID。',
  kit: 'courtyard'
});

function normalize(input) {
  const draft = Object.fromEntries(fields.map(key => [key, typeof input?.[key] === 'string' ? input[key].trim().slice(0, 1600) : '']));
  if (!Object.hasOwn(deliverables, draft.type)) draft.type = '';
  if (!Object.hasOwn(cameras, draft.camera)) draft.camera = '';
  if (draft.kit !== 'courtyard' || draft.type !== 'level' || ['flat','side'].includes(draft.camera)) draft.kit = '';
  return draft;
}

function missing(input) {
  const draft = normalize(input);
  return [['idea','要做什么'],['type','第一件成果'],['goal','玩家动作或镜头目的'],
    ['camera','体验视角'],['look','画面方向'],['check','验收条件']]
    .filter(([key]) => !draft[key]).map(([,title]) => title);
}
const signature = input => JSON.stringify(normalize(input));

function sourceText(input) {
  const draft = normalize(input);
  return [
    '已确认制作方向 · ' + draft.idea,
    '第一件成果 ' + deliverables[draft.type].label,
    '玩家或观众要做什么 ' + draft.goal,
    '体验视角 ' + cameras[draft.camera],
    '画面方向 ' + draft.look,
    '验收条件 ' + draft.check,
    '可用素材 ' + (draft.sources || '待盘点')
  ].join('\n');
}

function shot(title, view, compose, check) {
  return { title, view, compose, check };
}

function courtyardBreakdown(draft, inventory) {
  const images = [
    shot('分区与高差板', '正顶视平面＋45° 斜俯视，各放一格',
      '从 2D 分区和同一套白盒出发。平面标入口、调查点、两路与汇合，45° 看折巷、石阶和门台高差。',
      '出口、路口和落脚面在两视图的位置一致。'),
    shot('前庭第一眼', cameras[draft.camera] + '游戏机位，停在折巷出口',
      '先用灰模截一张，画面保留中庭入口、外廊第一阶和门台方向。用明暗区分可走表面和墙。',
      '首次看图的人能指认两个走向。'),
    shot('脚印调查近景', '贴近地面的斜向近景，沿脚印前进方向看',
      '把画框缩到最后两三个脚印和短灰带。湿石反光做弱，脚印最深，灰带哑光。',
      '能看出脚印停在灰带之前。'),
    shot('氛围草图', '沿用前庭镜头的构图',
      '在确认的白盒上叠画湿石、干灰和冷雾。前景保留通过空间，门台作为远处目标。',
      '加材质和灯光以后，岔口与调查区仍然读得清。')
  ];
  const moduleEntries = Object.entries(inventory.modules);
  const masters = moduleEntries.filter(([,module]) => module.parts.length).length;
  const decals = moduleEntries.length - masters;
  const scenes = Object.entries(inventory.scenes);
  const placements = scenes.map(([key,scene]) => ({
    name: key + ' · ' + scene.name,
    entries: scene.instances.map(([id,x,y,z,angle],index) => ({
      name: inventory.modules[id].name + ' ' + (index+1), id, x, y, z, angle
    }))
  }));
  return {
    explanation: draft.goal + ' 玩家先读到空间，再通过脚印重新判断走法。第一轮要证明同一个选择能从图上讲清，也能在白盒里走出来。',
    images,
    scope: [
      { label:'首轮图件', value:images.length + ' 张' },
      { label:'3D 资产母件', value:masters + ' 个' },
      { label:'线索贴花', value:decals + ' 套' },
      { label:'地编方案', value:scenes.length + ' 个白盒' }
    ],
    layout: [
      { step:'入口与路线', a:'折巷出口扩成前庭，调查路穿中庭，外侧绕路在石阶前回接。',
        b:'入口拉成长窄道，绕过两段残墙形成的折角，再转向侧向门台。', check:'从入场点沿虚线走一遍，检查岔口和回接。' },
      { step:'墙、石阶、门', a:'残墙做前后分隔。正向石阶接门台，门框朝中庭。',
        b:'用同一批母件调整位置和朝向，把石阶与门组旋到侧向。', check:'A、B 各摆 2 段墙、1 段石阶、1 组门。四级石阶顶面接 +0.60 m 的台面。' },
      { step:'放调查点与门状态', a:'脚印放在中庭，外侧路线可以绕过调查点。',
        b:'把调查点移到第一次转角。转向上台后，在门前触发开门。', check:'走到线索点能看见灰带，门前可触发开门；记录实机里玩家是否注意到。' }
    ],
    placements
  };
}

function customBreakdown(draft, framing) {
  const twoDimensionalView = draft.camera === 'flat' || draft.camera === 'side';
  const overview = {
    side: '横向剖面，标可达高度、起跳点和落点',
    flat: '正顶视平面，标实际画幅和可走区域',
    tactical: '斜俯视总览，标高差、视线和行动范围',
    first: '路线平面＋第一人称可见范围',
    third: '路线平面＋第三人称跟随距离和遮挡范围',
    sequence: '按已确认的镜头组标路线及切换点'
  }[draft.camera];
  const shots = {
    level: [
      shot('区域与路线图', overview,
        '画出入口、目标、决策点、连接和可走范围。用大块先把关系看清。',
        '任意一条标为可走的路都能指出起点与终点。'),
      shot('玩家第一次看到选择', framing + '，放在第一个决策点之前',
        '把玩家起点、第一块可走空间和目标放在同一画框。用占位物检查遮挡。',
        '别人不看路线箭头，也能说出哪些行动可选。'),
      shot('关键动作与反馈', '用 ' + framing + ' 检查动作和反馈',
        '在玩家实际画幅里对照动作前后。标出和目标动作有关的落脚面、威胁、回应或状态变化。',
        '动作和结果都能从画面里读到。'),
      shot('氛围草图', '沿用已通过的玩家构图',
        '按确认方向叠画色光、材质和尺度道具。',
        '画面风格成立，路线和目标仍然清楚。')
    ],
    mechanic: [
      shot('机制全貌', framing + '，保持实际游戏画幅', '把输入、交互对象和结果放进同一画面，先画轮廓和分层。', '能说出玩家操作什么对象。'),
      shot('触发瞬间', '保持全貌机位，局部标示动作', '画输入后的第一处可见变化。标明动的是哪个部件。', '状态变化一眼可认。'),
      shot('完成与重置对照', '同一镜头并列两个状态', '保留对象尺度，只改能说明结果的差异和反馈。', '能看出机制已完成，以及如何回到起点。')
    ],
    portfolio: [
      shot('主画面', framing + '，先画两个小构图再选一个', '先确认主体大小、视线重心与空间关系，建立主画面的光色。', '第一眼就读到你想展示的设计决定。'),
      shot('结构说明图', '正侧视或 45° 结构图，按主体选', '拆主体、支撑、连接或遮挡，画出哪里能换件。', '另一位设计师能根据图重建主要体块。'),
      shot('关键细节', '选能看清功能的局部近景', '放大一处结构或材质。保留尺度和使用痕迹，旁边留一张状态对照。', '细节能解释功能或设计选择。')
    ]
  }[draft.type];
  const mediaCount = draft.type === 'portfolio' ? '先用既有素材，新增待定' :
    (draft.type === 'level' ? '3' : '2') + (twoDimensionalView ? ' 个占位件，按画面方向选 2D 或 3D' : ' 个空间占位件');
  return {
    explanation: draft.goal + ' 首轮用一份最小成品说明这件事，按已确认的验收条件决定是否继续做正式素材。',
    images: shots,
    scope: [
      { label:'首轮建议图件', value:shots.length + ' 张' },
      { label:'占位资产起步', value:mediaCount },
      { label:'试做对照', value:draft.type === 'level' ? '1 个原案＋1 个变体' : '1 对前后状态' }
    ],
    layout: {
      level: [
        { step:'区域和走位', a:'围绕目标动作放入口、选择点和出口；先把主路走通。', b:'固定起点和终点，调整一处挡墙、分岔或高差。', check:'沿两种摆法分别从入口走到目标。' },
        { step:'摆放占位资产', a:'用占位件表达可走范围和与目标动作有关的元素。', b:'沿用规格和同一批模块，只换摆放位置或朝向。', check:'在实际画幅里检查目标可见性、碰撞或交互范围。' }
      ],
      mechanic: [
        { step:'摆交互对象', a:'把输入体放到玩家能伸手或点击的位置，输出状态放在镜头内。', b:'保留动作接口，替换反馈时机或道具外形。', check:'两次都能从输入观察到结果。' },
        { step:'配置状态', a:'记录初始、触发、完成三个状态和复位条件。', b:'换一处触发条件，保留其他变量。', check:'确认重新尝试时状态恢复。' }
      ],
      portfolio: [
        { step:'构图与尺度', a:'摆主角、背景和尺度参照，保留主画面机位。', b:'复制布局，调整一处主体方向或景深。', check:'主画面和对照能解释同一个设计决策。' },
        { step:'关键细节', a:'固定主体的部件位置和主光方向。', b:'从同一场景切到结构视角与细节镜头。', check:'接缝、变化或材质能在近景被读到。' }
      ]
    }[draft.type],
    placements: []
  };
}

function buildPlan(input, inventory) {
  const draft = normalize(input);
  if (missing(draft).length) throw new Error('先补齐制作方向');
  const existing = draft.sources ? '先核对已有素材 · ' + draft.sources : '现有素材待盘点。';
  if (draft.kit === 'courtyard') {
    const items = Object.entries(inventory.modules).map(([id,module]) => ({ id, ...module.notes }));
    return { ...courtyardBreakdown(draft, inventory), items, instruction: '先画结构，再搭白盒和线索。先验 A 的两路，再用同一套母件搭 B。' };
  }
  const framing = cameras[draft.camera];
  const first = {
    level: { name:'分区与走位白盒', source:'需要空间边界、连接件、选择点标记和一个人体比例参照。 ' + existing, make:'从目标动作拆出入口、选择点和目标。用 ' + framing + ' 检查高差、通路和遮挡。', reuse:'在第二段沿用通路宽度和拼接接口，换区域位置和路线。', check:'目标和选择点能从实际机位读出来。' },
    mechanic: { name:'可操作的最小原型', source:'需要一个输入体、一个可变状态的交互件、一个可见或听见的反馈。 ' + existing, make:'从核心动作拆出初始、触发和完成状态。只做一次能跑通的输入反馈。', reuse:'把动作和状态做成共享接口，给第二个道具换皮和参数。', check:'操作两次都可复现关键状态，重置后可重做。' },
    portfolio: { name:'镜头构图草图', source:'需要主体形体参考、尺度参照和灯光构图参考。 ' + existing, make:'用 ' + framing + ' 先画关键剪影和景深，将镜头对应到明确的设计决定。', reuse:'保留同一场景、灯光骨架和尺度人，切换角度或布置。', check:'从图中可以指出设计决定以及它怎么服务体验。' }
  }[draft.type];
  return {
    ...customBreakdown(draft, framing),
    instruction: '先验证第一件成果，再把确认的比例、接口和镜头交给后续正式制作。',
    items: [
      first,
      { name:'占位素材与规格', source:existing, make:'按确认的画面方向区分现成件、需改件和新做件。先定义尺寸、原点、状态或构图占位。', reuse:'保留母件和明确接口，用实例摆放。只为差异制作变体。', check:'在第二次摆放中记录直接复用和必须重做的部分。' },
      { name:'效果对照与验收', source:'使用已确认的目标、实际机位或画幅。', make:'输出最小预览和一个对照版本。先在同机位看改动，再记录真实验证结果。', reuse:'保留原版、变体、使用的来源和验收记录。', check:draft.check }
    ]
  };
}

const productionBrief = { deliverables, cameras, blank, sample, normalize, missing, signature, sourceText, buildPlan };
export { productionBrief };
