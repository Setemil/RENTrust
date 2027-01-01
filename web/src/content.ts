export const CONTACT_EMAIL = "contact@rentrust.ng";
export const CONTACT_PHONE = "+234 812 227 2875";
// The registered address, as on the company's CAC record.
export const BUSINESS_ADDRESS = "Plot 105, Marwa Bus Stop, Lekki, Lagos State, Nigeria";

export const nav = [
  { href: "#checks", label: "How we check" },
  { href: "#steps", label: "How renting works" },
  { href: "#landlords", label: "For landlords" },
  { href: "#about", label: "About us" },
];

export const hero = {
  title: "Rent a home that's been checked.",
  slogan: "From search to keys in one single trusted process.",
  body: "RENTrust is a rental marketplace for everyone that manages the whole rental ecosystem, from property search to rent management. Every renter, landlord and property is verified first.",
};

export const checks = {
  title: "Three separate checks before anyone pays",
  body: "A listing only counts as verified where all three checks overlap.",
  items: [
    { key: "A", title: "You", body: "A quick ID check, or a business check for companies, unlocks the listings." },
    { key: "B", title: "The landlord or agent", body: "Identity confirmed, plus proof they own the property or are allowed to let it." },
    { key: "C", title: "The property", body: "Documents reviewed and the listing checked by our team before it goes live." },
  ],
};

export const steps = {
  title: "From first search to every rent day",
  items: [
    { title: "Find a verified home", body: "Browse houses, short-lets and offices from checked landlords.", unlocks: "Unlocks showing interest" },
    { title: "Show interest", body: "Accept the landlord's terms. They review your profile and approve or decline.", unlocks: "Unlocks an inspection" },
    { title: "Inspect with an officer", body: "Pick a time. A RENTrust officer meets you there and files a report.", unlocks: "Unlocks the agreement" },
    { title: "Sign and pay", body: "Sign a lawyer-reviewed agreement and pay through a licensed provider.", unlocks: "Unlocks your tenancy" },
    { title: "Live and pay rent", body: "Rent reminders, receipts and renewals stay in one place for the whole tenancy.", unlocks: "Through every renewal" },
  ],
};

export const landlords = {
  title: "For landlords and agents",
  body: "List once you're verified, hear only from verified renters, and let us manage the tenancy after they move in.",
  items: [
    { title: "Assessed applicants", body: "Review a report on each interested renter, then approve or decline." },
    { title: "Fewer wasted viewings", body: "Inspections happen only after you approve, with our officer present." },
    { title: "Rent on schedule", body: "Reminders, receipts and a payment ledger, handled for you." },
    { title: "Help if rent is late", body: "Offer a payment plan, or pass the case to a qualified lawyer." },
  ],
};

// About RENTrust, from the company profile. The mission, vision, services and commitments each
// sit behind a tab on the landing page, so the page stays short.
export const about = {
  title: "About RENTrust",
  body: "RENTrust Tech Ltd is a technology-driven real estate company redefining trust in property rentals. We connect renters with verified landlords, property owners and authorised agents, starting in Lagos and Abuja.",
  mission:
    "To make property rental transactions more accessible, transparent, secure and convenient by leveraging technology to connect verified property owners, authorised agents and prospective tenants within a trusted digital ecosystem.",
  vision:
    "To become a leading technology-driven real estate marketplace in Africa, recognised for building trust, improving property accessibility and transforming the rental experience through innovation.",
  services: [
    {
      title: "Verified property marketplace",
      body: "We provide a digital marketplace where individuals and organisations can discover residential properties, short-let apartments and commercial spaces listed by landlords and authorised agents.",
    },
    {
      title: "Property and identity verification",
      body: "We incorporate verification processes designed to establish the identity of property owners, the authority of agents and the authenticity of property information submitted to our platform.",
    },
    {
      title: "Tenant screening and assessment",
      body: "We provide a structured process for prospective tenants to complete identity verification and submit expressions of interest, enabling landlords to review relevant tenant assessment information before making their decisions.",
    },
    {
      title: "Property inspection coordination",
      body: "We organise and coordinate property inspections, including the scheduling of viewing appointments and assignment of inspection personnel, to promote a more structured property-viewing experience.",
    },
    {
      title: "Tenancy documentation",
      body: "We provide digital tenancy documentation solutions, including automated generation of tenancy agreements based on agreed rental terms and approved contractual provisions, subject to applicable laws.",
    },
    {
      title: "Property and rent management",
      body: "We offer digital tools that support landlords and property managers in managing tenancy records, monitoring rental obligations, receiving rent-due reminders and maintaining organised communication with tenants.",
    },
  ],
  commitments: {
    lead: "A property is more than a building. It is someone's home, business location, investment or place of opportunity. So we commit to:",
    items: [
      "Promote transparency in property listings and rental terms.",
      "Encourage accountability among landlords, agents and prospective tenants.",
      "Improve access to genuine property opportunities.",
      "Reduce uncertainty in the property-search and rental process.",
      "Leverage technology to simplify property and tenancy administration.",
      "Build lasting confidence between participants in the real estate ecosystem.",
    ],
  },
};

// The founders. The landing page shows each one's photo, name and title; a founder with a bio
// also gets a page at /team/<slug>, linked from "Read full bio". Photos go in web/public/team/
// (a 4:5 portrait, at least 800px tall). `bio` is a list of paragraphs; `closing` ends the page.
// `portfolio` and `email` show on both the card and the bio page.
export type Founder = {
  slug: string;
  name: string;
  role: string;
  short: string;
  credentials: string[];
  motto: string;
  photo: string;
  portfolio: string;
  email: string;
  bio: string[];
  closing: string;
};

export const team: Founder[] = [
  {
    slug: "joel-ogbonnaya",
    name: "Joel A. Ogbonnaya, Esq.",
    role: "Chief Executive Officer",
    short: "CEO",
    credentials: ["Co-Founder", "Legal Practitioner", "Entrepreneur"],
    motto: "Building trust through law, technology and innovation.",
    photo: "/team/ceo.jpg",
    portfolio: "https://ogbonnayajoel.pages.dev",
    email: "joel.o@rentrust.ng",
    bio: [
      "Joel A. Ogbonnaya is a Nigerian legal practitioner, entrepreneur and business strategist with professional interests spanning corporate and commercial law, regulatory compliance, dispute resolution, technology and business development.",
      "He holds a Bachelor of Laws (LL.B.) degree from Nnamdi Azikiwe University, and subsequently obtained his professional legal qualification from the Nigerian Law School, Abuja.",
      "His professional experience encompasses legal and compliance advisory, corporate governance, contract drafting and negotiation, regulatory risk management, commercial transactions and dispute resolution. Through his work with businesses and legal institutions, he has developed an appreciation for the importance of sound governance, transparency, accountability and effective systems in building sustainable enterprises.",
      "Beyond legal practice, Joel has demonstrated a strong interest in entrepreneurship, innovation and the application of technology to address practical business and societal challenges. His leadership experience includes serving as National Secretary of the Young Arbitrators Network, National Academic Secretary of the Christian Lawyers Fellowship of Nigeria, and Founder/President of The Maritime Society at Nnamdi Azikiwe University.",
      "As the driving force behind RENTrust Tech Ltd, Joel brings together his legal background, commercial awareness and entrepreneurial vision to build a technology-driven real estate marketplace that places trust, verification and accountability at the centre of property rental transactions.",
      "His vision for RENTrust is to contribute to a more organised and transparent property rental ecosystem in Nigeria, where landlords, authorised agents, individuals and organisations can interact with greater confidence through structured digital processes.",
      "He believes that technology should do more than make services accessible; it should improve the quality of relationships, strengthen accountability and reduce uncertainty.",
    ],
    closing: "His guiding philosophy is simple: trust should not merely be promised; it should be built into the process.",
  },
  {
    slug: "oluwasetemi-loye",
    name: "Oluwasetemi S. Loye",
    role: "Chief Technology Officer",
    short: "CTO",
    credentials: ["Co-Founder", "Software Engineer", "Product Builder"],
    motto: "Building trust into the software itself.",
    photo: "/team/cto.jpg",
    portfolio: "https://setemi-portfolio.netlify.app",
    email: "setemi.loye@rentrust.ng",
    bio: [
      "Oluwasetemi S. Loye is a full-stack software engineer with production experience across web and mobile, and professional interests spanning system architecture, databases, payment integration and the application of technology to practical, everyday problems.",
      "He holds a Bachelor of Science (B.Sc.) degree in Computer Science from Babcock University, Ilishan-Remo, where he graduated with Second Class Honours (Upper Division), and holds the IBM Software Engineering Professional Certificate. For his final-year project, he led a team of three to build TechPath, a platform of structured learning roadmaps for people entering web development, data analysis and related fields.",
      "His professional experience covers the full software lifecycle, from requirements gathering and database design to APIs, mobile and web interfaces, deployment and production support. As the sole developer of OurCityvibe, an event planning application, Setemi took the product from requirements to launch on both the App Store and Google Play, with a companion web app for ticket payments. He also builds features for a multi-platform marketplace connecting local vendors with customers in Lagos, and has supported enterprise ERP and order-management systems in production for a large telecommunications company, tracing faults through backend services and Oracle databases to their root cause.",
      "At the Enyata x Interswitch Hackathon, he co-built Kilo, a peer-to-peer solar energy trading platform, taking personal responsibility for its React and TypeScript frontend, its FastAPI middleware and an end-to-end Interswitch payment integration. Beyond engineering, Setemi is completing his National Youth Service Corps year in Lagos State, where he volunteers with the Lagos Musical Band, his Community Development Service group.",
      "As Chief Technology Officer and co-founder of RENTrust Tech Ltd, Setemi leads the design and engineering of the platform: identity and property verification, listings that only verified accounts can see, landlord approvals, inspections with officers assigned by RENTrust, and the staff site where checks and documents are reviewed. Every change on the platform is written to an append-only audit log that cannot be edited or deleted, so each decision can be traced back to who made it and when.",
      "His aim for RENTrust's technology is to make verification and accountability part of how the platform works, rather than a promise users have to take at face value, so that renters, landlords and agents can see who has been checked, when and by whom.",
      "He believes good software should make the right thing the easy thing: clear for the people who use it, honest about what it does, and simple enough for the next engineer to understand and build on.",
    ],
    closing: "His approach is simple: if the platform says something has been checked, the system should be able to prove it.",
  },
];
