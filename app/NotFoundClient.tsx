"use client";

import Button from "@/components/Button";
import { useUser } from "./ClientLayoutWrapper";

export default function NotFoundClient() {
  const user = useUser();

  return (
    <div className="mt-4 flex flex-wrap justify-center gap-4">
      <Button variant="primary" href={user ? "/dashboard" : "/"}>
        Go Home
      </Button>
      <Button variant="secondary" href="/contact-us">
        Contact Support
      </Button>
    </div>
  );
}
