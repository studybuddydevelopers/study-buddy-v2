import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";

assert.notEqual(process.getuid(), 0);
assert.ok(!existsSync("/usr/local/lib/node_modules/npm"));
accessSync(".next/cache", constants.W_OK);
await import("next");
const client = new PrismaClient();
await client.$disconnect();
const pixel = await sharp({ create: { width: 1, height: 1, channels: 3, background: "red" } }).png().toBuffer();
assert.ok(pixel.length > 0);

// Exercise text, fonts and the PDF input device with generated data only.
function rewrite(input) {
  const pdf = execFileSync("gs", [
    "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-dCompatibilityLevel=1.7",
    "-sDEVICE=pdfwrite", "-dDetectDuplicateImages=true", "-dCompressFonts=true",
    "-sOutputFile=-", "-",
  ], { input, timeout: 20000, env: { PATH: process.env.PATH, LANG: "C", LC_ALL: "C" } });
  assert.equal(pdf.subarray(0, 8).toString(), "%PDF-1.7");
  assert.ok(pdf.subarray(-32).includes("%%EOF"));
  return pdf;
}
rewrite(rewrite("%!PS\n/Helvetica findfont 12 scalefont setfont 25 25 moveto (Test) show showpage\n"));
console.log("Non-root Next, Prisma, image processing and PDF reconstruction verified.");
