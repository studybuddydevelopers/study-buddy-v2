import assert from "node:assert/strict";
import test from "node:test";
import { verifyStagingAccess } from "./verify-staging-access.mjs";

const origin = "https://staging.example.org";
const path = "/cdn-cgi/access/login/staging.example.org";
const login = "https://example.cloudflareaccess.com" + path;

test("checks the expected Access redirect without following it or sending credentials", async () => {
  await verifyStagingAccess(origin, async (url, options) => {
    assert.equal(url.origin, origin);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers, undefined);
    return Response.redirect(login, 302);
  });
});

test("rejects public content, unavailable services and unexpected login redirects", async () => {
  for (const response of [
    new Response("public"),
    new Response(null, { status: 502 }),
    Response.redirect("https://example.org" + path),
    Response.redirect(login + ".invalid"),
    Response.redirect(login.replace("staging.", "other.")),
  ]) {
    await assert.rejects(verifyStagingAccess(origin, async () => response), /Access/);
  }
});
