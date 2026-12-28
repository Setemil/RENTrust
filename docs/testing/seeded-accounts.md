# Seeded test accounts

The seed (`server/prisma/seed.ts`, data in `server/prisma/seedData.ts`) fills a local or staging database with 28 accounts, 19 properties and the interests, inspections and officer applications that connect them, so every screen on the main site and the staff site has something in it.

This page is for RENTrust staff and invited testers. The public tester guide asks people to register their own accounts; don't hand these logins to the public.

## Signing in

- **Password:** every account uses the same password. On staging it is the `SEED_PASSWORD` set on the Railway `server` service (ask the CTO). Locally, without `SEED_PASSWORD`, it is `rentrust-test`.
- **Emails** end in `@rentrust.test`. Nothing is ever delivered to them: notifications to these accounts show in the app only.
- **Staff site:** sign in with `admin@rentrust.test` or `staff@rentrust.test`.

## Running the seed

Locally: `npm run db:seed` in `server/`. On staging, from `railway ssh --service server --environment staging`:

```bash
ALLOW_SEED=true npx prisma db seed
```

It is safe to run again. Anything already there is left as it is: an account by its email, a listing by its lister and title, an interest by its renter and listing, an officer application by its applicant. So after testers have moved a story on, re-running the seed won't put it back. To start a story over on staging, someone has to remove those rows by hand. Locally, `npm run db:reset` starts everything over.

## The accounts

### Staff

| Account | Set up to try |
| --- | --- |
| `admin@rentrust.test` | Every staff queue has work: two identity checks and two sets of property documents to review, listings waiting for review, a pending officer application, an inspection to assign. Users, interests and the audit log are full. |
| `staff@rentrust.test` | A second staff account. Officer decisions and inspection assignments in the seed were made by Funmilayo, so the audit log shows two reviewers. |

### Landlords and agents

| Account | Name | Set up to try |
| --- | --- | --- |
| `landlord@rentrust.test` | Bola Adeyemi | Four listings: Yaba, Lekki Phase 1 and Gwarinpa live, Ikeja GRA waiting for review with documents unchecked. Segun's interest in Lekki is waiting for a decision. Amaka's inspection report for Yaba is in. |
| `agent@rentrust.test` | Chidi Okafor | Lists as an agent (a mandate instead of ownership). Two live Abuja listings, a short let and an office. |
| `kunle.landlord@rentrust.test` | Kunle Balogun | Fatima's introduction for Surulere is unopened: open it, then decide. The Ogba listing was sent back (rent per month vs per year): fix it and resubmit. Ojodu is paused: resume it. Akoka is waiting for review with documents already checked. |
| `ngozi.landlord@rentrust.test` | Ngozi Okonkwo | Mushin is suspended with a staff note. Magodo is marked occupied. Ikoyi and Ajah have inspections at several stages. |
| `estate@rentrust.test` | Harbour Point Properties Ltd | A company landlord (business check). Kestrel Logistics wants the Victoria Island office: decide. Also a short let in Oniru. |
| `ifeoma.landlord@rentrust.test` | Ifeoma Nwankwo | Identity check in review: her married name differs from the name on record, so staff see the mismatch. Her Ikota listing is a draft, not yet submitted. |
| `emeka.agent@rentrust.test` | Emeka Nwosu | Identity check sent back (selfie didn't match). His Ilupeju listing waits for review with the mandate unchecked. |

### Renters

| Account | Name | Set up to try |
| --- | --- | --- |
| `renter@rentrust.test` | Tolu Bakare | A clean renter, work details complete, no interests: run the full loop from the start. Two listings saved. |
| `company@rentrust.test` | Kestrel Logistics Ltd | Renting as an organisation. Interest in the Victoria Island office, waiting on the landlord. |
| `newrenter@rentrust.test` | Halima Sani | Identity check still in review. |
| `amaka.renter@rentrust.test` | Amaka Eze | Approved for the Yaba flat; the inspection report is in (minor issue with the water). |
| `segun.renter@rentrust.test` | Segun Olawale | Waiting on a decision for Lekki. Approved in Gbagada, where the officer has checked in and is mid-visit. |
| `fatima.renter@rentrust.test` | Fatima Bello | Introduction sent for Surulere; the landlord hasn't opened it yet. |
| `chinedu.renter@rentrust.test` | Chinedu Obi | Approved in Gbagada and waiting for staff to assign an officer. Approved and inspected in Magodo (now occupied). |
| `yetunde.renter@rentrust.test` | Yetunde Adebayo | Retired. Declined for Surulere. Cancelled her inspection in Gwarinpa. |
| `ibrahim.renter@rentrust.test` | Ibrahim Musa | Withdrew from Ikoyi. Approved in Ajah, officer assigned but not yet confirmed. |
| `blessing.renter@rentrust.test` | Blessing Okoro | Approved in Ikoyi, inspection confirmed for later this week. |
| `tunde.renter@rentrust.test` | Tunde Ajayi | Approved in Ajah, but the officer couldn't get in. Request a new inspection. |
| `kemi.renter@rentrust.test` | Kemi Oyelaran | Identity check sent back (date of birth didn't match). Work details not filled in. |
| `dayo.renter@rentrust.test` | Dayo Akinola | Suspended: sign-in is refused. Staff can reactivate him under Users. |
| `uche.renter@rentrust.test` | Uche Ibe | Just registered: email and phone not confirmed, terms not accepted, no checks. |

### Inspection officers

Officers register as renters and apply; approval adds the officer role.

| Account | Name | Set up to try |
| --- | --- | --- |
| `officer@rentrust.test` | Olumide Johnson | Approved for the Mainland (Lagos Mainland, Surulere, Kosofe, Shomolu, Mushin). Gbagada visit in progress: add a photo and file the report. Two reports filed (Yaba, Magodo). |
| `grace.officer@rentrust.test` | Grace Etim | Approved for Eti-Osa and Lagos Island. Confirm the Ajah visit; check in at Ikoyi; see the Ajah no-show. |
| `sadiq.officer@rentrust.test` | Sadiq Lawal | Application waiting for staff. |
| `bisi.officer@rentrust.test` | Bisi Adewale | Application rejected with a note. She can apply again. |
| `peter.officer@rentrust.test` | Peter Okon | Officer role revoked. |

## What the seed covers

- **Listings:** draft, waiting for review (documents checked and unchecked), sent back with a note, live, paused, occupied and suspended. Lagos areas from Yaba to Ajah, plus three Abuja listings, each with a GPS pin near the area's centre and landlord terms.
- **Interests:** introduction ready, awaiting decision, approved, declined and withdrawn. The earlier steps (initiated, terms accepted, identity confirmed, report requested) all happen the moment a renter shows interest, so they appear in each interest's history rather than as a status of their own.
- **Inspections:** requested, assigned, confirmed, in progress, completed, cancelled and no-show.
- **Identity and business checks:** verified, in review (with a name mismatch for staff to judge), sent back, and not started.
- **Notifications and audit log:** every step above wrote the notifications and audit rows it would have in the app. The seed's audit rows carry a request ID starting `seed-`.

## What it doesn't cover

- **Photos and documents.** Listing photos, property documents, inspection photos and business certificates live on Cloudinary, so the seed adds none. Seeded listings show without photos, and the completed inspection reports have no photos.
- **Self-employed renters.** Their business documents are Cloudinary files too, so every seeded renter is employed or retired. Register a new account to test the self-employed path.

All names, companies, phone numbers (0800 000 00xx), NINs (masked, made up), CAC numbers (RC 0000xxx) and addresses ("test address") are invented.
