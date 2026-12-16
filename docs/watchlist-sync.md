# Account Watchlist

The database of record is the existing hosted Supabase project
`zekbqxpgivgznhnheima`. The frontend's authenticated Next.js server routes access
it directly for watchlist sync.

## Schema and ownership

- `public.user_watchlist`: `user_id` references `auth.users` with cascade deletion,
  validated uppercase `ticker`, server `created_at`; composite primary key
  `(user_id, ticker)` prevents duplicates. User/time/ticker index serves listing.
- `public.user_watchlist_imports`: immutable `(user_id, source_id)` receipts with
  server timestamps. `import_user_watchlist(text[], uuid)` atomically records a
  receipt and inserts missing legacy stocks, preserving existing timestamps.
- Both tables have RLS and explicit least-privilege grants. Authenticated users
  can only select/insert/delete their own stocks and select/insert their own
  import receipts. No anonymous access or client UPDATE privilege. The import
  function is security invoker, has an empty search path, and denies PUBLIC/anon.

## API

`/api/watchlist` uses `auth.getUser()` on every request and requires
`X-Watchlist-User` to match that verified user. The header is a stale-account
check, never the source of authority. Client-supplied user IDs are ignored.
All responses use `Cache-Control: private, no-store`.

| Method | Body | Result |
| --- | --- | --- |
| GET | none | `{userId, items: [{ticker, created_at}]}`, ascending server creation time |
| PUT | `{ticker}` | Add if absent; existing timestamps unchanged |
| DELETE | `{ticker}` | Remove own ticker; already absent succeeds |
| POST | `{tickers, sourceId}` | Atomic one-time legacy import for that account/browser source |

Invalid input: 400; unsigned/expired: 401; stale account: 409; unavailable DB: 503.
GET paginates past Supabase's 1000-row response limit. Import accepts up to 1000
validated tickers at once; oversized legacy lists stay local with a migration
error, never silently truncate. The migration is in backend Supabase migrations.

## Client consistency

The shared external store clears on identity changes, ignores stale responses,
guards duplicate writes and only mutates display after acknowledgement. Errors
retain confirmed data and typed input, disable further edits until a refresh,
and expose retry. A timed-out write has uncertain completion, so reload the
cloud state before retrying. Sign-in is required for persistence. LocalStorage
being unavailable does not prevent normal account reads or writes.

Visible pages refresh on focus, reconnection, visibility return and each 30s;
there is no realtime claim. Each mutation changes only one ticker. Different
stocks added on different devices survive; the last committed operation on the
same ticker wins. Saved order comes from database timestamps.

## 我的关注动态

Web 自选股页按股票汇总美东近 7 日的 YouTube 观点和从今天起 7 日内已发布、带出处的财报日程。「我的持仓」切换到现有持仓中的非期权证券，范围记在 `?activity=holdings`。只用自选股也能阅读。每只股票占一行：公司标识和代码、财报日程、近 7 日观点数及转向提示；手机上财报日程换到代码下方。点击股票行打开个股的博主情报或财报，点击观点数在行下方展开，可查看原视频。

观点使用 `GET /api/v1/youtube-opinions/activity?date_from=…&date_to=…`，查询最多 35 个自然日的观点，方便用较早的同一位博主、同一只股票的明确看多／看空观点判断转向。日程来自已登录的 `GET /api/v1/market/events`。自选与持仓的交集在客户端计算，公开观点接口无需提供账户、自选股或持仓列表。来源失败时可重试，另一来源的数据仍可阅读。

App 2026-12-09 起在自选股页顶部显示同样的区块（`kolvex-mobile/src/components/FollowedStockActivity.tsx`），直接请求 FastAPI 的同两个接口，匹配同样在本地完成；2026-12-12 起 Mac 和移动 App 也用 `?activity=holdings` 恢复持仓范围，未启用持仓功能时只显示自选股。2026-12-15 起 App 的行布局与 Web 一致：窗口宽度不足 640pt 时财报日程在代码下方，更宽时一行三列。

## Legacy migration

Read `kolvex:watchlist`, falling back to `kolvex:reddit-watchlist` only when the
newer key is absent. Normalize/deduplicate; preserve an intentionally empty list.
Claim a browser owner and persist a random migration source UUID before import.
Retain the UUID/owner receipt locally; remove old list keys only after the atomic
server import succeeds. Server receipts make retries harmless, including a crash
between acknowledgement and local cleanup. Other browsers can import their own
legacy list with a distinct source UUID. Another account cannot claim a failed
migration from the same browser. The server list is never copied to a global
localStorage list.

Web 自选股行里的最新观点使用界面语言显示日期，并保留博主名称和观点原文。

Web 行情页自选预览和自选股列表中的夜盘报价统一显示「夜盘」。
