// Assemble Vercel static output (dist/) from the single-source-of-truth dashboard & design folders.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATIC_SRC = path.join(ROOT, "agv_brain", "dashboard", "static");
const DESIGN_SRC = path.join(ROOT, "design");
const PRESENTATION_SRC = path.join(ROOT, "presentation");
const OUT = path.join(ROOT, "dist");

// Match server.py's allowlist of web file types (never copy Python scripts or secret files)
const ALLOWED_EXT = new Set([".html", ".js", ".css", ".svg", ".json", ".png", ".jpg", ".webp", ".woff2", ".mp4", ".md"]);

function copyFiltered(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "print") continue;
      copyFiltered(srcPath, dstPath);
    } else if (entry.isFile() && ALLOWED_EXT.has(path.extname(entry.name).toLowerCase())) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// Root entry & PWA files
for (const rootFile of ["index.html", "manifest.json", "sw.js"]) {
  fs.copyFileSync(path.join(STATIC_SRC, rootFile), path.join(OUT, rootFile));
}

// /static/*, /design/*, and /presentation/*
copyFiltered(STATIC_SRC, path.join(OUT, "static"));
copyFiltered(DESIGN_SRC, path.join(OUT, "design"));
if (fs.existsSync(PRESENTATION_SRC)) {
  copyFiltered(PRESENTATION_SRC, path.join(OUT, "presentation"));
}

// Ensure vendor bundles are present with pinned SHA-256 integrity
const VENDORS = [
  ["mqtt.min.js", "https://unpkg.com/mqtt@5.10.4/dist/mqtt.min.js", "0d5d035815d2a462e6edf0f86ab91f7a5d563a36b40e9760e4ee452618f7c45e"],
  ["supabase.min.js", "https://unpkg.com/@supabase/supabase-js@2.49.1/dist/umd/supabase.js", "fcbf015d9a51eb5f481bcbf4248fdf9d61401d6317d08a9fb09af7d71896a395"],
];
for (const [fileName, cdnUrl, expectedSha] of VENDORS) {
  const outPath = path.join(OUT, "static", "vendor", fileName);
  if (!fs.existsSync(outPath)) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const res = await fetch(cdnUrl);
    if (!res.ok) throw new Error(`Failed to fetch ${fileName}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const actual = crypto.createHash("sha256").update(buf).digest("hex");
    if (actual !== expectedSha) throw new Error(`${fileName} SHA-256 mismatch: ${actual}`);
    fs.writeFileSync(outPath, buf);
  }
}

// Verify inline <script> hashes match vercel.json Content-Security-Policy
const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
const cspHeader = vercelCfg.headers
  ?.flatMap((h) => h.headers || [])
  .find((h) => h.key.toLowerCase() === "content-security-policy")?.value || "";

const indexHtml = fs.readFileSync(path.join(STATIC_SRC, "index.html"), "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
for (const match of indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  const sha = `'sha256-${crypto.createHash("sha256").update(Buffer.from(match[1], "utf8")).digest("base64")}'`;
  if (!cspHeader.includes(sha)) {
    throw new Error(`Missing inline script hash ${sha} in vercel.json Content-Security-Policy`);
  }
}

console.log("Built Vercel static bundle into dist/");
