# AGC Sales Pulse

A lightweight, mobile-first sales performance dashboard powered by **Google Sheets** + **Google Apps Script** as a backend, and deployed as a static site on **Vercel** (or any static host).

---

## Project structure

```
project/
├── index.html              ← App shell (semantic HTML only)
├── css/
│   └── style.css           ← All styles (design tokens, layout, components, responsive)
├── js/
│   └── app.js              ← All logic (data fetching, rendering, utilities)
└── assets/
    ├── icons/
    │   └── icon.png        ← Favicon + Apple touch icon  ← ADD THIS FILE
    └── images/             ← Any future static images
```

---

## Quick start

### 1. Deploy the Google Apps Script

1. Open your Google Sheet.
2. **Extensions → Apps Script** — paste your server-side GAS code.
3. Click **Deploy → New deployment → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Copy the Web App URL.

### 2. Configure the front-end

Open `js/app.js` and replace the `GAS_URL` constant at the top:

```js
const GAS_URL = 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec';
```

### 3. Add your app icon

Place a square `icon.png` (512 × 512 px recommended) in `assets/icons/`.

### 4. Run locally

No build step needed — open `index.html` directly in a browser, or use any static server:

```bash
npx serve .
# or
python3 -m http.server 8080
```

### 5. Deploy to Vercel

```bash
# Install Vercel CLI once
npm i -g vercel

# From the project root
vercel
```

Vercel auto-detects a static site — no framework or build command required.

---

## Configuration reference (`js/app.js`)

| Constant | Default | Description |
|---|---|---|
| `GAS_URL` | _(your URL)_ | Google Apps Script Web App endpoint |
| `INVERSE_METRICS` | `['return rate', 'return']` | Metric name fragments where lower = better |
| `RETURN_RATE_LIMIT` | `5` | Breach threshold (%) for inverse metrics |

---

## Browser support

All modern browsers (Chrome, Safari, Firefox, Edge). iOS Safari PWA-ready (`apple-mobile-web-app-capable`).
