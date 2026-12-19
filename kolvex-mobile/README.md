# Kolvex Mobile

React Native / Expo SDK 58 手机客户端，中文优先，沿用现有 Next.js / FastAPI / Supabase 产品数据和权限。

## 当前功能

- 行情与股票详情：真实报价、每日历史图、公司资料、核心财务指标、三张年度/季度报表、报表柱状图/列表、CSV 文本分享、盈利预期对比、分析师目标价和相关新闻。
- 创作者内容：YouTube 股票/方向筛选与分页、原视频来源；X 原文与股票筛选；Reddit 社区、排序、搜索和自选过滤。
- 账户：现有邮箱/密码登录、注册、验证提示、资料修改、退出当前设备。密码找回可打开现有网页版。
- 自选：访客列表留在本机；登录后读取与网页相同的 `user_watchlist`。逐股票写入，沿用现有 RLS；不自动合并访客列表。
- 日报：盘前/盘中/盘后筛选、分页、完整内容、配图、来源链接及已上传的中文版本。
- AI 研究：已完成报告列表、股票筛选、全文、多空和风险讨论。权限沿用后端 signed-in reader 接口。
- Ask Kolvex：账户对话列表、新建和继续对话、流式回复、停止、异常后的记录核对；可选资料来源及本轮股票报价上下文。沿用服务端默认模型。
- 投资组合：读取网页已连接的账户和持仓，包括期权元数据、同步时间及股票详情入口。
- 原生玻璃：NativeTabs、Liquid Glass 可用性检测、旧版 iOS 模糊降级、系统深浅色和字号；新闻与自选使用虚拟列表。

完整功能对应与尚未移植的部分见 [MIGRATION.md](./MIGRATION.md)。代码已接入不等于登录后真实账户和原生设备均已验收。

## 启动

需要 Node.js 22.13+。

```sh
cd kolvex-mobile
npm ci
cp .env.example .env
npm start
```

配置 `.env`，不要提交真实值：

```dotenv
EXPO_PUBLIC_API_URL=https://your-backend/api/v1
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-public-publishable-or-anon-key
EXPO_PUBLIC_WEB_URL=https://your-website
```

Supabase 使用与网页相同的项目。只接受 publishable / legacy anon 公共密钥，拒绝服务密钥。现有 `user_watchlist` 表及 RLS 迁移必须已部署。移动端不需要数据库服务密钥或模型密钥。

开发后端默认端口 8080：iOS 模拟器可用 `http://127.0.0.1:8080/api/v1`，Android 模拟器可用 `http://10.0.3.2:8080/api/v1`；真机需用开发机局域网地址且后端监听 `0.0.0.0`。HTTP 受设备网络策略限制，生产使用 HTTPS。修改环境变量后重新启动 Metro。Web 预览的来源必须在后端 CORS 允许列表中。

```sh
npm run ios
npm run android
npm run web
```

使用匹配 SDK 58 的 Expo Go 或 development build。原生本地构建可用 `npx expo run:ios` / `npx expo run:android`；分别需要完整 Xcode 或 Android SDK。`ios/`、`android/` 由 Expo 生成，不手工维护。

### Mac 端（Mac Catalyst）

Mac 版是同一份代码通过 Mac Catalyst 编出来的 macOS 应用，不单独维护。窗口宽度 ≥ 960pt 时（Mac、横屏 iPad），登录后左侧显示和 Web 桌面版一样的侧边栏导航，代替底部标签栏和 ≡ 抽屉（`components/DesktopSidebar.tsx`、`lib/layout.ts`）；窗口缩窄后回到手机布局。宽屏版支持图标侧栏、看盘右侧面板、市场风险多栏和探索发现双栏。其他页面对齐进度见 [MIGRATION.md](MIGRATION.md)。相关配置都在仓库里，`expo prebuild` 会自动带上：

- `plugins/withMacCatalyst.js`：给 App target 打开 `SUPPORTS_MACCATALYST`，并把 Mac 界面设成「Optimize for Mac」（按 Mac 原生 1:1 尺寸绘制，不再把 iPad 界面缩到 77%；只对 Catalyst 生效，iPhone/iPad 不受影响）；并让 Expo 模块从源码编译（`EXPO_USE_PRECOMPILED_MODULES=false`），因为 Expo 预编译的 xcframework 没有 Catalyst 版本。副作用是 iPhone 的原生构建也会变慢。
  它还会在 `pod install` 之后修好 React Native 预编译的 `React`、`ReactNativeDependencies` 的 Catalyst 版本：这两个包解压时丢了符号链接，结构不是合法的 macOS framework，用团队证书签名会报 “bundle format is ambiguous”。
- `patches/react-native-reanimated+*.patch`：Reanimated 在 Catalyst 下会同时引入 AppKit，和 React 的 `Rect` / `Point` 冲突；`npm install` 时由 `patch-package` 自动打补丁。升级 Reanimated 后要检查补丁是否还能打上。

App 图标：iPhone、iPad 和 Mac 共用 `app.json` 的 `ios.icon`（`assets/brand/kolvex-app-icon.png`，与 Web 的 `public/brand/kolvex-app-icon.png` 是同一张图，Web 换图时一起换）。Android 仍用 `assets/icon.png`。

注意：`expo prebuild` 会先清空整个 `ios/`（包括 `Pods` 和 `ios/` 下的编译产物）再重新生成。

本地运行（Apple 芯片或 Intel Mac 都可以）：

```sh
npx expo prebuild -p ios
open ios/Kolvex.xcworkspace   # 运行目标选 “My Mac (Mac Catalyst)”，Signing 里选你的团队
```

尽量用开发团队签名运行。临时（ad-hoc）签名的包没有钥匙串权限，SecureStore 会报 “A required entitlement isn't present”。这时仍可登录，但会话只留在内存里，退出应用后要重新登录，登录页会说明（`createFallbackVault`，仅 Mac；iPhone、iPad 和 Android 写入失败仍然报错）。官网下载的 DMG 目前就是这种签名。

给官网打包（Apple 芯片，临时签名）：先改 `app.json` 的版本号，再运行下面的脚本，最后把首页下载链接（`LandingHero.tsx`）和 [public-reading.md](../docs/public-reading.md) 里的文件名换成新版本。

```sh
scripts/build-mac-dmg.sh
```

脚本会连正式后端，不用 `.env` 里的开发地址；打出来的包如果仍指向本机，会直接报错。它还会修好 Release 编译时被还原的 React framework 目录，否则无法签名。

也可以在 Apple 芯片 Mac 上选 “My Mac (Designed for iPad)” 直接跑 iOS 版。正式分发 Catalyst 版要在开发者账号里配置 Mac 的签名（上 Mac App Store，或者用 Developer ID 签名、公证后发 .dmg）。

Web 是 React Native Web 预览，不展示原生玻璃。原生会话通过 SecureStore 分块加密存储；Web 预览仅保留内存会话，刷新后重新登录。

## 数据与错误边界

未配置 API 时，仅行情使用明确标记的静态演示样本；不编造创作者、研究、日报或账户内容。真实接口失败不会切换为演示数据。

FastAPI 请求直接使用 `/api/v1`，与 Next.js Cookie 代理分离。私有 API 通过 Bearer token 认证，账户切换后的旧结果被拒绝；退出或换账号会重建页面状态。云端自选直接使用已有 Supabase RLS。Reddit 通过后端 `/reddit-opinions` 代理读取 ApeWisdom，按社区缓存五分钟，不发送账户 token 给数据源。首次更新需重启后端加载新增路由。

普通读取有超时、取消和重试；写入不自动重放。聊天 SSE 支持分片 UTF-8、CRLF、断流和取消；取消不代表服务端回滚，必须读取最新记录后才能再次发送。报价上下文独立于用户问题传递，不粘贴进历史问题。

## 检查

```sh
npm run typecheck
npm run lint
npm test
npm run format:check
npx expo-doctor
npx expo export --platform all --output-dir dist-verified
```

实际验证范围及限制见 [VERIFICATION.md](./VERIFICATION.md)。Metro 导出不是 Xcode / Gradle 编译或真机验收。

### 0.3 added workspaces

The More hub includes creators/videos, opinion updates, market calendar, macro, research tasks, model/API-key settings and a server-gated admin workspace. Markets links to the full market comparison board. Stock detail links to native technical charts, indicators, precise cloud drawing editing and AI chart job/version controls. See MIGRATION.md for exact parity and remaining acceptance.

On iOS 26+, shared cards now use SwiftUI glassEffect clear material through `@expo/ui`, with SwiftUI glass buttons and date selection. The Web export intentionally uses opaque cards for preview and cannot demonstrate native glass. An updated native binary/compatible Expo Go runtime must include the SDK 58 Expo UI and added native modules; Metro export alone is not an Xcode compile.

For Google/Apple and password recovery, configure the existing Supabase providers and allow `kolvex://auth/callback` (plus any actual development callback URL). PKCE callbacks must return to the device that initiated the flow. This task did not change those account settings.

界面支持中文/英文，偏好按游客或账户保存；`npm run i18n:check` 检查界面字典覆盖。技术图表支持横向拖动与双指缩放，也保留精确按钮操作。来源正文仅使用接口提供的翻译。
