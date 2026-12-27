"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Button from "@/components/Button";
import FormErrorMessage from "@/components/FormErrorMessage";
import { readResponseError } from "@/lib/client-response-error";
import { PRIVACY_EMAIL } from "@/lib/legal-entity";

type Decision = "REAUTHORISE" | "DELETE";
type Details = { action: Decision; learnerName: string | null };
type Result = { scheduledFor?: string; studentNotified: boolean; guardianNotified: boolean };
const endpoint = "/api/v1/guardian-authorizations/follow-up";

export default function GuardianWithdrawalDecision() {
  const token = useRef("");
  const [details, setDetails] = useState<Details | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    token.current ||= new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(null, "", "/guardian-withdrawal-decision");
    if (!token.current) {
      setDetails(null);
      return;
    }
    const controller = new AbortController();
    fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step: "review", token: token.current }), signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) return setDetails(null);
      setDetails(await response.json());
    }).catch(() => {
      if (!controller.signal.aborted) setDetails(null);
    });
    return () => controller.abort();
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details || !token.current || busy) return;
    const data = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "confirm", token: token.current, action: details.action,
          confirmsAuthority: data.has("authority"), confirmsDecision: data.has("decision"),
        }),
      });
      if (!response.ok) {
        setError(await readResponseError(response, "We could not confirm your decision."));
        return;
      }
      setResult(await response.json());
      token.current = "";
    } catch {
      setError("We could not confirm whether your decision was recorded. Contact Study Buddy Privacy for help.");
    } finally {
      setBusy(false);
    }
  }

  const deletion = details?.action === "DELETE";
  return (
    <section className="mx-auto my-10 w-full max-w-xl space-y-4 rounded-xl border border-gray-200 bg-white p-6">
      <h1 className="text-2xl font-bold text-gray-900">Guardian decision</h1>
      {details === undefined && <p role="status">Checking your secure link…</p>}
      {details === null && <p>This link is invalid, expired, or already used.</p>}
      {result ? (
        <div role="status" className="space-y-2">
          <p>Your decision was recorded.</p>
          <p>{result.scheduledFor
            ? `The account stays restricted. Contact Study Buddy Privacy before ${new Date(result.scheduledFor).toUTCString()} if you change your mind.`
            : "Guardian approval for ordinary study was recorded. The learner can sign in. AI remains paused for under-18s."}</p>
          {(!result.studentNotified || !result.guardianNotified) && <p>One or more confirmation emails could not be sent.</p>}
        </div>
      ) : details && (
        <form onSubmit={confirm} className="space-y-4">
          {details.learnerName && <p>This request is for <strong>{details.learnerName}</strong>.</p>}
          <p>{deletion
            ? "Confirm permanent deletion of the learner account and its saved work. Access stays restricted. You have 15 days to contact Privacy to cancel."
            : "Approve ordinary study again and keep the learner’s saved work. AI access remains paused for under-18s."}</p>
          <label className="flex items-start gap-2">
            <input name="authority" type="checkbox" required className="mt-1" />
            <span>I am the parent or legal guardian and have authority to make this decision.</span>
          </label>
          <label className="flex items-start gap-2">
            <input name="decision" type="checkbox" required className="mt-1" />
            <span>{deletion ? "I confirm permanent deletion." : (
              <>I approve ordinary study and have reviewed the <a className="underline" href="/parent-student-privacy" target="_blank" rel="noreferrer">Parent and Student Privacy Notice</a>, <a className="underline" href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a>, and <a className="underline" href="/terms-of-service" target="_blank" rel="noreferrer">Terms of Service</a>.</>
            )}</span>
          </label>
          <Button type="submit" variant={deletion ? "destructive" : "primary"} loading={busy}>
            {deletion ? "Confirm permanent deletion" : "Restore study access"}
          </Button>
          <FormErrorMessage id="guardian-follow-up-error" message={error} />
        </form>
      )}
      <p className="text-sm">For help, email <a className="underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.</p>
    </section>
  );
}
