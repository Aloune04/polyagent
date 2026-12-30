#!/usr/bin/env bash
# Installs what Polyagent needs on Linux or macOS, then a "Polyagent" shortcut (ADR-0066).
# Run from the cloned repository:  ./installer.sh   (--aide for the options)
# Nothing is installed system-wide except the C++ build tools on Linux (node-pty has no ready
# binary there), with the person's "yes" and sudo. Node and pnpm go to ~/.polyagent.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_PA="${POLYAGENT_INSTALL_HOME:-$HOME/.polyagent}"
NODE_MAJOR=22
OUI=0
CLAUDE=1
RACCOURCI=1

for arg in "$@"; do
  case "$arg" in
    --oui) OUI=1 ;;
    --sans-claude) CLAUDE=0 ;;
    --sans-raccourci) RACCOURCI=0 ;;
    -h | --aide)
      cat <<'EOF'
Installe ce qu'il faut à Polyagent, puis un raccourci « Polyagent ».
  --oui             répond oui à toutes les questions
  --sans-claude     n'installe pas Claude Code
  --sans-raccourci  ne crée pas de raccourci
On peut le relancer : ce qui est déjà là est gardé.
EOF
      exit 0
      ;;
    *)
      echo "Option inconnue : $arg (voir --aide)" >&2
      exit 2
      ;;
  esac
done

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
ok() { printf '   ✓ %s\n' "$*"; }
fail() {
  printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}
ask() { # ask "question" -> 0 for yes (default yes)
  if [ "$OUI" = 1 ]; then return 0; fi
  local reply
  read -r -p "   $1 [O/n] " reply </dev/tty || reply=""
  case "$reply" in [nN]*) return 1 ;; *) return 0 ;; esac
}
have() { command -v "$1" >/dev/null 2>&1; }

OS="$(uname -s)"
case "$OS" in
  Linux) PLATFORM=linux ;;
  Darwin) PLATFORM=darwin ;;
  *) fail "Système non pris en charge : $OS. Sous Windows, double-cliquez sur installer.cmd." ;;
esac
case "$(uname -m)" in
  x86_64 | amd64) ARCH=x64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) fail "Processeur non pris en charge : $(uname -m)" ;;
esac

echo "Installation de Polyagent dans $REPO"

# ---------------------------------------------------------------------------------------------
step "1/5 Outils de base"
for tool in git curl tar; do
  have "$tool" || fail "« $tool » manque. Installez-le (par exemple : sudo apt install $tool), puis relancez."
done
ok "git, curl, tar"

if [ "$PLATFORM" = linux ]; then
  missing=()
  have make || missing+=(make)
  have g++ || missing+=(g++)
  have python3 || missing+=(python3)
  if [ ${#missing[@]} -gt 0 ]; then
    echo "   Il manque ${missing[*]} pour compiler node-pty (les terminaux de Polyagent)."
    if have apt-get; then
      cmd=(sudo apt-get install -y build-essential python3)
    elif have dnf; then
      cmd=(sudo dnf install -y gcc-c++ make python3)
    elif have pacman; then
      cmd=(sudo pacman -S --needed --noconfirm base-devel python)
    elif have zypper; then
      cmd=(sudo zypper install -y gcc-c++ make python3)
    else
      fail "Installez un compilateur C++, make et python3, puis relancez."
    fi
    ask "Les installer avec « ${cmd[*]} » (mot de passe administrateur) ?" ||
      fail "Sans eux, l'installation ne peut pas continuer."
    if [ "$(id -u)" = 0 ]; then cmd=("${cmd[@]:1}"); fi # already root: no sudo
    if [ "${cmd[0]}" = sudo ] && have apt-get; then sudo apt-get update -qq; fi
    if [ "${cmd[0]}" = apt-get ]; then apt-get update -qq; fi
    "${cmd[@]}"
  fi
  ok "compilateur C++, make, python3"
fi

# ---------------------------------------------------------------------------------------------
step "2/5 Node.js $NODE_MAJOR ou plus"
NODE_DIR="$HOME_PA/node"
node_major() { "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if [ -x "$NODE_DIR/bin/node" ]; then
  export PATH="$NODE_DIR/bin:$PATH"
  ok "Node $(node --version), déjà installé pour Polyagent"
elif have node && [ "$(node_major node)" -ge "$NODE_MAJOR" ]; then
  ok "Node $(node --version) déjà sur ce PC"
else
  if have node; then echo "   Node $(node --version) est trop ancien."; fi
  version="$(curl -fsSL https://nodejs.org/dist/index.json |
    grep -o "\"version\":\"v$NODE_MAJOR\.[0-9]*\.[0-9]*\"" | head -1 | cut -d'"' -f4)"
  [ -n "$version" ] || fail "Impossible de lire les versions de Node sur nodejs.org."
  ask "Télécharger Node $version dans $NODE_DIR (rien d'autre n'est touché) ?" ||
    fail "Installez Node $NODE_MAJOR ou plus (https://nodejs.org), puis relancez."
  tmp="$(mktemp -d)"
  curl -fSL --progress-bar "https://nodejs.org/dist/$version/node-$version-$PLATFORM-$ARCH.tar.gz" \
    -o "$tmp/node.tar.gz"
  mkdir -p "$NODE_DIR"
  tar -xzf "$tmp/node.tar.gz" -C "$NODE_DIR" --strip-components=1
  rm -rf "$tmp"
  export PATH="$NODE_DIR/bin:$PATH"
  ok "Node $(node --version)"
fi

# ---------------------------------------------------------------------------------------------
step "3/5 pnpm et les dépendances"
BIN="$HOME_PA/bin"
mkdir -p "$BIN"
export PATH="$BIN:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable --install-directory "$BIN" pnpm
ok "pnpm $(pnpm --version)"
(cd "$REPO" && pnpm install --frozen-lockfile)
ok "dépendances installées"

# ---------------------------------------------------------------------------------------------
step "4/5 Claude Code (pour de vrais agents)"
if [ "$CLAUDE" = 0 ]; then
  ok "sauté (--sans-claude) ; les agents factices suffisent pour découvrir l'interface"
elif have claude || [ -x "$HOME/.local/bin/claude" ]; then
  ok "Claude Code déjà installé"
elif ask "Installer Claude Code (installateur officiel, https://claude.ai/install.sh) ?"; then
  curl -fsSL https://claude.ai/install.sh | bash
  ok "Claude Code installé. Pour vous connecter : tapez « claude » dans un terminal, une fois."
else
  ok "sauté ; les agents factices suffisent pour découvrir l'interface"
fi

# ---------------------------------------------------------------------------------------------
step "5/5 Raccourci « Polyagent »"
LANCER="$REPO/scripts/lancer.sh"
chmod +x "$LANCER" "$REPO/installer.sh" 2>/dev/null || true
if [ "$RACCOURCI" = 0 ]; then
  ok "sauté (--sans-raccourci)"
elif [ "$PLATFORM" = darwin ]; then
  shortcut="$HOME/Desktop/Polyagent.command"
  printf '#!/bin/bash\nexec "%s"\n' "$LANCER" >"$shortcut"
  chmod +x "$shortcut"
  ok "$shortcut (double-clic pour lancer)"
else
  apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$apps"
  desktop_file="$apps/polyagent.desktop"
  cat >"$desktop_file" <<EOF
[Desktop Entry]
Type=Application
Name=Polyagent
Comment=Plusieurs agents IA qui codent en parallèle
Exec=bash "$LANCER"
Icon=$REPO/packages/client/public/icone-192.png
Terminal=true
Categories=Development;
EOF
  chmod +x "$desktop_file"
  ok "menu des applications : Polyagent"
  desk="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
  if [ -d "$desk" ]; then
    cp "$desktop_file" "$desk/polyagent.desktop"
    chmod +x "$desk/polyagent.desktop"
    gio set "$desk/polyagent.desktop" metadata::trusted true 2>/dev/null || true
    ok "bureau : $desk/polyagent.desktop"
  fi
fi

printf '\n\033[1;32mPolyagent est installé.\033[0m\n'
echo "Pour le lancer : le raccourci « Polyagent », ou $LANCER"
echo "La page s'ouvre sur l'écran d'accueil. Premier essai, sans dépenser de jetons :"
echo "« Ouvrir un projet » › « Projet de démo », puis « + Nouvel agent » › un agent factice."
if [ "$OUI" = 0 ] && ask "Lancer Polyagent maintenant ?"; then exec "$LANCER"; fi
