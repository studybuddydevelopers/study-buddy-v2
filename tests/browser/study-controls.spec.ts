import { expect, noPageOverflow, test } from "./support";

test("a failed preference load cannot enable defaults and retry restores saved values", async ({ page }) => {
  let loads = 0;
  await page.route("**/api/v1/settings", (route) => {
    if (++loads === 1) return route.fulfill({ status: 503, json: { error: "PROVIDER_ERROR" } });
    return route.fulfill({ json: { settings: { lowDataModeEnabled: true, cloudPracticeDraftsEnabled: false } } });
  });
  await page.goto("/settings/study-preferences");
  const lowData = page.getByRole("switch", { name: "Low Data Mode" });
  await expect(page.getByRole("alert")).toContainText("Could not load study preferences");
  await expect(lowData).toBeDisabled();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(lowData).toBeEnabled();
  await expect(lowData).toBeChecked();
  expect(loads).toBe(2);
});

test("a failed optimistic preference save rolls back and retries only the intended choice", async ({ page }) => {
  const patches: unknown[] = [];
  await page.route("**/api/v1/settings", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fallback();
    patches.push(request.postDataJSON());
    if (patches.length === 1) return route.abort();
    return route.fulfill({ json: { settings: { lowDataModeEnabled: true, cloudPracticeDraftsEnabled: false } } });
  });
  await page.goto("/settings/study-preferences");
  const toggle = page.getByRole("switch", { name: "Low Data Mode" });
  await expect(toggle).toBeEnabled();
  await toggle.press("Space");
  await expect(page.getByRole("alert")).toContainText("Could not save study preferences");
  await expect(toggle).not.toBeChecked();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(patches).toEqual([{ lowDataModeEnabled: true }, { lowDataModeEnabled: true }]);
});

test("mobile tabs align with the current location and retain full touch targets", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 720 });
  for (const [path, label] of [["/progress", "Progress"], ["/chat", "Chat"]]) {
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: "Primary mobile navigation" });
    const current = nav.getByRole("link", { name: label, exact: true });
    await expect(current).toHaveAttribute("aria-current", "page");
    const indicator = nav.locator(":scope > span[aria-hidden=true] > span");
    await expect(indicator).toHaveCSS("transition-property", "none");
    const marker = (await indicator.boundingBox())!;
    const tab = (await current.boundingBox())!;
    expect(Math.abs(marker.x + marker.width / 2 - tab.x - tab.width / 2)).toBeLessThan(1);
    for (const link of await nav.getByRole("link").all()) {
      const bounds = (await link.boundingBox())!;
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
    }
    await noPageOverflow(page);
  }
});
