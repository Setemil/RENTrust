import { about, hero, team } from "./content";
import { privacy, terms } from "./legal/documents";

// What search engines and link previews are told about each public page. The build writes one
// HTML file per page in this list and puts the same list in sitemap.xml (scripts/prerender.mjs).
// Any address not listed here is served with "noindex". To add a public page, add it here and
// put <PageHead path="…" /> in its component.

// Always production, even in a staging build: canonical addresses must name the real site.
export const SITE_URL = "https://rentrust.ng";

export type SeoPage = {
  path: string;
  title: string;
  description: string;
  // A share image other than the default card.
  image?: string;
  // Facts for search engines, as schema.org JSON-LD.
  facts?: object;
  // Forms are left out of the built HTML: sent before the app has loaded, the browser would put
  // the password in the address.
  headOnly?: boolean;
};

const organisation = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: "RENTrust",
  legalName: "RENTrust Tech Ltd",
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/brand/rentrust-icon.png`,
  email: "contact@rentrust.ng",
  description: about.body,
  areaServed: ["Lagos", "Abuja"].map((name) => ({ "@type": "City", name })),
  founder: team.map((p) => ({ "@type": "Person", name: p.name, url: `${SITE_URL}/team/${p.slug}` })),
};

const website = {
  "@type": "WebSite",
  name: "RENTrust",
  url: `${SITE_URL}/`,
  inLanguage: "en-NG",
  publisher: { "@id": organisation["@id"] },
};

export const pages: SeoPage[] = [
  {
    path: "/",
    title: "Verified homes to rent in Lagos and Abuja | RENTrust",
    description:
      "RENTrust manages the whole rental, from property search to rent management, with every renter, landlord and property verified first. Launching in Lagos and Abuja.",
    facts: { "@context": "https://schema.org", "@graph": [organisation, website] },
  },
  {
    path: "/signup",
    title: "Create an account | RENTrust",
    description: "Join RENTrust as a renter, landlord or agent. Create an account to rent or let a home, short-let or office in Lagos or Abuja.",
    headOnly: true,
  },
  {
    path: "/login",
    title: "Sign in | RENTrust",
    description: "Sign in to RENTrust to see listings, follow your interests and inspections, or manage your properties.",
    headOnly: true,
  },
  // A founder without a bio has no page yet.
  ...team
    .filter((p) => p.bio.length > 0)
    .map((p) => ({
      path: `/team/${p.slug}`,
      title: `${p.name}, ${p.short} | RENTrust`,
      description: `${p.name} is ${p.role} and co-founder of RENTrust, the marketplace for verified property rentals in Lagos and Abuja.`,
      image: p.photo,
      facts: {
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        mainEntity: {
          "@type": "Person",
          name: p.name,
          jobTitle: p.role,
          image: SITE_URL + p.photo,
          url: `${SITE_URL}/team/${p.slug}`,
          sameAs: [p.portfolio],
          worksFor: { "@type": "Organization", "@id": organisation["@id"], name: "RENTrust" },
        },
      },
    })),
  {
    path: terms.path,
    title: `${terms.title} | RENTrust`,
    description: "The terms for using RENTrust: accounts, verification, listings, and what renters, landlords and agents each agree to.",
  },
  {
    path: privacy.path,
    title: `${privacy.title} | RENTrust`,
    description: "What personal information RENTrust collects, why, who it is shared with, how long it is kept, and your rights over it.",
  },
];

export const shareImage = { path: "/brand/rentrust-share.png", alt: `RENTrust: ${hero.title}` };
