import { Suspense } from "react";
import Market from "@/components/decision/Market";
export default function Page() {
  return (
    <Suspense>
      <Market />
    </Suspense>
  );
}
