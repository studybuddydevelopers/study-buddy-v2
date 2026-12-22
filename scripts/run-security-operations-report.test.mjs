import assert from "node:assert/strict";
import test from "node:test";
import {
  attentionReasons,
  costAnomaly,
  fetchOpenAiCosts,
  reportFailureCode,
  sendReportEmail,
  summarizeSecurityEvents,
  evidenceStatus,
  parseReportRecipients,
  previousUtcCalendarMonth,
} from "./run-security-operations-report.mjs";

test("reports the previous complete UTC calendar month", () => {
  assert.deepEqual(previousUtcCalendarMonth(new Date("2026-09-16T12:00:00Z")), {
    periodStart: new Date("2026-08-01T00:00:00.000Z"),
    periodEnd: new Date("2026-09-01T00:00:00.000Z"),
  });
});

test("normalizes and deduplicates company recipients", () => {
  assert.deepEqual(
    parseReportRecipients(
      "Security@studybuddyng.com, privacy@studybuddyng.com, security@studybuddyng.com"
    ),
    ["security@studybuddyng.com", "privacy@studybuddyng.com"]
  );
});

test("rejects malformed recipients", () => {
  assert.throws(
    () => parseReportRecipients("not-an-email"),
    /SECURITY_REPORT_RECIPIENTS_INVALID/
  );
});

test("requires evidence from inside the report month", () => {
  const start = new Date("2026-08-01T00:00:00Z");
  const end = new Date("2026-09-01T00:00:00Z");
  assert.equal(evidenceStatus(null, start, end).status, "MISSING");
  assert.equal(
    evidenceStatus({ verifiedAt: "2026-07-31T23:59:59Z" }, start, end).status,
    "OVERDUE"
  );
  assert.equal(
    evidenceStatus({ verifiedAt: "2026-08-14T12:00:00Z" }, start, end).status,
    "CURRENT"
  );
});

test("flags an absolute threshold or a meaningful two-times cost increase", () => {
  assert.equal(
    costAnomaly({ current: 10, previous: 9, absoluteThreshold: 10 }),
    true
  );
  assert.equal(
    costAnomaly({ current: 4, previous: 1.5, absoluteThreshold: null }),
    true
  );
  assert.equal(
    costAnomaly({ current: 0.5, previous: 0.1, absoluteThreshold: null }),
    false
  );
});

const { periodStart, periodEnd } = previousUtcCalendarMonth(new Date("2027-01-01T08:15:00Z"));

function mockConfig(t) {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    OPENAI_ADMIN_KEY: "synthetic",
    OPENAI_COST_PROJECT_ID: "project",
    RESEND_API_KEY: "synthetic",
    TRANSACTIONAL_EMAIL_FROM: "test@example.test",
  };
}

function days() {
  return Array.from({ length: 61 }, (_, index) => ({
    start_time: Date.UTC(2026, 10, 1 + index) / 1000,
    results: [],
  }));
}

test("the January run follows all pages, sums the right project and compares December with November", async (t) => {
  mockConfig(t);
  const data = days();
  const charge = (value, project_id = "project") => ({ project_id, amount: { currency: "usd", value } });
  data[0].results.push(charge(2));
  data[30].results.push(charge(4), charge(70, "other"));
  data[60].results.push(charge(1));
  const queries = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    queries.push(new URL(url).searchParams);
    return Response.json(queries.length === 1
      ? { data: data.slice(0, 30), has_more: true, next_page: "second" }
      : { data: data.slice(30), has_more: false });
  });
  const result = await fetchOpenAiCosts(periodStart, periodEnd);
  assert.deepEqual([result.current, result.previous, result.unusual], [5, 2, true]);
  assert.equal(queries.length, 2);
  assert.equal(queries[1].get("page"), "second");
  assert.equal(queries[1].get("group_by"), "project_id");
});

test("partial, repeated or invalid cost data cannot produce a false zero", async (t) => {
  mockConfig(t);
  const data = days();
  const responses = [
    {},
    { data: data.slice(1), has_more: false },
    { data: data.slice(1).concat(data[1]), has_more: false },
    { data, has_more: true },
    { data: [{ ...data[0], results: [{ project_id: "project", amount: {} }] }, ...data.slice(1)], has_more: false },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  while (responses.length) {
    const result = await fetchOpenAiCosts(periodStart, periodEnd);
    assert.equal(result.status, "ERROR");
    assert.equal(result.current, null);
  }
});

test("file scanning events require attention and the provider receipt stays out of the email", async (t) => {
  mockConfig(t);
  const security = summarizeSecurityEvents([
    "malware_detected", "malware_scanner_unavailable",
    "pdf_content_disarm_failed", "pdf_content_disarm_unavailable",
  ].map((event) => ({ event, level: "warn", _count: { _all: 1 } })));
  const summary = {
    security,
    ai: { providerCost: { status: "NOT_CONFIGURED" } },
    deletions: {},
    evidence: { backupRestore: { status: "MISSING" }, providerAccess: { status: "MISSING" } },
  };
  summary.attentionReasons = attentionReasons(summary);
  assert.ok(summary.attentionReasons.includes("scanner unavailable"));
  assert.equal(security.documentFailures, 2);
  const id = "ca463bc1-9e6d-4c05-a35b-1915bf606c4e";
  const responses = [Response.json({}), Response.json({ id })];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const message = JSON.parse(options.body);
    assert.equal(options.headers["Idempotency-Key"], "security-operations-report-2026-12");
    assert.ok(message.subject.includes("2026-12"));
    assert.match(message.text, /scanner failures \(1\), PDF processing failures \(2\)/);
    assert.ok(!options.body.includes(id));
    return responses.shift();
  });
  const request = { recipients: ["test@example.test"], periodStart, periodEnd, summary };
  await assert.rejects(sendReportEmail(request), /REPORT_EMAIL_RECEIPT_INVALID/);
  assert.deepEqual(await sendReportEmail(request), { status: "ACCEPTED", providerId: id });
});

test("private driver errors stay out of failure records and logs", () => {
  assert.equal(reportFailureCode(new Error("sensitive database error")), "REPORT_FAILED");
  assert.equal(reportFailureCode(new Error("REPORT_EMAIL_HTTP_429")), "REPORT_EMAIL_HTTP_429");
});
