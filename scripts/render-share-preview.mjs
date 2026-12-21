// Run from the repository root after installing the Playwright Chromium browser.
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

async function asset(path) {
  return "data:image/svg+xml;base64," + (await readFile(path)).toString("base64");
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, offline: true });
  await page.setContent(`<!doctype html><html lang="en"><head>
    <style>
      * { box-sizing: border-box }
      body { margin: 0; background: white; color: #2a1e4d; font: 600 32px Arial, sans-serif }
      main { height: 630px; display: flex; align-items: center; padding: 0 32px 0 64px }
      section { flex: 1; z-index: 1 }
      header { display: flex; align-items: center; gap: 12px; color: #6247aa; font-size: 40px; letter-spacing: -1.5px }
      h1 { margin: 48px 0 28px; font-size: 80px; line-height: 1.02; letter-spacing: -4px }
      strong { color: #6247aa }
      p { margin: 0; line-height: 1.4; font-size: 30px; color: #102b3f; font-weight: 400 }
      aside { margin-left: -32px; width: 560px }
      aside img { display: block; width: 100% }
      footer { height: 15px; background: #6247aa; position: absolute; bottom: 0; width: 100% }
    </style></head><body>
    <main>
      <section>
        <header><img width="64" height="64" alt="" src="${await asset("public/logo-icon.svg")}">Study Buddy</header>
        <h1>Prepare for<br><strong>WAEC exams</strong></h1>
        <p>Practise questions. Take mock exams.<br>Get help from your AI tutor.</p>
      </section>
      <aside><img alt="" src="${await asset("public/images/study-buddy-students.svg")}"></aside>
    </main><footer></footer></body></html>`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  await page.screenshot({ path: "public/images/study-buddy-preview.png" });
} finally {
  await browser.close();
}
