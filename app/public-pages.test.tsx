import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Home from "./page";
import NotFound from "./not-found";
import ErrorScreen from "./error";
import AuthStateProvider from "@/components/AuthStateProvider";

vi.mock("./ClientLayoutWrapper", () => ({ useUser: () => false }));

it("offers working signup and feature links on first render and reserves illustration space", () => {
  const html = renderToStaticMarkup(<Home />);
  expect(html).toContain('href="/sign-up"');
  expect(html).toContain('href="#features"');
  expect(html).toContain('id="features"');
  const images = html.match(/<img\b[^>]+>/g) ?? [];
  expect(images).toHaveLength(4);
  for (const image of images) {
    expect(image).toMatch(/width="[1-9]\d*"/);
    expect(image).toMatch(/height="[1-9]\d*"/);
  }
  expect(html).toMatch(/fetchpriority="high"/i);
});

it("offers immediate ways home and to support after missing or failed routes", () => {
  const missing = renderToStaticMarkup(<NotFound />);
  expect(missing).toContain('href="/contact-us"');
  expect(missing).toContain('href="/"');
  const failed = renderToStaticMarkup(
    <AuthStateProvider initialIsAuthenticated={false}>
      <ErrorScreen error={new Error("private diagnostic")} retry={vi.fn()} />
    </AuthStateProvider>
  );
  expect(failed).toContain("Try Again");
  expect(failed).toContain('href="/"');
  expect(failed).not.toContain("private diagnostic");
});

it("ships the advertised share preview as a 1200 by 630 PNG", () => {
  const png = readFileSync("public/images/study-buddy-preview.png");
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
