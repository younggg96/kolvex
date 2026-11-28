import type { Metadata } from "next";
import { Suspense } from "react";
import XSentimentPage from "@/components/x/XSentimentPage";

export const metadata: Metadata = {
  title: "X 每日情绪 | Kolvex",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <XSentimentPage />
    </Suspense>
  );
}
