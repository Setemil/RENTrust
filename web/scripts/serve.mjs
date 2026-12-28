// Serves a built web app on a host such as Railway: the main site (web/dist, `npm run build`) or,
// with SITE=admin, the staff site (web/dist-admin, `npm run build:admin`). Then `npm start`.
// Public pages (/, /terms…) have their own HTML file, written by scripts/prerender.mjs. Any other
// path (/app/listings…) gets the empty app page and the app's router takes over. Plain Node, no packages.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const DIST = fileURLToPath(new URL(process.env.SITE === "admin" ? "../dist-admin" : "../dist", import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
// Set NOINDEX=true on staging, so search engines never list the test site. The staff site is
// never indexed.
const NOINDEX = process.env.NOINDEX === "true" || process.env.SITE === "admin";

// What a path that isn't a file gets. On the main site it is never indexed: it is a signed-in
// page, a one-time link or a mistyped address.
const APP_PAGE = join(DIST, process.env.SITE === "admin" ? "index.html" : "app.html");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".pdf": "application/pdf",
  ".webmanifest": "application/manifest+json",
};

// Text shrinks to about a third; images, fonts and PDFs are already compressed.
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".xml"]);

// The file a URL path points at (/terms is terms/index.html), or null when there isn't one in dist.
async function fileFor(urlPath) {
  const path = normalize(join(DIST, decodeURIComponent(urlPath)));
  if (path !== DIST && !path.startsWith(DIST + sep)) return null; // blocks ../ tricks
  for (const file of [path, join(path, "index.html")]) {
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) return file;
  }
  return null;
}

function send(req, res, path) {
  // Vite puts a content hash in every file name under /assets, so those can be cached for good.
  // HTML must never be cached, or visitors keep loading an old release.
  const cache = path.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
  const type = extname(path);
  const compressible = COMPRESSIBLE.has(type);
  const gzip = compressible && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  res.writeHead(200, {
    "Content-Type": TYPES[type] ?? "application/octet-stream",
    "Cache-Control": cache,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    ...(compressible && { Vary: "Accept-Encoding" }),
    ...(gzip && { "Content-Encoding": "gzip" }),
    ...((NOINDEX || path === APP_PAGE) && { "X-Robots-Tag": "noindex" }),
  });
  const file = createReadStream(path);
  if (gzip) file.pipe(createGzip()).pipe(res);
  else file.pipe(res);
}

createServer(async (req, res) => {
  try {
    const urlPath = new URL(req.url ?? "/", "http://localhost").pathname;
    const file = await fileFor(urlPath);
    if (file) return send(req, res, file);
    // A missing file with an extension (an old asset, a typo) is a real 404, not the app.
    if (extname(urlPath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    send(req, res, APP_PAGE);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad request");
  }
}).listen(PORT, () => console.log(`Serving ${DIST} on port ${PORT}`));
