"use client";

import { useRef, useState } from "react";

// A second submit can arrive before React renders the disabled button.
export function useFormSubmission() {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);

  function begin() {
    if (busy.current) return false;
    busy.current = true;
    setLoading(true);
    return true;
  }

  function finish() {
    busy.current = false;
    setLoading(false);
  }

  return { loading, begin, finish };
}
