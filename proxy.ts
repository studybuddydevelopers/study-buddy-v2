import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getServerSupabaseConfig } from "@/lib/supabase/config";
import { fetchWithTimeout } from "@/lib/security/timeouts";
import { validateCookieMutationOrigin } from "@/lib/security/csrf";
import { logSecurityEvent } from "@/lib/security/audit-log";
import { accountStatusDestination } from "@/lib/account-status";
import { authRedirectUrl, isolatedE2eSupabaseOrigin } from "@/lib/supabase/auth-redirect";
import { clearSupabaseAuthCookies } from "@/lib/supabase/sign-out-response";

const protectedPaths = [
  "/dashboard",
  "/materials",
  "/exams",
  "/progress",
  "/chat",
  "/profile",
  "/settings",
  "/notifications",
  "/marking-reviews",
  "/account",
  "/account-deactivated",
  "/account-deletion-pending",
];

const guestOnlyPaths = [
  "/login",
  "/sign-up",
  "/forgot-password",
  "/check-email",
  "/auth/password-reset",
  "/reset-password",
];

const productionDisabledPaths = [
  "/api/v1/whatsapp/webhook",
];

const HEALTH_CHECK_PATH = "/api/health";
const MAX_API_BODY_BYTES = 30 * 1024 * 1024;

export async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const contentSecurityPolicy = buildContentSecurityPolicy(nonce);

  if (
    process.env.NODE_ENV === "production" &&
    productionDisabledPaths.some((path) => pathMatches(pathname, path))
  ) {
    return withContentSecurityPolicy(
      new NextResponse("Not Found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      }),
      contentSecurityPolicy
    );
  }

  const csrfValidation = validateCookieMutationOrigin(req);
  if (!csrfValidation.ok) {
    logSecurityEvent("csrf_validation_failed", "warn", {
      reason: csrfValidation.reason,
      method: req.method,
      path: pathname,
    });
    return withContentSecurityPolicy(
      NextResponse.json(
        {
          error: "CSRF_VALIDATION_FAILED",
          message: "The request origin could not be verified.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
      contentSecurityPolicy
    );
  }

  if (pathname.startsWith("/api/") && requestBodyIsTooLarge(req)) {
    return withContentSecurityPolicy(
      NextResponse.json(
        {
          error: "REQUEST_TOO_LARGE",
          message: "Request body must be 30 MB or smaller.",
        },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      ),
      contentSecurityPolicy
    );
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const res = withContentSecurityPolicy(
    NextResponse.next({ request: { headers: requestHeaders } }),
    contentSecurityPolicy
  );

  // Rewriting contact links at the edge changes the server HTML before
  // React hydrates. Keep the existing private page policy on document loads.
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    !pathname.startsWith("/api/") &&
    !pathname.includes(".") &&
    req.headers.get("accept")?.includes("text/html")
  ) {
    res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate, no-transform");
  }

  // Railway only needs process liveness here. Avoid making deployment health
  // depend on an external Supabase Auth request.
  if (pathname === HEALTH_CHECK_PATH) return res;

  const supabaseConfig = getServerSupabaseConfig();

  const supabase = createServerClient(
    supabaseConfig.url,
    supabaseConfig.key,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return req.cookies.getAll().map(({ name, value }) => ({
            name,
            value,
          }));
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            res.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const accountStatus =
    typeof user?.user_metadata?.accountStatus === "string"
      ? user.user_metadata.accountStatus
      : null;

  if (accountStatus === "GUARDIAN_AUTHORIZATION_WITHDRAWN") {
    const protectedPage = protectedPaths.some((path) => pathMatches(pathname, path));
    const response = protectedPage
      ? NextResponse.redirect(authRedirectUrl("/guardian-authorization-withdrawn", req.url))
      : res;
    clearSupabaseAuthCookies(response, [...req.cookies.getAll(), ...res.cookies.getAll()]);
    return withContentSecurityPolicy(response, contentSecurityPolicy);
  }

  if (protectedPaths.some((path) => pathMatches(pathname, path)) && !user) {
    return withContentSecurityPolicy(
      NextResponse.redirect(authRedirectUrl("/unauthorized", req.url)),
      contentSecurityPolicy
    );
  }

  if (user && protectedPaths.some((path) => pathMatches(pathname, path))) {
    const restrictedDestination = accountStatusDestination(accountStatus);
    if (restrictedDestination && restrictedDestination !== pathname) {
      return withContentSecurityPolicy(
        NextResponse.redirect(authRedirectUrl(restrictedDestination, req.url)),
        contentSecurityPolicy
      );
    }
  }

  if (guestOnlyPaths.some((path) => pathMatches(pathname, path)) && user) {
    const destination =
      accountStatusDestination(accountStatus) ?? "/already-logged-in";
    return withContentSecurityPolicy(
      NextResponse.redirect(authRedirectUrl(destination, req.url)),
      contentSecurityPolicy
    );
  }

  return res;
}

function pathMatches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function buildContentSecurityPolicy(nonce: string) {
  const isDevelopment = process.env.NODE_ENV === "development";
  const styleSource = isDevelopment
    ? "style-src 'self' 'unsafe-inline' https://*.hcaptcha.com"
    : `style-src 'self' 'nonce-${nonce}' https://*.hcaptcha.com`;
  const imageSources = [
    "'self'",
    "data:",
    "blob:",
    ...configuredSupabaseOrigins(isDevelopment),
  ];
  const testAuthOrigin = isolatedE2eSupabaseOrigin();

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://*.hcaptcha.com`,
    "script-src-attr 'none'",
    styleSource,
    // React still renders a small number of dynamic style attributes. Keep the
    // exception scoped to attributes instead of allowing arbitrary <style>
    // blocks. Remove this after those attributes have moved to CSS classes.
    "style-src-attr 'unsafe-inline'",
    `img-src ${imageSources.join(" ")}`,
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://*.hcaptcha.com${testAuthOrigin ? ` ${testAuthOrigin}` : ""}`,
    "frame-src https://challenges.cloudflare.com https://*.hcaptcha.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(!isDevelopment ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function configuredSupabaseOrigins(isDevelopment: boolean) {
  const configuredUrls = [
    process.env.SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ];
  const origins = new Set<string>();

  for (const configuredUrl of configuredUrls) {
    if (!configuredUrl?.trim()) continue;

    try {
      const url = new URL(configuredUrl.trim());
      const isHostedSupabase =
        url.protocol === "https:" && url.hostname.endsWith(".supabase.co");
      const isLocalDevelopment =
        isDevelopment &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
        ["http:", "https:"].includes(url.protocol);

      if (!url.username && !url.password && (isHostedSupabase || isLocalDevelopment)) {
        origins.add(url.origin);
      }
    } catch {
      // Ignore malformed values here. The stricter Supabase configuration
      // validation reports them when an authenticated route is requested.
    }
  }

  return [...origins];
}

function withContentSecurityPolicy(
  response: NextResponse,
  contentSecurityPolicy: string
) {
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return response;
}

function requestBodyIsTooLarge(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return false;

  const rawLength = req.headers.get("content-length");
  if (!rawLength) return false;

  const length = Number.parseInt(rawLength, 10);
  return Number.isFinite(length) && length > MAX_API_BODY_BYTES;
}

export const config = {
  matcher: [
    "/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|icons(?:/|$)|logo-icon\\.svg$).*)",
  ],
};
