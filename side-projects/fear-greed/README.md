# CNN 恐慌与贪婪指数、AAII 散户情绪采集

同一脚本每 12 小时还会打开 [AAII 调查结果页](https://www.aaii.com/sentimentsurvey/sent_results?adv=yes)读一次表格，发到 `/api/v1/fear-greed/worker/aaii`；一边失败不影响另一边，但脚本会以非零状态退出。说明见 [docs/market-risk/README.md](../../docs/market-risk/README.md)。

用本机 Aside 浏览器（`aside repl`，不调用模型）在新标签页打开 CNN 指数页，取出页面自己加载的图表 JSON，发给 Kolvex 后端写库，用完关掉标签页。需要 Aside 正在运行、CLI 已登录；浏览器配置读 `~/Library/Application Support/Kolvex/aside.json`（与 X、小红书采集共用）。功能说明和解析规则见 [docs/fear-greed.md](../../docs/fear-greed.md)。

```bash
./setup.sh                      # 建 .venv（只用标准库，不再需要 Playwright）
cp .env.worker.example .env.worker   # 填 KOLVEX_API_URL 和 KOLVEX_WORKER_TOKEN
./start.sh --dry-run            # 只抓取并打印摘要，不写库
./start.sh                      # 抓取并同步一次
./install_worker.sh             # 安装 LaunchAgent，每 60 分钟一次（./install_worker.sh 30 改间隔）
./install_worker.sh --uninstall # 移除
```

安装脚本会把采集器、`.env.worker` 复制到 `~/Library/Application Support/Kolvex/fear-greed-worker/` 运行（launchd 任务读写不了 `~/Documents`），改了代码或 `.env.worker` 后重新运行 `./install_worker.sh`。日志：`~/Library/Application Support/Kolvex/fear-greed-worker/logs/collect.log`。失败（Aside 没开、CNN 拦截、页面没加载数据、后端拒绝）会记一行原因并以非零状态退出，不写任何数据。

测试：`python3 -m unittest discover -s side-projects/fear-greed -p 'test_*.py'`
