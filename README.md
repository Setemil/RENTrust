# RENTrust

RENTrust is a verified, account-gated rental marketplace for Nigeria. It connects verified individuals and organisations looking for residential homes, short-lets and office space with verified landlords and authorised agents. It then carries the deal through interest approval, inspection, a lawyer-reviewed tenancy agreement, licensed payment settlement and ongoing rent management.

RENTrust is meant to be transaction and tenancy infrastructure, not just a listings portal. Every rental runs through this trust loop:

```
Verified user → Verified property → Landlord terms → Verified interest
→ Character assessment → Landlord decision → Controlled inspection
→ Agreement → Secure payment → Managed tenancy
```

The full product, architecture and business specification is in [`RENTrust_Developer_Architecture_Business_Model_Workflow.docx`](RENTrust_Developer_Architecture_Business_Model_Workflow.docx). The MVP backend flow and ERD are in [`RENTrust_MVP_Backend_Flow_and_ERD.excalidraw`](RENTrust_MVP_Backend_Flow_and_ERD.excalidraw).

## How it works

1. **Account and verification.** Property seekers sign up as an individual (KYC) or an organisation (KYB) before they can open the marketplace. Landlords and agents verify their identity and their ownership or mandate before listing. Properties are verified separately from the people who list them.
2. **Gated marketplace.** Unauthenticated visitors only see public pages. Listings, landlord details, saved searches and every later step need a verified account, and this is enforced on the server.
3. **Landlord terms and interest.** A seeker reads and accepts the landlord's terms, and the exact version accepted is stored. Only then can they show interest.
4. **Character report.** Each interest triggers a report from an approved provider. Landlords see only the minimum necessary information, every access is logged, and report content is never sent over SMS.
5. **Landlord decision.** The landlord approves or rejects. Approval opens inspection scheduling. Rejection notifies the seeker.
6. **Inspection.** An admin assigns an inspection officer, who conducts the visit and files a report.
7. **Agreement and payment.** The agreement is generated from lawyer-reviewed, versioned templates and signed by both parties. Payment goes through a licensed provider that splits settlement between the landlord and the RENTrust platform fee.
8. **Tenancy and rent management.** Rent schedules, reminders 90/60/30/14 days before rent is due, receipts, a ledger, renewals and defaults. Where needed, a landlord can instruct legal recovery, which is routed to qualified legal practitioners.

## Roles

| Role | Summary |
| --- | --- |
| Property seeker (individual / organisation) | Verify, search, accept terms, show interest, inspect, sign, pay, manage tenancy |
| Landlord | Verify ownership, subscribe, list, set terms, review reports, approve or reject, manage rent |
| Agent / property manager | Verify authority, list mandated properties, manage enquiries |
| Inspection officer | Accept assignments, conduct inspections, submit reports |
| Verification officer / moderator | Review KYC, KYB, properties and listings |
| Finance admin | Subscriptions, fees, settlement and reconciliation |
| Legal / recovery officer | Instructed notices and recovery matters |
| Super admin | Configuration, roles, permissions, audit |

## Revenue model

Listing subscriptions, featured listings, transaction platform fees, optional rent-management fees, inspection fees (if charged) and legal-recovery fees. Every fee is disclosed before a party agrees to it.

## Repository layout

```
RENTrust/
├── web/        Landing page and signed-in app (Vite + React + TypeScript)
├── server/     API (Express 5 + TypeScript + Prisma + PostgreSQL)
├── RENTrust_Developer_Architecture_Business_Model_Workflow.docx
└── RENTrust_MVP_Backend_Flow_and_ERD.excalidraw
```

### `web/`: landing site and app

The public landing page (`/`) introduces RENTrust, its founders (About us) and links to sign-up. It is designed as a set of numbered survey-plan sheets. The signed-in app (`/app`, plus `/login` and `/signup`) keeps the same colours, type and square, ruled look, but without the sheet frames. App code lives in `web/src/app/`: shared UI in `ui.tsx`, `Form.tsx` and `Traverse.tsx`, and one file per area in `pages/`.

```
web/src/
├── content.ts          All page copy, nav, form options and CONTACT_EMAIL
├── App.tsx             Section order and each sheet's scale
├── styles/             tokens.css (colours, type, spacing) and base.css
├── lib/motion.ts       useMotion: GSAP + ScrollTrigger setup with a reduced-motion guard
├── components/         Sheet, TitleBlock, WaitlistForm, Header, Footer, Logo, Button styles
│   └── plan/           Survey drawings: ParcelPlan (hero), OverlapPlan, shared marks and geometry
└── sections/           Hero, Checks, Steps, Landlords, Closing
```

- Change wording in `content.ts`. Components only render it.
- Animations use GSAP through `useMotion`. They only run when the visitor allows motion, and the markup's default is always the finished state.
- Every section is wrapped in `Sheet`, which draws the frame, the sheet number and the scale bar.
- Bearings and distances on the hero plot are calculated from its corner points in `plan/geometry.ts`, so editing the shape keeps the labels correct.
- The About section's mission, vision, services and commitments are in `about`, and the founders' names, photos, bios, portfolios and emails are in `team`, both in `web/src/content.ts`. Photos go in `web/public/team/`. A founder with a bio gets a page at `/team/<slug>` (`app/pages/Founder.tsx`).
- Design rules and tokens are recorded in [`DESIGN.md`](DESIGN.md). Product context is in [`PRODUCT.md`](PRODUCT.md).

### `server/`: API

Express 5 with Prisma 7 on PostgreSQL, JWT auth. The MVP covers the trust loop up to inspection: account checks (email, Dojah identity and CAC checks), property and listing verification with a GPS pin, document uploads and a QR code, versioned landlord terms, show interest with an introduction to the landlord, approve/reject, and inspections by approved officers. Agreements, payments and tenancy come next.

```
server/
├── index.ts, app.ts, routes.ts   Start-up, the Express app, and one line per feature
├── features/      One folder per feature, each with routes.ts and handlers.ts:
│                  auth, account, properties, marketplace, interests, officers, inspections, notifications, admin
├── shared/        Small tools every feature uses: db, errors, input checks, auth guards, audit, notify
├── prisma/        schema, migrations and seed (test accounts and listings)
└── scripts/       smoke test and audit-chain check
```

New to the server? Read [`server/README.md`](server/README.md). It explains how a request flows, how to add a feature, and the rules the code follows. Run `npm run smoke` after any change: it exercises every feature against a throwaway database.

| Area | Routes (all under `/api/v1`; everything except sign-in needs a signed-in account) |
| --- | --- |
| Sign-in (no account needed) | `POST /auth/register`, `POST /auth/login`, `POST /auth/password/forgot`, `POST /auth/password/reset` |
| Account checks | `GET /account/status`, `POST /account/otp/send`, `POST /account/otp/verify`, `POST /account/consents`, `POST /account/verification` |
| Marketplace | `GET /listings`, `GET /listings/:id`, `POST /listings/:id/terms/accept`, `POST` / `DELETE /listings/:id/save` |
| Landlord / agent | `GET` / `POST /properties`, `GET` / `PATCH /properties/:id`, `PUT /properties/:id/terms`, `POST /properties/:id/submit`, `POST /properties/:id/availability` |
| Interests | `POST /interests`, `GET /interests/mine`, `GET /interests/received`, `GET /interests/:id`, `GET /interests/:id/report` (logged), `PATCH /interests/:id/decision`, `POST /interests/:id/withdraw` |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all` |
| Inspection officers | `POST /officers/applications`, `GET /officers/applications/mine`; staff: `GET /officers/applications`, `PATCH /officers/applications/:id` |
| Inspections | `POST /inspections`, `GET /inspections`, `GET /inspections/:id`, `POST /inspections/:id/cancel`; officer: `confirm`, `decline`, `check-in`, `photos`, `complete`, `no-show`; staff: `GET /inspections/staff`, `GET /inspections/:id/officers`, `PATCH /inspections/:id/assign` |
| Admin | `GET /admin/overview`, `GET` / `PATCH /admin/verifications`, `GET` / `PATCH /admin/listings`, `GET` / `PATCH /admin/users`, `GET /admin/interests`, `GET /admin/audit` |

Providers, and what happens without them:

- **Email:** real once `RESEND_API_KEY` and `EMAIL_FROM` are set. Email codes, password-reset links and notifications then go out through Resend. Without them, codes and links are shown on the page in test mode instead.
- **Phone codes:** real through Termii, by WhatsApp (once `TERMII_WHATSAPP_DEVICE_ID` and `TERMII_WHATSAPP_TEMPLATE_ID` are set) or SMS (once `TERMII_SENDER_ID` is set), plus `TERMII_API_KEY`. People pick WhatsApp or SMS and can switch if a code doesn't arrive. With neither route connected, the phone step shows "coming soon" and isn't required. SMS notifications are still stored as `SIMULATED`.
- **Photos and documents:** real once the three `CLOUDINARY_*` keys are set. Listing photos are public; ownership documents and inspection photos are stored privately and opened through links that expire.
- **Identity and business checks:** NIN plus a selfie, and CAC lookups, through Dojah once `DOJAH_APP_ID` and `DOJAH_SECRET_KEY` are set. A clear match verifies the account at once; anything unclear goes to staff. Without Dojah, test mode sends every check to staff. Only a masked NIN is stored, never the selfie.
- **Character report:** `features/interests/introduction.ts` writes one sentence about the renter (name, identity check, self-declared work details) and sends it to the landlord as soon as the renter shows interest.
- **Notifications:** each is stored in-app, plus an email row (sent in the background when email is connected) and an SMS row (simulated). Report content never goes in them.

## Getting started

Requirements: Node.js 20.19 or newer, npm, and PostgreSQL.

### Landing site

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check and build to web/dist
npm run dev:admin  # the staff site, http://localhost:5174 (admins only)
```

### API

```bash
cd server
cp .env.example .env   # then set DATABASE_URL and JWT_SECRET
npm install            # also generates the Prisma client
npm run db:migrate     # apply migrations
npm run db:seed        # roles, test accounts, listings, interests and inspections
npm run dev            # http://localhost:5050
```

`npm run db:reset` wipes the database, re-applies migrations and re-seeds. It deletes every account, not just the test ones.

### Deploying

The server, web app and database run on Railway. Follow [`docs/deploy-railway.md`](docs/deploy-railway.md).

### Testing the MVP

Every seeded account uses the password `rentrust-test` locally (on staging, the `SEED_PASSWORD` you set). The seed creates 28 accounts with listings, interests and inspections at every stage; [`docs/testing/seeded-accounts.md`](docs/testing/seeded-accounts.md) lists them all and what each is set up to try. The main ones:

| Account | Use it to |
| --- | --- |
| `renter@rentrust.test` | Browse, accept a landlord's terms, show interest, follow progress (starts with no interests) |
| `company@rentrust.test` | The same, as an organisation (KYB) |
| `newrenter@rentrust.test` | See the experience while an identity check is still in review |
| `landlord@rentrust.test` | Manage listings (one is waiting for review), read renters' introductions, approve or reject |
| `agent@rentrust.test` | List as an agent (mandate instead of ownership) |
| `kunle.landlord@rentrust.test` | An unopened introduction, a rejected listing to resubmit, a paused one to resume |
| `officer@rentrust.test`, `grace.officer@rentrust.test` | Approved inspection officers with visits assigned, confirmed and in progress |
| `admin@rentrust.test` | Approve identity checks, property documents, listings and officers; assign inspections; see users, interests and the audit log |

A full loop:

1. As the renter, add where you work on Profile, then show interest in a Bola Adeyemi listing.
2. As the landlord, open the introduction under Enquiries and approve.
3. As the renter, open the interest under My interests and request an inspection with two or three times.
4. As the admin, on the staff site (`npm run dev:admin`, http://localhost:5174), approve an officer under Officers, then assign them under Inspections. Any verified individual can apply at Inspections → Become an inspection officer.
5. As the officer, confirm, check in at the property (the browser asks for your location; it has to be within 150 m of the pin to confirm it), add a photo and file the report. The renter and landlord both see it under Inspections.

To test sign-up, create a new account, confirm your email with the code shown on screen, accept the terms and pass the identity check (with Dojah's sandbox test NIN, or as a manual review the admin approves without Dojah).

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | API port | `5050` (5000 is taken by AirPlay Receiver on macOS) |
| `DATABASE_URL` | PostgreSQL connection string | required |
| `JWT_SECRET` | Token signing secret | required |
| `JWT_EXPIRES_IN` | Token lifetime | `1d` |
| `CLIENT_URL` | The main web app, for links and CORS | `http://localhost:5173` |
| `ADMIN_URL` | The staff site, for links in admin emails and CORS | `http://localhost:5174` |
| `DOJAH_APP_ID`, `DOJAH_SECRET_KEY`, `DOJAH_BASE_URL` | Identity and CAC checks through Dojah | empty (staff review in test mode); `https://api.dojah.io` |
| `SEED_PASSWORD`, `ALLOW_SEED` | Password for the seeded test accounts; `ALLOW_SEED=true` lets the seed run with `NODE_ENV=production` (staging) | `rentrust-test`; off |
| `TEST_MODE` | Show codes and links on screen when they can't be sent. On locally; set `true` on a host for a beta. | on locally |
| `RESEND_API_KEY`, `EMAIL_FROM` | Real email through Resend | empty (simulated) |
| `EMAIL_REPLY_TO` | Where replies to those emails go | empty |
| `TERMII_API_KEY`, `TERMII_BASE_URL` | Phone codes through Termii | empty (simulated); base URL `https://v4.api.termii.com` |
| `TERMII_SENDER_ID` | Phone codes by SMS (an approved sender ID) | empty (SMS off) |
| `TERMII_WHATSAPP_DEVICE_ID`, `TERMII_WHATSAPP_TEMPLATE_ID` | Phone codes by WhatsApp (an approved authentication template) | empty (WhatsApp off) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Photos, documents and inspection photos | empty (uploads off) |
| `TRUST_PROXY` | How many proxies sit in front of the API. Set it to match the host (usually `1`) so rate limits and audit rows see the visitor's real IP. | `0` |

### Records and errors

- The audit log, report access log, and interest and inspection status history are append-only: the database refuses updates, deletes and truncation. Audit rows are hash-chained; run `npm run audit:verify` to check nothing was altered.
- Users, properties and listings are soft-deleted (`deleted_at`), and records that serve as evidence can't be cascade-deleted.
- Login, sign-up, codes and password reset are rate limited, request bodies are capped at 100 KB, and `helmet` sets the standard security headers. Changing or resetting a password signs out every older token.
- Every API error is `{ "error": { "code", "message", "requestId" } }`, and every response carries an `X-Request-Id` header that also appears on the audit rows the request wrote.
- Change an interest's status only through `transitionInterest` in `server/features/interests/status.ts`, and a listing's through `setListingStatus` in `server/features/properties/listing.ts`. They write the history and audit rows, and `transitionInterest` also guards against races.

## MVP build order

The working plan to the first public test, including payments and rent management, is in [`ROADMAP.md`](ROADMAP.md). The original order from the specification, section 30:

1. Authentication and account-gated marketplace
2. Individual KYC/KYB and landlord/agent verification
3. Property creation, moderation and search
4. Landlord terms module
5. Show interest and interest state machine
6. Character-report provider integration and landlord decision dashboard
7. Inspection scheduling and admin officer assignment
8. Messaging and notifications
9. Tenancy agreement engine
10. Payment and settlement integration
11. Tenancy and rent-management module
12. Admin, audit and reporting
13. Legal recovery module
14. Short-let and corporate enhancements

## Security principles

- Role-based access control on every dashboard and API, with marketplace gating enforced on the server
- Encryption in transit and at rest, and access-controlled document links
- 2FA for landlords, agents, admins and sensitive operations
- Immutable audit logs for KYC, report access, landlord decisions, inspections, agreements and payments
- Consent records for character-report processing, data minimisation, and defined retention and deletion periods
- Signed payment webhooks and idempotency keys for payment and settlement operations

## Legal note

Before launch, RENTrust's legal team needs to validate the character-report data source and lawful basis, estate-agency rules in each operating state, tenancy-document and e-signature requirements, the payment settlement structure, consumer terms and the scope of the legal recovery service. The platform should support rules that vary by jurisdiction rather than assume one workflow fits all of Nigeria.

---

© RENTrust Tech Ltd
