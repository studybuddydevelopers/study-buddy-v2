// Leave the local draft available after a permanent failure or five retries.
// The next edit or explicit save can try again.
export function draftRetryMs(failures: number, status?: number, retryAfter?: string | null) {
  if (failures > 5) return null;
  if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) return null;
  const delay = 2_000 * 2 ** (failures - 1);
  if (!retryAfter) return delay;
  const wait = /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1_000
    : Date.parse(retryAfter) - Date.now();
  // A timeout that overflows the browser's signed 32-bit timer fires immediately.
  if (wait > 2_147_483_647) return null;
  return Number.isFinite(wait) ? Math.max(wait, delay) : delay;
}
