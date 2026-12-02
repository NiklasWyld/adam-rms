---
title: Sessions and persistent sign-in
---

Regular browser authentication lasts **12 hours from sign-in**, including inactivity. Web sessions are stored in the application's MySQL database (`webSessions`), not in the app container's temporary filesystem. Application container restarts and replacements retain sessions as long as the database and its volume are retained. The session data has a separately enforced 12-hour idle expiry and indexed garbage collection; a cookie alone never extends an expired authentication token.

The previous code set only the cookie lifetime. PHP file sessions could be collected after the default 1,440 seconds, and were lost when the container filesystem was replaced. Strict client-IP checks also rejected otherwise valid web tokens whenever the apparent client/proxy address changed. See the [PHP session configuration reference](https://www.php.net/manual/en/session.configuration.php).

Browser security now uses cryptographically random tokens, strict cookie-only session IDs, session-ID rotation on sign-in, HttpOnly, SameSite=Lax, Secure on HTTPS, same-origin checks, server-side token expiry and revocation. IP addresses remain audit metadata for browser sessions. Mobile JWTs retain their expiry and network binding. Account suspension/deletion continues to block access.

## Remember me

The optional checkbox enables 30 days of persistent sign-in for password, Google and Microsoft sign-in. Use it only on a trusted device. A separate selector and random validator are issued; only SHA-256 validator hashes are stored. Restoration rotates the validator under a database row lock. The immediately previous validator is accepted for at most 30 seconds to accommodate concurrent browser requests and never writes an older cookie back. Reuse outside that window revokes the family. The 30-day deadline never slides.

Logout, global token revocation, suspension, account deletion and password resets invalidate access. Password changes revoke remembered sessions; credential fingerprints also prevent restoration after password changes through other paths. Administrative impersonation cannot be restored by a remember cookie.

## Expiry without losing work

All standard authenticated pages, including the PDF upload page, share the fetch/jQuery authentication gate. A structured HTTP 401 with `error.code=AUTH` and `notExecuted=true` is emitted before an endpoint runs. Pending requests share a reauthentication dialog. The page and its edits remain loaded. Google/Microsoft sign-in can complete in a separate tab.

After sign-in, the gate checks that the account and selected business are unchanged, obtains current CSRF values and replays each refused request **once**. A session-generation header catches stale background tabs before feature CSRF checks. Permission refusals, revision conflicts, uncertain network failures and requests already executed are never automatically replayed. Existing revision checks and request IDs continue to prevent duplicate writes. Cancelling leaves edits on screen and does not report a save as successful. No drafts or credentials are written to localStorage, and there is no keep-alive timer.

Short-lived financial authorisations (for example the 30-minute invoice grant) remain limited and must be regenerated if they expire. Reauthentication does not bypass such authorisation checks.

## Deployment

1. Back up the existing database. Build the updated Docker image using the repository Dockerfile.
2. Apply `php vendor/bin/phinx migrate -e production` with the existing database environment **before** switching traffic to the new app. Migration `20261202180000` creates only session/remember tables. The container entrypoint also migrates and now stops on migration failure.
3. Replace/restart the app container. Keep the existing database volume. No new Redis service or session-volume mount is required. Rebuild devcontainers too; their build context is now the repository root.
4. Configure `ROOTURL` to the canonical **HTTPS** URL, including any public path. Secure-cookie detection uses that configured URL, not untrusted forwarding headers. Keep HTTPS at the reverse proxy and restrict direct access to the app port.
5. If real client addresses are needed for auditing/mobile IP checks, set `AUTH_TRUSTED_PROXIES` to a comma-separated allowlist of the actual proxy IPs or IPv4/IPv6 CIDRs. Leave it empty to ignore forwarding headers. Never trust arbitrary client-provided `X-Forwarded-For` or `CF-Connecting-IP` headers; proxies must sanitise the forwarding chain. Do not configure `0.0.0.0/0` or `::/0`.

Existing file-based sessions cannot survive this initial storage migration: users sign in once after the update. Later app container replacements retain their database sessions. Rollback to the old code leaves the additive tables in place and requires a fresh sign-in. Rolling the migration back deletes only session/remember data and signs users out; retain the tables until rollback is no longer needed.

Include the new tables in the normal protected database backup. They contain authentication material. Session-store or authentication-restore failures return HTTP 503; pending saves remain unsuccessful and are not blindly retried.

## Verification

Run `cd e2e && npm test` against a dedicated test database, as documented in `AGENTS.md`. Auth-specific cases are `public/auth-sessions.spec.ts`, `authenticated/auth-recovery.spec.ts` and `static/session-policy.spec.ts`. They exercise expiry using database time shifts (no 12-hour test sleep), proxy headers, cookie flags, validator rotation/replay/revocation, missing server sessions, CSRF renewal, background/parallel tabs, cancellation, and exactly-once continuation for a channel revision and a legacy note creation. Also test app container restart/replacement against a persistent database before production rollout.
