import { CtaView, type CtaRows } from "../../components/CtaView";
import { Page } from "../../components/UI";
import { loadCta, type CtaSymbol } from "../../lib/cta";
import { useResource } from "../../lib/useResource";

// The Web's /dashboard/cta. Each index loads on its own, so one failing still shows the
// other two.
function useIndex(symbol: CtaSymbol) {
  return useResource(
    `cta:${symbol}`,
    (signal) => loadCta(symbol, signal),
    30_000,
    { cache: true },
  );
}

export default function CtaScreen() {
  const spx = useIndex("SPX");
  const ndx = useIndex("NDX");
  const rut = useIndex("RUT");
  const all = [spx, ndx, rut];
  // A failed refresh keeps the cached snapshot; only a load with nothing to show is unavailable.
  const row = (r: typeof spx) => r.data ?? (r.error ? null : undefined);
  const rows: CtaRows = { SPX: row(spx), NDX: row(ndx), RUT: row(rut) };
  const errors = { SPX: spx.error, NDX: ndx.error, RUT: rut.error };
  return (
    <Page
      title="CTA 趋势仓位模型"
      beta
      refreshing={all.some((r) => r.loading)}
      onRefresh={() => all.forEach((r) => r.refresh())}
    >
      <CtaView rows={rows} errors={errors} />
    </Page>
  );
}
