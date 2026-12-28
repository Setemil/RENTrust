import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router";
import PageHead from "./components/PageHead";
import SiteRoutes from "./SiteRoutes";
import type { SeoPage } from "./seo";

// Used only by the build (scripts/prerender.mjs): one public page as HTML.
export { SITE_URL, pages } from "./seo";

export function render(page: SeoPage) {
  if (page.headOnly) return renderToString(<PageHead path={page.path} />);
  return renderToString(
    <StrictMode>
      <StaticRouter location={page.path}>
        <SiteRoutes />
      </StaticRouter>
    </StrictMode>,
  );
}
