#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")"
python_bin="${PYTHON_BIN:-python3}"
"$python_bin" -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt
print '\n依赖安装完成。浏览器使用 Aside：需要 Aside 正在运行、aside CLI 已登录'
print '试抓一次（不写库）：./start.sh --dry-run'
