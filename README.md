# MeetQR — Meeting Contact QR Code Generator

**Your contact, one scan away.** A browser-based app for sharing contact details in meetings via a unique QR code.

## Saved Parameters

Only the name and mobile number are required.

1. **Name** and **mobile number**
2. **WhatsApp chat link** (on by default) and an optional WhatsApp name
3. **Job title, company, email, website and LinkedIn link** (all optional)
4. **Unique QR ID** (`MEET-XXXX-XXXX`), which identifies the saved profile and its signing key. Offline contacts leave it out.

Choose a country, then enter the local mobile number (for example, India and `98765 43210`). The calling code appears automatically beside the number. Country-specific national prefixes are handled when converting the number, and links and exports always use the complete international number. A full `+` number is also accepted when it matches the selected country. Saved profiles retain their country; older profiles infer it from the stored international number when possible.

LinkedIn links must use HTTPS and belong to `linkedin.com` or one of its subdomains. Shared contact cards validate the complete international number and LinkedIn URL again before offering contact actions.

## Formats, privacy and recipient saving

- **vCard 3.0 (default):** Startup, Clear and Load Sample use vCard. The QR carries a contact file directly, so reading the contact does not require loading the HTTPS card. Contact-import support depends on the scanner and phone.
- **Optional HTTPS card:** Encodes the fields and Unique ID in a URL fragment (`https://<your-site>.vercel.app/card.html#d=...`). The browser reads the fragment locally; fragments are not part of the HTTP request to the host. Opening this card requires internet access to load the app.
- **Local profiles:** Saved profiles are stored in this browser’s local storage (up to 100). At the limit, saving a new profile is refused and nothing is removed. The application code builds QR payloads and downloads locally, without a contact-upload endpoint or analytics integration. Anyone who receives the QR or its link can read its contents; the encoding is not encryption.
- **External actions:** WhatsApp, LinkedIn and the phone’s contact app operate under their own privacy settings. Contact syncing may send saved details to the recipient’s provider. This is why MeetQR does not promise that details are never sent to any server.
- **Other formats:** MECARD, LinkedIn URL Only, Plain Text and JSON are also available.

## Optional signed HTTPS cards

Select Signed HTTPS and click Generate. Edits invalidate the preview until you generate again.
Save the profile to reuse its ID and signing key in this browser and on this origin.
Unsigned HTTPS links still open with an unsigned label. Offline vCard and downloaded
contact files carry no signature. Signed links open on the generating site, so use
the public HTTPS site for sharing. Local or protected previews are for testing only.

The versioned fragment uses `#s2=body.publicKey.signature` with unpadded base64url.
The UTF-8 JSON body is an ordered array of ID, name, international phone,
WhatsApp name, LinkedIn URL, sender-reported UTC date, email, company, job title,
website and `1` or `0` for the WhatsApp link. Missing optional fields are empty strings.
Earlier `#s1=` cards, which hold only the first six fields, still verify. Web Crypto ECDSA
P-256/SHA-256 signs `MeetQR#s2=body.publicKey`. Recipients verify the signature
and validate contact fields before showing actions. The comparison code is the
first 80 bits of SHA-256 of the raw public key, displayed in grouped Base32.

Compare the full code in person or through a previously trusted number. A signature
does not prove identity, freshness or confidentiality. A replacement card can
have a valid signature from another key. Check the site address too. There is
no registry, expiry or revocation. Previously shared copies remain readable.

Non-exportable private keys are stored by QR ID in IndexedDB separately from
contact profiles. Deleting a saved contact or clearing the form does not erase
keys. Clear site data to remove all keys and profiles. There is no key recovery.
Anyone using this browser profile or controlling the site can use its keys.

Production and local preview apply the same CSP and no-referrer policy.
Keep analytics, remote scripts and contact logging off both routes.

## Backup and restore

`backup.js` makes and reads the backup file; `app.js` shows the preview. The file is JSON: `{ app, kind, version, created, contacts, checksum }`. The checksum is the SHA-256 of `JSON.stringify(contacts)`. It detects damage and hand edits, but does not prove who made the file.

- Each contact is a saved profile, unchanged. `signedLink` holds the original signed card link, byte for byte. Signing keys are never in the file.
- `signed-link.js` is the one check behind Save, Backup and Restore. It verifies the signature, then compares only the fields the link covers (`SIGNED_FIELDS` in `signing.js`, which `sign` and `verify` also read). If they differ, the contact is kept without the link and marked `needsSignedCard`. Nothing is signed again automatically.
- Opening the page runs the same check on saved contacts. It marks a contact whose link doesn't match and hides the link, but deletes nothing. Save and Backup drop it.
- **Dropping a link does not revoke copies already shared.** They still open and verify, with the details they were signed with.
- A signed link is stored when a signed card is generated for a saved contact, or when a contact is saved while its signed card is showing. Links made before this feature were not stored.
- One malformed contact, a wrong checksum or an unknown version rejects the whole file, and nothing is written. A restore is one write, after the user confirms the preview.
- Contacts are matched by ID. The preview unticks contacts that are saved with different details, or saved under another ID.
- While the form matches a stored link, Signed web card shows that link instead of signing again. In a browser without the original key, changed details are signed with a new key, and the page says that the comparison code is different.
- After changing the file's contents, raise `VERSION` in `backup.js` and keep reading older versions. Version 2 added `needsSignedCard`.
- Save adds a contact, then clears the form's ID so the next person is a new contact. The card, its code and the downloads stay on screen. Update appears only after Load.
- A saved name and mobile number are one person (`samePerson` in `contact.js`), ignoring case, spaces and how the number was typed. Saving that person again asks whether to update the saved contact or save a second card. If every detail matches, the saved ID and card are used again. Restore offers the same choice.
- Save is never blocked by length. Details that don't fit hide the previous code and turn off download, copy and print. The saved row is marked as too long (`lengthProblem` in `capacity.js`), separately from `needsSignedCard`. This mark is not stored, so the backup format is unchanged.
- The list marks rows that share a name and number as possible duplicates. The mark is worked out when the list is drawn, not stored, and nothing is deleted.

## Deploy to HTTPS on Vercel

MeetQR uses React, shadcn/ui, ShadTable and a Vite multi-page build. Vercel runs `npm ci` and `npm run build`, then serves the static `dist/` output. Contact data is still processed entirely in the browser; there is no application server.

1. Open PowerShell in this project folder (`d:\iitb project\QR code for sharing the address`).
2. Run:
   ```powershell
   npx vercel --prod
   ```
3. Follow the login/project prompts. Vercel will give you a live `https://...vercel.app` URL.
4. Open that `https://...vercel.app` URL to generate a vCard QR. Select HTTPS Card explicitly when you want a link to the recipient page.

## Shared engine

`contact.js` validates contacts and builds every contact format, and `qr.js` generates the codes. Neither needs a browser page (only `renderToCanvas` takes a canvas), so other channels can use the same logic. `contact.js` expects `libphonenumber-js` on `globalThis.libphonenumber`; see `tests/engine.test.cjs`.

The PNG export is at least 1,200 pixels wide. The meter on the home page (`density` in `capacity.js`) judges the finished code, never a letter count. It is red only when no code can be made. It says Fits, Almost full or Too small for a visiting card, taking the 30 mm code on a visiting card as the print size and 0.4 mm as the smallest square. In that last state the button under the actions reads "Put it on a card with a bigger code" and opens the Big QR code layout, but only when the card's own code prints well at 40 mm (`fitsBigCode`). Otherwise it reads "Put these details on a visiting card". The hint under the buttons works out a minimum print width for the code on screen, at 0.4 mm a square and 2 cm or more overall. No page states a fixed size, because none has been backed by a print test.

## Visiting cards and ID cards

`visiting-card.html` and `id-card.html` make two-sided cards and save them as PDFs for a print shop. `cards.js` holds the layouts and needs no page; `print.js` runs the two pages.

- Each card is one list of shapes in millimetres. The preview (SVG) and the PDF both draw from it, so they match.
- Sizes: visiting card 85.6 × 54 mm (CR80), ID card 54 × 86 mm, each with 3 mm bleed. On visiting cards, text, logo and QR code stay at least 4.5 mm inside the cut edge. Colours are CMYK, text is outlined, and QR codes are 100% black. Logos and photos stay RGB.
- QR squares must be at least 0.4 mm wide, or the page refuses to save and names the fields to shorten. A code that can't be made is explained in its own place on the card.
- An ID card's QR code carries the office number, not the holder's own. Layouts must not resemble government IDs.
- Outlined text uses the Figtree files in `fonts/`, which cover English letters only. Other scripts need a shaping engine such as HarfBuzz.
- The fonts are inlined in the script because the security policy blocks network requests.
- After changing a layout, run `node site/make-card-images.mjs` to redraw the two cards on the home page.

The header and footer of every page are in `site/header.html` and `site/footer.html`.

## Search and AI discovery

The public address lives in `site/site.json`. The build puts it into every page, `robots.txt`, `sitemap.xml` and `llms.txt`. When the address changes, also update `PRODUCTION_CARD_URL` in `app.js` (a test checks that they match) and replace `public/meetqr-website-qr.png`, which encodes the old address. Keep the old address online, because shared web cards point to it.

- Update `lastmod` in `site/sitemap.xml` and `dateModified` in a guide only when that page's content changes.
- When adding a page, add it to `vite.config.ts`, `site/sitemap.xml` and `site/llms.txt`.
- `robots.txt` allows every crawler. `card.html` stays out of search through its `noindex` tag, because it shows shared contacts.
- `llms.txt` is optional. Google ignores it.

## Development checks

The static build bundles React, TanStack Table, shadcn/ui and `libphonenumber-js` locally. It makes no external lookup when processing a contact or searching the table. The test-only `jsqr` dependency independently decodes the generated QR payloads.

```sh
npm ci
npm test
npm run build
npm run preview
```

Use `npm run dev` for development. The original `index.html` and `card.html#d=...` routes are retained in production. Opening the source HTML directly is no longer supported; use the development server or built preview.

The table and theme come from [coros-hq/shadcn-table-library](https://github.com/coros-hq/shadcn-table-library), installed with:

```sh
pnpm dlx shadcn@latest add https://www.shad-table.dev/r/data-table.json https://www.shad-table.dev/r/shadtable-theme.json
```

The installed block in `src/components/tables/data-table/` is adapted to real contact fields, accessible sorting, one scrolling list and empty/no-results states. `src/contacts-table.tsx` connects it to local profiles; no example contacts are shipped. `src/buttons.tsx` connects standard shadcn controls to the existing form and preserves native form submission, link attributes and disabled states. MIT attribution for ShadTable is in `vendor/shadtable-LICENSE`.

The regression suite covers the original six formats, signed payload verification, country selection, saved-profile compatibility, unsafe LinkedIn links and vCard export. Browser UAT and phone-camera/contact-import checks are separate. Phone metadata validates number format and possible length, not ownership or whether a WhatsApp account exists.

Saved contacts are limited to 100 profiles on the current device, and a deleted profile can be restored with Undo for 10 seconds. Search and sort change only the table view; Load restores a contact to the QR form and Delete removes that profile from local storage. Narrow screens show the name, number and actions only.
