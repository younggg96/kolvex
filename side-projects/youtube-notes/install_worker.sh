#!/bin/zsh
# Install / remove the macOS LaunchAgent that keeps auto_import.py running.
# launchd jobs cannot read or write under ~/Documents (macOS privacy protection), so the
# worker, its .env.worker, venv and working data run from ~/Library/Application Support/Kolvex.
set -euo pipefail
cd "$(dirname "$0")"
source_dir="$PWD"
root="$HOME/Library/Application Support/Kolvex/youtube-worker"
label="app.kolvex.youtube-import"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist"
  print "已移除 $label"
  exit 0
fi

[[ -x .venv/bin/python ]] || { print '请先运行 ./setup.sh --whisper'; exit 1; }
[[ -f .env.worker ]] || { print '请先复制 .env.worker.example 为 .env.worker 并填写'; exit 1; }
umask 077
mkdir -p "$root" "$HOME/Library/LaunchAgents"
cp ./*.py start.sh requirements.txt channels.kolvex.json .env.worker "$root/"
chmod 600 "$root/.env.worker"
if [[ ! -x "$root/.venv/bin/python" ]]; then
  # The worker only runs `python -m …`, so a copied venv works from the new folder.
  print '首次安装：复制 .venv、batches、output、data 到运行目录…'
  for dir in .venv batches output data; do
    [[ -d "$dir" ]] && rsync -a "$dir/" "$root/$dir/"
  done
  # Manifests store absolute output folders; point them at the copied output.
  for manifest in "$root"/batches/*.json(N); do
    SOURCE="$source_dir/" TARGET="$root/" "$root/.venv/bin/python" -c '
import os, sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
open(path, "w", encoding="utf-8").write(text.replace(os.environ["SOURCE"], os.environ["TARGET"]))
' "$manifest"
  done
fi
mkdir -p "$root/batches"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/zsh</string><string>$root/start.sh</string><string>worker</string></array>
  <key>WorkingDirectory</key><string>$root</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>60</integer>
  <key>StandardOutPath</key><string>$root/batches/worker.log</string>
  <key>StandardErrorPath</key><string>$root/batches/worker.log</string>
</dict>
</plist>
PLIST
launchctl bootout "$domain/$label" 2>/dev/null || true
launchctl bootstrap "$domain" "$plist"
print "已安装 $label（运行目录 $root），日志：$root/batches/worker.log\n改了代码或 .env.worker 后重新运行本脚本"
