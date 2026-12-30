#!/usr/bin/env bash
# Starts Polyagent with the Node and pnpm installed by installer.sh (ADR-0066).
# Options are those of `pnpm demarrer` (--aide).
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOME_PA="${POLYAGENT_INSTALL_HOME:-$HOME/.polyagent}"
for dir in "$HOME_PA/bin" "$HOME_PA/node/bin"; do
  if [ -d "$dir" ]; then PATH="$dir:$PATH"; fi
done
export PATH
# Started from a desktop shortcut, no ~/.bashrc was read: a Node that only nvm puts on the PATH is
# missing. Load nvm then (ADR-0067).
if ! command -v node >/dev/null 2>&1; then
  NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true; fi
fi
cd "$REPO"
exec pnpm demarrer "$@"
