import { expect, noPageOverflow, test } from "./support";

test("login feedback waits for blur and clears on correction", async ({ page }) => {
  await page.goto("/login");
  const input = page.getByLabel("Email or Phone Number");
  await input.focus();
  await input.fill("student");
  await expect(input).not.toHaveAttribute("aria-invalid", "true");
  await input.blur();
  await expect(input).toHaveAccessibleDescription("Enter a valid email or phone number");
  await input.fill("student@example.test");
  await expect(input).not.toHaveAttribute("aria-invalid", "true");
});

test("signup accepts Enter and ignores repeated submissions during a slow request", async ({ page }) => {
  let requests = 0;
  let respond!: () => void;
  const response = new Promise<void>((resolve) => { respond = resolve; });
  await page.route("**/api/v1/signup", async (route) => {
    requests++;
    await response;
    await route.fulfill({ status: 503, json: { message: "Please try again." } });
  });
  await page.goto("/sign-up");
  const first = page.getByLabel("First Name");
  await first.focus();
  await expect(first).not.toHaveAttribute("aria-invalid", "true");
  await first.fill("Test");
  await page.getByLabel("Last Names").fill("Learner");
  await page.getByLabel(/^Email/).fill("test@example.test");
  await page.getByLabel("Phone Number").fill("08000000000");
  await page.getByLabel("Date of Birth").fill("2000-01-01");
  await page.getByLabel(/^Password/).fill("Example-test-only!");
  const confirm = page.getByLabel("Confirm Password");
  await confirm.fill("Example-test-only!");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  try {
    await confirm.press("Enter");
    await expect(page.getByRole("button", { name: /Creating account/i })).toBeDisabled();
    await confirm.press("Enter");
    await page.locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect.poll(() => requests).toBe(1);
  } finally {
    respond();
  }
  await expect(page.getByRole("alert")).toHaveText("Please try again.");
  await expect(page.getByRole("button", { name: "Create Account" })).toBeEnabled();
  expect(requests).toBe(1);
});

test("reset request supports retry and stays disabled through the success redirect", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/v1/reset-password", (route) => {
    requests++;
    return requests === 1 ? route.abort() : route.fulfill({ json: { ok: true } });
  });
  await page.goto("/forgot-password");
  const email = page.getByLabel(/^Email/);
  await email.fill("learner@example.test");
  await email.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Check your connection");
  await expect(email).toHaveValue("learner@example.test");
  await email.press("Enter");
  await expect(page.getByText("Password reset requested.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request sent" })).toBeDisabled();
  await email.press("Enter");
  await expect(page).toHaveURL(/\/check-email$/);
  expect(requests).toBe(2);
});

test("password update handles keyboard validation and unavailable auth safely on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/reset-password/update?type=recovery&token_hash=fixture");
  await page.getByLabel("New Password").fill("Example-test-only!");
  const confirm = page.getByLabel("Confirm Password");
  await confirm.fill("Different");
  await confirm.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Passwords do not match.");
  await confirm.fill("Example-test-only!");
  await confirm.press("Enter");
  // The fixture deliberately throws if the UI tries to contact live auth.
  await expect(page.getByRole("alert")).toContainText("try again");
  await expect(page.getByRole("button", { name: "Update Password" })).toBeEnabled();
  await noPageOverflow(page);
});
