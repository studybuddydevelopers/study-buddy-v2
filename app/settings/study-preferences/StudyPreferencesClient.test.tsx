import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import StudyPreferences from "./StudyPreferencesClient";

it("keeps both preferences unavailable until saved data arrives", () => {
  const html = renderToStaticMarkup(<StudyPreferences backHref="/settings" backLabel="Back to settings" />);
  expect(html).toContain('href="/settings"');
  expect(html).toContain("Loading study preferences");
  const switches = html.match(/<input\b[^>]*role="switch"[^>]*>/g);
  expect(switches).toHaveLength(2);
  for (const input of switches!) {
    expect(input).toContain("disabled");
    expect(input).toContain("aria-describedby");
    expect(input).toContain("aria-labelledby");
  }
  expect(html).not.toContain('role="alert"');
});
