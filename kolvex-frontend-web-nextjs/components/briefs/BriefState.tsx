"use client";

import { ContentLoading } from "@/components/ui/content-loading";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n";

export default function BriefState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: number | null;
  retry: () => void;
}) {
  const { t } = useTranslation();
  if (loading)
    return (
      <ContentLoading label={t("common.loading")} className="min-h-0">
        <BriefSkeleton />
      </ContentLoading>
    );
  const auth = error === 401 || error === 403;
  return (
    <div className="glass-card bg-card-glass space-y-4 rounded-3xl border border-foreground/10 p-6 sm:p-8">
      <h2 role="alert" className="text-lg font-semibold">
        {t(error === 404 ? "briefs.notFound" : auth ? "briefs.signInRequired" : "briefs.loadError")}
      </h2>
      {auth ? (
        <Button asChild variant="outline">
          <Link href="/auth?redirectTo=%2Fdashboard%2Fbriefs">{t("briefs.signIn")}</Link>
        </Button>
      ) : (
        error !== 404 && (
          <Button variant="outline" onClick={retry}>
            {t("common.retry")}
          </Button>
        )
      )}
    </div>
  );
}

/**
 * Mirrors BriefArticle at the same width and line heights: the hero figure (16:9 image plus its
 * caption bar), the meta / title / headline / subtitle / published lines, then sections whose
 * heading carries a subtitle and whose body is a stack of glass cards.
 */
function BriefSkeleton() {
  return (
    <div className="mx-auto w-full space-y-10">
      <div className="space-y-4">
        <div className="overflow-hidden rounded-3xl border border-foreground/10">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="flex justify-between gap-2 px-3 py-2">
            <Skeleton className="h-5 w-2/5 rounded-md" />
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-4 w-12 rounded-md" />
          <Skeleton className="h-4 w-12 rounded-md" />
        </div>
        <Skeleton className="h-5 w-40 rounded-md" />
        <div className="space-y-1.5 sm:space-y-0">
          <Skeleton className="h-[1.875rem] w-full rounded-lg sm:h-10 sm:w-4/5" />
          <Skeleton className="h-[1.875rem] w-2/3 rounded-lg sm:hidden" />
        </div>
        <Skeleton className="h-6 w-3/4 rounded-md" />
        <Skeleton className="h-4 w-36 rounded-md" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="space-y-5 border-t border-border pt-6">
          <div>
            <Skeleton className="h-7 w-40 rounded-md" />
            <Skeleton className="mt-2 h-6 w-2/3 rounded-md" />
          </div>
          <div className="space-y-6">
            {[0, 1].map((j) => (
              <div key={j} className="space-y-5 rounded-3xl border border-foreground/10 p-4 sm:p-6">
                <div className="space-y-3">
                  <Skeleton className="h-6 w-16 rounded-full" />
                  <Skeleton className="h-8 w-3/4 rounded-md" />
                </div>
                <div className="space-y-2">
                  {[0, 1, 2].map((k) => (
                    <Skeleton
                      key={k}
                      className={k === 2 ? "h-6 w-1/2 rounded-md" : "h-6 w-full rounded-md"}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
