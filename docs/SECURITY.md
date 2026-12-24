# Questline security guide

> For the current AWS preview, use the [AWS guide](AWS.md). This document records the earlier Supabase design.

**Audit · 17 December 2026 · branch `claude/security-hardening` (from `codex/b05-cloud-session` at `2862e6d`)**

This guide covers what protects Questline today, the settings to apply when it goes online, and the release checks. The [backend handoff](BACKEND-HANDOFF.md) records the full session.

## 1. How the app is protected

| Area | Protection | Checked by |
| --- | --- | --- |
| Sign-in | Google only, through Supabase Auth with PKCE. Email, SMS, password and anonymous sign-in are off. Questline never stores passwords. | `npm run test:security` |
| Admission | A Google login alone grants nothing. An administrator approves each account with `private.set_beta_admission` from the SQL editor. That function cannot be called from the API. | B02 and security SQL tests |
| Data access | Row-level security is on for every table. Guests have no table or function access. Players read only their own progress and the maps they belong to. Writes go through checked server functions, apart from a short list of a player's own settings, checks and plans. | `supabase/tests/database/security.test.sql` |
| Server functions | Every function pins an empty `search_path`. Only the 17 functions listed in the security test are callable by signed-in players. | Security SQL test, checks 5 and 6 |
| Rewards | XP, gold, goals, purchases and seasons are computed on the server. The client cannot send a balance or an XP amount. | B04 parity tests |
| Rate limits | Supabase Auth limits sign-in and token requests. Each player may start 60 new commands a minute. Excess commands get `RATE_LIMITED` (HTTP 429). Retries of earlier requests are free. | Security SQL test, checks 8 and 9 |
| Links and XSS | React escapes all text. User links render only after an `http:`/`https:` check. No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` in the app. | Code review |
| Secrets | No secret is in the repository or its history. A test fails if a key file or secret-shaped string is ever tracked. | `npm run test:security` |
| Dev server | Serves on `127.0.0.1` only. Use `npm run dev -- --host` to test from a phone on a trusted network. | Manual check |

## 2. Keys and environment variables

Every `VITE_` variable is compiled into the JavaScript that browsers download, so it is public.

| Variable | Public? | Where it goes |
| --- | --- | --- |
| `VITE_ONLINE_ENABLED` | Yes | Web build settings |
| `VITE_SUPABASE_URL` | Yes | Web build settings |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes, by design. It only identifies the project. Row-level security protects the data. The app rejects any key that does not start with `sb_publishable_`. | Web build settings |
| Supabase secret key (`sb_secret_…`) or legacy `service_role` key | **Never** | Supabase dashboard only. Questline does not need it. Never give it a `VITE_` name. |
| Database password | **Never** | Supabase dashboard or a password manager |
| Google OAuth client secret | **Never** | Supabase dashboard → Authentication → Providers → Google |

Put local values in `.env.local`, which Git ignores. Never commit `.env` files, database dumps, backups or PDFs.

**If a secret leaks** — rotate it first in the Supabase or Google console, then remove it from the code. Deleting a commit does not remove a key that was pushed. Revoke the old key, check the Auth and database logs, and record the incident in the handoff.

## 3. Settings for the hosted Supabase project

[`supabase/config.jsonc`](../supabase/config.jsonc) applies only to the local stack. Set the same values in the hosted dashboard:

- **Authentication → Providers**: enable Google only. Turn off Email, Phone and anonymous sign-ins.
- **Authentication → URL configuration**: set the site URL to the production address and list only exact callback URLs (`https://<host>/?online=callback`). No wildcards in production.
- **Authentication → Rate limits**: keep the defaults or lower them. Locally: 30 sign-ins and sign-ups, 150 token refreshes and 30 verifications per 5 minutes per IP address.
- **Authentication → Sessions**: refresh-token rotation on with a reuse interval of 10 seconds. Access tokens expire after 1 hour.
- **API settings**: expose only the `public` schema. Leave "automatically expose new tables" off.
- **Database**: leave `private.clock` empty. To change the command limit, run `update private.limits set commands_per_minute = 60;` in the SQL editor.

## 4. Headers for the web host

No host is chosen yet. Set these headers on every response once it is. They cannot be set from inside the app.

```text
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
```

Start the Content Security Policy as `Content-Security-Policy-Report-Only`. Replace `<project>` with the Supabase project reference. Check the browser console during sign-in, PDF import, the 3D cat and image uploads. Switch it to `Content-Security-Policy` once no violations appear.

```text
default-src 'self';
script-src 'self' blob: 'wasm-unsafe-eval';
worker-src 'self' blob:;
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self' data:;
connect-src 'self' https://<project>.supabase.co wss://<project>.supabase.co;
manifest-src 'self';
frame-ancestors 'none';
base-uri 'self';
form-action 'self';
object-src 'none'
```

`blob:` scripts are required by the PDF reader, which starts PDF.js from generated code. `'unsafe-inline'` styles are required by React `style` attributes. The offline single-file edition (`npm run standalone`) inlines its scripts, so do not serve it under this policy.

**Do not deploy the `dist/Questline-V*.html` archives** with the website. Publish only the files from a fresh `npm run build`. Source maps are off in production builds.

**CORS** — Questline has no API server of its own. The browser talks directly to Supabase, which handles CORS for its API. Access is controlled by the signed-in user's token and row-level security, not by the request origin.

## 5. Dependencies

`npm audit` on 17 December 2026 reported 4 moderate issues and no high or critical ones. All four are in `vite-plugin-pwa` build tooling (`workbox-build`, `glob`, `minimatch`). They run only during `npm run build` and are not in the app that users download. The fix is a major `vite-plugin-pwa` upgrade (2.0). Make it as a separate, tested change, checking the service worker and offline install.

Every listed dependency is used. Check `npm outdated` and `npm audit` before each release.

## 6. Release checklist (B08)

1. `npm test` passes, including `test:security`.
2. On the local or staging stack, `npm run test:security:local` passes and the dashboard matches section 3.
3. `select count(*) from private.clock` returns 0 in production.
4. Headers from section 4 are live. Check with the browser developer tools or a header scanner.
5. Test with three accounts: approved A and B, and unapproved C. C sees nothing. A cannot read B's progress.
6. `git log -p` and the secret test show no keys. The production publishable key is set only in the host's build settings.
