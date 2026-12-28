# Reviews

Rules for ratings, the review form, publication, RSS, and review requests.
Part of the agent guidance in [AGENTS.md](../../AGENTS.md).

For homepage loading, global search/nearest sorting, crawler navigation and metadata, follow [SEO and seamless browsing](../seo.md).
Keep card responses bounded to 24, reuse visibility before pagination or ID selection, and preserve private/no-store caching.
The sitemap always reads only active public reviews, even for signed-in visitors.
Visitor coordinates stay in browser memory.

## Rating system is metadata-driven

`src/lib/review-metadata.ts` (`REVIEW_RATING_METRICS`) is the single source of truth for the 8 rating aspects (each 0–5, with Swedish label/description and a weight).
`utils/ratings.ts` collapses the weighted sum into an overall `rating` of 0–3.
This one array drives form fields, validation, and change-log diffs — **to add or rename an aspect, edit `REVIEW_RATING_METRICS` and `ReviewRatingKey` in `src/lib/types/bar-review.ts`**, not the individual routes.

Web overall ratings use the shared `RatingGlass`: one of three positive mug states, no visible numeric score, and no image for zero.
Keep saved values and accessible numeric descriptions; editors retain the zero choice as "Ingen stämpel", native controls and suggestion/reset behavior.
The FAQ explains extra approval as "stämplar" with only the three positive mugs.
Statistics labels the existing average (including zero-valued public reviews) "Stämplar", "i snitt per bar", with Swedish decimal formatting and no `/3`.
API, RSS and structured metadata retain the numeric scale.

Home cards and the wizard preview are square photos with all card information overlaid.
Show at most two activity tags plus `+N`, without a description excerpt.
Full review content and activity lists stay on the detail page.
The detail mug sits inside the photo's top-right corner, inset 12px, sized 64px on phones and 80px from `sm` upward.
Preserve image focus, [responsive photo delivery](../seo.md#assets-photos-and-csp) and card navigation.
Browser presentation regressions live in `tests/rating-glass.test.ts`.

The wizard mounts and decodes all three positive mugs before allowing rating changes.
Keep those image elements mounted and switch visibility instead of changing `src`; separate preloading still allows stale displayed artwork when browser caching is disabled.
Keep the selected value intact while loading or after failure; show Swedish loading/retry feedback.
Use the latest bound value for one advance per activation and keep the button's dimensions fixed through zero.
Track primary pointer gestures to consume duplicate Firefox touch-emulation clicks around the same pointerup once; do not debounce distinct rapid gestures or native keyboard and assistive activations.
Cancelled pointers do not change the value.
The regular form's native slider is unchanged.
Chromium phone-emulated touch, Firefox mouse/keyboard cycling, delayed images, disabled caching and retry regressions live in `tests/wizard-rating-cycle.test.ts`.
Development-mode checks wait for the enhanced step navigation before selecting a photo, so they do not interact before hydration installs its handlers.

## Review form pipeline

`src/lib/server/reviews/` separates form parsing/validation (`form.ts`), authorship (`authorship.ts`), persistence mapping (`persistence.ts`), and history (`history.ts`, including `REVIEW_CHANGE_FIELD_SPECS`).
`create.ts` and `edit.ts` expose workflows that return typed results; `response.ts` maps failures to SvelteKit.
Shared problem types live in `src/lib/types/review-form.ts`, and text/slug primitives in `utils/review-text.ts` and `utils/slug.ts`.
Both routes follow the same guarded sequence: auth check → audit `attempt` → parse `FormData` → validate → validate selected authors against the `users` collection (allowing existing credited names) → slug-collision check → image upload → insert/update → audit `success` → `throw redirect`.
Duplicate slugs are caught both proactively and via Mongo error code `11000`.
New form-created reviews are fully validated drafts; editing preserves their publication status and must never accept it from form data.
Editing is intentionally collaborative: any authenticated user may edit any review; the form submits the full `authors` selection, with at least one required.
The editor is selected by default but can opt out.
A selected editor becomes the primary `author`; otherwise retain a selected existing primary, then fall back to the first selected name in checklist order (editor, existing credits, other users alphabetically).
Store the remaining selections in `coAuthors`.
Preserve submitted selections after validation errors, including an empty selection.

### Draft upload progress

The regular creation form and wizard submit one multipart POST to the current web action after client validation.
With JavaScript, [createDraftSubmission](../../src/lib/client/draft-submission.svelte.ts) owns the request, upload progress, action result and cleanup for both forms.
[DraftUpload](../../src/lib/components/review-form/DraftUpload.svelte) shows the percentage of the entire request body sent when the browser reports a total.
Once the browser finishes sending, show the saving message until SvelteKit returns the action result.
Keep controls inactive throughout both phases to prevent duplicate saves.
Apply redirects through SvelteKit and handle failures in place so the current fields, crop and file stay in memory even when an expired session returns no form data.
Focus the rejected field or the alert for a problem with the whole save.
Only a photo validation error resets the file picker.
The create action reports busy image processing and storage failures as whole-form problems so reviewers can retry with the same file.
Distinguish a lost connection from an unexpected server response and leave retries to the reviewer because the save may already have succeeded.
Edits and submissions without JavaScript still use native form navigation.

### Reserved review addresses

The shared web and API validator rejects slugs whose exact top-level URL is already a site route.
Add newly claimed review addresses to `RESERVED_REVIEW_SLUGS` in `server/reviews/form.ts`.
When adding a site route, check for active reviews at the reserved slugs before rollout.
Run this read-only query against the target database before the logout rollout.

```js
db.bars.find(
	{
		slug: {
			$in: ['about', 'api', 'installningar', 'karta', 'login', 'logout', 'statistik', 'utmarkelser']
		},
		deletedAt: { $exists: false }
	},
	{ _id: 0, slug: 1 }
);
```

Report any results and pause rollout if `logout` is present.
Rename an existing review at a reserved address through the [review edit API](../api.md#shared-writes-and-version-checks).
Before rolling out Utmärkelser, resolve any active review at `utmarkelser`.

## Beer brand picker

Both review forms pick the beer with `components/review-form/BeerBrandTiles.svelte`: native `beer-brand` radios drawn as logo tiles, sorted in Swedish order with the "other" choice last.
The normal form shows them in a popover opened from a button labelled "Öl för en stor stark": nearly full screen on phones and a large centred panel over a dimmed page on wider screens, so it never depends on scroll position.
The wizard shows the tiles inline.
In the popover, arrow keys move the selection without closing it, while a click, Enter or Space confirms and closes.
The brand is optional: the last tile, "Okänd öl" ("Okänt märke" in the wizard), has the empty value `UNKNOWN_BEER_BRAND_VALUE` and is chosen until the reviewer picks a brand.
Choosing it again on an edit clears a stored brand.
The server stores an unknown brand as `beerBrand: null`; legacy reviews without the field mean the same.
Only an unlisted, tampered value is a validation error, shown on the button.
Cards show `UNKNOWN_BEER_BRAND_CARD_LABEL` ("Stor stark") in place of an unknown brand, and the detail page leaves it out while the price and volume still show.
The history names it `UNKNOWN_BEER_BRAND_LABEL` ("Öl ej angiven").
`BEER_BRAND_OPTIONS` in `beer-brands.ts` is the one list of listed brands, each with its logo in `static/beer-brands/`; `BEER_BRANDS` is derived from it.
Custom brands never get an image, and the beer icon remains a fallback.
Make new logos with `support/beer-logos` (light beige 256×256 squares); `beer-brands.test.ts` fails on missing or unused files.

## Publication and visibility

`src/lib/server/review-publication.ts` owns status normalization, the public Mongo filter, and the atomic draft-to-published update.
`publicationStatus: 'draft'` is private; `'published'` and a missing status are public so legacy reviews need no migration.
Public queries must match **exactly** published or missing status—never use a fail-open `$ne: 'draft'` filter.
The shared read helpers in `src/lib/server/reviews/queries.ts` apply that filter before loading reviews for anonymous home/search, detail, history, images, `/karta`, and `/statistik`.
Deletion is soft: a deleted review keeps its document with `deletedAt` and `deletedBy`, and `ACTIVE_REVIEW_FILTER` hides it from every reader, signed in or not.
`PUBLIC_REVIEW_FILTER` and `withReviewVisibility` include it, and signed-in review lists and the write workflows enforce it too.
The unique slug index also reserves slugs from deleted reviews.
Create and edit check that reservation with a bounded count before uploading an image.
Like publication, deletion is a named detail-page POST action (and `DELETE /api/v1/reviews/{slug}`, which also requires `If-Match`) that any authenticated user may run on any review; its only UI is a confirmation at the bottom of the edit page, deliberately kept off the detail page so it cannot be tapped by accident: `server/review-deletion.ts` sets `deletedAt` and `deletedBy` only on the version it read, appends a `Status` → `Borttagen` change-log entry, and never removes the document or image.
The edit page's delete form sends the version it showed, so a review edited in the meantime is not deleted (409); `reviews/version.ts` parses it.
Successful web deletion sets a 60-second HttpOnly cookie containing only a confirmation flag.
In production the cookie uses the `__Host-` prefix, Secure, SameSite=Strict and path `/` (`v5.0.0-3.3.1` through `v5.0.0-3.3.4`).
The next homepage GET clears the flag and shows the notice only to a signed-in reviewer.
HEAD requests and prefetches identified by `Sec-Purpose` leave it untouched.
Deletion is not a takedown: the image route returns 404 afterwards, but published images were served `public, max-age=31536000, immutable`, so browsers and shared caches can keep serving copies for up to a year.
Removing content from those caches would need a purge or a shorter image cache policy.
`reviews/delete.ts` audits `review_delete` events and invalidates the public caches.
There is no restore in the UI; clear `deletedAt` in the database to bring a review back.
Any authenticated user may view, edit, and publish any draft.
Publication is a named detail-page POST action, uses only the sanitized route slug, is one-way, and preserves credited authors.
It records the status change and publisher in `changeLog` and emits `review_publish` audit events identifying the publisher.
Do not add separate publication timestamp/user fields: the change log and audit log provide that history.
`server/review-statistics.ts` and `server/review-map.ts` cache public-only data in-process for 24 hours; invalidate the relevant cache after a successful publication or edit to a published review.
Do not include drafts in either cache, even for authenticated visitors.

### Venue address suggestions

Both web creation forms and the edit form let a reviewer type a bar name in the normal text field and choose a venue.
The server searches published review names and Photon worldwide, with a bias toward Göteborg.
Swedish suggestions use the format `Gata 1, 411 01 Göteborg`; foreign addresses include the country.
Manual entry stays available.
Search requires an authenticated editor, and the browser route checks the origin.
The account quota governs all searches, and the shared Photon quota governs external calls.
Published review matches remain available when the shared quota is exhausted.
The web field waits 600 milliseconds after typing and honors the server's retry delay before sending the next query.
The search returns up to five suggestions and keeps their selectable positions for 24 hours.
A published match can supply its verified point when it still matches the saved address.
If Photon supplies a different point for the same venue and address, the picker distinguishes the options by source.
A review stores a selected point only when the submitted address still matches the server-issued selection.
Editors can reselect the venue on a published review to correct its pin at the same address.
Saving a changed address clears a stale position.
See [Map data and geocoding](map.md#map-data-and-geocoding) for how publication prepares the marker.

## Bar awards

`/utmarkelser` lists the fixed award categories from `lib/bar-awards.ts`.
An award has one current winner chosen by any signed-in reviewer, and a published review can hold several titles across the catalog.
Empty categories remain visible.
Every category displays a short description of what the award recognises, including while a reviewer selects a bar.
Utmärkelser shows winners as photo cards that link to the public review and keep its saved photo crop.
Signed-in reviewers open the picker from a dashed card with a centered plus for each open category.
The signed-in picker searches public reviews by name or address and appends batches using the same near-end observer as the homepage.
It continues after the last result using the review's creation time and ID so that deleting an earlier result does not shift the next batch.
Each result is a photo card that selects the review when pressed, with its name and address visible.
Without automatic loading, the picker supports native search and a `Visa fler` link.
If an assignment changed during a selection, the picker keeps the search and refreshes the category before the reviewer tries again.

`server/bar-awards.ts` stores each assignment in `bar_awards` under the category key, with the review ID and a version.
The first write claims the category's unique MongoDB ID, and later writes compare the expected version atomically.
Clearing an award retains its versioned record so earlier writes cannot recreate it.
Reads resolve the winning review's current title and slug through the public review filter, so a deleted or private target leaves the category open and a renamed review keeps its award.
The homepage uses the same lookup for the card labels and can still render the review list during an awards read failure.

The shared workflow verifies the target's public visibility, keeps the collaborative policy, and audits writes as `bar_award_update`.
The browser action requires the session cookie and a matching origin, and the API uses bearer authentication.
Both cap the body at 1 KiB before parsing.
The picker checks the session before its bounded, literal lookup and projects only the review ID, title, address and card photo metadata.
These decisions address ASVS `v5.0.0-2.2.2`, `v5.0.0-3.5.1`, `v5.0.0-8.2.1`, `v5.0.0-8.2.2` and `v5.0.0-15.2.2`.
See the [award API contract](../api.md#bar-awards) and [rule-to-test index](../architecture.md#rule-to-test-index).

## Serving volume and value

`beerVolumeCl` is optional and nullable: missing/null means unknown, never an assumed 50 cl.
Both review forms accept whole centilitres from 1–200; a blank field clears the size.
Shared validation rejects invalid sizes before image work or persistence and preserves the submitted size (including a clear) after other validation errors.
Volume changes belong in review history.
`utils/beer-value.ts` owns validation, `price / volume` and Swedish kr/cl formatting.
The detail page shows volume and kr/cl only when valid; cards, map labels, ratings and price guidance keep their existing behavior.

Public value statistics require a valid whole-krona price and valid volume.
Each review has equal weight in overall and per-brand averages; never divide summed volumes by summed prices.
Guard aggregation arithmetic locally against malformed persisted data.
Best/worst lists contain at most five bars, sorted on unrounded kr/cl then title and slug; the best list starts with the lowest kr/cl.
Trimmed nonblank brands have separate value counts.
Exclude happy-hour prices from all price/value averages, eligible counts, rankings and brand aggregates.
Count valid public happy-hour findings separately; they still contribute to review totals, Göteborg counts and ratings.
The API keeps its existing response shape: per-brand happy-hour counts are zero, and the global percentage uses all valid prices.
Price-only sample counts remain separate.
Reuse public visibility, caching and write invalidation; drafts, deleted reviews and unknown statuses cannot affect public metrics.

The overview's **Totalt spenderat** is `totalReviewerSpendKr`: sum each public active review's valid whole-krona price (1–999) times its distinct primary/co-author credits, including happy hour.
Support legacy string co-authors and deleted-account credits without joining users.
Ignore blank or malformed credits and invalid prices, guarding types before Mongo arithmetic/string operators.
This estimates one beer per reviewer at the current saved price; no eligible spending returns zero.
The web overview capitalizes the first letter of reviewer names in **Per recensent**.
Reuse the statistics cache and its publication, edit and deletion invalidation.

## Rating guidance and brand averages

The normal form and wizard share `NearbyReviewGuidance` beside `barhopPotential`.
Authenticated form loaders read minimal active-review data, drafts included, and reuse the map's coordinate precedence for authorized reviews.
The edited review is excluded from counts and its saved coordinates take precedence for its address.
Shared browser-safe address normalization lives in `utils/map-address.ts`; no form load or helper calls Nominatim.
The selected venue is the comparison center when available.
Without an explicit selection or an edited review's own position, the address fallback requires a single agreed point for the address.
Native clients get the same comparison from `GET /api/v1/nearby-reviews` (`server/api/nearby-reviews.ts`).

Counts are cumulative within 250, 500 and 1,000 metres, with the five nearest reviews within 1,000 metres ordered by distance then Swedish title.
Missing coordinates are disclosed and must not become a reliable zero.
If the address has no saved position, the reviewer can explicitly use their browser position.
Keep it in memory only, stop after the first result, reset on address changes, and dispose on teardown.
The helper never changes a rating.

Public statistics group valid regular prices by trimmed stored beer brand, including custom brands.
Blank/unknown brands and brands with only happy-hour prices are omitted.
`beerBrandPrices` carries the average, sample count and legacy zero happy-hour count; sort by average then Swedish brand name.
The web combines price and value averages in one brand table, with separate sample counts and `–` for unavailable value data.
Its headings sort the loaded rows locally: names use Swedish order, prices and kr/cl start ascending, and counts start descending.
Repeated selection reverses the direction; numeric ties use ascending Swedish brand names and missing kr/cl always stays last.
Comparisons use unrounded numbers and reload restores ascending price order.
The existing public filter, cache lifetime and write invalidation apply to these results too.
Keep the four-column table and header sorting at every screen size.
Below 640px, narrower outer gutters, fixed numeric column widths and more row padding keep all columns visible without sideways scrolling.
Brand names may wrap, prices stay on one line, and resizing preserves the selected sort.

`utils/price-value.ts` owns the kr/cl gates behind the Prisvärdhet suggestion in the form and wizard.
The suggestion highlights one value and never changes the rating; a blank volume assumes 40 cl.
The web suggestion displays kr/cl, and `PriceValueGates` uses the same unit for the axis, point details and rating ranges.
The chart plots the fitted thresholds directly, so higher kr/cl values appear farther to the right and correspond to lower expected ratings.
The API exposes no gates: the native apps copy `PRICE_VALUE_GATES` and `ASSUMED_BEER_VOLUME_CL`, so change them in `utils/price-value.ts` and both apps' `PriceValue` models together.
`PriceValueGates` shows the same gates on `/statistik` against actual ratings, leaving out happy-hour prices and unrated bars.

The bottom of `/statistik` shows `PriceValueGates`.
The statistics brand table shows the first five rows until expanded.
Its `priceComparison` points come from the statistics aggregation, so they share the public filter, cache and write invalidation.
The horizontal scale expands to fit the plotted prices.
Bars with the same unrounded price per centilitre and actual rating share a numbered point.
Unknown volumes use the 40 cl assumption for placement and can share points with known volumes.
Each review link shows the original serving price and volume, with assumed volumes marked.
The chart prompts visitors to tap a point.
Hover and keyboard focus preview details until a point is selected.
Selection pins the details and lists the reviews at the point, using each bar’s name as its link.
Selecting a single-bar point can also list nearby reviews when points overlap.
Changing region resets the selection.
The points share one Tab stop, and Left and Right move focus between them.
`/api/v1/statistics` returns the same points as `priceComparison`, with an unknown volume as null, so the native apps can draw the same gates.

## Regional statistics

`/statistik` defaults to Göteborg and uses the URL query `region=sverige` or `region=varlden` for the other views.
`server/statistics-region-filter.ts` caches regional review membership and prepares the cumulative filter for `server/review-statistics.ts`.
Göteborg covers the [13 member municipalities of Göteborgsregionen](https://goteborgsregionen.se/var-organisation/medlemskommuner).
Göteborg and Sverige classify each public review using the same coordinate precedence as the map.
Världen includes all public reviews.
Statistics reads never resolve addresses or request the visitor's location.
Cache results per region, invalidate all results on public review changes, and invalidate the two filtered regions when a new map pin is saved.

The server bundles two WGS84 multipolygons derived from [SCB's RegSO 2025 open geodata](https://www.scb.se/vara-tjanster/oppna-data/oppna-geodata/regso/), licensed CC0.
The filter loads the polygons when a regional lookup has saved pins to classify.
To regenerate the snapshot, download the 2025 GeoPackage from that page and run `python3 scripts/generate-statistics-boundaries.py path/to/RegSO_2025.gpkg` in an environment with Shapely 2.1.2 and pyproj 3.7.2.
The script dissolves the boundary polygons in SWEREF 99 TM and reprojects them to WGS84.

## Development demo reviews

`bun run seed-bars` runs `scripts/seed-bars.js`.
Each ten-record cycle has six complete beer records (one draft), one explicit null volume and brand, and three older public legacy records with genuinely missing optional fields.
Preserve both missing and null coverage, regular/happy-hour prices, listed/custom brands and valid ratings.
Legacy publication status stays absent so the public fallback is exercised.
The script must refuse production and require an existing author before fresh-mode deletion.
`server/seed-bars.test.ts` tests generated records and mocked database/filesystem failure paths.

## RSS subscriptions

`/feed.xml` is a public RSS 2.0 endpoint.
`server/review-feed.ts` loads projected reviews using `PUBLIC_REVIEW_FILTER` for every visitor and builds the 50 latest announcements.
Use the earliest `Utkast` → `Publicerad` change-log entry for the publication date; fall back to `createdAt` only when no publication history exists, and omit reviews without a valid date.
Sort by publication date and then `_id`, both descending.
GUIDs use the review's `_id` and must stay stable across edits and slug changes.
XML must be escaped, and description text must also be encoded for readers that render HTML.
The route owns five-minute HTTP caching, content-based ETags, conditional 304 responses, and Swedish `503` failures with `no-store`; do not add a process cache, subscriber storage, or publication fields.
RSS anchors must use `data-sveltekit-reload` to bypass client routing and hover preloading through `[slug]`.
Discovery lives in the global layout head and the Swedish FAQ.
Feed rules have adjacent unit tests, HTTP behavior is tested beside the endpoint, and browser navigation/publication coverage uses the shared review fixtures.

## Review requests

The website footer links general contact to `info@enstorstark.se`.
The `/about` suggestion section offers `tipsa@enstorstark.se` as an alternative to the form.
Both are public `mailto:` links that open the visitor's email app; the site's delivery workflow handles form submissions only.

`server/review-requests` separates validation, delivery, policy, and submission.
The `/about` route checks origin and parses input before invoking the workflow, then maps its result and retry delay to HTTP.
Login and review-request rate limiters deliberately retain different policies.
The Android app sends no review requests from Firebase Test Lab devices, where Google Play's pre-launch robot fills in forms after every upload; `ReviewRequestModel` clears the form and shows a notice instead.
The iOS app has no such check because Apple runs no automated robot on TestFlight builds.
Playwright runs with one worker; publication, authorship, and map specs share `tests/fixtures/reviews.ts`, with browser helpers in `tests/fixtures/browser.ts`.
Unit image coverage lives beside `review-images.ts`.
