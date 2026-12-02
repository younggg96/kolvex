#!/bin/zsh
# Install / remove the macOS LaunchAgent that runs collect.py on a fixed interval.
# Usage: ./install_worker.sh [minutes]   (default 60)   ·   ./install_worker.sh --uninstall
# launchd jobs cannot read or write under ~/Documents (macOS privacy protection), so the
# collector, its .env.worker and its logs are copied to ~/Library/Application Support/Kolvex.
set -euo pipefail
cd "$(dirname "$0")"
root="$HOME/Library/Application Support/Kolvex/fear-greed-worker"
label="app.kolvex.fear-greed"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist"
  print "已移除 $label"
  exit 0
fi

minutes="${1:-60}"
[[ "$minutes" == <-> && "$minutes" -ge 15 ]] || { print '间隔须为不少于 15 的整数分钟'; exit 1; }
[[ -f .env.worker ]] || { print '请先复制 .env.worker.example 为 .env.worker 并填写'; exit 1; }
umask 077
mkdir -p "$root/logs" "$HOME/Library/LaunchAgents"
cp collect.py start.sh requirements.txt .env.worker "$root/"
chmod 600 "$root/.env.worker"
# Keep the run history the automation reporter reads when moving off ~/Documents.
if [[ -f logs/collect.log && ! -f "$root/logs/collect.log" ]]; then
  cp logs/collect.log "$root/logs/collect.log"
fi
if [[ ! -x "$root/.venv/bin/python" ]]; then
  "${PYTHON_BIN:-python3}" -m venv "$root/.venv"
  "$root/.venv/bin/python" -m pip install -q -r "$root/requirements.txt"
fi
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/zsh</string><string>$root/start.sh</string></array>
  <key>WorkingDirectory</key><string>$root</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>$((minutes * 60))</integer>
  <key>StandardOutPath</key><string>$root/logs/collect.log</string>
  <key>StandardErrorPath</key><string>$root/logs/collect.log</string>
</dict>
</plist>
PLIST
launchctl bootout "$domain/$label" 2>/dev/null || true
launchctl bootstrap "$domain" "$plist"
print "已安装 $label（运行目录 $root），每 $minutes 分钟抓取一次，日志：$root/logs/collect.log\n改了 collect.py 或 .env.worker 后重新运行本脚本"
