// Builds the static site for GitHub Pages and copies it to ../schoolmate,
// so it is served at https://<user>.github.io/ghosts/schoolmate/ next to GhostCut.
// Usage: npm run pages   (then commit the schoolmate/ folder and push)
import { execSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "..", "schoolmate");
const basePath = process.env.PAGES_BASE_PATH ?? "/ghosts/schoolmate";

execSync("npm run build", { cwd: root, stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_BASE_PATH: basePath } });
rmSync(target, { recursive: true, force: true });
cpSync(join(root, "out"), target, { recursive: true });
console.log(`\nCopied the site to ${target} (base path ${basePath}). Commit it and push to deploy.`);
