# Standalone build and in-UI WordPress download

Phase 8 patterns for taking the explorer out of the artifact: a deployable Vite
app, and an accessible "Download WordPress" button that hands the WordPress export to
whoever has access. Password protection (client and admin passwords, checked on the
server) is in `access-levels.md`; the Divi JSON export is in `divi-export.md`.

Use this when the user wants to host or share the explorer, or offer the WordPress
files from inside the UI.

## Why a standalone build

A claude.ai artifact has no filesystem and no `.env`, so real env vars and real
file downloads do not exist there. Wrapping the explorer in a Vite + React project
makes both real, and the build is plain static files that drop on any static host.

```
{project}-standalone/
├─ index.html              brand favicon baked in; noindex for private previews
├─ vite.config.js
├─ admin.html              admin entry (only with access levels; see access-levels.md)
├─ middleware.js           server password check (only with access levels)
├─ vercel.json             no-store on the HTML pages
├─ .env                    SITE_PASSWORD / ADMIN_PASSWORD (never committed; never VITE_)
├─ .env.example            documented template
├─ public/downloads/       the WordPress zips, bundled so the button works offline
│  ├─ {theme}-theme-base.zip
│  ├─ {theme}-core.zip
│  └─ {theme}-wordpress-full.zip
└─ src/
   ├─ main.jsx             client entry: mounts with the client's features
   ├─ mount.jsx            shared mount (fonts, pageshow reload, createRoot)
   ├─ App.jsx              explorer + toolbar (Export to Divi, Log out, ...)
   ├─ divi.js              Divi export, pure JS (shared with scripts/divi-batch.mjs)
   ├─ WordPressDownload.jsx
   └─ admin/               admin entry, every direction, the audit
```

Keep the explorer component artifact-safe: it must not import anything outside the
artifact allow-list and must not reference `import.meta`. Put JSZip and anything
build-specific in standalone-only files (`WordPressDownload.jsx`, `mount.jsx`). Expose the
active direction from the explorer with a tiny optional callback prop so `App.jsx`
can react without surgery:

```jsx
// explorer.jsx (optional onDirectionChange prop, no-op in the artifact)
export default function TemplateExplorer({ onDirectionChange } = {}) {
  // ...
  useEffect(() => { onDirectionChange?.(template); }, [template, onDirectionChange]);
}
```

## Password protection

Use `access-levels.md`: a client password and an admin password, checked by server
middleware before any file is sent, with admin-only work in its own bundle and folders.
Do not ship a password inside the client bundle (`VITE_*` variables are inlined into the
page's code and anyone can read them). On a static host with no server code, use the
host's own password protection for a single shared password and do not deploy the admin
build there.

## In-UI WordPress download button

A button in the standalone UI that downloads the WordPress theme and plugin, with
the theme tailored to the direction currently on screen. Tailoring is optional and
must degrade gracefully.

Mechanics:

1. Bundle the WordPress zips in `public/downloads/` so they ship with the build and
   need no backend.
2. The theme zip contains an overridable `inc/default-direction.php`. To tailor,
   fetch the base theme zip, patch that one file's returned slug with JSZip
   (dynamically imported so it only loads on click), and re-zip.
3. On any failure, fall back to downloading the untouched base zip (which defaults
   to the first direction, switchable in the Customizer).

```jsx
async function downloadTheme(dir) {
  try {
    const buf = await (await fetch(url("theme-base.zip"))).arrayBuffer();
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buf);
    const path = "{theme}/inc/default-direction.php";
    zip.file(path, `<?php if(!function_exists('imw_default_direction')){function imw_default_direction(){return '${dir}';}}`);
    saveBlob(await zip.generateAsync({ type: "blob" }), `{theme}-theme-${dir}.zip`);
  } catch {
    window.location.href = url("theme-base.zip"); // graceful fallback
  }
}
```

Add `jszip` to dependencies. The plugin and the full bundle are plain static
downloads (no tailoring needed).

### Accessibility requirements (non-negotiable for this control)

Usability for whoever has access is the priority. The dialog must:

- Use real `<button>` elements, not clickable divs.
- Be a labelled dialog (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`,
  `aria-describedby`).
- Move focus into the dialog on open and return it to the trigger on close.
- Close on Escape and on backdrop click; trigger exposes `aria-haspopup` /
  `aria-expanded`.
- Announce progress and completion through an `aria-live="polite"` status region.
- State the install order (plugin first, then theme) inline so the user can act
  without leaving the dialog.
- Name which direction the download is tailored to, and keep the note that all
  directions ship and are switchable in the Customizer.

## Verify before delivering

- `npm install && npm run build` must succeed; confirm `public/downloads/` lands in
  `dist/downloads/`.
- JSZip should appear as its own lazy chunk (only loaded on click).
- With access levels: run the checks in `access-levels.md` (Verify before delivering).
- All on-screen and README copy follows the no-em-dash rule.
