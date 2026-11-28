const sideView = /横向(?:卷轴|闯关|平台)|横版|侧视|side[- ]?(?:scroll|view)|\b2d\b.{0,15}platform/i;
const platforming = /闯关|跳跃|落脚|跃过|platform(?:er|ing)|jump|landing/i;
const soulslike = /魂\s*系|souls[- ]?like|闪避|招架|\bdodg(?:e|ing)\b|\bparr(?:y|ying)\b/i;
const followView = /第三人称|跟随镜头|third[- ]person|follow (?:view|camera|shot)/i;
const firstPerson = /第一人称|first[- ]person/i;

export function projectCameraPreference({direction = '', gameplay = ''}) {
  const brief = `${gameplay}\n${direction}`;
  if (sideView.test(brief)) return 'side';
  if (firstPerson.test(brief)) return 'first';
  if (followView.test(brief) || soulslike.test(brief)) return 'follow';
  if (platforming.test(brief)) return /\b3d\b|三维/i.test(brief) ? 'follow' : 'side';
  return null;
}

// A reproducible design hypothesis for an untested brief. No observations are inferred.
export function computeForgeReview(board) {
  const english = /^en/i.test(board.resolvedLocale || '');
  const say = (zh, en) => english ? en : zh;
  const axes = {
    direction: say('世界与题材', 'World'),
    art: say('美术表现', 'Art direction'),
    gameplay: say('核心玩法', 'Player action'),
    camera: say('游戏视角', 'Camera'),
    platform: say('平台', 'Platform'),
    audience: say('目标受众', 'Audience'),
    goal: say('作品目标', 'Portfolio goal')
  };
  const answers = {};
  for (const axis of Object.keys(axes)) {
    const value = board.answers?.[axis];
    if (typeof value === 'string' && value.trim() &&
        !/^(?:暂时?|先)?(?:待定|未定|跳过|不确定|还没决定|以后再定)|^(?:tbd|pending|undecided|unsure|skip|later|unknown)\b/i.test(value.trim())) {
      answers[axis] = value.trim();
    }
  }
  const patterns = [
    {action:platforming, world:/横向|横版|闯关|side[- ]?scroll|platformer/i, camera:sideView},
    {action:soulslike, world:/魂\s*系|souls[- ]?like/i, camera:followView},
    {action:/调查|推理|线索|侦探|inspect|investigat|deduct|clue/i, world:/怪谈|推理|悬疑|考察|法庭|mystery|court|survey|expedition/i, camera:/近景|第一人称|特写|close|eye.level|first.person/i},
    {action:/战术|规划路线|策略|tactic|plan routes|strategy/i, world:/战|行动|救援|速递|物流|war|rescue|courier|logistics/i, camera:/俯视|等距|isometric|top.down|overhead/i},
    {action:/制作|建造|组装|经营|craft|build|combin|manage/i, world:/机械|工厂|车库|手作|打捞|商店|factory|garage|handcraft|salvage|shop/i, camera:/俯视|侧视|isometric|top.down|side.view|overhead/i},
    {action:/动作|战斗|格斗|combat|fight|action/i, world:/战争|武侠|暗黑|war|martial|dark fantasy/i, camera:/第三人称|侧视|跟随|third.person|side.view|follow/i},
    {action:/谈判|交涉|对话|交朋友|negotia|dialogue|befriend/i, world:/戏班|法庭|小镇|theatre|court|town/i, camera:/近景|特写|第一人称|close|eye.level|first.person/i},
    {action:/冒险|探索|寻路|explor|navigate/i, world:/探索|海上|冒险|未知|远征|explor|ocean|adventure|expedition/i, camera:/第三人称|第一人称|跟随|third.person|first.person|follow/i}
  ];
  const bounded = /一个|一张|一幕|一段|一座|一间|单场|单一|小样|草图|白盒|单关|one\b|single|sketch|blockout|prototype/i;
  const expansive = /开放世界|大规模|海量|全套|全流程|整座城市|多人在线|open.world|massive|entire city|MMO\b/i;
  const observable = /路线|动作|决策|判断|选择|线索|可读|轮廓|试玩|验证|识别|追踪|绕开|route|action|decision|choice|clue|readab|silhouette|playtest|verify|identify/i;
  const audienceNamed = /玩家|爱好者|工作室|团队|招聘|学生|策划|美术|评审|自己|player|fan|studio|recruit|reviewer|student|designer|artist|myself/i;
  const platformNamed = /PC\b|电脑|桌面|主机|手机|移动|网页|掌机|console|mobile|web|desktop|handheld|VR\b/i;
  const artMethod = /写实|水墨|手绘|卡通|剪纸|拼贴|像素|低模|低多边形|厚涂|写意|render|realism|ink|hand.drawn|pixel|poly|paint|collage|cartoon/i;
  const measure = (a, axis) => {
    const value = a[axis];
    const active = patterns.filter(p => p.action.test(a.gameplay || ''));
    const worldFit = active.some(p => p.world.test(a.direction || ''));
    const cameraFit = active.some(p => p.camera.test(a.camera || ''));
    const linked = {
      direction: worldFit,
      art: artMethod.test(value) && Boolean(a.camera),
      gameplay: worldFit || cameraFit,
      camera: cameraFit,
      platform: platformNamed.test(value) && Boolean(a.gameplay),
      audience: audienceNamed.test(value) && observable.test(a.goal || ''),
      goal: observable.test(value) && Boolean(a.gameplay)
    }[axis];
    const support = {
      direction: a.gameplay, art: a.camera, gameplay: cameraFit ? a.camera : worldFit ? a.direction : a.camera || a.direction, camera: a.gameplay,
      platform: a.gameplay, audience: a.goal, goal: a.gameplay
    }[axis];
    const grounded = {
      direction: worldFit || bounded.test(value), art: artMethod.test(value), gameplay: active.length > 0,
      camera: patterns.some(p => p.camera.test(value)), platform: platformNamed.test(value),
      audience: audienceNamed.test(value), goal: observable.test(value)
    }[axis];
    const named = audienceNamed.test(a.audience || '');
    // Appeal is capped at three: textual alignment does not establish actual demand.
    const appeal = 1 + Number(named) + Number(named && grounded && linked);
    const fit = 1 + Number(Boolean(support)) + Number(grounded) + Number(linked);
    const small = bounded.test(value) || (!expansive.test(value) &&
      (axis === 'camera' && grounded || axis === 'art' && grounded || bounded.test(a.goal || '')));
    const feasibility = expansive.test(value) && !bounded.test(value) ? 0 : small ? 2 : 1;
    const appealReason = named ? say('已指明受众，吸引力待真人反馈','Audience specified; appeal awaits feedback') :
      say('尚缺明确受众，吸引力依据较少','Audience unspecified; little basis for appeal');
    const fitReason = linked
      ? say('与「'+support+'」有可说明的联系','Design link to “'+support+'”')
      : support ? say('仍需说明与「'+support+'」如何配合','Fit with “'+support+'” needs a demonstration')
        : say('还缺关联选择来判断配合度','A related decision is needed to judge fit');
    const costReason = feasibility === 2 ? say('可压缩为单个画面或短测试','Can be tested in one view or short sample')
      : feasibility === 1 ? say('仍要界定试做范围','Sample scope still needs defining')
      : say('当前范围超过一份小样','Scope exceeds one sample');
    const jointPortfolio = axis === 'goal' && Boolean(a.audience);
    return {axis,dimension:jointPortfolio ? say('受众与作品目标','Audience and portfolio goal') : axes[axis],
      choice:jointPortfolio ? a.audience+' · '+value : value,appeal,fit,feasibility,total:appeal+fit+feasibility,
      reason:[appealReason,fitReason,costReason].join(english ? '. ' : '。'),confidence:say('低 · 仅据简报','Low · brief only')};
  };
  const rows = Object.keys(axes).filter(k => answers[k] && !(k === 'audience' && answers.goal)).map(k => measure(answers,k));
  const average = rows => rows.length ? Math.round(rows.reduce((n,r)=>n+r.total,0)*100/rows.length)/10 : null;
  const total = average(rows);
  const weakest = rows.reduce((low,row) => !low || row.total < low.total ? row : low, null);
  const preferredCamera = projectCameraPreference(answers);
  const tests = {
    direction:say('用一张地点草图给目标受众看，请对方说出自己想去哪里、为什么。','Show one location sketch and ask the audience where they want to go and why.'),
    art:say('用同一构图做两个小色稿，按实际游戏镜头缩小，观察哪张能让人更快指出互动目标。','Compare two style thumbnails at gameplay scale. Ask viewers to locate the interactive object.'),
    gameplay:say('把一次玩家动作做成三帧分镜，请试玩者说出他会选什么，以及预期会发生什么。','Storyboard one action in three frames. Ask a tester what they would choose and what they expect to happen.'),
    camera:say('锁定同一个玩家目标，对照两个机位，观察能否同时看清目标和抵达路线。','Frame one objective from two camera positions and check whether the goal and route are visible.'),
    platform:say('按目标设备的实际屏幕大小和输入方式，试做一次瞄准或点选。','Test one target selection at the device’s real display size using its intended controls.'),
    audience:say('让一位目标受众看十秒简报，请对方指出最想继续看的内容和原因。','Show the brief to one target viewer for ten seconds and ask what they want to see next and why.'),
    goal:say('展示一张草图，请评审复述作品想证明哪一次玩家决策。','Show one sketch and ask a reviewer which player decision the work demonstrates.')
  };
  if (preferredCamera === 'side') {
    tests.gameplay = say('搭一段起跳、越障、落地的横向白盒，观察玩家能否预判距离并在失败后重试。', 'Block out one jump and landing. Watch whether players can judge the distance and retry.');
    tests.camera = say('用实际侧视画幅检查起跳点、障碍和落脚点是否在玩家作决定前可见。', 'Check whether the takeoff, obstacle and landing are visible from the side before players commit.');
  }
  if (preferredCamera === 'follow' && soulslike.test(`${answers.gameplay || ''}\n${answers.direction || ''}`)) {
    tests.gameplay = say('试一轮敌人起手、玩家闪避和可反击窗口，记录哪一步的反馈最难读。', 'Test one enemy windup, dodge and counterattack window. Record which feedback players miss.');
    tests.camera = say('在第三人称实机画幅验证敌人起手、角色间距和闪避方向是否可读。', 'Check enemy windup, spacing and dodge direction from the intended third-person view.');
  }
  const suggestions=[];
  const preserveDirection = preferredCamera && ['direction','art','gameplay','goal'].includes(weakest?.axis);
  if (weakest && total < 60 && !preserveDirection) {
    const axis=weakest.axis;
    const replacements={
      direction:[say('一座待调查的法庭','A single courtroom mystery'),say('一间可组装零件的车库','One garage for assembling parts')],
      art:[say('一张手绘剪影对照草图','One hand-drawn silhouette sketch'),say('一个低模场景小样','One low-poly scene prototype')],
      gameplay:[say('用一条线索完成一次调查推理','Investigate a single clue'),say('为一次撤离规划路线','Plan routes for a single evacuation')],
      camera:[say('用一个45°斜俯视镜头观察路线','One isometric view of the route'),say('用一个近景查看线索','One close view of a clue')],
      platform:[say('PC 上测试一个键鼠交互小样','One PC mouse interaction prototype'),say('手机上测试一个触控目标','One mobile touch target')],
      audience:[say('邀请一位同类游戏玩家体验一个决策','One genre player testing a single decision'),say('邀请一位工作室美术评审看一张草图','One studio art reviewer examining one sketch')],
      goal:[say('一张草图展示玩家如何识别线索','One sketch showing how players identify a clue'),say('一个白盒验证玩家如何选择路线','One blockout testing the player’s route choice')]
    };
    const extra={
      direction:say('一次夜间速递，主角必须决定走哪条路线','A single night courier run with a route decision'),
      art:say('一张水墨远近对照，验证线索可读性','One ink study comparing clue readability at two distances'),
      gameplay:say('组合制作一件工具，现场验证一次效果','Build and test a single tool'),
      camera:say('一个第三人称跟随镜头观察角色起手动作','One third-person follow view showing a character windup'),
      platform:say('网页上做一个免安装的路线选择演示','One web prototype for a route choice'),
      audience:say('请一位关卡策划判断一个路线选择是否成立','One level designer reviewing a route decision'),
      goal:say('用一段动作分镜验证玩家何时作出反应','One action storyboard testing a player reaction')
    };
    const tradeoffs={
      direction:[say('线索容易集中，但活动空间小。','Clues stay focused, but movement space is limited.'),say('工具与零件容易复用，但探索范围小。','Parts are reusable, but exploration is limited.'),say('路线决策清楚，需要画出可比较的岔路。','The route decision is legible, but branching paths need design.')],
      art:[say('轮廓好读，但材质细节会减少。','Silhouettes read clearly at the cost of surface detail.'),say('迭代空间快，但精细造型受限。','Layout iterates quickly, with less sculptural detail.'),say('能检验留白层次，但须控制墨色对比。','Tests depth through negative space, but requires careful contrast.')],
      gameplay:[say('能验证一个推理点，不能代表整个案件。','Validates one inference; the complete case needs more tests.'),say('路径差异直观，需要准备两条可走的路。','Shows path differences, but requires two traversable routes.'),say('制作反馈直观，需要清楚展示组合前后的作用。','Crafting feedback is concrete, but needs clear before/after states.')],
      camera:[say('能看清路线，远处表情会变小。','Routes read clearly, while facial expressions shrink.'),say('能看清线索材质，全局路线会退出视野。','Surface clues are visible, but the larger route is offscreen.'),say('能突出角色动作，背后的遮挡要另测。','Makes character motion prominent; occlusion behind the player needs testing.')],
      platform:[say('键鼠选点精确，但不验证触屏体验。','Precise mouse targeting leaves touchscreen interaction untested.'),say('能检查触控面积，细小线索要简化。','Validates touch target size, but small clues need simplification.'),say('便于分发试玩，但须控制初次加载量。','Easy to distribute, but initial loading must stay small.')],
      audience:[say('能听到游玩动机，但难回答招聘判断。','Exposes player motivation with little hiring perspective.'),say('能对齐招募标准，但无法代替玩家体验。','Clarifies hiring criteria with limited player perspective.'),say('能核对决策逻辑，但对最终美术评价有限。','Tests level decisions with less emphasis on final art quality.')],
      goal:[say('很快能检查线索，但不验证走动时的可读性。','Quick clue check; readability during movement stays untested.'),say('可以实测路线，但暂时看不到最终材质。','Tests actual routes while final materials remain untested.'),say('能表达节奏，但交互手感还需可玩样本。','Communicates timing, while interaction feel needs a playable sample.')]
    };
    const cameraAlternatives = {
      side: [
        [say('侧视镜头提前露出落脚点','Side view that reveals landings early'), say('落脚点更早可见，需要留出角色前方画幅。','Early landing visibility needs room ahead of the character.')],
        [say('侧视固定镜头测试单个障碍','Fixed side view for one obstacle'), say('便于比较起跳和落脚距离，暂不验证连续卷动。','Makes jump distance easy to compare before testing continuous scrolling.')]
      ],
      follow: [
        [say('第三人称跟随镜头测试对手起手','Third-person follow view for an enemy windup'), say('保持双方同框，需要检查角色或地形遮挡。','Keeps both characters in view and needs an occlusion check.')],
        [say('第三人称固定距离测试走位','Third-person view at a fixed distance to test positioning'), say('便于读距离，需要在转身与贴近边界时另测。','Makes spacing legible and needs separate checks for turns and edges.')]
      ],
      first: [[say('第一人称镜头验证一次输入和即时反馈','First-person view for one input and its immediate feedback'), say('能看到角色眼前的反馈，转身和遮挡需要另测。','Exposes immediate feedback while turns and occlusion need separate checks.')]]
    };
    const choices = axis === 'camera' && preferredCamera
      ? cameraAlternatives[preferredCamera]
      : [...replacements[axis],extra[axis]].map((choice,index) => [choice,tradeoffs[axis][index]]);
    for (const [choice,tradeoff] of choices) {
      const candidate={...answers,[axis]:choice};
      const revised=rows.map(row=>measure(candidate,row.axis));
      const score=average(revised);
      if(score<=total)continue;
      const changed=revised.find(row=>row.axis===axis);
      suggestions.push({axis,choice,projectedTotal:changed.total,projectedScore:score,reason:changed.reason,tradeoff});
    }
    suggestions.sort((a,b)=>b.projectedScore-a.projectedScore);
  }
  return {summary:board.briefSummary || '',rows,total,threshold:60,weakest:weakest?.axis || null,
    notice:say('虚拟初筛，低置信度。每项按受众吸引力 4 分、设计配合度 4 分、小样可测性 2 分估算；受众与作品目标合计一项，总分为已定项等权平均分 × 10。依据仅为当前简报，尚无用户测试。','Virtual screening, low confidence. Each axis allows 4 points for appeal, 4 for fit and 2 for testability. Audience and goal count as one axis. Overall = equal-weight mean of settled axes × 10. Evidence is limited to the brief; no user test.'),
    nextStep:weakest ? tests[weakest.axis] : say('先确认一项设计选择。','Confirm one design decision first.'),suggestions};
}
