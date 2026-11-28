"use client";

import { useRouter } from "next/navigation";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useTranslation } from "@/lib/i18n";

export const X_POSTS_HREF = "/dashboard/x-opinions";
export const X_SENTIMENT_HREF = "/dashboard/x-opinions/sentiment";

/** Switches the X page between the post feed and the daily sentiment digest. */
export default function XViewTabs({ value }: { value: "posts" | "sentiment" }) {
  const router = useRouter();
  const { locale } = useTranslation();
  const c = (en: string, zh: string) => (locale === "zh" ? zh : en);
  return (
    <SegmentedControl
      label={c("X view", "X 内容")}
      semantics="nav"
      size="sm"
      className="w-fit"
      itemClassName="md:min-h-9 md:px-4 md:text-sm"
      value={value}
      onChange={(next) => {
        if (next !== value) router.push(next === "sentiment" ? X_SENTIMENT_HREF : X_POSTS_HREF);
      }}
      options={[
        { value: "posts", label: c("Posts", "推文") },
        { value: "sentiment", label: c("Daily sentiment", "每日情绪") },
      ]}
    />
  );
}
