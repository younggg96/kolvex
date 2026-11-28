"use client";

import DashboardLayout from "@/components/layout/DashboardLayout";
import XhsSentimentPage from "@/components/xhs/XhsSentimentPage";
import { useTranslation } from "@/lib/i18n";
import XViewTabs from "./XViewTabs";

/** Daily sentiment of the tracked X accounts, on the shared daily-digest page. */
export default function XSentimentPage() {
  const { locale } = useTranslation();
  const title = locale === "zh" ? "X 博主观点" : "X Opinions";
  return (
    <DashboardLayout title={title}>
      <XhsSentimentPage platform="x" title={title} tabs={<XViewTabs value="sentiment" />} />
    </DashboardLayout>
  );
}
