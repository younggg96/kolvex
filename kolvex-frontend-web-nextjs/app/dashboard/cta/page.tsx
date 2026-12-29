"use client";

import DashboardLayout from "@/components/layout/DashboardLayout";
import { CtaView } from "@/components/market-risk/CtaView";
import { useCopy } from "@/components/decision/shared";

export default function CtaPage() {
  const c = useCopy();
  return (
    <DashboardLayout title={c("CTA trend model", "CTA 趋势仓位模型")}>
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[100rem] space-y-8 px-[16px] pb-14 pt-4 md:px-8 md:pt-6">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {c("CTA trend model", "CTA 趋势仓位模型")}
            </h1>
            <span className="text-xs font-medium text-muted-foreground">Beta</span>
          </div>
          <CtaView />
        </div>
      </main>
    </DashboardLayout>
  );
}
