"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthState } from "./AuthStateProvider";
import Button from "./Button";
import FormErrorMessage from "./FormErrorMessage";

export default function SignOutButton() {
  const router = useRouter();
  const { setIsAuthenticated } = useAuthState();
  const errorId = useId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSignOut() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/v1/logout", {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Sign-out request failed.");
    } catch {
      setError("We couldn't log you out. Please try again.");
      setLoading(false);
      return;
    }

    setIsAuthenticated(false);
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        className="max-[1109px]:min-h-11"
        loading={loading}
        onClick={handleSignOut}
        ariaDescribedBy={error ? errorId : undefined}
      >
        Log Out
      </Button>
      <FormErrorMessage id={errorId} message={error} />
    </div>
  );
}
