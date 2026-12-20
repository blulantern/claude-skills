# Access levels: client and admin passwords

An option for a hosted (standalone) explorer: one password for the **client**, another
for the **admin** (the agency team). It is checked on the server before any file is sent, so
the admin password and the admin-only work never reach a client's browser.

Use this whenever the user asks to password-protect the POC, mentions client vs admin (or
"regular" vs admin) access, or wants some directions, the audit or the exports hidden from
the client.

## Contents
- What each role sees (default)
- When protection is on, and when it is off
- Build split: two entry points, admin-only paths
- The server check (Vercel Routing Middleware)
- The same check in `vite` and `vite preview`
- Log out, and Back after logging out
- A claude.ai artifact has no server
- Verify before delivering

## What each role sees (default)

| | Client password | Admin password |
|---|---|---|
| Page | `/` (`index.html`) | `/admin.html` (signing in as admin lands here; `/` redirects) |
| Directions | only those the client should review (for example one source's directions) | every direction, grouped by source |
| Brief, audit and recommendations | hidden | shown on the direction picker |
| Site Preview, layouts, review options, viewport, colors, notice bar | yes | yes |
| Component Library tab | hidden | yes |
| Selections | hidden | yes |
| **Export to Divi** (and other exports) | hidden | **yes, on by default** |
| Log out | yes | yes |

These are defaults. Keep the role-to-feature choice in one place (props passed at mount,
below) so moving a feature between roles is a one-line change. The feature split above
needs no question, but **which directions the client sees** does: if the request does not
say, ask (for example "all of them", "only the recommended one", "only one source's").
Follow any split the user names instead of the defaults.

## When protection is on, and when it is off

- **Off** until a password is set: with no `SITE_PASSWORD` and no `ADMIN_PASSWORD` in `.env`,
  local development runs open, so testing is easy.
- **On a deployed site it fails closed:** when the middleware runs and neither password is
  set, it answers 503 "locked because its password has not been set up yet". A forgotten
  environment variable never publishes the admin build.
- The two passwords must differ. The client password is checked first, so if both match,
  that password only gives client access.
- **Never use `VITE_` names for these.** Vite inlines `VITE_*` values into the page's code.
  The passwords are read only by the server (`process.env`). Say this in `.env.example` and
  in a comment in the middleware.

```
# .env.example  (copy to .env; on Vercel add the same names in Project Settings > Environment Variables, then redeploy)
# Do not add a VITE_ prefix: that would put the passwords in the page's code.
# Client access: the directions chosen for the client
SITE_PASSWORD=
# Admin access: every direction, the audit, the Component Library and Export to Divi. Must differ from SITE_PASSWORD.
ADMIN_PASSWORD=
```

## Build split: two entry points, admin-only paths

The client bundle must not contain admin data, not even hidden behind a flag.

```
index.html          -> src/main.jsx        mount({ covers: CLIENT_SOURCES })
admin.html          -> src/admin/main.jsx  mount({ covers: ALL_SOURCES, Brief, tools: true })
src/mount.jsx       shared: font link, pageshow reload, createRoot(<App {...props} />)
src/admin/          admin-only data (every direction), Brief/audit component
public/img/admin/   admin-only images (and admin/divi/ copies for the Divi export)
```

- `src/main.jsx` must never import from `src/admin/`. Put that rule in a comment at the top
  of the file.
- **Any path containing "admin" is admin-only.** The middleware refuses those paths for a
  client, so admin code and images live under `admin` folders and the admin JS bundle is
  emitted to `assets/admin/`:

```js
// vite.config.js (build part)
build: {
  rollupOptions: {
    input: { main: "index.html", admin: "admin.html" },
    output: { entryFileNames: (c) => (c.name === "admin" ? "assets/admin/[name]-[hash].js" : "assets/[name]-[hash].js") },
  },
},
```

- `App` takes the role's features as props (`covers`, `Brief`, `tools`) and renders only
  what it was given. With one source, the picker drops the source filter and grouping.

## The server check (Vercel Routing Middleware)

`middleware.js` at the project root runs before every file (pages, scripts, images). Web
standard APIs only, so it also runs inside Vite (next section).

```js
const COOKIE = "poc_access", DAYS = 7, enc = new TextEncoder();
// Client first, so matching passwords only give client access
const passwords = () => [["client", process.env.SITE_PASSWORD], ["admin", process.env.ADMIN_PASSWORD]].filter(([, p]) => p);
const hmacKey = (pw) => crypto.subtle.importKey("raw", enc.encode(pw), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const message = (role, exp) => enc.encode(`poc-access:${role}:${exp}`);

// "client", "admin" or null. Cookie: <role>.<expires>.<hex HMAC keyed by that role's password>
async function signedInAs(req) { /* parse cookie, reject if expired, verify HMAC with that role's password */ }
// Compares by HMAC, so timing says nothing about the password
async function roleFor(given) { /* for each [role, pw]: verify HMAC(pw, pw) against `given` */ }
// Decode repeatedly first, so /%61dmin.html counts; undecodable paths are treated as admin
function isAdminPath(path) {
  try { for (let next; (next = decodeURIComponent(path)) !== path;) path = next; } catch { return true; }
  return path.toLowerCase().includes("admin");
}

export default async function middleware(request) {
  if (!passwords().length) return page(503, "<p>This preview is locked because its password has not been set up yet.</p>");
  const url = new URL(request.url);
  if (url.pathname === "/sign-out") return go(url, "/", { value: "", maxAge: 0 });
  if (request.method === "POST") {
    const match = await roleFor(String((await request.formData().catch(() => null))?.get("password") ?? ""));
    if (!match) return form(401, "That password is not right. Try again.");
    const expires = Date.now() + DAYS * 864e5;
    const sig = toHex(await crypto.subtle.sign("HMAC", match.key, message(match.role, expires)));
    return go(url, match.role === "admin" ? "/admin.html" : "/", { value: `${match.role}.${expires}.${sig}`, maxAge: DAYS * 86400 });
  }
  const role = await signedInAs(request);
  if (!role) return form(401);
  if (role === "admin") return url.pathname === "/" || url.pathname === "/index.html" ? go(url, "/admin.html") : undefined;
  if (isAdminPath(url.pathname)) return form(403, "This page needs the admin password.");
  // returning nothing lets the request through
}
```

Details that matter:

- `go()` answers 303 with `cache-control: no-store` and sets two cookies: the signed
  `HttpOnly; SameSite=Lax` session (plus `Secure` on https), and a harmless
  `poc_signed_in=1` marker the page can read to show **Log out**. The marker grants nothing.
- The password page is a small self-contained HTML form: labelled input with
  `autocomplete="current-password"`, an error with `role="alert"` and `aria-invalid`,
  visible focus, `noindex` (meta and `x-robots-tag`), and the project name only.
- Changing a password (and redeploying) signs out everyone who used it, because the HMAC
  key is the password.
- `vercel.json` sets `Cache-Control: no-store` on `/`, `/index.html` and `/admin.html`.
- Preview deployments on Vercel may sit behind Vercel Authentication as well; say so.
- Other hosts: the same logic ports to Netlify Edge Functions or a Cloudflare Worker. A
  static host with no server code cannot do two roles safely; use the host's own password
  protection for one shared password and do not ship the admin build there.

## The same check in `vite` and `vite preview`

Mount the middleware as a Vite plugin so local runs behave like production when `.env`
sets a password:

```js
import { defineConfig, loadEnv } from "vite";
import gate from "./middleware.js";

const passwordGate = ({ SITE_PASSWORD, ADMIN_PASSWORD }) => {
  const mount = (server) => {
    if (!SITE_PASSWORD && !ADMIN_PASSWORD) return;          // open locally until a password is set
    process.env.SITE_PASSWORD = SITE_PASSWORD || "";
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD || "";
    server.middlewares.use(async (req, res, next) => {
      try {
        const chunks = []; if (req.method === "POST") for await (const c of req) chunks.push(c);
        const answer = await gate(new Request(new URL(`http://${req.headers.host}${req.originalUrl}`), {
          method: req.method, headers: Object.entries(req.headers).filter(([k, v]) => typeof v === "string" && !k.startsWith(":")),
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        }));
        if (!answer) return next();
        res.writeHead(answer.status, { ...Object.fromEntries(answer.headers), "set-cookie": answer.headers.getSetCookie() });
        res.end(await answer.text());
      } catch (e) { next(e); }
    });
  };
  return { name: "password-gate", configureServer: mount, configurePreviewServer: mount };
};
// loadEnv prefers values already in process.env: clear them first, or an edited .env is ignored on restart
const env = (mode) => { delete process.env.SITE_PASSWORD; delete process.env.ADMIN_PASSWORD; return loadEnv(mode, process.cwd(), ""); };

export default defineConfig(({ mode }) => ({
  plugins: [react(), passwordGate(env(mode))],
  server: { headers: { "Cache-Control": "no-store" } },
  preview: { headers: { "Cache-Control": "no-store" } },
  // build: two inputs, as above
}));
```

Restart the dev server after editing `.env` or the middleware; a restart during an edit can
leave the old cookie logic running.

## Log out, and Back after logging out

- A **Log out** link (`/sign-out`) in the explorer toolbar and on the direction picker,
  shown only when the `poc_signed_in` marker cookie is present:

```jsx
export const signedIn = () => { try { return /(?:^|;\s*)poc_signed_in=1/.test(document.cookie); } catch { return false; } };
const LogOutLink = () => (signedIn() ? <a href="/sign-out" style={chip}><LogOut size={14} />Log out</a> : null);
```

- The browser's back-forward cache can show the explorer again after logging out. In
  `mount.jsx`, when signed in, reload a page restored from that cache once the marker is gone:

```js
if (signedIn()) window.addEventListener("pageshow", (e) => { if (e.persisted && !signedIn()) window.location.reload(); });
```

## A claude.ai artifact has no server

A published artifact cannot check passwords, and a password inside the artifact's code is
readable by anyone who can open it. When the explorer also lives on claude.ai:

- Keep the artifact private (it starts private to its owner) and publish the **admin**
  build there only for the owner's own use.
- Share the hosted, password-protected build with the client, not the artifact.
- Never put either password in artifact code.

## Verify before delivering

Run against `vite preview` with `.env` set, and again on the deployed site:

1. Every path (including `/assets/...` and `/img/...`) returns 401 without a password.
2. Client password: only the client's directions; no audit, Component Library, Selections or
   Export to Divi; 403 on `/admin.html`, `/%61dmin.html`, `/assets/admin/...`, `/img/admin/...`.
3. Admin password: lands on `/admin.html`; every direction, the audit and all tools.
4. Wrong password: 401 with the error message. Neither password set (deployed): 503.
5. Log out from the toolbar and from the picker; Back then shows the password page.
6. HTML responses carry `cache-control: no-store`.
7. The client bundle (`dist/assets/*.js`, not `assets/admin/`) contains no admin direction
   names, audit text or passwords: grep it.
8. Report a weak or short client password to the user rather than silently keeping it.
