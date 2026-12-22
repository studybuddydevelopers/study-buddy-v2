import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { describe, expect, it } from "vitest";
import { getCaptchaConfig } from "./config";

describe("CAPTCHA public configuration", () => {
  it("keeps legacy key-present behaviour when no explicit enable flag is set", () => {
    expect(
      getCaptchaConfig({
        NEXT_PUBLIC_CAPTCHA_PROVIDER: "turnstile",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key",
      })
    ).toMatchObject({
      enabled: true,
      provider: "turnstile",
      siteKey: "site-key",
      label: "Cloudflare Turnstile",
    });
  });

  it("does not render a widget when CAPTCHA is explicitly disabled", () => {
    expect(
      getCaptchaConfig({
        NEXT_PUBLIC_CAPTCHA_ENABLED: "false",
        NEXT_PUBLIC_CAPTCHA_PROVIDER: "turnstile",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key",
      }).enabled
    ).toBe(false);
  });

  it("requires a site key even when CAPTCHA is explicitly enabled", () => {
    expect(
      getCaptchaConfig({
        NEXT_PUBLIC_CAPTCHA_ENABLED: "true",
        NEXT_PUBLIC_CAPTCHA_PROVIDER: "hcaptcha",
      }).enabled
    ).toBe(false);
  });

  it("uses provider-specific keys before the shared fallback key", () => {
    expect(
      getCaptchaConfig({
        NEXT_PUBLIC_CAPTCHA_ENABLED: "true",
        NEXT_PUBLIC_CAPTCHA_PROVIDER: "hcaptcha",
        NEXT_PUBLIC_CAPTCHA_SITE_KEY: "fallback-key",
        NEXT_PUBLIC_HCAPTCHA_SITE_KEY: "hcaptcha-key",
      }).siteKey
    ).toBe("hcaptcha-key");
  });
});

// Simulate the public property replacements in a browser bundle. Next.js
// does not expose an enumerable process.env object to client components.
it("keeps the configured CAPTCHA in a browser with no runtime environment", () => {
  const bundle = buildSync({
    entryPoints: [fileURLToPath(new URL("./config.ts", import.meta.url))],
    platform: "browser",
    bundle: true,
    format: "iife",
    globalName: "captcha",
    write: false,
    define: {
      "process.env.NEXT_PUBLIC_CAPTCHA_PROVIDER": '"turnstile"',
      "process.env.NEXT_PUBLIC_CAPTCHA_ENABLED": '"true"',
      "process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY": '"fixture-public-key"',
    },
  });
  const config = runInNewContext(
    bundle.outputFiles[0].text + "\ncaptcha.getCaptchaConfig()",
    { process: { env: {} } }
  );
  expect(config).toMatchObject({
    enabled: true,
    provider: "turnstile",
    siteKey: "fixture-public-key",
  });
});
