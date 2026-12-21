"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignupBenefits } from "@/components/auth/SignupBenefits";
import { useCopy } from "@/components/decision/shared";
import { useAuth } from "@/hooks/useAuth";

export const SIGNUP_HREF = "/auth?mode=signup";

/**
 * Invites anonymous readers to create a free account and lists what it unlocks.
 * The session is only known in the browser, so cached public HTML never contains it
 * and signed-in readers never see it.
 */
export function SignupPrompt() {
  const c = useCopy();
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading || isAuthenticated) return null;

  return (
    <section
      aria-labelledby="signup-prompt-title"
      className="mx-auto w-full max-w-[70rem] px-[16px] pb-10 md:px-8"
    >
      <div className="rounded-3xl border border-foreground/10 bg-card p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="signup-prompt-title"
            className="text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl"
          >
            {c("A free account opens the full workspace", "免费注册，打开完整工作台")}
          </h2>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button asChild>
              <Link href={SIGNUP_HREF}>
                {c("Sign up free", "免费注册")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/auth">{c("Sign in", "登录")}</Link>
            </Button>
          </div>
        </div>
        <SignupBenefits className="mt-7" />
      </div>
    </section>
  );
}
