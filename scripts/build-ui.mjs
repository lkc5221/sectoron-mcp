import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [template, css, bundle] = await Promise.all([
  readFile(path.join(root, "web/news-app.html"), "utf8"),
  readFile(path.join(root, "web/news-app.css"), "utf8"),
  build({
    absWorkingDir: root,
    entryPoints: ["web/news-app.js"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    legalComments: "none",
    loader: { ".png": "dataurl" },
  }),
]);
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = template.replace("/* SECTORON_STYLES */", () => css).replace("/* SECTORON_APP */", () => js);
await mkdir(path.join(root, "src/generated"), { recursive: true });
const destination = path.join(root, "src/generated/news-app.html");
let previous;
try { previous = await readFile(destination, "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
if (previous !== html) await writeFile(destination, html);
console.log(`${previous === html ? "Unchanged" : "Built"} SECTOR ON News UI (${Buffer.byteLength(html).toLocaleString()} bytes)`);
