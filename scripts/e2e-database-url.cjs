function isLoopbackHostname(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized === "::1" ||
    normalized === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(normalized)
  );
}

function validateE2eDatabaseUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("E2E_DATABASE_URL is required.");
  }

  const url = new URL(value);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("E2E_DATABASE_URL must use PostgreSQL.");
  }
  if (!isLoopbackHostname(url.hostname)) {
    throw new Error("E2E_DATABASE_URL must use a loopback host.");
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!/^[a-z][a-z0-9_]*_e2e$/i.test(databaseName)) {
    throw new Error("The disposable database name must end in _e2e.");
  }

  return { url, databaseName };
}

module.exports = { validateE2eDatabaseUrl };
