"use client";

import Heading1 from "@/components/Heading1";
import Paragraph from "@/components/Paragraph";
import Button from "@/components/Button";
import { useTransition } from "react";
import { useUser } from "./ClientLayoutWrapper";

interface ErrorProps {
  error: Error;
  retry: () => void;
}

export default function GlobalError({ error, retry }: ErrorProps) {
  const [retrying, startRetry] = useTransition();
  const user = useUser();

  return (
    <div className="flex flex-col justify-center items-center text-center min-h-[77svh]">
      <Heading1 gutter="sm">Something went wrong</Heading1>

      <Paragraph variant="muted">
        We encountered an unexpected error while loading this page.
        You can try again, or return to the home page.
      </Paragraph>

      {process.env.NODE_ENV === "development" && (
        <Paragraph
          variant="error"
          size="sm"
          className="break-all text-red-600"
        >
          {error?.message}
        </Paragraph>
      )}

      <div className="flex flex-wrap justify-center gap-4 mt-4">
        <Button
          variant="neutral"
          size="md"
          onClick={() => startRetry(retry)}
          loading={retrying}
        >
          {retrying ? "Retrying…" : "Try Again"}
        </Button>

        <Button
          variant="primary"
          size="md"
          href={user ? "/dashboard" : "/"}
        >
          Go Home
        </Button>
      </div>
    </div>
  );
}
