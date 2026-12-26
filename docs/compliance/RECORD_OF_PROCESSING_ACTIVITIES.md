# Record of Processing Activities

Status: initial Article 24 accountability record — owners and final decisions
pending  
Controller: STUDY BUDDY GLOBAL PROJECTS LIMITED (RC 9825797), 24 Anthony Enahoro Street, Utako, Abuja, FCT, Nigeria
Privacy contact: `privacy@studybuddyng.com`
Joint privacy leads: Nick Efe Oni and Chijindu Oreh
Internal breach contact: both joint privacy leads through
`security@studybuddyng.com`, with `privacy@studybuddyng.com` copied
Last reviewed: 12 September 2026

This record must be maintained as the product changes. “Pending” is a work item,
not approval to process. Confirm the controller/processor role, lawful basis,
retention, provider region, and transfer safeguard before production use.
Study Buddy is the controller for the current direct-to-user service and meets
the NDPC's DCPMI designation through the education-sector criterion. The likely
classification is MDP-OHL, subject to written confirmation. Registration is
required but has not yet been filed, and a qualified DPO has not yet been
formally designated.
The current first-year planning estimate is approximately 50 registered users,
including about 40 users (80%) under 18. Review this record if actual scale,
age distribution, or processing changes materially.

For international transfers, the approved working approach is section 43(1)(b)
contractual necessity for transfers strictly necessary to provide a requested
core service, plus the existing guardian requirements for child processing and
separate informed consent for optional transfers. Provider DPAs and contractual
clauses are supporting safeguards, not assumed NDPC approval. Provider-specific
country mapping, risk assessments, certified-DPO validation, and any required
NDPC-approved CBDTI remain open. See the
[International Data Transfer Assessment](./INTERNATIONAL_DATA_TRANSFER_ASSESSMENT.md).

## Controller processing

For ROPA-05 and ROPA-06, separate ordinary progress tracking from AI use.
The [AI access check](../../lib/ai-access.ts) excludes under-18s even after
guardian approval. AI recommendations can be generated on demand or by a
[scheduled job](../../app/api/v1/ai/recommendations/cron/route.ts) using
progress summaries. See the [transfer map](./INTERNATIONAL_DATA_TRANSFER_ASSESSMENT.md#current-transfer-map)
for the outstanding review.

| ID | Activity and purpose | Data subjects and data | Selected basis (certified-DPO validation pending) | Recipients/transfers | Retention | Owner/status |
| --- | --- | --- | --- | --- | --- | --- |
| ROPA-01 | Register, authenticate, recover and secure user accounts | Students/adults; name, email, phone, date of birth, terms version, account/AI-authorisation status, auth ID, session and security data; for ages 13–17, guardian name/email/relationship and decision events; exceptional verification evidence only for disputed, inconsistent, or suspicious cases | Contract/requested steps for adults; verified parent/legal-guardian consent and the appropriate guardian agreement for ages 13–17; legitimate interests for security | Supabase primary project in North EU (Stockholm), Sweden (`eu-north-1`); Resend provides production Supabase Auth custom SMTP; CAPTCHA, Resend and hosting processing regions pending | Account life plus 36 months after voluntary deactivation, with expiry notices at 90, 60, 15, and 1 day; confirmed permanent deletion has a 15-day cancellation window and active purge within 30 days; delete raw exceptional verification evidence after recording the result unless law requires limited retention | Production Resend custom SMTP and verification/reset delivery are confirmed. Routine identity documents are not collected. Re-test the app-owned callbacks after deployment; other account-lifecycle workflows are implemented and the production scheduler has passed an invocation |
| ROPA-02 | Maintain learner profile and preferences | Students; name, phone, grade, exam year, subjects, avatar, settings | Contract/requested service | Supabase/PostgreSQL, hosting | Account life plus approved deletion period | Product owner pending |
| ROPA-03 | Deliver practice questions, drafts and explanations | Students; question IDs, answers, drafts, results, session/activity data | Contract/requested service; legitimate interests for reliability | Supabase/PostgreSQL; browser local storage | Submitted answers, attempts, and quiz sessions: active account plus 36-month reversible-deactivation period; unfinished cloud/local drafts follow their separate controls | Approved study-history period; cloud/local draft controls remain open |
| ROPA-04 | Deliver and grade mock exams | Students; template/instance IDs, answers, timing, score and completion status | Contract/requested service | Supabase/PostgreSQL, hosting | Active account plus 36-month reversible-deactivation period; delete with account at expiry or confirmed permanent deletion | Approved period; account-purge cascade implemented |
| ROPA-05 | Calculate progress and recommendations | Students; attempts, scores, subjects, topics, usage and recommendation records | Contract; legitimate interests subject to balancing | Supabase/PostgreSQL; OpenAI where recommendation generation uses it | Progress: active account plus 36-month reversible-deactivation period; recommendation-row retention/anonymisation remains pending | Progress period approved; recommendation policy, DPIA and human-review route pending |
| ROPA-06 | Provide persistent web AI chat | Students/adults; prompts, bounded recent context, responses, provider/model/token data, status/failure data | Contract/requested feature for adults; verified parent/legal-guardian consent and the appropriate guardian agreement for ages 13–17; legitimate interests for necessary security | OpenAI, Supabase, and Railway; section 43(1)(b) contractual necessity selected for the strictly necessary transfer, supported by provider DPAs and technical controls; provider-specific assessment and certified-DPO validation pending | User-accessible while the account is active; hard-delete on chat/account deletion or 36-month deactivated-account expiry; backups within 90 days | No routine staff reading; beta exception access is limited to the two co-founders for the approved documented cases and minimum message scope. Chat-only hard deletion is implemented; audited break-glass access, high-risk safety and transfer validation remain open |
| ROPA-07 | Provide optional WhatsApp tutoring | Students/adults; WhatsApp number/sender ID, messages, bounded recent context, responses, thread/account link | Separate consent; verified parent/legal-guardian consent and student participation for ages 13–17; legitimate interests for necessary security | Meta/WhatsApp, OpenAI, Supabase, hosting | User-accessible while the account is active; two-step chat deletion with a 15-minute confirmation window, account deletion, or 36-month deactivated-account expiry; backups within 90 days | The same no-routine-reading and narrow exception rule applies. Chat-only deletion is implemented; audited break-glass access, opt-in, provider and child controls still require final review |
| ROPA-08 | Manage automatically renewing subscriptions, cancellation, prorated refunds and payment verification | Subscribers/payers; user ID while the account exists, plan, recurring-billing authorisation, cancellation/refund request and confirmation, reference, amount, currency, status and dates; no full card/bank credentials stored | Contract; legal obligation; fraud-prevention legitimate interests | Paystack, Supabase, hosting, financial/regulatory recipients where legally required | Essential payment, invoice, and transaction records: seven years from transaction date; longer only for a documented audit, chargeback, dispute, investigation, or legal hold | Automatic renewal is approved but not enabled. Same-day cancellation automatically refunds prorated unused time; other refunds are limited to duplicate payment, paid service not provided, Study Buddy discontinuation, or Nigerian-law requirements. Implementation, expiry/legal-hold automation, and accountant/legal review remain pending |
| ROPA-09 | Provide support and handle complaints/rights | Students, adults and authorised representatives; name, email, subject, message, account reference, minimum identity/authority evidence, correspondence, system/provider actions and decision | Legal obligation; contract and legitimate interests where applicable to the underlying request | GoDaddy-hosted Microsoft 365 company mailboxes; relevant processors; regulators where required | Request-register period remains to be approved; working exports are temporary and deleted after secure delivery/expiry | Email-first procedure approved. Joint handlers: Nick Efe Oni and Chijindu Oreh. Restricted register, secure delivery setup and end-to-end test remain operational gates |
| ROPA-10 | Prevent fraud, abuse and security incidents | All users/attackers; IP/network data, account ID, keyed email fingerprint, timestamps, CAPTCHA, rate limits, password-reset warning/temporary-lock/recovery state, and audit/security events; no raw email or bearer token is stored in the password-security tables | Legitimate interests; legal obligation where applicable | Hosting, Supabase, Resend, CAPTCHA, security advisers/regulators where required | Live warning/lock tokens: 30 minutes or 24 hours as applicable and cleared after recovery; proposed short operational periods/12-month event logs remain to be approved | Password-reset abuse protection is implemented pending production verification; central retention and monitoring remain open |
| ROPA-12 | Manage learning resources and rights | Administrators/content owners; staff IDs, uploaded content, source, approval and processing records | Contract/legitimate interests; legal obligations for rights disputes | Supabase storage, hosting, extraction/security tools | Licence/service period plus dispute record | Provenance/rights register incomplete |
| ROPA-13 | Improve service with aggregate analysis | Users; product/learning events transformed into aggregate or anonymised statistics | Outside personal-data processing once irreversibly anonymised; legitimate interests and an approved assessment for any necessary personal-data stage; consent for future non-essential tracking | Internal team and approved analytics provider only if onboarded | Review annually; retain only if effectively anonymised | No behavioural analytics approved; pseudonymised data remains personal data |
| ROPA-14 | Communicate account and important service notices | Account users/authorisers; email/phone, notice type, delivery event | Contract; legal obligation; legitimate interests | Supabase Auth with Resend custom SMTP for verification/recovery; direct Resend API for guardian and account-lifecycle email; Meta for WhatsApp | Delivery/provider period pending | Production Supabase custom SMTP and verification/reset delivery are confirmed; remaining lifecycle-message smoke tests and provider retention review are pending |

## Approved future processing — not active

| ID | Activity and purpose | Data subjects and data | Required basis/choice | Recipients/transfers | Retention | Owner/status |
| --- | --- | --- | --- | --- | --- | --- |
| FUTURE-01 | Train or evaluate Study Buddy's own AI using selected conversation data | Only separately opted-in, de-identified conversation samples after sensitive/third-party data screening; adults and users aged 13–17 with the required adult and student choices | Separate, specific, informed and freely given opt-in; parent/legal-guardian authorisation plus student participation for ages 13–17; final basis and consent wording require privacy review | Restricted Study Buddy evaluation/training environment and separately approved providers only; transfers must be assessed before activation | Not approved; define dataset, evaluation-result, model-artefact and withdrawal/deletion periods before collection | Co-founder direction approved, but processing is disabled. Revised DPIA, notice, consent records, de-identification validation, access/audit controls, withdrawal, memorisation testing and legal review are required before activation |

## Special/high-risk processing flags

- Children and other vulnerable learners: yes
- Profiling/recommendations: yes
- AI/new technology: yes
- Systematic learning history: yes
- Potential sensitive data in free-text: foreseeable, not requested
- Solely automated legally significant decisions: no intended use
- Advertising or sale of personal data: no
- Biometric identification: no intended use
- Full card/bank data stored by Study Buddy: no intended use
- International processing: yes; working legal grounds selected, with exact
  countries, provider assessments, and regulatory validation pending

## Rights and controls

| Requirement | Current route/control | Gap |
| --- | --- | --- |
| Notice | Privacy Policy, Parent/Student Notice and versioned guardian decision screen | Legal/content review remains pending |
| Access/copy | Email to `privacy@studybuddyng.com`; acknowledge within two working days; secure JSON/CSV delivery through an expiring link | Create the restricted register, secure delivery location, export checklist/tooling, and complete an end-to-end test |
| Correction | Some profile fields editable; otherwise verified email request and source/provider correction under the approved procedure | Test propagation to derived records and processors |
| Deletion | Web chat hard delete; two-step WhatsApp chat delete; self-service deactivation with 36-month expiry and four warning notices; password plus one-time email-confirmed permanent deletion; 15-day cancellation window; retryable account/Auth purge | Verify provider deletion behaviour and backup expiry |
| Restriction/objection | Verified email request; immediate triage for urgent restriction; document any overriding lawful reason | Add operational flags and test downstream-provider handling |
| Consent withdrawal | Verified email request; stop consent-based processing promptly; separate approved guardian-withdrawal procedure applies | The staging branch includes the restricted operator action and withdrawal event. Record live acceptance of [withdrawal and follow-up decisions](./PARENTAL_AUTHORIZATION_RECORD.md#withdrawal-and-disputes) before release. |
| Portability | Verified email request; eligible data in JSON or CSV through a private expiring link | Create and test export generation and secure delivery |
| Automated decision review | Verified email request; meaningful review by a competent person under the approved procedure | No legally significant automated decision is intended; test before introducing one |
| Complaint | Email reconsideration and NDPC route in Privacy Policy; refusals require second-person review | Create restricted case ownership/deadline tracking and test escalation |

## Review triggers

Review this record before adding a provider, data field, analytics/advertising,
new AI model/use case, tutor marketplace, mobile app, school report, sensitive
data use, new country, materially different retention, or new data recipient.
Reconcile it against the Prisma schema, API routes, provider dashboards, live
environment, public notices, DPIA, retention schedule, and signed contracts.
