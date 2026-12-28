import { SITE_URL, pages, shareImage } from "../seo";

// A public page's title, description, canonical address and link-preview tags, from seo.ts.
// React moves these into <head>; the build does the same in the HTML it writes.
export default function PageHead({ path }: { path: string }) {
  const page = pages.find((p) => p.path === path);
  if (!page) return null;
  const url = SITE_URL + page.path;

  return (
    <>
      <title>{page.title}</title>
      <meta name="description" content={page.description} />
      <link rel="canonical" href={url} />
      <meta property="og:site_name" content="RENTrust" />
      <meta property="og:type" content="website" />
      <meta property="og:locale" content="en_NG" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={page.title} />
      <meta property="og:description" content={page.description} />
      <meta property="og:image" content={SITE_URL + (page.image ?? shareImage.path)} />
      <meta property="og:image:alt" content={page.image ? page.title : shareImage.alt} />
      <meta name="twitter:card" content={page.image ? "summary" : "summary_large_image"} />
      {page.facts && (
        // "<" is escaped so no text can ever close the script tag early.
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(page.facts).replace(/</g, "\\u003c") }} />
      )}
    </>
  );
}
