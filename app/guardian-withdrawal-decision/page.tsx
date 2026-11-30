import { createPageMetadata } from "@/lib/site-metadata";
import GuardianWithdrawalDecision from "./GuardianWithdrawalDecision";

export const metadata = createPageMetadata({
  title: "Guardian Decision",
  description: "Review a verified Study Buddy privacy request.",
  index: false,
});

export default function GuardianWithdrawalDecisionPage() {
  return <GuardianWithdrawalDecision />;
}
