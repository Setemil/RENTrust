// The last step of `npm run build`: writes each public page (src/seo.ts) as its own HTML file,
// so search engines and link previews get the real title and text without running the app.
// Also writes app.html (the empty page every other address gets), robots.txt and sitemap.xml.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const DIST_SSR = fileURLToPath(new URL("../dist-ssr", import.meta.url));
const { pages, render, SITE_URL } = await import(new URL("../dist-ssr/prerender.js", import.meta.url));

const ROOT = '<div id="root"></div>';
const TITLE = /<title>.*?<\/title>/;
const shell = await readFile(join(DIST, "index.html"), "utf8");
if (!shell.includes(ROOT) || !TITLE.test(shell)) throw new Error("index.html no longer has the root element or title this script fills in");
await writeFile(join(DIST, "app.html"), shell);

for (const page of pages) {
  const html = render(page);
  // React puts the tags that belong in <head> first.
  const head = html.match(/^(?:<title>.*?<\/title>|<(?:meta|link)\b[^>]*>)*/)[0];
  if (!head.includes("<title>") || !head.includes('rel="canonical"')) throw new Error(`${page.path} has no <PageHead>`);
  const body = html.slice(head.length);
  // Functions, so a "$" in the text isn't read as a replacement pattern.
  const filled = shell
    .replace(TITLE, () => (page.headOnly ? html : head))
    .replace(ROOT, () => (page.headOnly ? ROOT : `<div id="root">${body}</div>`));
  await mkdir(join(DIST, page.path), { recursive: true });
  await writeFile(join(DIST, page.path, "index.html"), filled);
}

const urls = pages.map((p) => `  <url><loc>${SITE_URL}${p.path}</loc></url>`).join("\n");
await writeFile(join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
// Nothing is disallowed: a crawler has to fetch a page to see its "noindex" (scripts/serve.mjs).
await writeFile(join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
await rm(DIST_SSR, { recursive: true, force: true });
console.log(`Wrote ${pages.length} public pages, app.html, robots.txt and sitemap.xml`);
