#!/bin/zsh
set -u
PROJECT_DIR=${0:A:h}
cd "$PROJECT_DIR" || exit 1
NODE_BIN=${FORGE_NODE_BIN:-}
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  NODE_BIN=$(command -v node 2>/dev/null || true)
fi
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/Library/pnpm/bin/node"; do
    if [[ -x "$candidate" ]]; then NODE_BIN=$candidate; break; fi
  done
fi
if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]] || ! "$NODE_BIN" -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || major === 22 && minor >= 12 ? 0 : 1)'; then
  print 'Node.js 22.12 or newer is required.'
  if [[ -t 0 ]]; then read -r '?Press Enter to close...'; fi
  exit 1
fi
while true; do
  print '\nFORGE — local diagnostics and prototype tools'
  print '1. Status and provider connection'
  print '2. Connect ChatGPT subscription (opens official browser)'
  print '3. Verify a real Codex turn'
  print '4. Run E00 disposable production task'
  print '5. Resume the last E00 thread'
  print '6. Run local tests'
  print '7. Show last run state'
  print '8. Sign out'
  print '9. Connect with protected-file credential fallback (if Keychain fails)'
  print '10. Test forbidden write in disposable sandbox'
  print '11. Preview replaceable style workflow'
  print '12. Reverse-audit the real E00 artifact'
  print '13. Test existing ChatGPT login through official Codex CLI'
  print '14. Test Google AI plan through official Antigravity CLI'
  print '15. Capture creative idea and optional sketch'
  print '16. Discuss saved idea with ChatGPT (real account required)'
  print '17. Continue the saved conversation'
  print '18. Open the offline creative workspace (no AI connection)'
  print '0. Exit'
  read -r 'choice?Choose: ' || exit 0
  case "$choice" in
    1) "$NODE_BIN" apps/cli/forge.mjs status ;;
    2) "$NODE_BIN" apps/cli/forge.mjs auth login ;;
    3) "$NODE_BIN" apps/cli/forge.mjs test-connection ;;
    4) "$NODE_BIN" apps/cli/forge.mjs run-e00 ;;
    5) "$NODE_BIN" apps/cli/forge.mjs resume-e00 ;;
    6) "$NODE_BIN" --test tests/*.test.mjs ;;
    7) "$NODE_BIN" apps/cli/forge.mjs history ;;
    8) "$NODE_BIN" apps/cli/forge.mjs auth signout ;;
    9) FORGE_ALLOW_FILE_CREDENTIALS=1 "$NODE_BIN" apps/cli/forge.mjs auth login ;;
    10) "$NODE_BIN" apps/cli/forge.mjs test-sandbox ;;
    11) "$NODE_BIN" apps/cli/forge.mjs style-preview 'Explore an original player interaction in this visual direction' ;;
    12) "$NODE_BIN" apps/cli/forge.mjs reverse-e00 ;;
    13) "$NODE_BIN" apps/cli/forge.mjs test-native-codex ;;
    14) "$NODE_BIN" apps/cli/forge.mjs test-antigravity ;;
    15) read -r 'idea?Describe your idea: '; read -r 'sketch?Sketch path (or Enter for none): '; if [[ -n "$sketch" ]]; then "$NODE_BIN" apps/cli/forge.mjs intake new "$idea" "$sketch"; else "$NODE_BIN" apps/cli/forge.mjs intake new "$idea"; fi ;;
    16) read -r 'intake_id?Saved idea ID: '; "$NODE_BIN" apps/cli/forge.mjs intake analyze "$intake_id" ;;
    17) read -r 'intake_id?Saved idea ID: '; read -r 'followup?Next thought or question: '; "$NODE_BIN" apps/cli/forge.mjs intake followup "$intake_id" "$followup" ;;
    18) "$PROJECT_DIR/Open FORGE.command" --offline ;;
    0) exit 0 ;;
    *) print 'Choose 0–18.' ;;
  esac
done
