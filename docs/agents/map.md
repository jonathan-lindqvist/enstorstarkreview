# Map

Rules for `/karta`: geocoding, map data, distance sorting, and the browser map client.
Part of the agent guidance in [AGENTS.md](../../AGENTS.md).

## Map data and geocoding

`/karta` uses MapLibre GL JS with OpenFreeMap's keyless Liberty style, or its `dark` style while dark mode is active; the map swaps styles live on a theme change, which keeps the DOM-based review and location markers.
The dark style adds a building extrusion layer from zoom 14 using the same tile heights and `hide_3d` flag as Liberty.
Flat footprints cover buildings without usable height data, and the building layer works with `Sol/skugga` off or on.
The server-only `server/review-map.ts` composes one process-wide service from `server/map/`: address matching, Nominatim transport, geocode storage, marker loading, and coordination.
Marker loading queries only `PUBLIC_REVIEW_FILTER` reviews, prefers a matching verified point stored on the review, then reads a matching venue result before the shared address result in `map_geocodes`.
Serialize only the marker fields and coordinates the client needs.
Include a review's valid `beerPriceKr` and `isHappyHourPrice` in its marker, but omit invalid prices without dropping the marker.
Resolved coordinates are retained permanently; current-strategy `not_found` results retry after 30 days and temporary failures after one hour.
Strategy version 3 lets older negative entries bypass their old `retryAt` once during gradual resolution.
Keep active claims and resolved entries intact.
The 24-hour in-process marker-list cache rebuilds from MongoDB on expiry—it must never trigger a bulk Nominatim refresh.
Publishing makes a verified position visible through the review's public status change.
For a review without a verified point, queue the newly public address for a background attempt using the same throttle and reuse or retry policy.
Publication remains successful if geocoding fails.
The queue holds up to 32 waiting reviews and rechecks the saved public address before sending it to the provider.
Older reviews and unresolved addresses can still be retried after the map becomes interactive.
A signed-in editor can POST to `/karta/next-marker` to resolve at most one eligible public address.
Anonymous visitors can read cached markers.
The endpoint requires `locals.user` and checks the request origin.
Draft creation or draft edits must not invalidate this cache.

Every address lookup first sends the exact saved address.
Validate the entire response before selecting a candidate, including the coordinates and the types of any supplied name, category, type and address fields.
A malformed response at any stage stops the attempt and records a temporary failure on the claimed key.
A well-formed response with no matching candidate or an ambiguous venue or town counts as `not_found`.
Only after a zero-result response may the address fallback remove a supported standalone street-type word immediately before the final house number in the first comma segment.
The fallback requests at most five address-layer results with address details and accepts only a strict road, house-number, locality, and supplied-postcode match.
For other addresses in the form `Gata 1, 411 01 Göteborg`, an empty exact search permits a Swedish venue lookup.
The five-digit postcode may omit the space and the country suffix may be Sverige, Sweden or SE.
Search for the published title and street in Sweden's POI layer, requesting at most five results with address details.
Require a unique hospitality venue with a matching name and street, retaining Swedish letters and treating standalone `och` and `&` as equivalent.
Reject conflicting house numbers or postcodes.
A matching locality is sufficient.
Otherwise require a unique Swedish town matching the saved name and postcode in the address layer, in the same municipality as the venue and within 10 km of it.
Only the venue's coordinates may become the marker.

Venue claims and results use a separate key under the existing unique index, prefixed with a control character that address normalization always removes and encoding the normalized name and address as a JSON pair.
Keep the persisted key independent of search eligibility so that changes to Swedish address parsing cannot hide a saved pin.
A current `not_found` address with `exactEmpty: true` permits independent venue attempts without repeating the address request.
After waiting for a provider slot, recheck public visibility, title, address and the absence of a matching verified pin before every request.
If the review has changed, stop and let the short claim expire without recording a negative result.
Use the configured endpoint with encoded query parameters, reject redirects and limit responses to 128 KiB before parsing.
Allow at most three requests per attempt through the shared single-flight limiter, at least one second apart.
The [public Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) limits the entire application to one request per second.
Use a single geocoding process with that provider and keep provider attribution visible.
Transport or API failures remain `failed` and must not trigger the relaxed fallback.
A successful lookup invalidates the map cache.

## Distance sorting and display

Home sorting defaults to `Senaste`; the web-only `sort=nearest` option orders valid Haversine distances first, with newest-first ties and unknown distances last.
Keep the API sort contract unchanged.
Home and detail loaders read saved coordinates only after authorizing reviews, return them separately from review fields, and tolerate missing or failed address lookups.
Reuse the read-only lookup under `server/map/` for map markers; page loads must never trigger geocoding.
Show Swedish one-decimal kilometres with the Lucide Route icon and an accessible straight-line explanation.
Request location on home and direct detail visits only when enabled in settings, dispose watchers on teardown, and keep visitor coordinates in page memory only.
Errors or disabling location clear distances, fall back to newest-first ordering without changing the selected nearest option, and remain non-blocking.
Disabled nearest sorting links to settings rather than displaying a loading message.

## Map client and location

`/karta` is a dedicated viewport-height screen below the shared navigation; the layout omits the footer only for this route.
`ReviewMap.svelte` fills its parent, accepts optional `controls` and `messages` snippets for the compact heading/filters and page status messages, and stacks map/location errors with those messages in a bounded, keyboard-focusable scroll region below the fixed controls.
The messages fit their content up to a 32rem maximum and leave the rest of the map interactive.
`BarAttributeFilters` uses its opt-in `floating` presentation here: a native auto popover with bounded scrolling, light dismiss and Escape focus restoration.
Home retains the default inline presentation.
Keep the map size and camera unchanged when filters open, close or change.
A disposable `ResizeObserver` updates MapLibre when its container changes size.
MapLibre's attribution control sits at the top-right below the zoom buttons, with bounded width for expanded credits.
The selected preview stays one rem above the bottom safe area, independently of attribution expansion.
Preview titles are limited to two visible lines, retaining the full accessible text and a title tooltip.
On short screens, scroll preview metadata while keeping its close and review actions visible.
Escape dismisses the topmost filter/menu before the preview.
Respect safe areas and keep attribution accessible without covering the preview.
Browser regressions live in `tests/page-layout.test.ts`.

The selected review's overall rating uses `RatingGlass` without a visible number; zero renders no mug.
Keep the accessible rating value and all existing preview scrolling and focus behavior.

## Sun and shade

The web-only `Sol/skugga` mode is off by default and calculates estimated building shadows from the existing OpenFreeMap tiles, without a paid service or API key.
`review-map/SunControls.svelte` owns the native time popover and page-memory selection.
The closed control shows `Idag` or the selected day/month above the time, including the year when it differs from the current Stockholm year.
Dates and times use `Europe/Stockholm`; the five-minute slider follows the actual 23-, 24-, or 25-hour day and displays the offset to distinguish repeated autumn times.
Changing the date preserves wall time, choosing the first repeated time or the next valid spring time.
`Nu` resumes minute-by-minute live updates while the page is visible.
The shadow mode never changes the camera, filters, selected marker, or bottom preview spacing.

`review-map/sun-shadows.ts` loads only when enabled and owns the disposable calculation worker, map source, layer, and listeners.
Slider input and map movement request live frames at most ten times per second, retaining the last shadow while the next frame is calculated.
One reusable worker runs one job at a time, publishes completed frames in order, and takes only the latest pending time and viewport next.
Time-only frames reuse admitted geometry in the controller and worker; only a new revision or a replacement worker receives a full snapshot.
Camera movement, building source data, style changes, and visibility restoration invalidate the controller snapshot; disablement and teardown release both caches.
`utils/sun-shadow-buildings.ts` admits finite Polygon/MultiPolygon geometry and valid `render_height` / `render_min_height` values before expensive work.
It accepts at most 5,000 fragments and 100,000 vertices; invalid buildings make the result partial instead of inventing heights.
These quotas apply to the complete snapshot before viewport filtering.
The worker uses SunCalc 2.1.3's north-based degree angles and clipper-lib 6.4.2 to project footprint and wall faces onto flat ground, preserve courtyards, merge overlaps, and clip to the viewport.
Union and viewport clipping use local integer millimetres before converting back to map coordinates, keeping shared building edges stable during live time changes.
Before generating faces, the worker excludes footprints whose swept shadow bounds cannot reach the viewport, accounting for both building heights and the current sun direction so offscreen buildings can still cast into view.
Worker startup has a separate ten-second deadline; the two-second calculation budget begins when the worker starts its job.
The controller terminates exhausted work, discards replies from canceled jobs, ignores its own source events, and removes stale geometry on errors, zoom-out, or disablement.
Style swaps recreate the overlay with the current theme colour.
Already loaded building fragments remain usable while more map tiles arrive; new fragments trigger another frame and incomplete coverage is marked partial.

Shadows render from zoom 15; night, solar elevations below 3°, missing data, and exhausted limits have separate Swedish feedback.
Only loaded building tiles contribute, so map-edge coverage and mapped heights can be incomplete.
Terrain, trees, awnings, weather, terrace locations, and automatic sunny-bar labels are outside this model.
Coordinates, selected dates, and calculated shadows stay in page memory and workers.
The calculation scripts are bundled locally and use the existing map tiles without any additional service requests.
Unit regressions live beside the building admission, time, geometry, and controller helpers; browser coverage lives in `tests/sun-shadows.test.ts`.
The browser regression asserts zero outgoing network requests during slider changes after initial loading.

## Location privacy and markers

The shared location helper enforces the browser's `location_enabled` cookie before registering `watchPosition`: missing means enabled, `true` enables, and every other value disables.
Settings changes stop active watchers, ignore late callbacks, and clear the map location marker.
Re-enabling resumes mounted consumers without changing the map's first-fix camera rules.
Browser permission is separate.
The explicit review-form location action also respects this preference.

The map starts centered on Göteborg at zoom 12.5 and must never fit or recenter to review markers.
On mount, home, detail, and map pages use the shared `client/user-location.ts` browser `watchPosition` helper with `enableHighAccuracy: false`, `maximumAge: 15000`, and `timeout: 10000`; there is deliberately no fixed polling interval or location button.
The first valid fix may center the camera once without changing zoom, bearing, or pitch, unless the visitor interacted with the map first.
Subsequent fixes move only a pointer-transparent blue dot and accuracy circle.
Never send current coordinates to the application backend, Nominatim, logs, analytics, cookies, or browser storage; OpenFreeMap still receives normal tile requests for the viewed area.
Clear the watcher, location marker, and listeners when the component is destroyed, and keep permission and lookup errors non-blocking and in Swedish.

Review markers use a fixed 2-rem outer positioner for MapLibre's `transform`; it must not have a transform transition.
Apply hover and selected transforms only to the inner button so markers cannot lag during map movement.
A valid beer price is an always-visible, pointer-transparent label to the right of the button (`65 kr`, or `65 kr*` with a happy-hour tooltip/accessibility note).
The button remains the only clickable and focusable element.
Raise the positioner's stacking order for hover, focus, and selection, but do not let focus styling leave the price in its selected color after the preview closes.
`ReviewMap.svelte` must import `maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url` and call `setWorkerUrl` before constructing the map; this makes Vite bundle the worker and its MapLibre dependencies, avoiding missing worker-module assets in development and production.
Keep MapLibre CSS bundled locally and retain the OpenFreeMap and worker CSP allowances in `vite.config.ts`.
Do not restore a resolved/total map counter: an invalid or unmatched address may legitimately never receive a marker.
