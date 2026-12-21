"use client";

import { useTransition, useState, useEffect, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Heading2 from "@/components/Heading2";
import TextField from "@/components/TextField";
import Button from "@/components/Button";
import { useFormSubmission } from "@/components/useFormSubmission";
import FormErrorMessage from "@/components/FormErrorMessage";
import LogoName from "@/components/LogoName";
import { SbSplashMotionPattern } from "@/components/SbSequentialFillPreview";
import CaptchaChallenge, {
  captchaEnabled,
  type CaptchaChallengeHandle,
} from "@/components/CaptchaChallenge";
import { FaHandPeace, FaHandPointDown } from "react-icons/fa6";
import { FaHandPaper } from "react-icons/fa";
import { readResponseError } from "@/lib/client-response-error";
import { useAuthState } from "@/components/AuthStateProvider";

const HAND_ICONS = [FaHandPeace, FaHandPaper, FaHandPointDown];

export default function LoginClient() {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const { setIsAuthenticated } = useAuthState();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const { loading, begin, finish } = useFormSubmission();
  const [formError, setFormError] = useState("");
  const [touchedIdentifier, setTouchedIdentifier] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaChallengeHandle | null>(null);

  const isEmail = (value: string) => /\S+@\S+\.\S+/.test(value);
  const isPhone = (value: string) => /^[0-9+\-\s().]{6,}$/.test(value);

  const getIdentifierError = (value: string) => {
    if (!value) return "Please enter email or phone number";
    if (!isEmail(value) && !isPhone(value)) {
      return "Enter a valid email or phone number";
    }
    return "";
  };
  const getPasswordError = (value: string) =>
    value ? "" : "Password is required";
  const identifierError = touchedIdentifier ? getIdentifierError(identifier) : "";
  const passwordError = touchedPassword ? getPasswordError(password) : "";

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || navigating) return;

    setTouchedIdentifier(true);
    setTouchedPassword(true);
    setFormError("");
    if (getIdentifierError(identifier) || getPasswordError(password)) return;
    if (captchaEnabled && !captchaToken) {
      setFormError("Please complete the CAPTCHA challenge.");
      return;
    }

    if (!begin()) return;
    try {
      const response = await fetch("/api/v1/login", {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, captchaToken }),
      });

      if (!response.ok) {
        setFormError(
          await readResponseError(
            response,
            "We couldn't log you in. Please try again."
          )
        );
        return;
      }

      const responseNextPath = response.headers.get("X-Study-Buddy-Next");
      const nextPath =
        responseNextPath?.startsWith("/") && !responseNextPath.startsWith("//")
          ? responseNextPath
          : "/dashboard";

      startNavigation(() => {
        setIsAuthenticated(true);
        router.replace(nextPath);
        router.refresh();
      });
    } catch {
      setFormError(
        "We couldn't log you in. Check your connection and try again."
      );
    } finally {
      finish();
      captchaRef.current?.reset();
    }
  };

  const [index, setIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((i) => (i + 1) % HAND_ICONS.length);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const CurrentIcon = HAND_ICONS[index];

  const isLoginDisabled =
    loading ||
    !identifier ||
    !password ||
    !!identifierError ||
    !!passwordError ||
    (captchaEnabled && !captchaToken);

  return (
    <div className="min-h-svh flex flex-col items-center justify-start sm:justify-center px-4 py-8 sm:py-12 bg-background">

      {/* Brand header */}
      <div className="mb-6 flex flex-col items-center gap-2">
        <div className="flex items-center gap-2">
          <SbSplashMotionPattern size={28} />
          <LogoName size="lg" />
        </div>
        <p className="text-sm text-gray-500 text-center">
          Nigeria&apos;s WAEC prep companion
        </p>
      </div>

      {/* Card */}
      <div className="w-full max-w-md bg-accent-500 border border-gray-200 rounded-2xl shadow-md px-6 py-8 sm:px-10 sm:py-10">

        <div className="flex flex-row items-center justify-center gap-2 mb-6">
          <Heading2 as="h1" gutter="none" className="text-center">
            Welcome back
          </Heading2>
          <CurrentIcon
            className="transition-opacity duration-500 ease-in-out animate-[logoFloat_3s_ease-in-out_infinite] shrink-0"
            size={26}
          />
        </div>

        <form className="flex flex-col gap-4" method="post" onSubmit={handleLogin}>
          <TextField
            label="Email or Phone Number"
            name="identifier"
            autoComplete="username"
            placeholder="Enter your email or phone number"
            value={identifier}
            onBlur={() => setTouchedIdentifier(true)}
            onChange={(e) => {
              setIdentifier(e.target.value);
              setFormError("");
            }}
            error={touchedIdentifier ? identifierError : ""}
            required
          />

          <TextField
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onBlur={() => setTouchedPassword(true)}
            onChange={(e) => {
              setPassword(e.target.value);
              setFormError("");
            }}
            error={touchedPassword ? passwordError : ""}
            required
          />

          <a
            href="/forgot-password"
            className="text-sm text-primary-600 hover:underline font-medium w-fit -mt-1"
          >
            Forgot Password?
          </a>

          <CaptchaChallenge
            ref={captchaRef}
            onTokenChange={(token) => {
              setCaptchaToken(token);
              if (token) setFormError("");
            }}
          />

          <FormErrorMessage id="login-form-error" message={formError} />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full rounded-xl mt-1"
            loading={loading || navigating}
            disabled={isLoginDisabled}
          >
            {loading || navigating ? "Logging in…" : "Log In"}
          </Button>

          <p className="text-center text-sm text-gray-600">
            New here?{" "}
            <a
              href="/sign-up"
              className="font-semibold text-primary-600 hover:underline"
            >
              Create an account
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}
