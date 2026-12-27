// Focus and visibility often arrive together. Manual refreshes after a
// mutation are independent of this window.
export function needsCountRefresh(visible: boolean, pending: boolean, lastChecked: number | null, now: number) {
  return visible && !pending && (lastChecked === null || now - lastChecked >= 5_000);
}
