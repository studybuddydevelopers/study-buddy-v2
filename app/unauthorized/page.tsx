// app/unauthorized/page.tsx

import { createPageMetadata } from "@/lib/site-metadata";
import UnauthorizedClient from "./UnauthorizedClient";

export const metadata = createPageMetadata({
  title: "Access Denied",
  description:
    "This Study Buddy page requires an authorised account; sign in securely or return to the homepage.",
  index: false,
});

export default function UnauthorizedPage() {
  return <UnauthorizedClient />;
}
