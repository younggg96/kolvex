"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageBreadcrumb from "@/components/layout/PageBreadcrumb";
import { useTranslation } from "@/lib/i18n";
import {
  localizedBrief,
  briefFilters,
  briefLibraryHref,
  type BriefSearchParams,
  type DailyBrief,
} from "@/lib/dailyBriefs";
import { ShareButton } from "@/components/share/ShareButton";
import BriefContent from "./BriefContent";
import BriefCreatorViews from "./BriefCreatorViews";
import BriefState from "./BriefState";
import { Skeleton } from "@/components/ui/skeleton";
import { useBriefData } from "./useBriefData";

export default function BriefReader({
  id,
  searchParams,
}: {
  id: string;
  searchParams?: BriefSearchParams;
}) {
  const { t, locale } = useTranslation();
  const { type, page, date } = briefFilters(searchParams);
  const back = briefLibraryHref(type, page, date);
  const { data, loading, error, retry } = useBriefData<{ payload: DailyBrief }>(
    `?id=${encodeURIComponent(id)}`,
  );
  useEffect(() => {
    document.title = `${data ? localizedBrief(data.payload, locale).brief.headline : t("briefs.title")} | Kolvex`;
  }, [data, locale, t]);
  return (
    <DashboardLayout
      title={t("briefs.title")}
      breadcrumb={
        <PageBreadcrumb
          items={[
            { label: t("briefs.title"), href: back },
            ...(data ? [{ label: localizedBrief(data.payload, locale).brief.headline }] : []),
          ]}
        />
      }
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[16px] pb-10 pt-6 md:px-8 md:pt-8">
        <div className="mx-auto max-w-[67.5rem]">
          {loading || (error && !data) ? (
            <>
              {loading && (
                // Holds the share button's row so the article doesn't shift down when it loads.
                <div aria-hidden="true" className="mb-4 flex justify-end">
                  <Skeleton className="h-11 w-[4.5rem] rounded-full" />
                </div>
              )}
              <BriefState loading={loading} error={error} retry={retry} />
              {error === 404 && (
                <Button asChild variant="outline" className="mt-4">
                  <Link href={back}>{t("briefs.back")}</Link>
                </Button>
              )}
            </>
          ) : (
            data && (
              <>
                {error && (
                  <p role="alert" className="mb-4 text-sm text-muted-foreground">
                    {t("common.error")}{" "}
                    <Button variant="outline" size="sm" onClick={retry}>
                      {t("common.retry")}
                    </Button>
                  </p>
                )}
                {!error && (
                  <div className="mb-4 flex justify-end">
                    <ShareButton
                      target={{ kind: "brief", sourceId: data.payload.brief.id }}
                      size="sm"
                      className="min-h-11"
                    />
                  </div>
                )}
                <BriefContent
                  key={id}
                  document={data.payload}
                  afterSections={<BriefCreatorViews brief={data.payload.brief} />}
                />
                <div className="mt-10 border-t border-border pt-6">
                  <Button asChild variant="outline">
                    <Link href={back}>{t("briefs.back")}</Link>
                  </Button>
                </div>
              </>
            )
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
