# MeetQR — Meeting Contact QR Code Generator

A zero-backend, privacy-first web application for sharing contact details in meetings via a unique QR code.

## Saved Parameters

1. **Name of the Individual**
2. **Mobile Number**
3. **WhatsApp Name**
4. **LinkedIn Profile Link**
5. **Unique QR ID** (`MEET-XXXX-XXXX`)

Choose a country, then enter the local mobile number (for example, India and `98765 43210`). The calling code appears automatically beside the number. Country-specific national prefixes are handled when converting the number, and links and exports always use the complete international number. A full `+` number is also accepted when it matches the selected country. Saved profiles retain their country; older profiles infer it from the stored international number when possible.

LinkedIn links must use HTTPS and belong to `linkedin.com` or one of its subdomains. Shared contact cards validate the complete international number and LinkedIn URL again before offering contact actions.

## How Privacy & Recipient Saving Work (Zero Server Storage)

- **Shareable HTTPS Card (Default):** Encodes all 4 fields + Unique ID into the URL `#hash` fragment (`https://<your-site>.vercel.app/card.html#d=...`). Because `#hash` fragments are never transmitted to any server over HTTP, **zero personal data is ever stored or seen by Vercel**.
- **Works in Every Phone Camera:** When the recipient scans the QR code with Samsung Camera, iPhone Camera, or Google Lens, it opens [card.html](card.html) over HTTPS, displays the contact details, and lets the recipient tap **Save to Phone Contacts (Google / Apple)** for approval.
- **Offline Contact Formats:** Also includes **vCard 3.0**, **MECARD**, **LinkedIn URL Only**, **Plain Text**, and **JSON**.

## Deploy to HTTPS on Vercel

MeetQR uses React, shadcn/ui, ShadTable and a Vite multi-page build. Vercel runs `npm ci` and `npm run build`, then serves the static `dist/` output. Contact data is still processed entirely in the browser; there is no application server.

1. Open PowerShell in this project folder (`d:\iitb project\QR code for sharing the address`).
2. Run:
   ```powershell
   npx vercel --prod
   ```
3. Follow the login/project prompts. Vercel will give you a live `https://...vercel.app` URL.
4. Open that `https://...vercel.app` URL to generate your QR code — every QR code generated there will automatically point to `https://...vercel.app/card.html#d=...`.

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

The installed block in `src/components/tables/data-table/` is adapted to real contact fields, accessible sorting, five/ten-row pagination and empty/no-results states. `src/contacts-table.tsx` connects it to local profiles; no example contacts are shipped. `src/buttons.tsx` connects standard shadcn controls to the existing form and preserves native form submission, link attributes and disabled states. MIT attribution for ShadTable is in `vendor/shadtable-LICENSE`.

The regression suite covers all six formats, country selection, saved-profile compatibility, unsafe LinkedIn links and vCard export. The React suite checks control rendering, disabled-state transitions, form submission, secure links, table filtering/sorting/pagination and stable row-action identity. Browser UAT and phone-camera/contact-import checks are separate. Phone metadata validates number format and possible length, not ownership or whether a WhatsApp account exists.

Saved contacts remain limited to 10 profiles on the current device. Search, sort and pagination change only the table view; Load restores a contact to the QR form and Delete removes that profile from local storage. The table is horizontally scrollable on narrow screens.
