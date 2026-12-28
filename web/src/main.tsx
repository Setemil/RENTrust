import "@fontsource-variable/overpass";
import "@fontsource-variable/montserrat";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import SiteRoutes from "./SiteRoutes";
import "./styles/tokens.css";
import "./styles/base.css";

const root = document.getElementById("root")!;
const site = (
  <StrictMode>
    <BrowserRouter>
      <SiteRoutes />
    </BrowserRouter>
  </StrictMode>
);

// A public page arrives with its HTML already written (scripts/prerender.mjs), so React takes it
// over as it stands. Every other page starts empty.
if (root.hasChildNodes()) {
  hydrateRoot(root, site);
} else {
  // React adds its own canonical link and removes it on leaving the page. The one in the HTML would
  // stay, and phones share a page's canonical address.
  document.querySelector('link[rel="canonical"]')?.remove();
  createRoot(root).render(site);
}
