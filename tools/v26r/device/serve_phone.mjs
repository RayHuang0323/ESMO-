#!/usr/bin/env node
// ============================================================================
//  tools/v26r/device/serve_phone.mjs — read-only static server for testing on a real phone (v26 device check, 2026-11-26).
//
//  Serves up to three ALREADY-BUILT folders on ONE explicit IP address:
//    5650  device check page   (--device=<dir>, built by vite.v26-device.config.mjs, base "./", served at /)
//    5653  v26 game build      (--v26=<dir>,    built by tools/c2/vite.c2-preview.config.mjs, base /ESMO-/)
//    5654  production v20 build (--prod=<dir>,  plain vite build, flags default, base /ESMO-/)
//  Rules: binds only the given IP (refuses 0.0.0.0 / :: / anything that is not an IP literal), refuses busy ports (exits, nothing half-started),
//  GET/HEAD only, no directory listing, no path traversal, SPA fallback to index.html under /ESMO-/, Cache-Control: no-store. Ctrl+C stops cleanly.
//  Usage: node tools/v26r/device/serve_phone.mjs --host=<this PC's IPv4, default 127.0.0.1> --device=<dir> [--v26=<dir>] [--prod=<dir>]
//         (optional) --ports=5650,5653,5654
// ============================================================================
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import os from "node:os";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const fail = (msg) => { console.error(`✖ ${msg}`); process.exit(2); };

const HOST = arg("host", "127.0.0.1");
if (!net.isIP(HOST)) fail(`--host must be an IP address literal (got "${HOST}")`);
if (HOST === "0.0.0.0" || HOST === "::" || /^0+(\.0+){3}$/.test(HOST) || /^[0:]+$/.test(HOST)) fail("refusing to bind all interfaces (0.0.0.0 / ::); pass this PC's own IP, e.g. --host=192.168.1.23");
const ownIps = new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map((i) => i.address));
if (!ownIps.has(HOST)) fail(`${HOST} is not an address of this PC (known: ${[...ownIps].join(", ")})`);
const [P_DEV, P_V26, P_PROD] = arg("ports", "5650,5653,5654").split(",").map(Number);

const SITES = [
  { key: "device", label: "裝置檢測頁", port: P_DEV, dir: arg("device", null), base: "/", spa: false },
  { key: "v26", label: "v26 試玩版", port: P_V26, dir: arg("v26", null), base: "/ESMO-/", spa: true },
  { key: "prod", label: "目前正式版（v20）", port: P_PROD, dir: arg("prod", null), base: "/ESMO-/", spa: true },
].filter((s) => s.dir);
if (!SITES.length) fail("nothing to serve: pass at least --device=<dir>");
for (const s of SITES) {
  s.dir = path.resolve(s.dir);
  if (!fs.existsSync(path.join(s.dir, "index.html"))) fail(`${s.key}: ${s.dir} has no index.html (build it first)`);
  if (!Number.isInteger(s.port) || s.port < 1024 || s.port > 65535) fail(`${s.key}: bad port ${s.port}`);
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json", ".bin": "application/octet-stream", ".wasm": "application/wasm", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
  ".otf": "font/otf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".ktx2": "image/ktx2", ".hdr": "application/octet-stream",
};

function handler(site) {
  return (req, res) => {
    const send = (code, body, type = "text/plain; charset=utf-8") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(req.method === "HEAD" ? undefined : body); };
    if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("Allow", "GET, HEAD"); return send(405, "read-only server"); }
    let urlPath;
    try { urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { return send(400, "bad url"); }
    if (urlPath.includes("\0")) return send(400, "bad url");
    if (site.base !== "/" && (urlPath === "/" || urlPath === site.base.slice(0, -1))) { res.writeHead(302, { Location: site.base, "Cache-Control": "no-store" }); return res.end(); }
    if (!urlPath.startsWith(site.base)) return send(404, "not found");
    const rel = urlPath.slice(site.base.length);
    const file = path.resolve(site.dir, "." + path.posix.sep + rel);
    if (file !== site.dir && !file.startsWith(site.dir + path.sep)) return send(403, "forbidden");
    let target = file;
    let st = null; try { st = fs.statSync(target); } catch { st = null; }
    if (st?.isDirectory()) { target = path.join(target, "index.html"); try { st = fs.statSync(target); } catch { st = null; } }
    if (!st?.isFile()) {
      //  SPA fallback: extension-less routes under the base get index.html; missing assets stay 404.
      if (site.spa && !path.extname(rel)) { target = path.join(site.dir, "index.html"); st = fs.statSync(target); }
      else return send(404, "not found");
    }
    const type = MIME[path.extname(target).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": st.size, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(target).on("error", () => res.destroy()).pipe(res);
  };
}

function listen(site) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(handler(site));
    srv.once("error", (e) => reject(new Error(e.code === "EADDRINUSE" ? `port ${site.port} on ${HOST} is already in use (${site.key}); refusing to start` : `${site.key}: ${e.message}`)));
    srv.listen({ host: HOST, port: site.port, exclusive: true }, () => resolve(srv));
  });
}

const servers = [];
try {
  for (const s of SITES) servers.push(await listen(s));
} catch (e) {
  for (const srv of servers) srv.close();
  fail(e.message);
}
const urlOf = (s) => `http://${HOST.includes(":") ? `[${HOST}]` : HOST}:${s.port}${s.base}`;
console.log(`serving read-only on ${HOST} (Ctrl+C to stop)`);
for (const s of SITES) console.log(`  ${s.label.padEnd(10, "　")} ${urlOf(s)}    ← ${s.dir}`);
const dev = SITES.find((s) => s.key === "device"), v = SITES.find((s) => s.key === "v26"), p = SITES.find((s) => s.key === "prod");
if (dev && (v || p)) console.log(`  手機打開這個網址即可： ${urlOf(dev)}${v || p ? `?${[v ? `v26=${encodeURIComponent(urlOf(v))}` : "", p ? `prod=${encodeURIComponent(urlOf(p))}` : ""].filter(Boolean).join("&")}` : ""}`);

let stopping = false;
const stop = (sig) => {
  if (stopping) return; stopping = true;
  console.log(`\n${sig}: stopping…`);
  let left = servers.length;
  for (const srv of servers) { srv.close(() => { if (--left === 0) { console.log("stopped"); process.exit(0); } }); srv.closeAllConnections?.(); }
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
