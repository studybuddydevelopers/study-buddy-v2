import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Materials from "./page";
import Questions from "./past-questions/page";
import Flashcards from "./flashcards/page";
import Textbooks from "./textbooks/page";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }) }));
vi.mock("@/lib/getBaseUrl", () => ({ getBaseUrl: async () => "https://example.test" }));

afterEach(() => vi.unstubAllGlobals());

const subject = {
  id: "bio", name: "Biology", displayName: "Biology", examCode: "WAEC-BIO", topics: [],
};

for (const [path, page] of [
  ["/materials", Materials],
  ["/materials/past-questions", Questions],
  ["/materials/flashcards", Flashcards],
  ["/materials/textbooks", Textbooks],
] as const) {
  describe(path, () => {
    it("offers a fresh request on failure and recovers on retry", async () => {
      const request = vi.fn()
        .mockResolvedValueOnce(new Response("private error", { status: 503 }))
        .mockResolvedValueOnce(Response.json({ subjects: [subject] }));
      vi.stubGlobal("fetch", request);
      const first = renderToStaticMarkup(await page());
      expect(first).toContain('role="alert"');
      expect(first).toContain(`href="${path}"`);
      expect(first).toContain("Try again");
      expect(first).not.toMatch(/No subjects|private error|prisma|seed/i);
      const retry = renderToStaticMarkup(await page());
      expect(request).toHaveBeenCalledTimes(2);
      expect(retry).not.toContain("Try again");
      expect(retry).toContain(path === "/materials" ? "Practice Questions" : "Biology");
    });

    it("reserves the empty state for an empty list", async () => {
      vi.stubGlobal("fetch", async () => Response.json({ subjects: [] }));
      const html = renderToStaticMarkup(await page());
      expect(html).toContain("No subjects are available yet");
      expect(html).not.toMatch(/prisma|seed|migrating|Try again/i);
    });

    it.each([
      () => Promise.reject(new TypeError("network failed")),
      () => Promise.reject(new DOMException("timeout", "TimeoutError")),
      async () => new Response("<html>Invalid</html>"),
      async () => Response.json({}),
      async () => Response.json({ subjects: [{ ...subject, topics: [null] }] }),
    ])("handles an unavailable or malformed response", async (request) => {
      vi.stubGlobal("fetch", request);
      expect(renderToStaticMarkup(await page())).toContain("Try again");
    });
  });
}
