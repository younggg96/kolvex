import { Stack } from "expo-router";
import { BackHeader } from "../../components/BackHeader";
import { PageLeadProvider } from "../../components/UI";
import { useTheme } from "../../lib/theme";

/** Detail pages that draw their own back link in the page header. */
const OWN_BACK = new Set(["brief/[id]", "workspace/[id]"]);

// The menu's destinations (watchlist, briefs, news, settings…), pushed over the tabs.
// Each gets the pinned glass Back above its own header, like every other pushed page.
export default function MoreLayout() {
  const t = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: t.background },
      }}
      screenLayout={({ route, children }) =>
        OWN_BACK.has(route.name) ? (
          children
        ) : (
          <PageLeadProvider value={<BackHeader />}>{children}</PageLeadProvider>
        )
      }
    />
  );
}
