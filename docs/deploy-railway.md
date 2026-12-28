# Deploy to Railway

RENTrust runs on Railway as one project with two environments, each with its own **database**, **server** (API), **web** app and **admin** (staff) site:

| | Production | Staging |
| --- | --- | --- |
| Deploys from | `main` | `alpha` |
| Web | `https://rentrust.ng` | `https://staging.rentrust.ng` |
| Staff site | `https://admin-prod.rentrust.ng` | `https://admin-staging.rentrust.ng` |
| API | `https://api.rentrust.ng` | `https://api-staging.rentrust.ng` |

A push to a branch redeploys whichever of the server or web folders changed, in that branch's environment. Sections 1 to 5 build one environment; do them in staging, then repeat in production with the differences in [section 6](#6-staging-and-production). Sections 7 and 8 put the domain and email on top.

Railway builds each service with `npm run build` and starts it with `npm start`, from that folder's `package.json`. The server's `start` applies any new database migrations before it starts, so database changes go out with the code. What you set up by hand is the services, a few settings and the variables.

There is no `railway.json` in the repo. Railway has deprecated those files and no longer lets new services use them, so every setting below is made in the dashboard.

## 1. Create the project and the database

1. In Railway, create a new project (**New Project → Empty project**).
2. Add the database: **Create → Database → PostgreSQL**. Railway names it `Postgres`; keep that name, because the variables below refer to it.

## 2. Add the server

1. **Create → GitHub Repo → RENTrust.** Rename the service to `server`.
2. In the service's **Settings**:
   - **Root Directory:** `/server`
   - **Branch:** `alpha` in staging, `main` in production
   - **Watch Paths:** `/server/**`, so the server only redeploys when its own folder changes
   - **Healthcheck Path:** `/api/v1/health`, so Railway only switches traffic to a new version once it answers
3. In **Variables**, add:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (a reference, so it follows the database if it changes) |
   | `JWT_SECRET` | A new long random value. Generate one with `openssl rand -base64 48`. Don't reuse an old one. |
   | `TRUST_PROXY` | `1` (Railway has one proxy in front of the app; without this every visitor shares one rate limit) |
   | `SEED_PASSWORD` | A private password for the seeded test accounts. The default is published in the README. |
   | `PORT` | `8080` |
   | `CLIENT_URL` | Fill in after step 3, with the web service's address |
   | `RESEND_API_KEY` | A Resend key with **Sending access** only |
   | `EMAIL_FROM` | `RENTrust <mail@rentrust.ng>`. The domain must be verified in Resend ([section 8](#8-email)), or every email is refused. |
   | `EMAIL_REPLY_TO` | `contact@rentrust.ng`, so replies reach a person |
   | `TERMII_API_KEY`, `TERMII_BASE_URL` | From Termii → Settings → API token. The base URL is shown on the Termii dashboard (for example `https://v4.api.termii.com`). |
   | `TERMII_SENDER_ID` | For SMS codes: a sender ID Termii has approved (Termii → Sender ID). Leave empty until it shows "active". |
   | `TERMII_WHATSAPP_DEVICE_ID`, `TERMII_WHATSAPP_TEMPLATE_ID` | For WhatsApp codes: the device ID (Termii → WhatsApp → Manage device) and the ID of an approved **authentication** template whose only variable is the code |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | From Cloudinary → Settings → API Keys |
   | `TEST_MODE` | `true` while email and SMS aren't connected. Railway sets `NODE_ENV=production` for you, which otherwise hides the on-screen codes and reset links, and nobody could confirm their email. Remove it once email and SMS work, and before real people sign up. |
4. **Settings → Networking → Generate Domain**, with port **8080**. Note the address, such as `https://server-production-1234.up.railway.app`.
5. Check it: opening that address plus `/api/v1/health` should show `{"status":"ok"}`.

## 3. Add the web app

1. **Create → GitHub Repo → RENTrust** again. Rename this service to `web`.
2. In **Settings**:
   - **Root Directory:** `/web`
   - **Branch:** `alpha` in staging, `main` in production
   - **Watch Paths:** `/web/**`
3. In **Variables**, add `PORT` = `8080`, and `VITE_API_URL` set to the server's address plus `/api/v1`, for example `https://server-production-1234.up.railway.app/api/v1`. It is baked in when the app is built, so redeploy the web service after changing it.
4. **Settings → Networking → Generate Domain**, with port **8080**.
5. Go back to the **server's** variables and set `CLIENT_URL` to the web address, starting with `https://` and with no slash at the end, for example `https://web-production-1234.up.railway.app`. Without it, the browser refuses the app's calls to the API.

### The staff site

The staff site (checks, documents, listings, officers, inspections) is built from the same `/web` folder as a second service.

1. **Create → GitHub Repo → RENTrust** once more. Rename it `admin`.
2. In **Settings**: **Root Directory** `/web`, the same **Branch** as `web`, **Watch Paths** `/web/**`, **Build Command** `npm run build:admin`.
3. In **Variables**: `PORT` = `8080`, `SITE` = `admin`, and the same `VITE_API_URL` as the web app. It is always served with `noindex`.
4. **Settings → Networking → Generate Domain**, port **8080**.
5. On the **server**, set `ADMIN_URL` to this address (no slash at the end). Admin emails link here, and the API only accepts browser calls from `CLIENT_URL` and `ADMIN_URL`.
6. On **both** `web` and `admin`, set `VITE_MAIN_URL` (the web address) and `VITE_ADMIN_URL` (this address), so each links to the other. Redeploy both.

## 4. Add the test accounts (staging only, once)

Install the Railway CLI (`npm i -g @railway/cli`), then from the repo:

```bash
railway login
```

```bash
railway link
```

```bash
railway ssh --service server --environment staging
```

Inside that shell, run:

```bash
ALLOW_SEED=true npx prisma db seed
```

It is safe to run again: it only adds what is missing. [`docs/testing/seeded-accounts.md`](testing/seeded-accounts.md) lists the accounts it creates.

The seed refuses to run without `ALLOW_SEED=true`, because Railway sets `NODE_ENV=production` in every environment. Never run the seed on a database real people use: it adds test accounts that anyone who knows the password can sign in to.

## 5. Check the whole loop

Open the web address, sign in as `renter@rentrust.test` with your `SEED_PASSWORD`, and run the full loop from the [main README](../README.md#testing-the-mvp).

## 6. Staging and production

Switch environment with the menu at the top of the Railway project. Each environment keeps its own services, settings and variables.

| Setting | Production | Staging |
| --- | --- | --- |
| **Branch** (server and web) | `main` | `alpha` |
| `DATABASE_URL` | that environment's own `Postgres` | that environment's own `Postgres` |
| `JWT_SECRET` | its own random value | a different one |
| `CLIENT_URL` (server) | `https://rentrust.ng` | `https://staging.rentrust.ng` |
| `ADMIN_URL` (server) | `https://admin-prod.rentrust.ng` | `https://admin-staging.rentrust.ng` |
| `VITE_API_URL` (web, admin) | `https://api.rentrust.ng/api/v1` | `https://api-staging.rentrust.ng/api/v1` |
| `VITE_MAIN_URL` / `VITE_ADMIN_URL` (web, admin) | `https://rentrust.ng` / `https://admin-prod.rentrust.ng` | `https://staging.rentrust.ng` / `https://admin-staging.rentrust.ng` |
| `VITE_ENV` (web) | `production` (hides the "Test site" strip) | leave unset |
| `DOJAH_APP_ID`, `DOJAH_SECRET_KEY` (server) | live keys | sandbox keys |
| `DOJAH_BASE_URL` (server) | `https://api.dojah.io` | `https://sandbox.dojah.io` |
| `EMAIL_FROM` (server) | `RENTrust <mail@rentrust.ng>` | `RENTrust Staging <mail@rentrust.ng>` |
| `RESEND_API_KEY` (server) | its own key | a different key |
| `TEST_MODE` (server) | `false` | `false` once Resend works, so testers get real emails. Phone checks show "coming soon" until Termii is connected. |
| `NOINDEX` (web) | leave unset | `true`, to keep staging out of search engines |
| Test accounts (section 4) | **never** | yes |

Production was deployed before this split. Before real people use it, check its database for `@rentrust.test` accounts. If it has them and holds nothing real, delete that `Postgres` service and add a fresh one.

**Releasing:** work lands on `alpha`, you check it on staging, then merge `alpha` into `main` with a pull request. To stop a broken build from deploying, turn on **Wait for CI** in each service's settings.

**First production admin:** sign up at `https://rentrust.ng/signup`, confirm your email, then open a shell on the production server:

```bash
railway ssh --service server --environment production
```

Inside it, run this once for each admin:

```bash
npm run admin:grant -- setemi.loye@rentrust.ng
```

## 7. The domain

`rentrust.ng` is registered with GO54. Its DNS is run by Cloudflare (free).

1. Sign up to Cloudflare with `rentrust.org@gmail.com`, then **Add a domain** → `rentrust.ng` → the Free plan.
2. In GO54, replace the domain's nameservers with the two Cloudflare shows. Wait until Cloudflare marks the domain **Active**.
3. In Railway, open each service's **Settings → Networking → Custom Domain** and add its address, with port **8080**: `rentrust.ng` (production web), `api.rentrust.ng` (production server), `staging.rentrust.ng` (staging web), `api-staging.rentrust.ng` (staging server), `admin-prod.rentrust.ng` (production staff site), `admin-staging.rentrust.ng` (staging staff site).
4. For each one, Railway shows a **CNAME** and a **TXT** record. Copy both into Cloudflare → **DNS**. Set every CNAME to **DNS only** (grey cloud). Proxying adds a second hop, which would break `TRUST_PROXY=1`.
5. Send `www` to the bare domain, because the API accepts only one web address. In Cloudflare add an **A** record `www` → `192.0.2.1`, **Proxied**, then under **Rules → Redirect Rules** use the "Redirect from WWW to root" template.
6. Update `CLIENT_URL`, `ADMIN_URL`, `VITE_API_URL`, `VITE_MAIN_URL` and `VITE_ADMIN_URL` (section 6) and redeploy. `VITE_API_URL` only takes effect when the web app is rebuilt.

## 8. Email

Two services share the domain. **Zoho Mail** holds the inboxes people read. **Resend** sends the app's own email (codes, reset links, notifications). All their DNS records go in Cloudflare.

### Inboxes (Zoho Mail)

1. Sign up for Zoho Mail's **Forever Free** plan with the custom domain `rentrust.ng`. It allows five mailboxes, read on the web or in Zoho's app. It is offered only in some data centres (the US, EU and India ones); if it isn't shown, try signing up at `zoho.eu`. For Apple Mail, Outlook or Gmail apps (IMAP), you need the paid Mail Lite plan.
2. Add the verification, **MX**, **SPF** and **DKIM** records Zoho shows. Leave Cloudflare's own **Email Routing** off: it needs the same MX records.
3. Create the mailboxes `setemi.loye@rentrust.ng` and `joel.ogbonnaya@rentrust.ng`, and turn on two-factor sign-in for both.
4. Create these as **groups** with both of you in them, and allow people outside the organisation to email them:
   - `contact@rentrust.ng`: where users write
   - `admin@rentrust.ng`: the login for business tools (GitHub, Railway, Resend, Termii, Cloudinary)
   - `social@rentrust.ng`: the login for social media accounts
5. Deliver `privacy@` and `dpo@` (published in the privacy policy) and `hello@` (the old contact address) the same way, as groups or as aliases.

Keep the logins for GO54 and Cloudflare, and Zoho's recovery address, on `rentrust.org@gmail.com`. If the domain or its DNS breaks, mail to `@rentrust.ng` stops, including the reset codes needed to fix it. Keep shared passwords and backup codes in a shared password manager.

### App email (Resend)

1. In Resend → **Domains**, add `rentrust.ng`.
2. Add the records it shows. They sit on `send` and `resend._domainkey`, so they don't clash with Zoho's. Wait for **Verified**.
3. Create two API keys with **Sending access** only, one for each environment.
4. Set `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_REPLY_TO` on each server (section 6) and redeploy.

`mail@rentrust.ng` only sends, so it needs no mailbox. The free plan allows 100 emails a day, shared by staging and production.

### DMARC

Add one **TXT** record at `_dmarc`:

```
v=DMARC1; p=none; rua=mailto:contact@rentrust.ng
```

`p=none` only reports. Once both Zoho and Resend mail passes, tighten it to `p=quarantine`.

## 9. Search engines

Each public page's title, description and share tags live in `web/src/seo.ts`. `npm run build` turns that list into one HTML file per page, `sitemap.xml` and `robots.txt`. Every other address, all of staging and the staff site are served with `noindex`.

After a release reaches production, once:

1. In [Google Search Console](https://search.google.com/search-console), add `rentrust.ng` as a **Domain** property and put the TXT record it shows in Cloudflare → **DNS**.
2. Under **Sitemaps**, submit `https://rentrust.ng/sitemap.xml`.
3. Under **URL Inspection**, enter `https://rentrust.ng/` and choose **Request indexing**.
4. In [Bing Webmaster Tools](https://www.bing.com/webmasters), import the site from Search Console.

The share image is `web/public/brand/rentrust-share.png` (1200 × 630). WhatsApp and Facebook remember old previews; Facebook's [Sharing Debugger](https://developers.facebook.com/tools/debug/) refreshes them.

## Before inviting external testers

- [ ] **Resend domain verified** ([section 8](#8-email)). Until then Resend only delivers to your own Resend account's address.
- [ ] **`RESEND_API_KEY` and `EMAIL_FROM` set** on the server. Sign up with a fresh address and check the code arrives by email, not on screen.
- [ ] **Termii (later).** Until a route is connected the phone step shows "coming soon" and isn't required. When it is: an approved sender ID for SMS, or a WhatsApp device and approved authentication template; ask Termii support to switch on the DND route; top up; confirm a phone number on staging.
- [ ] **Dojah sandbox keys set** on staging. Sign up and pass the identity check with Dojah's sandbox test NIN and any selfie.
- [ ] **Cloudinary keys set.** As a landlord, add a photo and an ownership document (a PDF) to a draft listing, then open the document from the staff site. If the PDF won't open, allow PDF delivery in Cloudinary → Settings → Security.
- [ ] **Staff site up** at `admin-staging.rentrust.ng`, with `ADMIN_URL`, `VITE_MAIN_URL` and `VITE_ADMIN_URL` set.
- [ ] **Keys never pasted anywhere public.** If a key was ever shared in a chat, a ticket or a commit, regenerate it and update the variable.
- [ ] **`TEST_MODE=false`** (or unset) once email works, so nothing is confirmed by a code shown on screen.
- [ ] **Backups:** in the Postgres service, turn on backups (Railway's **Backups** tab) so a bad migration or mistake can be undone.
- [ ] **Admin accounts** in production ([section 6](#6-staging-and-production)). On staging, the seeded `admin@rentrust.test` uses `SEED_PASSWORD`; keep that secret.

## When something goes wrong

| Symptom | Likely cause |
| --- | --- |
| The web app says it can't reach the server | `VITE_API_URL` is wrong, or the web app wasn't redeployed after setting it |
| The browser console shows a CORS error | The server's `CLIENT_URL` doesn't exactly match the web address, including the `https://` at the start |
| The server crashes saying a table "does not exist" | Migrations didn't run. Check the start command is `npm start` (not `node dist/index.js`); the log should say "All migrations have been successfully applied". |
| The server crashes right after "prisma migrate deploy" | A migration failed. Read the deploy logs; the database is left as it was. |
| An email never arrives | Open the server's logs and search `email`. `Email is OFF` at startup (and `Email code NOT sent` when someone asks for a code) names the missing variable. `email not sent` has Resend's reason. `email sent` means Resend took it: look up its `resendId` in Resend's Emails page. |
| Sign-up says "We couldn't send the email" | Resend refused it. The log line `email not sent` has Resend's reason. Usually `EMAIL_FROM` isn't on a verified domain, or the domain isn't verified yet so Resend only delivers to your own address. |
| You want only the problems | The server logs one JSON line per event. In Railway's log view, filter with `@level:error` or `@level:warn`. |
| A phone code never arrives | Search the server's logs for `phone code`. `WhatsApp codes are OFF` or `SMS codes are OFF` at startup names the missing variable. `phone code not sent` has Termii's reason, such as "Invalid Sender Id", "Insufficient balance" or "You are not set up on this route" (ask Termii to enable the DND route). `phone code sent` means Termii took it; look up its `termiiId` in Termii's message history. |
| Photos say uploads "aren't switched on" | One of the three `CLOUDINARY_*` variables is missing on the server |
| "Application failed to respond" while the logs look fine | The domain's port isn't the one the app listens on. Set `PORT=8080` and the domain's port to 8080. |
| Everyone gets "Too many attempts" at once | `TRUST_PROXY` isn't `1` |
| Refreshing an inner page gives an error | The web service isn't starting with `npm start`, so Railway is serving the files some other way |
