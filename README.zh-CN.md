<p align="center">
  <a href="https://github.com/piedrarojagroup-tech/forge/releases/tag/v0.1.0-preview.3">
    <img src="docs/forge-readme-cover.png" alt="FORGE · Codex 游戏开发搭档。等距关卡白盒示意。" width="100%">
  </a>
</p>

<p align="center"><strong>放在 Codex 里的开源游戏开发搭档。</strong></p>

<p align="center">
  <strong><a href="https://github.com/piedrarojagroup-tech/forge/archive/refs/heads/main.zip">下载最新源码</a></strong>
  &nbsp;·&nbsp; <a href="https://piedrarojagroup-tech.github.io/forge/site/try/">试用浏览器画板</a>
  &nbsp;·&nbsp; <a href="README.md">English</a>
</p>

带一张概念图、一段玩法，或者你已经在做的工程。FORGE 帮你定下来玩家接下来要做什么、哪些现有资产能用，以及这件事交给谁做、做完怎么验收。

## 在 Codex 里开始

1. 下载并解压[完整 FORGE 源码包](https://github.com/piedrarojagroup-tech/forge/archive/refs/heads/main.zip)。本地需要 Node.js 24 和 Git。
2. 在已登录的 Codex 桌面端打开解压出的 `FORGE` 文件夹。
3. 发送 **启动 FORGE**，用自己的话说想做什么或想解决什么。可以附草图，或指定项目文件。无需先选游戏类型、Agent 或软件；FORGE 会判断本次需要哪些岗位，只在某个答案会改变结果时再问你。

```text
启动 FORGE。我在做一段横版关卡。看一下我的草图和已有地块，
帮我判断第一跳的落点能不能让玩家提前看清。我应该改哪里，怎么验证？
```

这时 FORGE 会沿着玩家起跳前的视线检查落点，找出能直接复用的地块，再写出一条可以用游戏实际镜头验证的修改任务。

## 能接手什么

| 你带来的东西 | FORGE 帮你推进的工作 |
| --- | --- |
| 概念草图或玩法想法 | 定下玩家动作、镜头或美术方向，以及最值得先验证的一步。 |
| 现有资产或已有工程 | 对照文件和使用位置，指出哪些可直接用、哪些要改、哪里还缺东西。 |
| 已确认要做的改动 | 整理所需资料、交付物和验收动作，给自己或团队接着做。 |

可以在原对话里接着做。要把参考图、资产和设计决定摆在一起时，可以使用可选的 Codex-Canvas 侧栏。[浏览器画板](https://piedrarojagroup-tech.github.io/forge/site/try/)可以直接试填项目、放参考和导出交接资料。

## 当前预览版状态

| 功能 | 实测情况 |
| --- | --- |
| 启动、简报、续接和专业工作流交接 | 在 Mac 上从全新解压目录通过，137 项自动测试通过。 |
| 本机工具 | 已识别 Codex、Blender 和 Godot。独立 Godot 样例已实际导入并跑通一次玩家交互。 |
| Codex 与引擎实机 | 独立 Codex CLI 模型调用和 Blender 后台执行在测试环境中受阻。Unity 和 UE5 交接包还需要在对应编辑器里验证。 |

这一版完整源码在 [GitHub Release 附件](https://github.com/piedrarojagroup-tech/forge/releases/tag/v0.1.0-preview.3)。也可以查看[使用指南](docs/QUICKSTART.md)、[能力清单](skills/forge-creative-partner/references/capabilities.md)和[反馈方式](docs/TESTING.md)。

<details>
<summary>给已有项目单独装 Creative Partner 技能</summary>

把下面这条发给 Codex。装好后，在项目里输入 `$forge-creative-partner` 和你的任务。

```text
$skill-installer install https://github.com/piedrarojagroup-tech/forge/tree/main/skills/forge-creative-partner
```

</details>

<details>
<summary>开发与源码检查</summary>

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

[打包说明](release/README.md) · [Demo 工作流](skills/forge-creative-partner/references/demo-workflow.md)

</details>

## 许可证

FORGE 源码、文档和原创文字流程示例采用 [MIT 许可证](LICENSE)。内置的 [Game Studios](.agents/skills/game-studios/references/source-notice.md) 材料、单独发行的 Codex-Canvas 以及第三方美术和品牌保留各自的授权。

## 可选 Blender 原生制作

已接入28项专业技能、Blender Modeler与五个制作角色。后台使用项目内官方 bpy 5.3.0，官方Lab MCP支持独立场景的读写、保存重开与CPU渲染。现有桌面Blender独立保留。运行 python3 integrations/blender/setup.py --check 检查，--apply 安装项目内依赖与配置。
