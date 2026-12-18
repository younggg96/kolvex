"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { recordGrowth } from "@/lib/growth";
export function GrowthTracker() {
  const path = usePathname();
  const previous = useRef("");
  useEffect(() => {
    if (previous.current !== path) {
      previous.current = path;
      recordGrowth("view");
    }
  }, [path]);
  return null;
}
