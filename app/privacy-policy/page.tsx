import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Button from "@/components/Button";
import Heading1 from "@/components/Heading1";
import Heading2 from "@/components/Heading2";
import Paragraph from "@/components/Paragraph";
import StudyBuddyIcon, {
  type StudyBuddyIconName,
} from "@/components/StudyBuddyIcon";
import {
  COMPANY_REGISTRATION_NUMBER,
  LEGAL_ENTITY_NAME,
  PRIVACY_EMAIL,
  PRIVACY_REQUEST_HANDLERS,
  REGISTERED_OFFICE_ADDRESS,
  SECURITY_EMAIL,
} from "@/lib/legal-entity";
import { createPageMetadata } from "@/lib/site-metadata";

export const metadata = createPageMetadata({
  title: "Privacy Policy",
  description:
    "Learn what personal information Study Buddy collects, why it is used, who receives it, how long it is kept and how to exercise your privacy rights.",
  path: "/privacy-policy",
});

const LAST_UPDATED = "26 December 2026";

const summaryItems: {
  title: string;
  description: string;
  icon?: LucideIcon;
  proposal?: StudyBuddyIconName;
}[] = [
  {
    title: "We collect learning data",
    description:
      "Account details, study activity, mock results, AI marking records, saved answers, and AI-chat messages help the product work.",
    proposal: "database",
  },
  {
    title: "We do not sell personal data",
    description:
      "Study Buddy does not sell student data and does not use personal data for targeted advertising.",
    proposal: "shield",
  },
  {
    title: "Trusted services process data",
    description:
      "Service providers help us host and protect the app, deliver email, manage sign-in and provide AI features.",
    proposal: "lock",
  },
  {
    title: "You can make privacy requests",
    description:
      "You can ask to access, correct, delete, object to, or export eligible account data.",
    proposal: "privacyRequest",
  },
];

const navItems = [
  ["Who we are", "who-we-are"],
  ["Information we collect", "information-we-collect"],
  ["Why we use it", "how-we-use-data"],
  ["AI and personalisation", "ai-and-personalisation"],
  ["Who receives data", "third-party-services"],
  ["International transfers", "international-transfers"],
  ["Cookies and local storage", "cookies"],
  ["Children's privacy", "childrens-privacy"],
  ["Retention", "retention"],
  ["Your rights", "your-rights"],
  ["Security", "storage-and-security"],
  ["Changes", "changes"],
  ["Contact", "contact"],
] as const;

function PolicySection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="min-w-0 scroll-mt-24 border-b border-gray-200 py-8">
      <Heading2 size="sm" gutter="sm">
        {title}
      </Heading2>
      <div className="min-w-0 space-y-4 text-[0.95rem] leading-relaxed text-gray-700">
        {children}
      </div>
    </section>
  );
}

function ListItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="pl-1">
      <span>{children}</span>
    </li>
  );
}

function ExternalPolicyLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary-600 hover:underline"
    >
      {children}
    </a>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <div className="min-w-0 flex-1 w-full [overflow-wrap:anywhere]">
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto grid min-w-0 max-w-6xl grid-cols-1 gap-6 px-0 py-10 sm:gap-8 sm:px-6 sm:py-14 lg:grid-cols-[1fr_320px] lg:items-end lg:py-16">
          <div className="min-w-0">
            <div className="mb-5 inline-flex max-w-full items-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-700">
              <StudyBuddyIcon name="shield" size={22} />
              Legal and privacy
            </div>
            <Heading1 gutter="sm">Privacy Policy</Heading1>
            <Paragraph
              size="lg"
              weight="medium"
              className="max-w-3xl leading-relaxed text-gray-800"
            >
              This policy explains what Study Buddy AI collects, why we collect
              it, how we protect it, and how you can contact us about your data.
            </Paragraph>
          </div>

          <div className="min-w-0 rounded-lg border border-gray-200 bg-accent-50 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase text-primary-600">
              Last updated
            </p>
            <p className="mt-1 text-lg font-bold text-gray-900">
              {LAST_UPDATED}
            </p>
            <a
              href={`mailto:${PRIVACY_EMAIL}`}
              className="mt-4 inline-flex max-w-full items-start gap-2 text-sm font-semibold text-primary-700 hover:underline"
            >
              <StudyBuddyIcon name="mail" size={22} className="shrink-0" />
              <span>{PRIVACY_EMAIL}</span>
            </a>
          </div>
        </div>
      </section>

      <section className="bg-accent-50">
        <div className="mx-auto max-w-6xl px-0 py-10 sm:px-6">
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-4">
            {summaryItems.map(({ title, description, icon: Icon, proposal }) => (
              <article
                key={title}
                className="min-w-0 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
              >
                {proposal ? (
                  <StudyBuddyIcon name={proposal} size={60} className="mb-3" />
                ) : Icon ? (
                  <Icon className="mb-3 h-5 w-5 text-primary-600" aria-hidden="true" />
                ) : null}
                <h2 className="text-sm font-bold text-gray-900">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto grid min-w-0 max-w-6xl grid-cols-1 gap-10 px-0 py-10 sm:px-6 sm:py-12 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block">
          <nav
            aria-label="Privacy policy sections"
            className="sticky top-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
          >
            <p className="mb-3 text-xs font-semibold uppercase text-gray-500">
              On this page
            </p>
            <ul className="space-y-2 text-sm">
              {navItems.map(([label, id]) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="text-gray-700 transition hover:text-primary-700 hover:underline"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="min-w-0 rounded-lg border border-gray-200 bg-white px-5 py-2 shadow-sm sm:px-8">
          <PolicySection id="who-we-are" title="1. Who we are">
            <p>
              Study Buddy AI is an educational technology platform designed to
              help Nigerian secondary school students prepare for the West
              African Senior School Certificate Examination (WAEC) and related
              assessments. Study Buddy AI is operated by {LEGAL_ENTITY_NAME}, a
              Nigerian private company limited by shares with company
              registration number RC {COMPANY_REGISTRATION_NUMBER}. Our
              registered office is {REGISTERED_OFFICE_ADDRESS}.
            </p>
            <p>
              {LEGAL_ENTITY_NAME} is the data controller for personal data
              processed through the current service. Study Buddy does not
              currently provide school or teacher accounts, and school staff
              cannot access individual student information through the service.
            </p>
            <p>
              For privacy questions or requests, contact us at{" "}
              <a
                href={`mailto:${PRIVACY_EMAIL}`}
                className="font-medium text-primary-600 hover:underline"
              >
                {PRIVACY_EMAIL}
              </a>
              .
            </p>
          </PolicySection>

          <PolicySection
            id="information-we-collect"
            title="2. Information we collect"
          >
            <p>Depending on how you use Study Buddy, we may collect:</p>
            <ul className="list-disc space-y-2 pl-5">
              <ListItem>
                <strong>Account and identity information:</strong> first name,
                optional middle names, last names, email address, phone number,
                date of birth, authentication identifiers, current terms
                version, account status, and a keyed email fingerprint used to
                find a matching account without duplicating its raw email in
                our application database.
              </ListItem>
              <ListItem>
                <strong>Parent or legal guardian authorisation:</strong> the
                adult&apos;s name, email address, relationship, approval or denial,
                AI-feature choice, notice versions, verification method,
                timestamps, and a minimised security fingerprint.
              </ListItem>
              <ListItem>
                <strong>Profile and study preferences:</strong> profile image,
                grade level, exam year, preferred subjects, low-data preference,
                and whether cloud draft saving is enabled.
              </ListItem>
              <ListItem>
                <strong>Study activity:</strong> questions you attempt, answers
                and drafts you submit, topics you practise, mock exam scores,
                Paper 2 AI-awarded marks, marking rationales and confidence
                labels, marking-review reasons, references, decisions and audit
                events, AI-credit usage, flashcard or resource activity,
                recommendations, progress, and session timing.
              </ListItem>
              <ListItem>
                <strong>AI conversations:</strong> messages you send to our AI
                tutoring features and the responses generated, including model
                and token-usage information. A report identifies the selected
                reply and its associated question. We record the reason, any
                optional details you provide, the reference, and the outcome.
              </ListItem>
              <ListItem>
                <strong>Optional future WhatsApp data:</strong> if we enable
                WhatsApp tutoring and you choose to use it, we may process
                your sender identifier and the messages you send.
              </ListItem>
              <ListItem>
                <strong>Plan and payment records:</strong> plan, status and
                dates. If paid plans launch, we may also process the payment
                reference, amount, currency and payment status. The payment
                provider processes full card or bank details for checkout.
              </ListItem>
              <ListItem>
                <strong>Support information:</strong> your name, email, subject,
                message, and any information you choose to include when you
                contact us.
              </ListItem>
              <ListItem>
                <strong>Device, usage, and security information:</strong> IP
                address, browser or device information, request timestamps,
                pages or features used, CAPTCHA results, security events, and
                rate-limit records produced by our app and hosting providers.
                This includes password-reset warning, temporary-lock, recovery,
                and delivery events where those controls are triggered.
                To spot read-aloud delays and failures, we log the selected voice,
                whether playback started, and, when it did, how the audio was
                delivered and the estimated time it took to start. The timing
                report contains no chat text, audio, account ID or message ID.
              </ListItem>
            </ul>
            <p>
              We receive this information from you, your use of the service,
              your parent or guardian where applicable, and the service providers
              described below. Practice drafts may remain only in your browser
              unless you turn on cloud draft saving.
            </p>
          </PolicySection>

          <PolicySection
            id="how-we-use-data"
            title="3. Why we use your data and our lawful bases"
          >
            <p>
              We process personal data only when we have a lawful basis under
              applicable data-protection law:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <ListItem>
                <strong>To provide the service and take requested steps:</strong>{" "}
                create and secure accounts; provide practice, mock exams,
                AI-assisted Paper 2 marking, saved drafts, progress tracking,
                AI support and support requests. For
                an adult, we rely on performance of our agreement with you or
                steps you request before entering it. For a user aged 13–17, we
                require verified consent from a parent or legal guardian and
                make the service agreement with the guardian where appropriate.
              </ListItem>
              <ListItem>
                <strong>For our legitimate interests:</strong> protect accounts,
                prevent fraud and misuse, maintain and troubleshoot the service,
                understand feature performance, and improve learning content.
                We balance these interests against your rights and expectations.
              </ListItem>
              <ListItem>
                <strong>To comply with law:</strong> keep required financial and
                compliance records, respond to lawful requests, and protect the
                rights and safety of users and others.
              </ListItem>
              <ListItem>
                <strong>With consent:</strong> where consent is the appropriate
                basis, including optional WhatsApp communications,
                non-essential marketing, a parent&apos;s or guardian&apos;s valid consent
                for a child where required, and the separately described future
                AI-improvement programme. Optional choices are kept separate
                from the ordinary service. You may withdraw consent, but this
                does not affect earlier lawful processing.
              </ListItem>
              <ListItem>
                <strong>To protect vital interests:</strong> only in an
                exceptional, genuine emergency where processing is necessary to
                protect someone&apos;s life or immediate safety.
              </ListItem>
            </ul>
            <p>
              We do <strong>not</strong> sell your personal data to third
              parties, and we do not use it for targeted advertising. We may use
              data that has been irreversibly anonymised or combined so it no
              longer identifies a person to understand and improve the service.
              Removing direct identifiers alone is not enough: pseudonymised
              information remains protected as personal data.
            </p>
          </PolicySection>

          <PolicySection
            id="ai-and-personalisation"
            title="4. AI and personalisation"
          >
            <p>
              When you use AI features, the prompt, relevant conversation
              history, and limited learning context may be sent to OpenAI to
              generate a response. We limit provider context to recent relevant
              messages rather than sending your complete saved archive each
              time. Saved web conversations remain available while the account
              is active unless you delete them.
              OpenAI may keep API content and related logs under its own service
              terms and data controls. Study Buddy has not opted in to share API
              prompts or responses with OpenAI for model training or
              improvement.
            </p>
            <p>
              When you select <strong>Report response</strong>, authorised
              support can see the reported reply, the associated question, and
              the details you choose to share. Reopen the report to see its
              reference and status. A marking review uses the separate process
              below.
            </p>
            <p>
              Study Buddy staff do not routinely read individual AI or WhatsApp
              conversations. Authorised personnel may access the minimum
              messages necessary only to resolve a support request in which you
              ask us to examine a specific conversation; investigate a reported
              harmful response or credible child-safety or imminent-harm
              concern; investigate account compromise, fraud, abuse, or a
              security incident; diagnose a specific technical failure when
              less intrusive information is insufficient; or comply with a
              valid legal or regulatory requirement. Each access must be limited
              to its documented case and handled confidentially. Conversations
              are not read for curiosity, marketing, general surveillance, or
              routine product improvement.
            </p>
            <p>
              Study Buddy intends to use selected conversation data to train or
              evaluate its own AI systems in the future, but this is not active
              during the current beta. Current evaluations use purpose-built
              test cases rather than user conversations. Before conversation
              data is used, we will introduce a separate, voluntary choice that
              is off by default. Adults must opt in. For users aged 13–17, a
              parent or legal guardian must authorise the use and the student
              must also choose to participate. Declining will not restrict the
              ordinary service. Selected data must be de-identified, screened
              to remove unnecessary sensitive and third-party information, and
              kept in a restricted evaluation or training dataset. Users will
              be able to withdraw from future use; before any model training,
              we will explain any technical limits on removing data already
              incorporated into a trained model.
            </p>
            <p>
              Study Buddy uses automated AI to mark written Paper 2 practice
              exams. For each attempted question, the question, your submitted
              answer, the model answer, marking guide, and maximum available
              mark are sent to OpenAI. The AI checks the answer against that
              guide, assigns a whole-number mark between zero and the maximum,
              and returns a short rationale and confidence label. We save those
              outputs, the question marks, and the total as part of your Study
              Buddy mock-exam result and progress history.
            </p>
            <p>
              Paper 2 marking is an automated grading decision inside Study
              Buddy&apos;s practice service. It is not an official WAEC, school,
              admission, certification, employment, or credit decision and has
              no intended legal or similarly significant effect. AI can
              misunderstand valid working, overlook an alternative method, or
              award the wrong mark. The mark, rationale, model answer, and
              marking guide are therefore learning feedback rather than an
              examiner&apos;s final decision.
            </p>
            <p>
              You may challenge an individual Paper 2 mark by selecting
              <strong> Report this marking for review</strong> beside the result.
              This creates a tracked case and automatically attaches the exam,
              question, submitted answer, model answer, marking guide, AI
              rationale, and score. We give you a reference and status. An
              authorised support reviewer may uphold or change the mark; a
              change recalculates the paper total and applicable progress. The
              original and revised marks remain in the case history. When
              support decides your case, Study Buddy creates an in-app
              notification. You can find decisions in{" "}
              <Link href="/marking-reviews">Marking reviews</Link> or{" "}
              <Link href="/notifications">Notifications</Link>. Our progress
              summaries and recommendations do not make official grading,
              admission, employment, credit, or other decisions with legal or
              similarly significant effects. You may also ask us to explain or
              review a personalised result. Do not rely on AI output as the only
              source for an important decision.
            </p>
            <p>
              Do not include passwords, payment-card details, health information,
              or other sensitive personal data in an AI or WhatsApp message. Do
              not submit another person&apos;s personal data unless you are allowed
              to do so.
            </p>
          </PolicySection>

          <PolicySection
            id="third-party-services"
            title="5. Who receives your data"
          >
            <p>
              We share data only as needed to provide, secure, and lawfully
              operate Study Buddy. Our main service providers are:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <ListItem>
                <strong>Supabase</strong> for authentication and database
                hosting. The production project&apos;s primary data region is North
                EU (Stockholm), Sweden (<code>eu-north-1</code>).{" "}
                <ExternalPolicyLink href="https://supabase.com/privacy">
                  Supabase privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Resend</strong> delivers account-verification and
                password-reset emails triggered by Supabase Auth. It also
                delivers guardian-authorisation and account-lifecycle emails
                sent by Study Buddy.{" "}
                <ExternalPolicyLink href="https://resend.com/legal/privacy-policy">
                  Resend privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>GoDaddy and Microsoft 365</strong> for our company
                support, privacy, security, billing, and general-enquiry
                mailboxes. They process message content, attachments, and
                sender and recipient information needed to provide email
                services.{" "}
                <ExternalPolicyLink href="https://www.godaddy.com/legal/agreements/privacy-policy">
                  GoDaddy privacy policy
                </ExternalPolicyLink>{" "}
                and{" "}
                <ExternalPolicyLink href="https://privacy.microsoft.com/privacystatement">
                  Microsoft privacy statement
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>OpenAI</strong> for AI tutoring chatbot responses and
                recommendations, and for automated marking of written Paper 2
                practice answers. Relevant prompts, conversation context, or
                the question, submitted answer, model answer, marking guide,
                and maximum mark are transmitted as needed for the requested
                feature.{" "}
                <ExternalPolicyLink href="https://openai.com/policies/privacy-policy">
                  OpenAI privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Meta/WhatsApp Cloud API</strong> for WhatsApp tutoring
                if we enable that optional service. Meta would receive message
                and account-routing information needed for delivery.{" "}
                <ExternalPolicyLink href="https://www.whatsapp.com/legal/privacy-policy">
                  WhatsApp privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Paystack</strong> for checkout and billing if paid
                subscriptions launch.{" "}
                <ExternalPolicyLink href="https://paystack.com/privacy">
                  Paystack privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Railway</strong> for web application hosting. Railway
                may receive standard server and network logs, including IP
                addresses.{" "}
                <ExternalPolicyLink href="https://railway.com/legal/privacy">
                  Railway privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Cloudflare</strong> for authoritative DNS, proxying,
                transport security, and network-abuse protection. Cloudflare may
                process IP addresses and request metadata needed to provide
                those services.{" "}
                <ExternalPolicyLink href="https://www.cloudflare.com/privacypolicy/">
                  Cloudflare privacy policy
                </ExternalPolicyLink>
              </ListItem>
              <ListItem>
                <strong>Cloudflare Turnstile or hCaptcha</strong> for bot and
                abuse prevention on account and recovery forms. The configured
                provider may receive device, browser, and network information.{" "}
                <ExternalPolicyLink href="https://www.cloudflare.com/privacypolicy/">
                  Cloudflare privacy policy
                </ExternalPolicyLink>{" "}
                and{" "}
                <ExternalPolicyLink href="https://www.hcaptcha.com/privacy">
                  hCaptcha privacy policy
                </ExternalPolicyLink>
              </ListItem>
            </ul>
            <p>
              School staff do not currently receive account, participation,
              learning, or AI-chat information through Study Buddy. We may
              disclose data when required by law, to protect users or the
              service, or as part of a business reorganisation with appropriate
              confidentiality safeguards. We do not share student data with
              advertisers. Any future school-access service would require a
              separate assessment, clear advance notice, appropriate agreements,
              and tested access controls before it is enabled.
            </p>
          </PolicySection>

          <PolicySection
            id="international-transfers"
            title="6. International data transfers"
          >
            <p>
              Study Buddy&apos;s production Supabase project has North EU
              (Stockholm), Sweden (<code>eu-north-1</code>) as its primary data
              region. This means account, authentication, database, and stored
              application data handled through that project may be transferred
              from Nigeria to Sweden. Supabase and our other providers may also
              process limited data in other locations for support, security,
              network, sub-processor, or service-delivery purposes under their
              applicable terms. A primary project region does not by itself
              establish legal compliance or describe every processing location.
              For transfers that are strictly necessary to provide your account
              or a feature you request, we rely on contractual necessity under
              Nigerian law. Optional overseas processing requires a separate
              informed choice. For users aged 13–17, our parent or legal-guardian
              approval requirements continue to apply.
            </p>
            <p>
              We also use provider data-processing terms, data minimisation,
              encryption in transit, access controls, deletion instructions,
              sub-processor review, and transfer risk assessments. Contractual
              clauses written for another country are not treated as approval by
              the Nigeria Data Protection Commission unless the Commission has
              approved or recognised them for the transfer. If Nigerian law
              requires an approved Cross-Border Data Transfer Instrument, we
              must obtain that approval before relying on the instrument.
              Contact us if you would like information about the safeguards
              relevant to your data.
            </p>
          </PolicySection>

          <PolicySection id="cookies" title="7. Cookies and local storage">
            <p>
              We use essential authentication and security cookies to keep you
              signed in and protect requests. The app can also use browser local
              storage to keep unfinished practice answers and store chat
              identifiers and opening times for the Last opened list. If you
              enable cloud draft saving, eligible drafts can also be saved to
              your account. CAPTCHA
              providers may use their own necessary technologies
              to assess abuse. Study Buddy does not currently use advertising,
              advertising pixels, session replay, or behavioural/product
              analytics. Essential application, Cloudflare, Railway, Supabase,
              and Resend operational and security logs are used only to deliver,
              protect, diagnose, and maintain the service. See our{" "}
              <Link
                href="/cookie-policy"
                className="font-medium text-primary-600 hover:underline"
              >
                Cookie and Local Storage Policy
              </Link>{" "}
              for more detail.
            </p>
          </PolicySection>

          <PolicySection id="childrens-privacy" title="8. Children's privacy">
            <p>
              Study Buddy accounts are available from age 13. A user aged 18 or
              over may activate their own account. A user aged 13–17 may enter
              registration details, but the account remains restricted until a
              parent or legal guardian approves it. We send the adult an
              expiring, one-time link; the adult must confirm their authority,
              review the current notices, and approve or decline learning
              access. We use the date of birth on the account to restrict AI
              features, including the tutor and Paper 2 marking, to adults.
              WhatsApp tutoring is currently unavailable. A school cannot
              approve the account on the adult&apos;s behalf.
            </p>
            <p>
              We store the date of birth to enforce the age rule and keep an
              event record of requests, grants, denials, expiry, replacement,
              and any later withdrawal. The approval link is stored only as a
              cryptographic hash. We do not routinely request identity documents.
              We may request minimal, proportionate additional evidence only if
              age, relationship, or authority is disputed, inconsistent, or
              appears suspicious. We delete that evidence after recording the
              verification result unless limited retention is required by law.
            </p>
            <p>
              We seek to limit children&apos;s data to what is reasonably needed for
              learning, account safety, and the service requested. We do not
              show targeted advertising or sell student data. If we learn that a
              child&apos;s data was collected without required authorisation, we may
              restrict the account and delete or anonymise the data unless a
              different lawful basis requires us to keep it.
            </p>
            <p>
              A parent or guardian may withdraw authorisation through a verified
              request, or ask about, correct, or delete a child&apos;s data, subject
              to the child&apos;s own rights and other applicable legal requirements.
              We verify the withdrawal, handle account restrictions, tell the
              child and adult what happens to saved work, and explain how to
              choose reauthorisation or permanent deletion. Email{" "}
              <a
                href={`mailto:${PRIVACY_EMAIL}`}
                className="font-medium text-primary-600 hover:underline"
              >
                {PRIVACY_EMAIL}
              </a>
              . Families can also read our shorter{" "}
              <Link
                href="/parent-student-privacy"
                className="font-medium text-primary-600 hover:underline"
              >
                Parent and Student Privacy Notice
              </Link>
              .
            </p>
          </PolicySection>

          <PolicySection id="retention" title="9. How long we keep data">
            <p>
              We keep personal data only for as long as reasonably necessary for
              the purpose for which it was collected, including providing the
              account, resolving disputes, preventing abuse, enforcing our
              agreements, and meeting legal, tax, accounting, or regulatory
              duties. The period depends on the type of data and why we hold it.
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <ListItem>
                Your submitted study history—including practice and quiz
                answers, attempt results, progress records, and mock-exam
                results, marking-review cases, and their audit events—is kept
                while your account is active and throughout a 36-month
                reversible-deactivation period so it can be restored if you
                reactivate. It is deleted with the account at the end of that
                period or through confirmed permanent account deletion, except
                for limited records that law requires us to keep or that are
                covered by a documented legal hold.
              </ListItem>
              <ListItem>
                Web AI conversation content is kept while your
                account remains active so you can access your saved study
                history. It is deleted when you delete the conversation,
                permanently delete the account, or reach the 36-month
                deactivated-account expiry. Contact{" "}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> if you
                need help deleting a conversation.
              </ListItem>
              <ListItem>
                If you deactivate your account, access is locked but your
                information is retained for 36 months so you can reactivate and
                recover your study history. If you do not reactivate, we email
                warnings 90, 60, 15, and 1 day before automatic deletion.
                Limited records may be separated and kept where law requires
                them or a documented legal hold applies.
              </ListItem>
              <ListItem>
                You can request deletion in Settings → Account management.
                Enter your current password, type DELETE, and confirm using
                the one-time link sent to your account email. Confirmation
                restricts access and starts a 15-day cancellation window.
                Our schedule is to delete personal data from active systems
                within 30 days of confirmation. We may keep limited records
                required by law or a documented legal hold.
              </ListItem>
              <ListItem>
                A chat deleted in the product is permanently removed from the
                live database, including its linked messages and generation
                records. Provider logs and protected backups may remain for
                their separately disclosed limited periods.
              </ListItem>
              <ListItem>
                Data removed from active systems may remain in protected,
                access-limited backups and will age out within 90 days of the
                chat deletion or confirmed permanent-account-deletion request.
                We do not restore deleted data to ordinary live use.
              </ListItem>
              <ListItem>
                Essential payment, invoice, and transaction records—including
                the reference, amount, currency, status, date, and necessary
                billing evidence—are kept for seven years from the transaction
                date. Account deletion removes the ordinary account link but
                does not erase this restricted financial record. We keep it
                longer only for a documented tax audit, chargeback, dispute,
                investigation, or legal hold, and delete or anonymise it when
                the applicable period ends.
              </ListItem>
              <ListItem>
                Local practice drafts and recently opened chat information
                are held on that browser. Clear the site&apos;s browser storage
                to remove local copies from a shared device.
              </ListItem>
            </ul>
            <p>
              When retention is no longer justified, we delete or anonymise the
              data. Anonymised statistics that cannot reasonably identify a
              person may be retained for research and service improvement.
              Providers may apply their own lawful retention periods.
            </p>
          </PolicySection>

          <PolicySection id="your-rights" title="10. Your privacy rights">
            <p>You have the right to:</p>
            <ul className="list-disc space-y-2 pl-5">
              <ListItem>
                be informed about processing and request access to your personal
                data;
              </ListItem>
              <ListItem>
                correct inaccurate or incomplete data;
              </ListItem>
              <ListItem>
                request deletion when the law allows it;
              </ListItem>
              <ListItem>
                object to or ask us to restrict certain processing;
              </ListItem>
              <ListItem>
                withdraw consent at any time where processing relies on consent;
              </ListItem>
              <ListItem>
                receive eligible data in a structured, commonly used,
                machine-readable format and ask for portability where applicable;
              </ListItem>
              <ListItem>
                request human review of a solely automated decision that has a
                legal or similarly significant effect;
              </ListItem>
              <ListItem>
                challenge an AI-awarded Paper 2 practice mark and request human
                review through the tracked review link shown with that mark and
                follow the case from the Marking reviews page; and
              </ListItem>
              <ListItem>
                complain to the Nigeria Data Protection Commission (NDPC).
              </ListItem>
            </ul>
            <p>
              You can deactivate your account or request permanent account
              deletion in Settings. During beta, the official route for every
              other privacy-right request is email to{" "}
              <a
                href={`mailto:${PRIVACY_EMAIL}`}
                className="font-medium text-primary-600 hover:underline"
              >
                {PRIVACY_EMAIL}
              </a>
              . Tell us what you are requesting and which account is involved.
              Nick Efe Oni and Chijindu Oreh jointly handle these requests. We
              normally acknowledge receipt within two working days and complete
              a sufficiently verified request without undue delay and within 30
              calendar days.
            </p>
            <p>
              We verify identity through the recorded account email or another
              proportionate method and request extra evidence only when
              reasonably necessary. A parent or legal guardian acting for a
              13–17-year-old must also verify their authority. Eligible exports
              are provided in a structured format such as JSON or CSV through a
              private, expiring download link rather than an ordinary unencrypted
              email attachment. We record the request, verification, systems and
              providers checked, actions, deadlines, reviewer, and outcome in a
              restricted register. Some rights have lawful exceptions. If we
              refuse or limit a request, we will explain why and how to ask us to
              reconsider or complain to the NDPC.
            </p>
            <p>
              You can also contact or complain to the{" "}
              <ExternalPolicyLink href="https://www.ndpc.gov.ng/contact/">
                Nigeria Data Protection Commission
              </ExternalPolicyLink>
              . We encourage you to contact us first so we can try to resolve
              the issue.
            </p>
          </PolicySection>

          <PolicySection
            id="storage-and-security"
            title="11. Data storage and security"
          >
            <p>
              Study Buddy uses Supabase for authentication and database
              services, Railway for application hosting, and Cloudflare for DNS,
              proxying, and network protection. We use measures designed to
              protect personal data, including HTTPS/TLS in transit, access
              controls, service authentication, rate limiting, and security
              monitoring. When repeated password-reset requests reach our
              account limit, we may warn the verified account owner and offer
              a temporary lock. The lock requires an explicit confirmation on
              the page opened from the email. Supabase Auth manages password credentials;
              Study Buddy does not store plaintext passwords in its application
              database.
            </p>
            <p>
              No online service is completely secure. If we become aware of a
              personal-data breach, we will contain and investigate it, record
              what happened and the action taken, and notify the NDPC within 72
              hours where the breach is likely to risk people&apos;s rights and
              freedoms. Where a breach creates a high risk, we will warn affected
              people immediately in clear and, where relevant, age-appropriate
              language, unless a specific lawful exception applies. Contact us
              immediately if you suspect unauthorised access to your account.
            </p>
            <p>
              To report a suspected technical vulnerability, email{" "}
              <a
                href={`mailto:${SECURITY_EMAIL}`}
                className="font-medium text-primary-600 hover:underline"
              >
                {SECURITY_EMAIL}
              </a>
              . Please do not include unnecessary personal data or publicly
              disclose an unresolved issue.
            </p>
          </PolicySection>

          <PolicySection id="changes" title="12. Changes to this policy">
            <p>
              We may update this policy from time to time. When we do, we will
              update the Last updated date above. If a change materially affects
              how we use personal data, we will provide an appropriate notice in
              the service or by email and request consent again where the law
              requires it.
            </p>
          </PolicySection>

          <PolicySection id="contact" title="13. Contact">
            <p>For privacy-related questions or requests:</p>
            <div className="rounded-lg border border-gray-200 bg-accent-50 p-5 text-sm">
              <p className="font-semibold text-gray-900">
                {LEGAL_ENTITY_NAME}
              </p>
              <p className="mt-1">RC {COMPANY_REGISTRATION_NUMBER}</p>
              <p className="mt-1">
                Email:{" "}
                <a
                  href={`mailto:${PRIVACY_EMAIL}`}
                  className="font-medium text-primary-600 hover:underline"
                >
                  {PRIVACY_EMAIL}
                </a>
              </p>
              <p className="mt-1">
                Our joint privacy leads are co-founders{" "}
                {PRIVACY_REQUEST_HANDLERS.join(" and ")}.
              </p>
              <p className="mt-1">Registered office: {REGISTERED_OFFICE_ADDRESS}</p>
            </div>
          </PolicySection>

          <div className="flex flex-col gap-3 py-8 sm:flex-row">
            <Button href="/contact-us"
              variant="primary"
              size="lg"
              className="w-full sm:w-auto"
              icon={<StudyBuddyIcon name="support" size={22} />}
            >
              Contact us
            </Button>
            <Button href="/sign-up"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              icon={<ArrowRight className="h-5 w-5" aria-hidden="true" />}
            >
              Create an account
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
