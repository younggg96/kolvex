import { redirect } from "next/navigation";

// The CTA trend model is a tab of the markets page; old links keep working.
export default function CtaPage() {
  redirect("/dashboard?tab=cta");
}
