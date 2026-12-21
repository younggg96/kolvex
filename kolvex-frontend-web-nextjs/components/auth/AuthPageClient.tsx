"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import AuthForm from "@/components/auth/AuthForm";
import AuthLayout, { AuthLayoutSkeleton } from "@/components/auth/AuthLayout";
import { SignupBenefits } from "@/components/auth/SignupBenefits";
import { createClient } from "@/lib/supabase/client";
import { getAuthRedirect } from "@/lib/supabase/redirect";
import { useTranslation } from "@/lib/i18n";

type AuthMode = "login" | "signup";

export default function AuthPageClient() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Sign-up prompts link to `?mode=signup`; everything else opens on sign-in.
  const [mode, setMode] = useState<AuthMode>(
    searchParams.get("mode") === "signup" ? "signup" : "login",
  );
  const [isProcessingOAuth, setIsProcessingOAuth] = useState(false);
  const hasProcessedHash = useRef(false);

  // A cached login page can mount after a session has already been established.
  useEffect(() => {
    if (window.location.hash || searchParams.get("error") || searchParams.get("error_code")) return;
    const supabase = createClient();
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" && session) {
        // Run outside the auth callback's session lock.
        redirectTimer = setTimeout(async () => {
          // The cookie session is unverified; middleware validates with getUser().
          // Redirecting on a stale session would bounce /auth <-> /dashboard forever.
          const { data, error } = await supabase.auth.getUser();
          if (cancelled) return;
          if (error || !data.user) {
            await supabase.auth.signOut({ scope: "local" });
            return;
          }
          window.location.replace(getAuthRedirect(searchParams.get("redirectTo")));
        }, 0);
      }
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
      if (redirectTimer !== undefined) clearTimeout(redirectTimer);
    };
  }, [searchParams]);

  // Handle OAuth hash callback - runs only once on mount
  useEffect(() => {
    // Prevent double processing (React Strict Mode)
    if (hasProcessedHash.current) return;

    const hash = window.location.hash;
    if (!hash || hash.length <= 1) return;

    const hashParams = new URLSearchParams(hash.substring(1));
    const accessToken = hashParams.get("access_token");
    const refreshToken = hashParams.get("refresh_token");
    const type = hashParams.get("type");
    const hashError = hashParams.get("error");

    // Handle password recovery redirect
    if (type === "recovery" && accessToken) {
      hasProcessedHash.current = true;
      router.replace(`/auth/reset-password${hash}`);
      return;
    }

    // Handle OAuth success - access_token present without error
    if (accessToken && refreshToken && !hashError) {
      hasProcessedHash.current = true;
      setIsProcessingOAuth(true);

      const handleOAuthCallback = async () => {
        try {
          const supabase = createClient();

          // Set the session using the tokens from the URL hash
          const { data, error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (sessionError) {
            console.error("OAuth session error:", sessionError);
            toast.error(t("auth.signInFailed"));
            setIsProcessingOAuth(false);
            window.history.replaceState(null, "", window.location.pathname);
            return;
          }

          if (data.session) {
            toast.success(t("auth.signInSuccess"));

            // Get the stored redirect URL from cookie or default to dashboard
            const redirectTo = document.cookie
              .split("; ")
              .find((row) => row.startsWith("auth_redirect_to="))
              ?.split("=")[1];

            // Use window.location for a full page navigation
            window.location.replace(
              getAuthRedirect(
                searchParams.get("redirectTo") ||
                  (redirectTo ? decodeURIComponent(redirectTo) : null),
              ),
            );
          } else {
            toast.error(t("auth.signInFailed"));
            setIsProcessingOAuth(false);
            window.history.replaceState(null, "", window.location.pathname);
          }
        } catch (err) {
          console.error("OAuth callback error:", err);
          toast.error(t("auth.signInError"));
          setIsProcessingOAuth(false);
          window.history.replaceState(null, "", window.location.pathname);
        }
      };

      handleOAuthCallback();
      return;
    }

    // Handle hash errors
    if (hashError) {
      hasProcessedHash.current = true;
      const hashErrorDescription = hashParams.get("error_description");
      if (hashErrorDescription) {
        toast.error(decodeURIComponent(hashErrorDescription));
      } else {
        toast.error(t("auth.authError"));
      }
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [router, searchParams, t]);

  // Handle URL query param errors
  useEffect(() => {
    const error = searchParams.get("error");
    const errorCode = searchParams.get("error_code");
    const errorDescription = searchParams.get("error_description");

    if (error || errorCode) {
      if (errorCode === "otp_expired" || error === "access_denied") {
        toast.error(t("auth.emailVerifyExpired"));
      } else if (error === "verification_failed") {
        toast.error(t("auth.emailVerifyFailed"));
      } else if (error === "profile_creation_failed") {
        toast.error(t("auth.profileCreationFailed"));
      } else if (errorDescription) {
        toast.error(decodeURIComponent(errorDescription));
      } else {
        toast.error(t("auth.authError"));
      }

      router.replace("/auth");
    }
  }, [searchParams, router, t]);

  // Show loading state while processing OAuth
  if (isProcessingOAuth) {
    return <AuthLayoutSkeleton label={t("auth.completingSignIn")} />;
  }

  const title = mode === "login" ? t("auth.welcomeBack") : t("auth.createAccount");

  return (
    <AuthLayout title={title}>
      <AuthForm mode={mode} onModeChange={setMode} />
      {mode === "signup" && (
        <section aria-labelledby="signup-includes" className="mt-7 border-t border-border pt-6">
          <h2 id="signup-includes" className="mb-4 text-sm font-medium text-muted-foreground">
            {t("auth.signupIncludes")}
          </h2>
          <SignupBenefits compact />
        </section>
      )}
    </AuthLayout>
  );
}
