import { pathToFileURL } from "node:url";

export async function verifyStagingAccess(origin, request = fetch) {
  const target = new URL(origin);
  if (target.protocol !== "https:" || target.username || target.password ||
      target.pathname !== "/" || target.search || target.hash) {
    throw new Error("Use a bare HTTPS staging origin");
  }
  const response = await request(target, {
    redirect: "manual",
    signal: AbortSignal.timeout(12_000),
  });
  await response.body?.cancel();
  const location = response.headers.get("location");
  if (![302, 303, 307].includes(response.status) || !location) {
    throw new Error("Expected an unauthenticated Access redirect");
  }
  const login = new URL(location);
  if (login.protocol !== "https:" || !login.hostname.endsWith(".cloudflareaccess.com") ||
      login.username || login.password ||
      login.pathname.replace(/\/$/, "") !== "/cdn-cgi/access/login/" + target.hostname) {
    throw new Error("Unexpected Access login destination");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await verifyStagingAccess(process.env.STAGING_URL);
  console.log("Staging redirected an anonymous request to Cloudflare Access.");
}
