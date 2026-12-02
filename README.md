# MeetQR — Meeting Contact QR Code Generator

A zero-backend, privacy-first web application for sharing contact details in meetings via a unique QR code.

## Saved Parameters

1. **Name of the Individual**
2. **Mobile Number**
3. **WhatsApp Name**
4. **LinkedIn Profile Link**
5. **Unique QR ID** (`MEET-XXXX-XXXX`)

Enter mobile numbers with `+` and the country code (for example, `+91 98765 43210`). Spaces, parentheses, dots and hyphens are accepted; links and exports use the normalized international number. LinkedIn links must use HTTPS and belong to `linkedin.com` or one of its subdomains. These checks also apply when opening a shared contact card.

## How Privacy & Recipient Saving Work (Zero Server Storage)

- **Shareable HTTPS Card (Default):** Encodes all 4 fields + Unique ID into the URL `#hash` fragment (`https://<your-site>.vercel.app/card.html#d=...`). Because `#hash` fragments are never transmitted to any server over HTTP, **zero personal data is ever stored or seen by Vercel**.
- **Works in Every Phone Camera:** When the recipient scans the QR code with Samsung Camera, iPhone Camera, or Google Lens, it opens [card.html](card.html) over HTTPS, displays the contact details, and lets the recipient tap **Save to Phone Contacts (Google / Apple)** for approval.
- **Offline Contact Formats:** Also includes **vCard 3.0**, **MECARD**, **LinkedIn URL Only**, **Plain Text**, and **JSON**.

## Deploy to HTTPS on Vercel

1. Open PowerShell in this project folder (`d:\iitb project\QR code for sharing the address`).
2. Run:
   ```powershell
   npx vercel --prod
   ```
3. Follow the login/project prompts. Vercel will give you a live `https://...vercel.app` URL.
4. Open that `https://...vercel.app` URL to generate your QR code — every QR code generated there will automatically point to `https://...vercel.app/card.html#d=...`.

## Development checks

The app has no runtime dependencies. The test-only `jsqr` dependency independently decodes the generated QR payloads.

```sh
npm ci
npm test
```

The regression suite covers all six formats, unsafe LinkedIn links, international phone validation and vCard export. Browser UAT and phone-camera/contact-import checks are separate from these automated tests.
