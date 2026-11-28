#!/bin/zsh
set -u
PROJECT_DIR=${0:A:h}
pause_on_error() { if [[ -t 0 ]]; then read -r '?按回车关闭…'; fi }
cd "$PROJECT_DIR" || { print '无法打开 FORGE 所在文件夹。'; pause_on_error; exit 1; }

open_offline() {
  local page="$PROJECT_DIR/FORGE.html"
  if [[ ! -r "$page" ]]; then
    print '找不到离线工作台 FORGE.html，无法启动。'
    return 1
  fi
  print '打开本地离线工作台：可以保存、审查和导出项目。AI 执行尚未连接。'
  print '离线资料保存在浏览器中，和本机服务的资料分开；如需备份，请使用导出功能。'
  if ! open "$page"; then
    print "浏览器没有自动打开，请在 Finder 中双击：$page"
    return 1
  fi
}

if [[ ${1:-} == '--offline' ]]; then
  open_offline
  exit $?
elif [[ -n ${1:-} ]]; then
  print '用法：Open FORGE.command [--offline]'
  exit 2
fi

offline_after_failure() {
  local failure_code=$1
  print '本机服务没有启动。现在尝试打开可用的离线工作台。'
  if ! open_offline; then pause_on_error; fi
  return "$failure_code"
}

NODE_BIN=${FORGE_NODE_BIN:-}
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  NODE_BIN=$(command -v node 2>/dev/null || true)
fi
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/Library/pnpm/bin/node"; do
    if [[ -x "$candidate" ]]; then NODE_BIN=$candidate; break; fi
  done
fi
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  print '找不到 Node.js。请确认已经安装 Node.js 22.12 或更新版本。'
  offline_after_failure 1
  exit $?
fi
if ! "$NODE_BIN" -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || major === 22 && minor >= 12 ? 0 : 1)'; then
  print 'FORGE 需要 Node.js 22.12 或更新版本。当前版本：'
  "$NODE_BIN" --version
  offline_after_failure 1
  exit $?
fi
if ! mkdir -p "$PROJECT_DIR/.local"; then
  print 'FORGE 文件夹不可写，无法保存启动诊断。请检查项目文件夹的写入权限。'
  offline_after_failure 1
  exit $?
fi
print '正在启动独立的本地网页工作台。Codex 内的创作流程从当前项目对话启动。'
print "浏览器没有自动打开时，请访问 http://127.0.0.1:${FORGE_WEB_PORT:-8787}/"
print '保持此窗口打开；按 Ctrl-C 可以关闭。'
"$NODE_BIN" apps/web/server.mjs 2>&1 | tee "$PROJECT_DIR/.local/launch.log"
run_status=$pipestatus[1]
if [[ "$run_status" -ne 0 && "$run_status" -ne 130 && "$run_status" -ne 143 ]]; then
  print '\nFORGE 启动或运行失败。上方是实际错误。'
  print "诊断保存在：$PROJECT_DIR/.local/launch.log"
  print '如果错误中包含 listen EPERM，当前运行环境不允许启动本地服务。'
  print '如果错误中包含 EADDRINUSE，已有程序占用这个端口。'
  offline_after_failure "$run_status"
fi
exit "$run_status"
