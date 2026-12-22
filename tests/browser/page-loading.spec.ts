import { expect, noPageOverflow, test } from "./support";

test("page loading mark fits the available width and stays square", async ({ page }) => {
  await page.goto("/page-loading");
  const loading = page.getByRole("status", { name: "Loading page" });
  const mark = loading.locator('[role="img"]');
  await expect(mark).toBeVisible();

  for (const width of [320, 375, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await noPageOverflow(page);
    const available = await loading.evaluate((element) => {
      const style = getComputedStyle(element);
      return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });
    const box = await mark.boundingBox();
    expect(box?.width).toBeCloseTo(Math.min(400, available), 0);
    expect(box?.height).toBeCloseTo(Math.min(400, available), 0);
  }
});
