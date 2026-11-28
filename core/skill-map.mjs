import groups from '../skills/forge-creative-partner/references/skill-map.json' with {type:'json'};

export function skillMethodsForTask(task, engine) {
  return groups.flatMap(({capability, methods}) => methods
    .filter(method => method.task === task && (!method.engine || method.engine === engine))
    .map(method => ({ capability, ...method })));
}

export function formatSkillMap() {
  return ['## 12 项功能如何用这些 Skill',
    ...groups.map(({capability, methods}) => `### ${capability}\n\n${methods.map(method =>
      `- **${method.when}**　${method.action} [上游方法](${method.source})${method.local.length ? ` · 本地可选 ${method.local.map(name => `\`${name}\``).join('、')}` : ''}`
    ).join('\n')}`)].join('\n\n');
}
