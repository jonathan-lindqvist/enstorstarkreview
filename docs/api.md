# Native client API

The JSON API introduced in `f21ba22` lives in the same SvelteKit app under `/api/v1`.
[openapi/v1.yaml](../openapi/v1.yaml) is the contract.
The web app is the primary client; `mobile/` (the iOS and Android apps) is best effort and does not need to build or change for web work.
The API backend must remain correct.
[The security implementation plan](api-security-plan.md) records the follow-up work and its acceptance criteria.

## Contract and TDD workflow

1. Edit `openapi/v1.yaml` first for an exposed behavior change.
2. Run `bun run api:types` and `bun run api:lint` (Docker: prefix each with `docker compose -f docker-compose.dev.yml exec app`).
   Never edit `src/lib/types/api-v1.d.ts` by hand.
3. Add a regression and observe it fail for the intended behavior before implementing.
4. Implement in `server/api/` or the shared workflow; keep `+server.ts` routes responsible for authentication/admission, parsing, and responses.
5. Run unit tests, `bun check`, `bun lint`, and integration tests.
   Update the request, response, and metadata mappers together when a review field changes.

`contract.test.ts` checks route coverage and generated-type freshness.
Runtime request validation uses the contract schemas.
HTTP tests additionally validate representative success and problem responses against those schemas.
TypeScript response types alone do not perform runtime response validation.
Native clients generate from the same contract.

## Authentication and access

The website's [contact email links](agents/reviews.md#review-requests) are web-only presentation.
The FAQ's link to the soda review parody at `https://enstorlaskreview.se` is also web-only presentation.

The homepage uses the separate cookie-authenticated web endpoint `GET /recensioner/data` for bounded card batches and the on-demand nearest index.
Its parameters, visibility, private caching and limits are documented in [the web data contract](seo.md#web-data-contract).
`GET /reviews` shares the homepage's `latest`, `oldest`, `score`, and `updated` ordering.
See [the web data contract](seo.md#web-data-contract) for sort keys and tie-breakers.

`POST /sessions` returns a bearer token and `expiresAt`, the earlier of the inactivity deadline and the absolute lifetime defined in the [reviewer session policy](agents/security.md#reviewer-session-policy).
`GET /sessions/current` reports the effective expiry after processing that request as activity.
Successful sign-in with a valid `Authorization: Bearer` token revokes that token and issues a new one.
Passwords below the shared minimum of 15 Unicode code points receive `401 invalid_credentials` through the usual login quota and audit workflow.
For every matched `/api/*` endpoint, including equivalent percent-encoded URLs, hooks read only `Authorization: Bearer`.
Cookies are ignored and no web session cookie is issued.
A browser can call the API with an explicitly supplied token.
Cookie isolation removes ambient browser session authority; it does not prevent browser requests.
Treat tokens as opaque strings across upgrades.
The migration from Lucia invalidates all pre-migration bearer tokens and web cookies at rollout.
Clients receiving `401 unauthorized` for the current session must sign in again.
Use HTTPS and do not put tokens into URLs or logs.
`DELETE /sessions/current` revokes the current token.
Successful web sign-in and review deletion return HTTP 303 to `/`.
The [one-time deletion notice](agents/reviews.md#publication-and-visibility) is web-only.
The reviewer's **Logga ut** menu button uses the web-only cookie logout route.

Anonymous clients see exactly published reviews and legacy reviews with missing status.
Drafts and unknown statuses are excluded.
Draft details, history, and images require a token and return 404 to anonymous clients.
Any authenticated user may view, edit, and publish any draft: this is the intended collaborative model, without per-owner roles.
Deleted reviews are hidden from every client, signed in or not: their details, history, images, and list entries return 404 or are omitted, and they cannot be edited or published.
A published image was served with a one-year immutable cache, so clients and shared caches that already hold it may keep showing it after deletion.
`DELETE /reviews/{slug}` lets any authenticated user delete any review, draft or published, with the web's workflow, audit events and cache invalidation.
It returns 204.
Unlike the web action, it requires a current strong `If-Match`, with the same 428/412 rules as PUT, so a client never deletes a version it has not seen; the stored version is checked again inside the deletion, and a race returns 409 `concurrent_update`.
Unknown and already deleted reviews return 404.

`POST /place-suggestions` requires a bearer token and accepts a bounded JSON body containing `query`.
It returns up to five suggestions with `name` and `address`.
When a verified point is available, the suggestion includes its preview coordinates as `position` and a `placeSelectionId` valid for 24 hours.
If two suggestions for the same venue and address have different positions, `source` distinguishes the published review from the OpenStreetMap result.
Search uses published reviews and Photon's OpenStreetMap data, including venues outside Sweden.
The quota is 30 searches per account per minute.
Photon has a separate shared quota of two calls per second, so published matches can still be returned when it is exhausted.
An exhausted account quota or a throttled Photon lookup without published matches returns 429 with `Retry-After`.
An unavailable lookup without published matches returns 503.
On create or update, send the selected `address` as the review's `location` and pass its optional `placeSelectionId` to save the verified position.
A new selection can correct the position of a published review even when the address stays the same.
An unavailable reference leaves an existing matching position in place.
Publication exposes the verified point stored on the review through the same workflow as the web, with unresolved addresses queued independently of the publication response.

`GET /nearby-reviews?address=…&exclude=<slug>&placeSelectionId=<id>` gives the native wizard the web form's nearby comparison beside the barhop rating: cumulative counts within 250, 500 and 1,000 metres and the five nearest reviews within 1,000 metres.
It reuses `loadNearbyReviewComparison` and `getNearbyReviewSummary`, so the numbers match the web.
The optional `placeSelectionId` provides the center if its stored address matches.
Otherwise the center comes from the edited review's saved point or a single agreed point for the normalized address.
The server uses saved points for comparisons and performs no geocoding.
Counts include drafts, so a token is required.
`exclude` leaves the edited review out of the counts while its address can still be the center.
A repeated, blank or overlong `address` (over 300 characters), an invalid `exclude`, or a malformed or repeated `placeSelectionId` returns 400.
An unknown `exclude` returns 404 and a failed comparison load returns 503.
Protected writes authenticate before reading JSON.
`/users` exposes usernames only.
`POST /map/geocoding` requires a token; device location is never accepted or sent to the backend.
Publication and authenticated map retries share the [Swedish venue fallback](agents/map.md#map-data-and-geocoding) after an empty address lookup.
The server rechecks the saved public title and address before each provider request without additional client fields.
A stale review or a malformed provider response yields no new marker (HTTP 204).
The map marker list has no resolved/total counter.
The website's [map preview and attribution positioning](agents/map.md#map-client-and-location) is web-only presentation and does not change the API contract or native clients.
The optional [sun-and-shade overlay](agents/map.md#sun-and-shade) is also browser-only presentation; it adds no review fields, persisted coordinates, or API endpoints.

## Input, quotas, and images

Endpoints with request bodies accept `application/json`.
Image GETs return image bytes; publication, geocoding, and session deletion do not require JSON bodies.
Native clients can omit `Origin` and `Content-Type` on bodyless operations.
[Web origin checks](agents/security.md#web-request-origins) run before cookie authentication and leave API authentication to the bearer-only path.
The API has no cookie-authorized write path.

<!-- prettier-ignore -->
| JSON request | Maximum body bytes | Admission before body parsing |
| --- | --- | --- |
| Session creation | 16 KiB (16,384) | Shared login IP quota |
| Review request | 16 KiB (16,384) | Shared review-request IP quota |
| Review creation/update | 22 MiB (23,068,672) | Bearer authentication |
| Push device registration/removal | 4 KiB (4,096) | Push-device IP quota |

Limits come from each request schema's `x-max-body-bytes` extension.
They count streamed UTF-8 bytes, including when `Content-Length` is absent or understated.
Declared oversize bodies are rejected without reading; streamed oversize bodies stop reading at the limit.
Both return 413 `payload_too_large`.
On HTTP/1 the connection is closed after the response so unread input is not reused.
These application limits also apply during development; production's 30 MiB `BODY_SIZE_LIMIT` remains an outer bound.
Proxy/adapter rejections can happen before the application produces a problem response.

Anonymous API attempts consume their IP quota before media-type, syntax, or schema validation, including malformed and oversized input.
Blocked IPs return 429 and `Retry-After` without parsing.
A valid login also consumes the username quota before credential verification; a valid review request consumes the global delivery quota.
Admission is passed internally to the shared workflow so the IP attempt is charged once.

Login limits remain 8 attempts per IP and per username per 15-minute window/block, shared with web login.
Success clears only the username limit.
Unknown usernames still incur Argon2 hashing.
Review requests retain their separate 5-per-IP/day and 30-deliveries/hour policies, shared with the web form.
Invalid API input never consumes the global delivery quota or sends a webhook.
A failed IP limiter fails closed: login returns 500 `internal_error`, review requests return 503 `service_unavailable`.
Login audits identify the API channel; audits exclude passwords, tokens, and request text.

Structural schema validation stops at its first error to bound work and response size.
Shared business validation can still return multiple field errors.
Images use standard padded base64 with no whitespace, at most 15 MiB decoded.
The 22 MiB review budget covers base64 expansion plus metadata.
Clients convert HEIC to JPEG and downscale before upload.
After decoding, the shared workflow checks JPEG/PNG/WebP MIME and signatures and re-encodes with `sharp`, removing metadata.
Malformed base64 returns 422 and decoded oversize returns 413, both at `/image/data`.
For creates and replacements, compare width times height with `limits.imageMaxPixels` from `GET /api/v1/review-metadata`.
The limit increased from 25 to 55 megapixels without changing the byte limit.
A photo that exceeds the pixel limit returns 422 `validation_failed` at `/image`, even when it fits the byte limit.
If the [shared image processor](agents/security.md#images) is busy, the write returns 503 `service_unavailable` with `Retry-After: 3` and leaves the review unchanged.
Retry with the current strong ETag for edits.
Omit `image` to keep an existing photo regardless of its dimensions.
The [draft upload indicator](agents/reviews.md#draft-upload-progress) is web-only and requires no API changes.

## Shared writes and version checks

Create, edit, publish, image reads, and review requests reuse the web workflows.
`server/api/review-input.ts` explicitly maps fields to `FormData`: an unmapped new field can be silently reset by an API edit.
On create or PUT, omitting `slug` derives a lowercase ASCII slug from the title using the same conversion as the web forms, so `Kafé Øresund` becomes `kafe-oresund`.
On PUT, send the stored `slug` explicitly to keep that URL.
A slug reserved for a site route returns `422 validation_failed` at `/slug`, including when the server derives it from the title.
See [reserved review addresses](agents/reviews.md#reserved-review-addresses).
To rename a review with a reserved slug, send a different slug in the PUT body with the current `If-Match` tag.
Omitted optional `image` and `attributes` preserve their stored values.
Optional `beer.volumeCl` accepts a whole number from 1–200 or null.
Omitting it on creation means unknown; omitting it on PUT preserves the stored size, while null explicitly clears it.
Review responses always include nullable `beer.volumeCl`; malformed legacy sizes return null.
Metadata exposes `beerVolumeMinCl` and `beerVolumeMaxCl`.
`beer.brand` stays required on create and PUT, but null now means the brand is unknown, like the web form's "Okänd öl" choice.
Null clears a stored brand on PUT; an empty or blank string is still a 422 at `/beer/brand`, so clients send null instead.
Responses return null for both unknown and older missing brands; the web shows "Stor stark" on cards and leaves the brand out of the detail page.
Existing clients that always send a brand string keep working unchanged.
The review representation ETag prefix is now `v2`, so cached older responses refresh.
Publication status is never writable through create/edit input; publication uses its own one-way action and preserves credited authors.
After a create, edit, or publication succeeds, the API reloads the active review by its immutable ID.
The response uses the slug and ETag from that read, including a concurrent rename of the same review.
If it disappears before that read, the API returns `500 internal_error` without review data or an ETag.

Public statistics also expose `valueReviewCount`, nullable `averageKrPerCl`, `bestValueBars`, `worstValueBars`, and `beerBrandValues`.
Only public active reviews with valid whole-centilitre volume and whole-krona price are eligible.
Overall and brand averages give each review equal weight.
Rankings contain at most five entries ordered by unrounded kr/cl, then title and slug: `bestValueBars` ascending and `worstValueBars` descending.
Happy-hour entries are excluded from all price/value averages, eligible sample counts, rankings and brand aggregates.
Price-only and volume-qualified sample counts remain separate.

`GET /api/v1/statistics` adds required nonnegative integer `totalReviewerSpendKr`, defaulting to zero.
It estimates one beer per distinct credited reviewer per public active bar at the current saved whole-krona price (1–999), including happy-hour prices.
Primary authors and co-authors count once per bar, including legacy string co-authors and credits for deleted accounts.
Blank/malformed credits and invalid prices contribute zero.
The `reviewerSpending` array lists each public credit with a positive total in the selected region, ordered by spending descending and then by Swedish username order.
Its amounts sum to `totalReviewerSpendKr`.
This is an additive response field; existing review writes and native UI are unchanged.
It shares the public statistics cache and write invalidation.

Read a review's `ETag`, then send that exact strong tag in `If-Match` on PUT.
Missing headers return 428 `precondition_required`; stale tags, weak-only tags, and any wildcard return 412 `precondition_failed`.
A list is allowed if it contains the current strong tag and no wildcard.
After a successful edit, use the returned new tag.
A race after loading is detected by the atomic MongoDB `updatedAt` condition and returns 409 `concurrent_update`; a new replacement image is cleaned up on this conflict.

Web edits and deletes follow the same rule.
The edit page sends the version it showed as a hidden `version` field.
An edit made from an older version is refused with 412 and the typed form data is kept, and a delete of an older version is refused with 409, so an old open form never overwrites or deletes a newer edit.
The page then shows the current version, so saving again is a deliberate overwrite.
A malformed version is a 400 before the review is read.
A post without a version still uses the version loaded during the POST, so pages opened before this change keep working.

GET cache validation intentionally retains weak matching and wildcard support through `If-None-Match`.
Matching authorized reads return bodyless 304s.
Review visibility is checked before cache validation.
JSON reads vary on `Authorization`.
Authenticated JSON reads with ETags default to `private, no-store`, including conditional `304` responses.
Map, statistics, and review metadata explicitly opt into `private, no-cache` for authenticated callers because they return only public data.
Anonymous JSON reads with ETags use `no-cache`.
Draft image responses are `private, no-store`; public images retain immutable caching.
Successful writes and problem responses use `no-store`.
The web-only [central response cache policy](agents/security.md#response-caching-and-sessions) also restricts session-cookie-bearing web image, RSS, sitemap, and page responses.
It changes no `/api/v1` representation, endpoint, or native-client cache contract.

The web-only [detail-alias redirect policy](seo.md#metadata-and-indexing) redirects GET/HEAD navigation to the stored review URL after visibility checks.
It changes no API slug parsing, JSON response, authentication rule, or write action.

`GET /images/{filename}?preview=card-v1|detail-v1` returns the same WebP previews (at most 768 or 1280 pixels wide) as the web `/images` route, through the same preview store and generation limit.
The additive `photo-480-v2`, `photo-768-v2`, `photo-1280-v2`, `photo-1920-v2` and `photo-2560-v2` presets use quality-90 WebP at the named maximum width without enlargement.
Existing presets retain their quality-80 encoding and immutable cache entries; native clients can continue using them unchanged.
Visibility is checked before any preview is read or generated, also when the preview is already on disk, and previews get the same cache headers as the original.
An unknown or repeated `preview` is `400 bad_request`; a full generation queue is `503 service_unavailable` with `Retry-After: 1`.
Originals stay available without the parameter.
Review responses optionally include `image.dimensions` with the sanitized original's positive integer `width` and `height`.
The shared upload workflow derives these after image rotation for both web and API writes; clients cannot supply them.
New photos and replacements persist dimensions atomically with their filename, while edits without a replacement preserve the existing dimensions.
Legacy photos omit them until replacement; no migration or native UI change is required.
Clients should not decode originals for lists: uploads from the web and Android are not scaled down and reach tens of megapixels, which crashed the Android app.

API handlers produce RFC 9457 `application/problem+json` with a stable `code`, Swedish `detail`, and field `errors[].pointer`.
Their wrapper also converts unexpected handler errors to generic 500 problems.
Hook failures, framework method/origin checks, and outer proxy/body limits can run before that wrapper and need not have the same response format.

## Bar awards

`GET /bar-awards` returns the complete Swedish award catalog in order, including a version and a winner or null per category.
The winner contains the current public review ID, slug and title.
The web award cards and the winner picker use review photos from the existing image route.
The public award response explicitly projects the documented fields from the award view.
Authenticated and anonymous reads use the same public projection, with ETag revalidation.

`PUT /bar-awards/{category}` takes `{ reviewId, version }` from a bearer-authenticated reviewer and uses the shared [award workflow](agents/reviews.md#bar-awards).
Pass a null review ID to clear the award, or the ID of an active published review to assign it.
Use the version from the list, which starts at zero for a category that has never been assigned.
A write returns 204, a stale version returns `409 concurrent_update`, and an unavailable target or category returns `404 not_found`.
Clients can refresh the list after writing or receiving a conflict.
The awards have separate versioning, and review payloads and review versions retain their existing contract.

## Push notifications

The web has no notifications; these endpoints exist only for the native apps.
[The notifications guide](agents/notifications.md) owns who gets a notification, the text, and delivery.
`PUT /push-devices` registers or refreshes a phone with `{ platform, token, apnsEnvironment }`; `apnsEnvironment` is required for iOS and rejected for Android at its field.
It answers 204 without a body.
The bearer token is optional: a valid one ties the phone to its user, who then gets no notification about reviews they are credited on or publish.
An `Authorization` header with an invalid or expired token is a 401 and changes nothing, so a reviewer's phone never quietly becomes anonymous.
Registering again without a token after signing out makes the phone anonymous.
`POST /push-devices/removal` with `{ token }` turns notifications off for that token and needs no authentication, because only the phone and the push service know it.
It also answers 204 for an unknown token, so it reveals nothing about registrations.
Removal is a POST instead of a DELETE with a body, and tokens never go into a URL, where logs would keep them.
Both endpoints charge the IP quota before parsing and fail closed with 503 when it cannot be checked.

## Design decisions and compatibility

- **Reuse quotas with early admission.**
  One server-owned result, bound to the request IP, connects pre-parser admission to the existing workflow.
  This keeps web/API quotas shared and avoids double charging or adding a second limiter.
  Username/global limits stay at the point where valid input supplies their keys and delivery intent.
- **Bound input at the application boundary.**
  Endpoint budgets are in OpenAPI, not only deployment configuration.
  The reader counts actual bytes and schema validation fails fast.
  This closes the malformed-input path without reducing authenticated image support.
  Slow connection handling and aggregate traffic limits still belong to deployment.
- **Use linear base64 validation.**
  An ASCII scan checks length, alphabet, and terminal padding with constant stack use.
  It replaces the repeated-group regex that overflowed on valid multi-megabyte images.
  The decoded limit is checked before allocating decoded bytes; existing image signature and re-encoding defenses remain authoritative.
- **Separate cache and edit validators.**
  Weak comparison is useful for caches.
  Writes require an explicit strong version.
  HTTP permits `If-Match: *` to mean existence, but this API deliberately rejects it because its edit policy requires a known version.

These are intentional v1 behavior changes: malformed anonymous attempts now count toward IP quotas, request bodies have endpoint limits, structural validation reports only the first error, and wildcard/weak-only updates are rejected.
Clients should send the strong review ETag and handle 413/429.
Paths, fields, and collaborative permissions are unchanged; no database migration is required.

## Verification

Adjacent unit tests cover streaming byte limits, fail-fast schemas, large and malformed base64, quota ordering and failures, bearer parsing, cache/edit validator separation, and conditional-write image cleanup.
`tests/api.test.ts` exercises HTTP contracts, bearer/cookie isolation, denied writes without mutations, draft visibility, expiry/revocation, malformed input quotas, stale/weak/wildcard edits, invalid authors/ratings/images, large image upload, image previews and their access rules, and one-way publication.

Playwright's managed preview binds explicitly to `127.0.0.1` and overrides delivery with the local mock webhook.
Use a development/test MongoDB: fixtures temporarily reset quota collections and restore them afterward.
Do not point these tests at production or use an external server configured with a real Discord webhook.

`GET /api/v1/statistics` adds required `priceComparison`, one point per public active review with a valid whole-krona price: `{ title, slug, beerPriceKr, beerVolumeCl, isHappyHourPrice, valueRating }`.
Unlike the other price statistics it includes happy-hour prices and marks them, because clients leave them out of the Prisvärdhet gates themselves.
An unknown volume is null, and `valueRating` is the Prisvärdhet aspect or null for older reviews without it.
The [web chart](agents/reviews.md#rating-guidance-and-brand-averages) fits its axis to the plotted prices and groups matching bars into numbered dots as web-only presentation.
The points come from the same aggregation as the web's `/statistik` chart, so they share its public filter, cache and write invalidation, and drafts, unknown statuses and deleted reviews never appear, even with a token.
The list holds every priced public review, about one small object per bar.

`GET /api/v1/statistics` accepts an optional `region` of `goteborg`, `sverige`, or `varlden`.
Omitting it keeps the worldwide result for existing clients.
An invalid or repeated value returns `400 bad_request`.
The API and web share the [regional statistics rules](agents/reviews.md#regional-statistics).
The legacy `gothenburgReviews` count still measures addresses containing Göteborg within the selected set.

## Beer-brand price statistics

`GET /api/v1/statistics` also returns `beerBrandPrices`, an array of `{ brand, averagePriceKr, reviewCount, happyHourReviewCount }`.
Empty data returns `[]`.
It groups valid whole-kronor numeric prices (1–999) from active published/legacy reviews by the trimmed stored brand, includes custom brands, excludes happy-hour prices, and omits blank brands.
Entries are ordered by average price, then Swedish brand name.
Averages remain unrounded in the API; the web page formats one decimal.
Existing statistics cache invalidation and bearer/cache policies remain in force.
The web combines these results with `beerBrandValues` in one table, showing separate price and volume-qualified sample counts and `–` when volume is unavailable.

The response shape is unchanged, but averages, sample counts and rankings now use only regular prices.
Reviews marked `isHappyHourPrice: true` still contribute to total reviews, Göteborg counts and average ratings.
`happyHourReviewCount` independently counts public active reviews with a valid happy-hour price.
The retained `happyHourPercentage` divides that count by all valid price entries (regular plus happy hour), or returns null when no prices exist.
Both brand arrays retain `happyHourReviewCount` as zero for compatibility.
A brand with only happy-hour prices has no brand aggregate.
Native screen layouts are unchanged and receive the updated calculations automatically.

`GET /api/v1/statistics` now reports beer value as kr/cl (price divided by volume) instead of cl/kr.
This is a breaking change: `averageClPerKr`, overall and on `beerBrandValues`, is now `averageKrPerCl`, and `clPerKr` on ranking entries is now `krPerCl`.
Averages are arithmetic means of each eligible review's kr/cl, so they are not reciprocals of the old cl/kr means.
`bestValueBars` lists the lowest kr/cl first and `worstValueBars` the highest; app builds that read the old fields need the matching update.
