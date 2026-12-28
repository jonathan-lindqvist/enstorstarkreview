# Security

Security verification for the web app and rules for security-sensitive helpers and image handling.
The general trust-boundary requirements live in AGENTS.md.
Part of the agent guidance in [AGENTS.md](../../AGENTS.md).

## OWASP ASVS 5.0 Level 2

The web app targets all applicable Level 1 and Level 2 requirements in [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en).
The assessment scope includes the browser, SvelteKit routes and workflows, `/api/v1`, and the security controls the app relies on at reverse proxies, shared caches, storage, and external-service interfaces.
Native iOS and Android client code is outside the web assessment scope.

### Development and review

1. Identify the changed trust boundaries, data flows, and deployment settings.
   Use the [pinned requirements CSV](https://raw.githubusercontent.com/OWASP/ASVS/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv) to find relevant rows with `L` of `1` or `2`.
   Read the full requirement for conditions that apply at Level 2, including conditions in Level 1 rows.
2. Cite the applicable IDs in the `v5.0.0-<chapter>.<section>.<requirement>` format.
   Record security decisions required by those controls in the owning docs and verify separately that the implementation enforces them.
3. Use regression tests for changed application behavior and inspect effective configuration for controls enforced by the environment.
   Cover each affected web and API entry point when they share the rule.
   Start with the [architecture rule-to-test index](../architecture.md#rule-to-test-index) and the [deployment guide](../deployment.md) to find existing evidence.
4. In the PR summary or review findings, link to evidence that addresses the cited controls and note any failures or missing verification.
   Limit a change review to affected controls and record wider gaps for follow-up.

- For review authorization, `v5.0.0-8.2.2` covers access to individual resources.
  Check anonymous draft denial and editor access against the documented collaborative policy at the affected entry points.
- For image upload limits, `v5.0.0-5.1.1` calls for documented upload rules, and `v5.0.0-5.2.1` calls for enforceable limits.
  Check the documented file types, extensions, size limits before and after decoding, and handling of unsafe files.
  Use accepted and rejected size cases across the affected upload routes to verify enforcement.
- For session termination, `v5.0.0-7.4.1` covers invalidation after expiry or revocation.
  Verify that later requests with the terminated session are rejected through the affected cookie or bearer flows.
- For private response caching, `v5.0.0-14.2.2` covers server-side caches and `v5.0.0-14.3.2` covers browser caching.
  Use app tests for response headers, then inspect the applied proxy/CDN rules and check responses through that environment with separate authenticated and anonymous test clients.
  See [response caching and sessions](#response-caching-and-sessions) for the app's cache policy.

### Full assessment

Record the app revision, environment, components in scope, and verification methods.
Review every Level 1 and Level 2 requirement from the pinned CSV and record its ID, result, repeatable evidence or applicability rationale, and any follow-up.

- **Pass** when the evidence covers the whole applicable requirement in the assessed scope.
- **Fail** when evidence shows an unmet requirement.
- **Unverified** when the necessary evidence is missing, including when effective deployment configuration is unavailable for controls such as TLS or shared caching.
- **Not applicable** when the requirement's conditions do not apply, with a rationale grounded in the scoped functionality or configuration.

Use the existing test database and mocked delivery for regression tests, and redact secrets and private data from evidence.
Report unresolved failures and unverified controls as gaps.
A Level 2 conformance claim requires passing evidence for every applicable Level 1 and Level 2 requirement in the stated scope.
See [OWASP's assessment and reporting guidance](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x04-Assessment_and_Certification.md).

## Security-sensitive helpers

`server/audit.ts` records every sensitive action (outcomes: attempt/success/failure/denied/rate_limited) and **never throws** — audit failures are swallowed so they can't break a request.
`server/rate-limit.ts` throttles logins per-IP and per-username using an atomic MongoDB aggregation-pipeline upsert (8 attempts / 15 min window/block).
The upsert binds the normalized key preview as literal text because aggregation updates evaluate expressions.
`server/request.ts` only trusts `x-forwarded-for` / `x-real-ip` when `TRUST_PROXY=true`.
Login (`/login`) hashes even for unknown usernames to avoid timing leaks; credential verification lives in `server/login/credentials.ts`.
Login and `scripts/create-user.js` share `server/login/policy.js`.
The Docker build bundles the policy into the standalone account command.

## Outbound provider redirects

Nominatim, Photon, Discord, and both FCM requests reject redirects and use their existing transport failure paths (`v5.0.0-15.3.2`).
Use the direct provider endpoint for each configured URL.
After rollout, verify direct success from redacted results of normal traffic.
Use mocked providers for automated tests and keep webhook URLs, assertions, access tokens, and device tokens out of verification records.

## Web request origins

Kit 3 checks even bodyless mutations before hooks, including native logout.
The Kit plugin in `vite.config.ts` uses `csrf.trustedOrigins: ['*']` so [the request hook](../../src/hooks.server.ts) can enforce the policy by matched route.
Keep this setting paired with [the request policy](../../src/lib/server/request-policy.ts).
The hook classifies each request once and uses that decision for origin checks, authentication, page rendering and response caching.
In production every web method except GET, HEAD and OPTIONS requires an exact match between `Origin` and the server request origin, regardless of content type.
A missing, null or foreign origin returns a private, non-cacheable 403 before cookies, session activity, quotas or body parsing.
The hook uses SvelteKit's matched route ID to keep every `/api/` endpoint bearer-only, including URLs with percent-encoded letters in the API prefix (`v5.0.0-6.3.4`).
These requests skip all cookie reads, including page preferences.
The API fallback also matches bare `/api`, which retains the web origin policy along with unmatched requests.
Keep the public Host intact at the HTTPS proxy and verify the external origin before rollout.
The [hook tests](../../src/hooks.server.test.ts), [enhanced form tests](../../tests/framework-upgrade.test.ts) and [built Bun server test](../../tests/adapter-node.test.ts) cover these boundaries for `v5.0.0-3.5.1`, `v5.0.0-3.5.3` and `v5.0.0-7.4.1`.

### Caddy verification

The production app listens on the shared `caddy_net` Docker network without a published port.
For a direct [Caddy HTTP upstream](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults), the relevant site block can be as small as this.

```caddyfile
enstorstark.se {
	reverse_proxy enstorstarkreview-app:3000
}
```

Keep the browser's `Origin` header unchanged, including when it is absent.
The installed `adapter-node` package defaults to HTTPS and reads the public `Host`, which must remain `enstorstark.se`.
The app's `TRUST_PROXY` controls client IP lookup only.
Keep port 3000 private and ensure only trusted proxies supply the client IP used by rate limits.

Run these checks through the public HTTPS endpoint with no cookies, credentials or redirect following.
Use the staging hostname when testing before rollout.

```bash
site=https://enstorstark.se
curl -q -sS -o /dev/null -w '%{http_code}\n' -X POST -H "Origin: $site" "$site/logout"
curl -q -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://foreign.example' "$site/logout"
curl -q -sS -o /dev/null -w '%{http_code}\n' -X POST "$site/logout"
```

Expect `303`, `403` and `403` in order.
The first request redirects to the homepage without signing anyone out because no session is supplied.
If it returns `403`, check the public hostname and scheme seen by the app.
If a rejected request redirects, check for a proxy rule that inserts or rewrites `Origin`.
Finally sign in and out with a controlled browser account and confirm that revisiting `/admin/reviews/create` redirects to `/login`.

## Reviewer session policy

Web cookie and native bearer sessions expire at the earlier of 14 days of inactivity and 30 days since successful password authentication.
The server stores the sign-in timestamp and effective expiry in MongoDB and enforces both on every authenticated request.
Credential validation loads the session and reviewer identity in one MongoDB query.
Authenticated page, page-data, and API requests renew the idle window.
Image, RSS, sitemap, push-device maintenance, logout, and login-submission requests do not renew it.
HEAD, OPTIONS, and requests identified as speculative prefetches also leave the idle window unchanged.
Expired rows are eligible for MongoDB TTL cleanup.
Renewal requires the original row to be present and unexpired, which prevents a concurrent logout from being undone.

The 30-day maximum follows the overall timeout recommendation for password-only authentication in [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html).
Fourteen days of inactivity accommodates reviewers who normally visit weekly and occasionally skip a week.
Persistent cookies and native bearer tokens let reviewers return after closing the browser or app, a departure from NIST's recommendation against persisting bearer session secrets.
The app limits reviewer accounts to provisioned users and uses server-enforced deadlines, server-side revocation, HTTPS, HttpOnly Secure web cookies in production, and native secure storage to reduce exposure.
A stolen session can expose drafts and alter shared published reviews until revocation or expiry.

Reviewers can have any number of independent browser and native sessions, with no maximum that blocks sign-in on another device.
Successful sign-in revokes the active session presented by that browser or API client before issuing a new one.
`Logga ut` uses a same-origin `POST /logout` to revoke the current browser session and clear its cookie.
The API revokes the current bearer session through `DELETE /api/v1/sessions/current`.

New web and native credentials contain 256 random bits from Bun’s implementation of `node:crypto` (`v5.0.0-7.2.3`).
MongoDB stores a prefixed SHA-256 digest as the session key.
Neither transport accepts that digest as a credential.
The migration rejects every Lucia credential before database access, including unexpired browser cookies and native bearer tokens.
Reviewers using those sessions must sign in again once all servers switch to this build.
The [session tests](../../tests/session-cookies.test.ts) verify both transports and ensure rejected credentials cannot renew their stored row.
MongoDB expires old rows through the existing TTL index.
Rows without sign-in times remain unusable.
Rolling back to a build that accepts Lucia credentials can reactivate unexpired old rows and invalidate new sessions.
Before rollout, [check for review URLs claimed by site routes](reviews.md#reserved-review-addresses).
Verify the canonical HTTPS origin through the deployed proxy and exercise logout and a rejected cross-origin request with a controlled account.
The timeout and logout verification covers `v5.0.0-7.1.1`, `v5.0.0-7.1.2`, `v5.0.0-7.2.4`, `v5.0.0-7.3.1`, `v5.0.0-7.3.2`, `v5.0.0-7.4.1`, `v5.0.0-7.4.4`, `v5.0.0-3.5.1`, and `v5.0.0-3.5.3`.
See the [architecture test index](../architecture.md#rule-to-test-index) for evidence.
Track offboarding revocation, operator revocation, reviewer session listing and revocation, the secure cookie prefix, and offline cleanup of already-rendered authenticated data separately under `v5.0.0-7.4.2`, `v5.0.0-7.4.5`, `v5.0.0-7.5.2`, `v5.0.0-3.3.1`, and `v5.0.0-14.3.1`.

## Response caching and sessions

`server/cache-policy.ts` applies the central response policy in `hooks.server.ts` after SvelteKit resolves the request, including session and action cookies.
Any response setting or clearing a cookie is `private, no-store`.
Web requests containing a session cookie are also `private, no-store`, even when the cookie is empty, invalid, expired, or revoked, or the session does not need renewal.
Authenticated web responses and other dynamic web responses default to `private, no-store`, including HTML, page data, actions, and redirects.
Existing non-storable errors keep their policy.

Anonymous GET/HEAD responses may retain an explicit public policy only on RSS, sitemap, and image routes, for successful responses and conditional 304s without cookies.
Their existing resource lifetimes remain unchanged, and adapter-served static assets and internal public map/statistics caches are unaffected.
The API uses bearer-only authentication and follows the [API response cache policy](../api.md#shared-writes-and-version-checks).
An API response that unexpectedly sets a cookie is still made non-storable.
HTTP regressions in `tests/cache-security.test.ts` exercise the production build, passive requests with session cookies, private pages, independent anonymous clients, and API validators.

Before changing the shared caching policy, inspect the actual Caddy/CDN configuration for shared response caching, cache keys, and header overrides.
Shared caches must honor `private`, `no-store`, and `Vary: Authorization`, and distinguish the complete URL including image preview queries.
If shared caching was enabled for affected responses, purge those entries and revoke existing sessions once to invalidate potentially cached session cookies.
For a cache-only rollout with no previous shared caching, retain existing sessions.
Verify deployed anonymous headers and controlled-account renewal before declaring the rollout complete; new headers cannot purge previously stored responses by themselves.

## Images

Review uploads through the web form have a 25 MiB file limit.
For API uploads, see the [decoded image and JSON request limits](../api.md#input-quotas-and-images).
Both upload paths set Sharp's `limitInputPixels` to 55,000,000 pixels (width times height) for new originals and replacements (`v5.0.0-5.1.1`, `v5.0.0-5.2.1`).
Existing originals remain readable.

The browser and server use `validateImageFile` to check the file size, claimed MIME type and final filename extension case-insensitively (`v5.0.0-5.2.2`).
The server repeats these checks before reading file bytes and verifies the magic-byte signature before decoding.
Use `.jpg` or `.jpeg` for JPEG, `.png` for PNG, and `.webp` for WebP.
The API constructs a matching filename from the submitted MIME type before calling the shared workflow.
The shared workflow rejects unsupported types, mismatched signatures, missing or mismatched extensions, oversized images, and files that fail decoding or re-encoding.
These shared validation failures point to `/image` before any uploaded file is written.
The API can reject a request earlier during body parsing or base64 validation.
Accepted uploads are re-encoded through `sharp` (strips EXIF, auto-rotates) and stored as an `<ObjectId>.<ext>` file.

Each server process admits one original at a time from the file read through the storage write.
A concurrent upload receives `503` immediately, with no waiting queue or review write.
Edits keeping the current image use no slot.
This limit applies after multipart parsing or API base64 decoding and is independent of preview work.

The cap accommodates 48-megapixel photos while bounding the cost of rotation and re-encoding.
In separate local Bun 1.5.0 processes, uploading an 11,000 × 5,000 version of `src/lib/images/image.png` with EXIF orientation 6 while generating 1,920 and 2,560 pixel previews of a previous upload took 1.3 s for JPEG, 2.8 s for PNG and 5.5 s for WebP.
Peak RSS was 668 MiB, 407 MiB and 726 MiB respectively, excluding HTTP request handling.
In a local HTTP test, the built server peaked at 772 MiB RSS while accepting a 55 MP web JPEG in 0.96 s, generating both previews and returning 503 for a simultaneous API upload.
These samples are not upper bounds.
Before rollout, verify peak memory and latency on the target deployment with concurrent web and API requests, including preview generation.

Storage dir resolves to `REVIEW_IMAGE_DIR`, else `/app/uploads/images` in production, else `uploads/images` in dev (gitignored).
The encoder's rotated output supplies trusted photo dimensions; shared writes save them with the new filename and never accept client-supplied dimensions.
Development uploads must stay outside `static`, or Vite can bypass route authorization.
Files are served back through the `/images/[filename]` route, which re-validates the filename and authorizes it through its referencing review before reading from disk.
Successful image responses on the web and API use an inline disposition with the validated original filename or its `.webp` preview equivalent.
Published and legacy images use public immutable caching; authenticated draft images use `private, no-store`; unreferenced, unauthorized, and deleted-review filenames return 404.
Web image responses also follow the [central session cache restrictions](#response-caching-and-sessions).
Because of the immutable caching, deleting a review does not remove copies that browsers or shared caches already hold.

The browser route and `/api/v1/images/[filename]` also accept `?preview=card-v1` (768 pixels wide) and `?preview=detail-v1` (1,280 pixels wide).
These legacy presets remain WebP at quality 80, without enlargement or cropping, and leave original files unchanged.
Both routes also accept the bounded `photo-480-v2`, `photo-768-v2`, `photo-1280-v2`, `photo-1920-v2` and `photo-2560-v2` presets at quality 90 and the named maximum width.
New presets share the same authorization and capacity limits, while retaining separate version-2 cache files so existing immutable responses never change encoding.
Unknown or repeated presets return `400` before protected work (`bad_request` problem on the API).
Authorization runs before reading even a cached preview; the same publication and deletion filters and cache headers apply.
Only published or legacy missing-status images receive public cache headers; authenticated reads of unrecognized publication states are private and cannot populate a shared cache.

`server/review-image-previews.ts` generates derivatives on demand under `REVIEW_IMAGE_DIR/previews/v1` or `previews/v2`, outside public static storage.
Atomic writes prevent partial cache entries, pending reads share generation, and failed work is not cached.
Generation admits two active jobs and sixteen waiting jobs; excess requests receive `503` with `Retry-After: 1`.
Preview generation applies a separate Sharp limit of 64 million input pixels.
Image-route failures have `no-store`; the browser can fall back to an authorized original when a preview is unavailable.
Disk caches are disposable derivatives and can rebuild after restoration without a database migration.
