// app/reset-password/update/ResetPasswordUpdateClient.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Card from "@/components/Card";
import Heading2 from "@/components/Heading2";
import Button from "@/components/Button";
import { useFormSubmission } from "@/components/useFormSubmission";
import TextField from "@/components/TextField";
import { FaHandPeace, FaHandPointDown } from "react-icons/fa6";
import { FaHandPaper } from "react-icons/fa";
import {
  SbDiagonalBrushMotionPattern,
  SbEqualizerLoadingPattern,
} from "@/components/SbSequentialFillPreview";
import { useAuthState } from "@/components/AuthStateProvider";

const HAND_ICONS = [FaHandPeace, FaHandPaper, FaHandPointDown];

type LinkStatus = "checking" | "ready" | "expired" | "invalid" | "incomplete";
type RecoveryVerification =
  | { kind: "emailToken"; token: string; email: string }
  | { kind: "tokenHash"; tokenHash: string }
  | null;

function getHashParams() {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.hash.replace(/^#/, ""));
}

export default function ResetPasswordUpdateClient() {
  const router = useRouter();
  const { setIsAuthenticated } = useAuthState();
  const [linkStatus, setLinkStatus] = useState<LinkStatus>("checking");
  const [recoveryVerification, setRecoveryVerification] =
    useState<RecoveryVerification>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const { loading, begin, finish } = useFormSubmission();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((i) => (i + 1) % HAND_ICONS.length);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    async function prepareRecoverySession() {
      const url = new URL(window.location.href);
      const params = url.searchParams;
      const hashParams = getHashParams();
      const error = params.get("error") ?? hashParams.get("error");
      const errorCode =
        params.get("error_code") ?? hashParams.get("error_code");
      if (error) {
        if (!active) return;
        setErrorMessage(
          errorCode === "otp_expired"
            ? "Your password reset link has expired."
            : "This password reset link is invalid."
        );
        setLinkStatus(errorCode === "otp_expired" ? "expired" : "invalid");
        if (errorCode === "otp_expired") {
          redirectTimer = setTimeout(() => router.push("/forgot-password"), 2500);
        }
        return;
      }

      const code = params.get("code");
      if (code) {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;

        if (sessionError || !session?.user) {
          setErrorMessage(
            "This password reset link is invalid or expired. Please request a new link."
          );
          setLinkStatus("invalid");
          return;
        }

        window.history.replaceState(null, "", "/reset-password/update");
        setRecoveryVerification(null);
        setLinkStatus("ready");
        return;
      }

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!active) return;

        if (sessionError) {
          setErrorMessage("This password reset link could not be verified. Please request a new link.");
          setLinkStatus("invalid");
          return;
        }

        window.history.replaceState(null, "", "/reset-password/update");
        setRecoveryVerification(null);
        setLinkStatus("ready");
        return;
      }

      const type = params.get("type");
      const tokenHash = params.get("token_hash");
      if (tokenHash && type === "recovery") {
        setRecoveryVerification({ kind: "tokenHash", tokenHash });
        setLinkStatus("ready");
        return;
      }

      const token = params.get("token");
      const email = params.get("email");
      if (token && email && type === "recovery") {
        setRecoveryVerification({ kind: "emailToken", token, email });
        setLinkStatus("ready");
        return;
      }

      // A normal authenticated session is not proof of password recovery.
      // Only one of the explicit recovery credentials handled above may expose
      // this form; otherwise an already logged-in user could change a password
      // by navigating directly to this page.
      if (!active) return;
      setErrorMessage("This password reset link is missing its recovery token.");
      setLinkStatus("invalid");
    }

    void prepareRecoverySession().catch(() => {
      if (!active) return;
      setErrorMessage("Could not verify this link. Check your connection and request a new one.");
      setLinkStatus("invalid");
    });
    return () => {
      active = false;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [router]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => {
      router.replace("/dashboard");
      router.refresh();
    }, 800);
    return () => clearTimeout(timer);
  }, [router, success]);

  const handleSubmit = async () => {
    if (loading || success || linkStatus !== "ready") return;
    setErrorMessage("");

    if (password.length < 6) {
      setErrorMessage("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirm) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    if (!begin()) return;
    let passwordChanged = false;
    try {
      if (recoveryVerification) {
        const { error } = await supabase.auth.verifyOtp(
          recoveryVerification.kind === "emailToken"
            ? { type: "recovery", token: recoveryVerification.token, email: recoveryVerification.email }
            : { type: "recovery", token_hash: recoveryVerification.tokenHash }
        );
        if (error) {
          setErrorMessage("This password reset link could not be verified. Please request a new link.");
          setLinkStatus("invalid");
          return;
        }
        // A verified token is single-use. Retry a failed update in this session.
        setRecoveryVerification(null);
        window.history.replaceState(null, "", "/reset-password/update");
      }

      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMessage("We couldn't update your password. Choose a different password and try again.");
        return;
      }

      passwordChanged = true;
      const response = await fetch("/api/v1/account/security/password-reset-recovery/complete", {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error("Recovery completion failed");
      setSuccess(true);
      setIsAuthenticated(true);
    } catch {
      if (passwordChanged) {
        setErrorMessage("Your password changed, but the security lock could not be cleared. Contact security@studybuddyng.com.");
        setLinkStatus("incomplete");
      } else {
        setErrorMessage("We couldn't update your password. Check your connection and try again.");
      }
    } finally {
      finish();
    }
  };

  const CurrentIcon = HAND_ICONS[index];

  if (linkStatus === "checking") {
    return (
      <div className="flex items-center justify-center p-7 mt-7 flex-1">
        <Card shadow="md" hover className="flex flex-col w-full items-center p-6">
          <Heading2 as="h1" gutter="sm" className="text-center">
            Checking Reset Link
          </Heading2>
          <div className="mt-6">
            <SbEqualizerLoadingPattern size={28} showMessage={false} />
          </div>
        </Card>
      </div>
    );
  }

  if (linkStatus === "expired") {
    return (
      <div className="flex items-center justify-center p-7 mt-7 flex-1">
        <Card shadow="md" hover className="flex flex-col w-full items-center p-2">
          <Heading2 as="h1" gutter="lg" className="min-w-max text-center">
            Reset Link Expired
          </Heading2>

          <div className="flex flex-row justify-self-center mt-14 mb-10">
            <SbDiagonalBrushMotionPattern size={36} />
          </div>

          <p className="text-gray-600 mb-4 px-4 text-center">
            {errorMessage || "Your password reset link has expired."}
          </p>

          <SbEqualizerLoadingPattern size={28} showMessage={false} />
        </Card>
      </div>
    );
  }

  if (linkStatus === "incomplete") {
    return (
      <div className="mx-auto my-12 max-w-md space-y-4 [overflow-wrap:anywhere]">
        <Heading2 as="h1">Password changed</Heading2>
        <p role="alert">{errorMessage}</p>
        <a href="mailto:security@studybuddyng.com" className="underline">Contact security</a>
      </div>
    );
  }

  if (linkStatus === "invalid") {
    return (
      <div className="flex items-center justify-center p-7 mt-7 flex-1">
        <Card shadow="md" hover className="flex flex-col w-full items-center p-6">
          <div className="flex flex-col">
            <Heading2 as="h1" gutter="sm" className="text-center">
              Invalid Reset Link
            </Heading2>
            <p className="mb-5 max-w-md text-center text-sm text-gray-600">
              {errorMessage || "This password reset link could not be verified."}
            </p>
            <Button className="self-center" variant="primary" onClick={() => router.push("/forgot-password")}>
              Request a new link
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center p-7 mt-7 flex-1">
      <Card shadow="md" hover className="flex flex-col w-full min-w-0 max-w-md">
        <div className="flex flex-row justify-center w-full">
          <Heading2 as="h1" gutter="lg" className="text-center">
            Set New Password
          </Heading2>
          <CurrentIcon
            className="transition-opacity duration-500 ease-in-out animate-[logoFloat_3s_ease-in-out_infinite]"
            size={28}
          />
        </div>

        <form method="post" className="flex flex-col gap-5 pb-6 sm:px-4" onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}>
          <TextField
            label="New Password"
            type="password"
            autoComplete="new-password"
            placeholder="Enter a new password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <TextField
            label="Confirm Password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />

          {errorMessage && (
            <p role="alert" className="text-red-700 text-sm">{errorMessage}</p>
          )}
          {success && (
            <p role="status" className="text-green-700 text-sm">
              Password updated! Redirecting...
            </p>
          )}

          <Button
            variant="primary"
            className="w-full rounded-xl"
            loading={loading}
            disabled={loading || success || !password || !confirm}
            type="submit"
          >
            {success ? "Password updated" : loading ? "Updating password…" : "Update Password"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
