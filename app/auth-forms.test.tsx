import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AuthStateProvider from "@/components/AuthStateProvider";
import Login from "./login/LoginClient";
import SignUp from "./sign-up/SignUpClient";
import RequestReset from "./forgot-password/ForgotPasswordClient";
import UpdatePassword from "./reset-password/update/ResetPasswordUpdateClient";
import CheckEmail from "./check-email/CheckEmailClient";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { auth: {} } }));
vi.mock("@/components/CaptchaChallenge", () => ({ default: () => null, captchaEnabled: false }));

describe("account forms before hydration", () => {
  it.each([
    ["login", Login, "Log In"],
    ["signup", SignUp, "Create Account"],
    ["reset request", RequestReset, "Submit"],
  ] as const)("renders a single disabled POST submission and no initial errors for %s", (_, Screen, action) => {
    const html = renderToStaticMarkup(<AuthStateProvider initialIsAuthenticated={false}><Screen /></AuthStateProvider>);
    const form = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g);
    expect(form).toHaveLength(1);
    expect(form![0]).toContain('method="post"');
    const submits = form![0].match(/<button\b[^>]*type="submit"[^>]*>/g);
    expect(submits).toHaveLength(1);
    expect(submits![0]).toContain("disabled");
    expect(submits![0]).toContain(`aria-label="${action}"`);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("keeps password inputs hidden until recovery credentials have been checked", () => {
    const html = renderToStaticMarkup(<AuthStateProvider initialIsAuthenticated={false}><UpdatePassword /></AuthStateProvider>);
    expect(html).toContain("Checking Reset Link");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });

  it("provides a neutral reset confirmation with a path back to login", () => {
    const html = renderToStaticMarkup(<CheckEmail />);
    expect(html).toContain("If there’s an account for that email");
    expect(html).toContain('href="/login"');
    expect(html).toContain("Resend Email");
  });
});
