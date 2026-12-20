// app/forgot-password/ForgotPasswordClient.tsx

"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Heading2 from "@/components/Heading2";
import TextField from "@/components/TextField";
import Button from "@/components/Button";
import { useFormSubmission } from "@/components/useFormSubmission";
import CaptchaChallenge, {
  captchaEnabled,
  type CaptchaChallengeHandle,
} from "@/components/CaptchaChallenge";
import { FaHandPeace, FaHandPointDown } from "react-icons/fa6";
import { FaHandPaper } from "react-icons/fa";
import Card from "@/components/Card";
import FormErrorMessage from "@/components/FormErrorMessage";
import { readResponseError } from "@/lib/client-response-error";

const HAND_ICONS = [FaHandPeace, FaHandPaper, FaHandPointDown];

export default function ResetPasswordClient() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const { loading, begin, finish } = useFormSubmission();

  const [errorMessage, setErrorMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaChallengeHandle | null>(null);

  const handleSubmit = async () => {
    if (success || loading || !identifier.trim()) return;
    if (captchaEnabled && !captchaToken) {
      setErrorMessage("Please complete the CAPTCHA challenge.");
      return;
    }

    if (!begin()) return;
    setErrorMessage("");

    try {
      const res = await fetch("/api/v1/reset-password", {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: identifier, captchaToken }),
      });

      if (!res.ok) {
        if (res.status === 429) {
          const retryAfterSeconds = Number.parseInt(
            res.headers.get("Retry-After") ?? "",
            10
          );
          const retryAfterMinutes = Number.isFinite(retryAfterSeconds)
            ? Math.max(1, Math.ceil(retryAfterSeconds / 60))
            : null;
          setErrorMessage(
            retryAfterMinutes
              ? `Too many password reset requests. Try again in about ${retryAfterMinutes} ${retryAfterMinutes === 1 ? "minute" : "minutes"}.`
              : "Too many password reset requests. Please try again later."
          );
          return;
        }

        setErrorMessage(
          await readResponseError(
            res,
            "We couldn't request a password reset. Please try again."
          )
        );
        return;
      }

      setSuccess(true);
    } catch {
      setErrorMessage(
        "We couldn't request a password reset. Check your connection and try again."
      );
    } finally {
      finish();
      captchaRef.current?.reset();
    }
  };

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => router.push("/check-email"), 800);
    return () => clearTimeout(timer);
  }, [router, success]);

  // ICON rotation animation
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((i) => (i + 1) % HAND_ICONS.length);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const CurrentIcon = HAND_ICONS[index];

  return (
    <div className="flex items-center justify-center p-7 mt-7 flex-1">
      <Card shadow="md" hover className="flex flex-col">
        <div className="flex flex-row justify-center">
          <Heading2 as="h1" gutter="lg" className="text-center">
            New Password Request
          </Heading2>

          <CurrentIcon
            className="transition-opacity duration-500 ease-in-out animate-[logoFloat_3s_ease-in-out_infinite]"
            size={28}
          />
        </div>

        <form method="post" className="flex min-w-0 flex-col" onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}>
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="Enter your email"
            value={identifier}
            onChange={(e) => {
              setIdentifier(e.target.value);
              setErrorMessage("");
            }}
            required
            className="text-left mb-5"
          />

          <FormErrorMessage
            id="password-reset-request-error"
            message={errorMessage}
          />

          {success && (
            <p role="status" className="text-green-700 text-sm mb-4">
              Password reset requested.
            </p>
          )}

          <CaptchaChallenge
            ref={captchaRef}
            onTokenChange={setCaptchaToken}
          />

          <a
            href="/login"
            className="underline text-left mb-6 text-gray-600 visited:text-primary-500 hover:text-info w-fit"
          >
            Remember Your Password? Login
          </a>

          <Button
            variant="primary"
            size="lg"
            className="w-full rounded-xl"
            loading={loading}
            disabled={loading || success || !identifier.trim() || (captchaEnabled && !captchaToken)}
            type="submit"
          >
            {success ? "Request sent" : loading ? "Sending request…" : "Submit"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
