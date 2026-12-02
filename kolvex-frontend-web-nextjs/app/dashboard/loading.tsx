"use client";

import { usePathname } from "next/navigation";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { RouteLoadingSignal } from "@/components/layout/NavigationProgress";
import { WatchlistPageSkeleton } from "@/components/decision/Watchlist";

/**
 * Lets dashboard routes switch immediately while the next page's server payload loads.
 * Every skeleton must match the page that replaces it, so only routes with a verified
 * page skeleton show one; the rest keep the dashboard frame with an empty body (plus the
 * top progress signal) until the page renders its own matching skeleton.
 */
export default function DashboardLoading() {
  const pathname = usePathname();

  if (pathname === "/dashboard/watchlist")
    return (
      <>
        <RouteLoadingSignal />
        <WatchlistPageSkeleton noTransition />
      </>
    );

  return (
    <DashboardLayout noTransition>
      <RouteLoadingSignal />
      <main className="min-h-0 flex-1" />
    </DashboardLayout>
  );
}
