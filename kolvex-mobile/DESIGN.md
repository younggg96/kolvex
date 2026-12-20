---
version: alpha
name: Kolvex Mobile
description: Chinese equity research in a native iOS reading interface with restrained glass surfaces.
colors:
  primary: "#00C805"
  action: "#008503"
  background: "#FAFAF9"
  surface: "#FFFFFF"
  foreground: "#000000"
  muted: "#5C5F63"
  border: "#E4E3DF"
  negative: "#D63A00"
typography:
  sans:
    fontFamily: system-ui
rounded:
  panel: 24px
spacing:
  page: 24px
  row: 16px
components:
  glass-surface:
    description: Native glass when available, solid when transparency is reduced.
  stock-row:
    description: Ticker and company beside tabular quote and signed change.
---

# Direction

Chinese-speaking US equity researchers checking prices and attributable creator opinions on a phone. Product UI, not marketing. Preserve the web client's green identity, Chinese content, signed directional figures and source links. The user's requested SwiftUI glass direction governs the native visual variant. System typography replaces web Inter; no bundled decorative fonts.

Signature: neutral stock identifiers and signed green/orange direction on quiet surfaces beneath iOS native glass navigation. Glass is restrained to containers and system chrome, with readable text at all times. Avoid decorative gradients, fake performance claims, fabricated creators and excessive animation. Brand green remains #00C805; smaller action text uses the text-safe positive token through `src/lib/theme.ts`. Stack titles and back controls use the foreground color; active tab navigation retains the text-safe green.

## Runtime ownership

`../kolvex-frontend-web-nextjs/app/globals.css` owns product colors. `src/lib/palette.ts` adapts those tokens to React Native and `src/lib/theme.ts` selects the system theme. `tests/theme-parity.test.ts` checks both themes against the Web source. Dark ground #000000, surface #0E0F10, foreground #FFFFFF, secondary #9BA0A6, border #282A2D, action #00C805, negative #FF5000. Light (Web redesign of 2026-11-12) ground #F7FAF6, surface #FFFFFF, foreground #0F172A, secondary #64748B, border #E2EAE1, brand #16A34A, action #166534, negative #B42332, charts #16A34A / #E5484D. In dark mode brand #00C805 is separate from text-safe action/positive color; dark charts use Web chart-up #00C807 and chart-down #FF5100. Selection and tinted fills use the neutral `tint` (light #F3F8F2 = Web `--muted`, dark #1E2022 = Web `--secondary`), neutral borders and foreground text; they never use a green wash, although the Web's light `--secondary` is now green. Muted text on a tint fill uses `secondaryOnTint` (light #475569 = Web `--muted-on-tint`), because `secondary` misses AA contrast there. Glass/blur follows the explicit theme flag, independent of background hex values. iOS hides the system tab bar (iOS 26 always stretches its tab group across the screen) and draws `GlassTabBar` (`components/GlassTabBar.tsx`): a compact Liquid Glass capsule with Chat, Markets and Opinions on the left (`GlassTabs` size `lg`, regular glass, the glass drop slides between tabs and shrinks away while Search is chosen) and a round glass Search button on the right. A press selects the tab in the bar at once and navigates on the next frame, so the glass thumb flows while the next page renders; the bar and the drawer read the route themselves, so a tab switch doesn't re-render the tab layout. Tab pages leave room for the bar through the `TabBarSpace` context (`tabBarSpace()`: the bar's top edge above the safe area); the chat composer sits 10pt above the bar. The Search tab pins its own full-width glass search field at the top (`PinnedHeader`, same height as other pages' header controls; the system navigation-bar search field left an empty title row above it or took only part of the row), with the result filters pinned under it. The secondary pages (watchlist, briefs, news, workspaces, research, superinvestors, congress trades, options activity, paper trading, portfolio, settings, admin) open from `AppDrawer` (`components/AppDrawer.tsx`), a ChatGPT-style side drawer: a page's ≡ button (`MenuHeader` on Markets and Opinions; the history button on Chat) or a swipe in from the left edge (iOS) slides the whole tab view right with the display's corner radius and hides the tab bar; a tap or a swipe left on the page closes it. On Chat the same drawer lists the chat history below the menu, with the floating new-chat button. Those pages live in the root `(more)` stack and are pushed over the tabs; that stack hands each page the glass `BackHeader` through `PageLeadProvider`, and detail pages (`brief/[id]`, `workspace/[id]`) keep their own back link. The Search tab keeps the existing discovery, results, filters, and history. Windows at least 960pt wide (Mac, iPad landscape) drop the tab bar, the drawer and the edge swipe for `DesktopSidebar` (`components/DesktopSidebar.tsx`), the Web desktop sidebar's groups in a fixed 248pt column beside every page; pages size themselves from `useContentDimensions()` (`lib/layout.ts`), not the window. The Mac app uses the Web's glass rather than Liquid Glass (`useLiquidGlass()` is false there) and the Web's desktop sizes (`phone()` returns px unchanged). On Android and web, `components/Dock.tsx` keeps the floating bar, its expandable menu, and the search field above the five navigation buttons. Pushed root screens use stack back navigation. `components/UI.tsx` owns Copy, Glass, Page, Button, Search, Failure and loading/empty states. Loading uses `LoadingStatus` (ActivityIndicator and text after 300ms, no placeholder blocks); rows with a known symbol stay real and use `PendingValue` for values in flight. System font for all roles; large title 36, price 48, section 20, body 16, metadata 12/14. Copy permits native text scaling.

24pt page padding and section gaps; 16pt rows; 8pt related elements. 24pt panels; at least 44pt interactive targets. Navigation and scrolling respect device safe areas, while the ground and backdrop run edge to edge behind the status bar; only interactive content is inset. Content wraps, avoids fixed text heights and uses tabular numeric figures. Native scrollbars stay system owned.

## Behavior and platform variants

Expo Router NativeTabs owns the iOS bottom bar. Android and web use Expo Router Tabs with the custom Dock. Expo Router Stack handles stock details and back navigation. Glass uses SwiftUI Liquid Glass through `native/SwiftGlass.ios.tsx` when iOS runtime availability is true (clear or regular for content chrome), older iOS blur otherwise, and a solid semantic surface on Android/web. `native/SwiftButton.ios.tsx` owns actual SwiftUI glass/glassProminent controls. On iOS 26 the shared controls are the system's own: `Filters` (`native/GlassTabs.ios.tsx`) is composed from SwiftUI's Liquid Glass API: a clear-glass capsule track (it scrolls sideways when the choices are wider than the row) and, under labels or icons that never move, a glass drop that slides to the chosen tab. The drop is two glass capsules in a `GlassEffectContainer` that fuses them into one; each is placed by `offset` from the tabs' measured widths (`onGeometryChange`). It is not `glassEffectId`, whose remove-and-insert materialize transition scales and blurs what is inside the glass, and labels use `contentTransition("identity")`, since SwiftUI's default text transition blurs a colour change. The system segmented `Picker` is deliberately not used: on iOS 26 its track is an opaque grey fill, which reads as frosted rather than liquid over scrolling content; `GlassIconButton` is a round Liquid Glass surface (`GlassView` without `isInteractive`, tinted with the Web thumb when selected) whose press only dims it: the system `.glass` button swells past its edges on touch and overlaps its neighbours in the tight header rows; tappable glass cards pass `interactive` for the system press response. Reduce transparency selects opaque surfaces. Navigation motion follows the Web dock: the glass drop in `GlassTabs` follows the Web stretch pill: the half facing the move rides the lead spring (stiffness 620), the other the trail spring (170), so the drop stretches toward the new tab and pulls its tail in; both settle at damping ratio 0.9 (the Web's 0.8 / 0.73 made the two halves wobble), and a jump across n tabs takes 1 + 0.22 × (n − 1) times as long, and tab labels and icons, the Search icon included, never move (no bounce, no blurred style change): only the drop, or the Search button's tint, marks the choice (the Web's nav icons pop; the app's do not). SwiftUI animates one view's frame with a single animation, which is why the drop is two views. Reduce Motion critically damps the drop's springs (`src/lib/useReduceMotion.ts`). Interactive press feedback uses opacity and optional native haptics.

Chinese/English UI; securities and USD amounts retain market notation. Date-only source dates are never converted through local time. Demo quotes and chart are explicitly marked on every page; live failures never synthesize prices. No Japan-market scope. UI message coverage is generated and checked; source editorial prose is translated only when the API supplies a translation.

Superinvestors puts the featured selector before the full directory. The active issuer’s holding weights or disclosed transactions stack above the chart. Native charts use theme colors and a dashed SPY line for the 13F model. The dates and signed returns are readable outside the chart.

## Mobile 0.2 migration

Five stable tabs: Markets, Opinions, Research, Watchlist and More. The More hub owns account, briefs, news, chat and portfolio entry points. All keep the same glass, spacing, system typography and inline feedback. `UI.ListPage` is the virtualized counterpart of `UI.Page` for large news/watchlist feeds; `components/Content.tsx` owns authentication gates, fields, selectors, pagination, safe sources and native text rendering. No report HTML is executed.

Authentication is now implemented for password accounts, with encrypted native sessions and a separate ephemeral web-preview session. Authenticated watchlists are account-owned and do not silently import guest lists. Chinese remains the default UI locale; English application chrome is available through account/guest preferences. Native tabs/system dialogs keep platform behavior; no decorative navigation is substituted for a platform control.

## Mobile 0.3 native material and workspace ownership

`UI.Glass` owns reduced-transparency detection and platform fallback. On supported iOS it delegates to SwiftUI `glassEffect({ glass: { variant } })`, where `glassVariant` is `clear` for cards and floating chrome and `regular` for controls that need a stronger background; RNHostView measures wrapped React Native content vertically, while Yoga owns outer placement/width and SwiftUI owns the material. Button and date picker use SwiftUI Host directly. Clear glass has no fake opaque background. Older systems remain readable through blur/solid fallback; no Web screenshot is evidence of native glass.

`CandleGraph` owns the native financial plot; copied pure indicator/range functions keep Web calculation semantics. Numeric/date anchor fields are the native drawing entry mechanism and allow precise, non-drag input. Explicit saves and conflict checks protect the cloud snapshot; this is not gesture-for-gesture replication of the Web canvas.

`PreferencesProvider` owns theme selection and per-account preference initialization. System/default, light and dark are explicit app variants. Native Appearance override affects only this application, including system chrome; the override is cleared on provider disposal. Selectors preserve their footprint while mutations are busy. New private screens reuse AuthGate, with inline boundaries for nested workspaces.

Chart viewport uses bounded horizontal pan and centered pinch with button alternatives. Message dictionaries cover static and dynamic UI labels; source names, user messages and editorial content bypass generic UI translation.
