import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
const mime = {
  ".css":"text/css; charset=utf-8", ".html":"text/html; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".mjs":"text/javascript; charset=utf-8",
  ".xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".svg":"image/svg+xml", ".png":"image/png", ".webp":"image/webp", ".woff2":"font/woff2",
};
const assets = {};
for (const item of (await readdir(dist, { withFileTypes:true })).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!item.isFile()) continue;
  const type = mime[path.extname(item.name)];
  if (!type) throw new Error("Unsupported public asset: " + item.name);
  const bytes = await readFile(path.join(dist,item.name));
  const etag = '"' + createHash("sha256").update(bytes).digest("hex").slice(0,32) + '"';
  assets["/"+item.name] = [type,bytes.toString("base64"),etag];
}
if (!assets["/index.html"]) throw new Error("Missing schedule entry page");
const rooms = await readFile(path.join(root,"worker/rooms.mjs"), "utf8");
const entry = await readFile(path.join(root,"worker/index.mjs"), "utf8");
const compiled = entry
  .replace('import { roomRequest } from "./rooms.mjs";', () => rooms.replace("export async function roomRequest", "async function roomRequest"))
  .replace('import { assets } from "./assets.mjs";', () => "const assets = "+JSON.stringify(assets)+";");
await mkdir(path.join(dist,"server"), { recursive:true });
await writeFile(path.join(dist,"server/index.js"),compiled);
console.log("Bundled "+Object.keys(assets).length+" public assets into the Sites worker.");
