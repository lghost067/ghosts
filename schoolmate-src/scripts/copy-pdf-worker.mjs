// Copies the pdf.js worker into /public so it is served as a plain static file.
// Saved as .js (not .mjs) so every static host, GitHub Pages included, serves it with a JavaScript MIME type.
// Runs automatically before `dev` and `build` (see package.json), so the worker
// version always matches the installed pdfjs-dist and the path never breaks.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(dirname(require.resolve("pdfjs-dist/package.json")), "build", "pdf.worker.min.mjs");
mkdirSync(join(root, "public"), { recursive: true });
copyFileSync(src, join(root, "public", "pdf.worker.min.js"));
console.log("pdf.js worker copied to public/pdf.worker.min.js");
