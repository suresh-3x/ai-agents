#!/usr/bin/env bash
# Installs, or updates, the Mira Bhayandar Simulator game server on an Ubuntu or Debian VPS:
# Node.js 22, the game from GitHub, and a systemd service that serves it on port 80 and restarts it if it stops.
# Run it as root. Running it again pulls the latest version and restarts the server.
#   curl -fsSL https://raw.githubusercontent.com/suresh-3x/ai-agents/claude/practical-clarke-cr71gj/mira-sim/deploy/install.sh | bash
set -euo pipefail
REPO="${REPO:-https://github.com/suresh-3x/ai-agents.git}"
BRANCH="${BRANCH:-claude/practical-clarke-cr71gj}"
DIR=/opt/mira-sim
PORT="${PORT:-80}"
[ "$(id -u)" = 0 ] || { echo "Run this as root (or with sudo)." >&2; exit 1; }

echo "== packages"
export DEBIAN_FRONTEND=noninteractive
APT="apt-get -o DPkg::Lock::Timeout=600 -qq"   # a freshly installed server may still be updating itself: wait for it
$APT update && $APT install -y git curl ca-certificates xz-utils >/dev/null

echo "== Node.js"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64|arm64) ARCH=arm64 ;; *) echo "Unsupported CPU $(uname -m)" >&2; exit 1 ;; esac
  BASE=https://nodejs.org/dist/latest-v22.x
  FILE=$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v a="linux-$ARCH.tar.xz" '$2 ~ a"$" {print $2}')
  SUM=$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v f="$FILE" '$2 == f {print $1}')
  curl -fsSL "$BASE/$FILE" -o /tmp/node.tar.xz
  echo "$SUM  /tmp/node.tar.xz" | sha256sum -c - >/dev/null
  tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 && rm /tmp/node.tar.xz
fi
echo "node $(node -v)"

echo "== the game"
id -u mira >/dev/null 2>&1 || useradd --system --home-dir "$DIR" --shell /usr/sbin/nologin mira
mkdir -p "$DIR"
if [ -d "$DIR/repo/.git" ]; then
  git -C "$DIR/repo" fetch --depth 1 origin "$BRANCH" && git -C "$DIR/repo" reset --hard FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR/repo"
fi
cd "$DIR/repo/mira-sim" && npm ci --omit=dev --no-audit --no-fund --loglevel=error
chown -R mira: "$DIR"

echo "== port"
if ss -ltnH "sport = :$PORT" | grep -q . && ! systemctl is-active --quiet mira-sim; then
  echo "Port $PORT is already used by another program:" >&2; ss -ltnpH "sport = :$PORT" >&2
  echo "Stop it, or run again with PORT=8080 (then open that port too)." >&2; exit 1
fi

echo "== service"
cat > /etc/systemd/system/mira-sim.service <<UNIT
[Unit]
Description=Mira Bhayandar Simulator game server
After=network-online.target
Wants=network-online.target

[Service]
User=mira
WorkingDirectory=$DIR/repo/mira-sim
Environment=PORT=$PORT NODE_ENV=production
ExecStart=$(command -v node) server/server.js
Restart=always
RestartSec=2
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --quiet mira-sim
systemctl restart mira-sim
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow "$PORT/tcp" >/dev/null; fi

for i in $(seq 1 20); do curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && break; sleep 1; done
echo "== done: $(curl -fsS "http://127.0.0.1:$PORT/health" || echo 'not answering yet, see: journalctl -u mira-sim -n 50')"
echo "Play at: http://$(curl -fsS -4 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')$( [ "$PORT" = 80 ] || echo ":$PORT")/"
