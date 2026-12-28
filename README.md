# Bar Review Application

A collaborative bar review platform where users can create and share reviews of bars.
All users who are created in the system can log in, create private drafts, and edit or publish reviews.
Anonymous visitors see only published reviews, the public map at `/karta`, the public statistics page at `/statistik`, and the RSS feed at `/feed.xml`.
The [Utmärkelser page](docs/agents/reviews.md#bar-awards) shows bars singled out by the reviewers, and winning reviews carry their titles on the homepage cards.

The same backend exposes `/api/v1` for native clients.
It uses bearer sessions, reuses the web workflows, and keeps drafts private.
See [the API contract and design decisions](docs/api.md) and [openapi/v1.yaml](openapi/v1.yaml).
The web app is the primary client; `mobile/` (iOS and Android) is best effort.

## Architecture

The web app and native client enter the same SvelteKit Bun server through different routes.
Web pages use server loads and form actions directly; the native client uses the JSON API.
Both reuse the server workflows and their production adapters.

```mermaid
flowchart TB
    Browser["Browser: Svelte pages"] -->|"web session cookie"| Hooks
    Native["Native iOS / Android app"] -->|"API bearer session"| Hooks
    subgraph App["SvelteKit Bun server"]
        Hooks["hooks.server.ts: session<br/>validation and security<br/>headers"]
        Hooks -->|"web request and locals"| Web
        Hooks -->|"API request and locals"| API
        Web["Web routes"] -->|"writes"| Workflows["Shared server workflows"]
        API["/api/v1 routes and adapters"] -->|"writes"| Workflows
        Web -->|"reads"| Data["Visibility-filtered queries<br/>and read services"]
        API -->|"reads"| Data
        Workflows -->|"side effects"| Adapters["Production dependencies"]
    end
    Data -->|"reviews, users, geocodes"| Mongo[("MongoDB")]
    Adapters -->|"persist and audit"| Mongo
    Adapters -->|"process and store photos"| Images["Image files and preview cache"]
    Data -->|"authorized image reads"| Images
```

Anonymous readers see published and legacy missing-status reviews.
Signed-in reviewers collaborate on drafts and existing reviews; credited authorship is not an access-control role.
Soft-deleted reviews are hidden from everyone.
Browser location stays in memory on the device.

The arrows describe runtime calls and data movement.
Database and image access stay on the server; the browser and native app never connect directly to MongoDB or the upload directory.

### External services

```mermaid
flowchart TD
    Browser["Web browser"] -->|"map styles and tiles"| Tiles["OpenFreeMap"]
    Browser -->|"consent-controlled measurement"| Analytics["Google Analytics"]
    Map["Server map service"] -->|"authenticated address lookup"| Nominatim["Nominatim"]
    Requests["Server review-request workflow"] -->|"deliver bar suggestions"| Discord["Discord webhook"]
```

Map pages read persisted markers without address lookups.
Only authenticated publication and geocoding requests can trigger Nominatim.
The development review-request sink avoids Discord when no webhook is set; automated tests use mocked delivery.
These external calls are separate from browser location, which is never sent to the application backend.

## Explore the repository

Start with the [application lifecycle](src/README.md), then follow a review through [routes](src/routes/README.md), [server workflows](src/lib/server/reviews/README.md), and [persistence](src/lib/db/README.md).
Each folder guide links to representative code and tests.

<!-- prettier-ignore -->
| Area | What the local guide explains |
| --- | --- |
| [Application source](src/README.md) | Hooks, server rendering, browser interaction, and route file conventions |
| [Routes](src/routes/README.md) | Public pages, authenticated actions, and native API entrypoints |
| [Shared library](src/lib/README.md) | Types, metadata, utilities, and browser/server boundaries |
| [Components](src/lib/components/README.md) and [browser helpers](src/lib/client/README.md) | Forms, wizard, maps, images, location, and resource cleanup |
| [Server](src/lib/server/README.md) | Workflows, security helpers, images, caches, and public read services |
| [Database access](src/lib/db/README.md) and [database setup](db/README.md) | Collections, relationships, initialization, and persistent storage |
| [API contract](openapi/README.md) | Runtime validation and generated TypeScript/Swift clients |
| [iOS app](mobile/ios/README.md) | iOS screens, app state, sessions, and API transport |
| [Android app](mobile/android/README.md) | Android screens, app state, sessions, and API transport |
| [Mobile releases](mobile/README.md#releases) | Release tasks, build numbers, signing, and store uploads for both apps |
| [Scripts](scripts/README.md) | Utilities, CI, backup-first deployment, and rollback |
| [Tests](tests/README.md) | Unit, browser/API integration, fixtures, and delivery mocks |

Use [architecture and rule ownership](docs/architecture.md) for detailed policies and the rule-to-test index.
[API decisions](docs/api.md), [deployment](docs/deployment.md), [SEO and seamless browsing](docs/seo.md), [design guidance](DESIGN.md), and [agent guidance](AGENTS.md) cover their respective areas.
Diagrams use Mermaid Markdown fences, which render on GitHub; edit the diagram source with its owning guide when the implementation changes.

## Setup

Two ways to run the app locally.
Either way the site ends up on <http://localhost:5173> with a MongoDB seeded with demo users, so you can log in as `test` / `test-dev-password` right away on a fresh volume.

### Everything in Docker

Needs only Docker.
No local Bun installation and no `.env`:

```bash
make dev
```

Editing a file reloads the browser.
`make dev-down` stops it, and `make help` lists the rest: reset the database, run the tests, open a shell, create a user.

Without `make`, the command is `docker compose -f docker-compose.dev.yml up --build`.

### On your machine

Needs Bun `1.5.0`, plus Docker for the database.
The app refuses to start without `MONGO_URI`, so create a `.env` file first (it is gitignored):

```
MONGO_URI=mongodb://localhost:27017/enstorstark
```

Then:

```bash
bun install --frozen-lockfile --ignore-scripts
bun run db:all   # MongoDB in Docker, seeded with the demo users
bun run dev
```

The review-request form on `/about` does not need a Discord webhook during development.
Without one, validated requests use a local sink that sends no network request and stores no form content.
Set `REVIEW_REQUEST_DISCORD_WEBHOOK_URL` to the development-channel webhook when you want to test real Discord delivery.

`bun run dev` starts only the native Vite process; it does not start MongoDB.
If it reports `ECONNREFUSED 127.0.0.1:27017`, run `bun run db:all` first and leave that database container running.

`bun run dev --open` opens a browser, `bun run build` makes a production build, and [db/README.md](db/README.md) has the other database commands.

## Deployment with Docker

GitHub PR checks, the coverage floor, required merge rules, and backup-first SSH deployment are documented in [the deployment automation runbook](docs/deployment.md).

The repository includes a production app image and a MongoDB container based on `db/Dockerfile`.

`docker-compose.yml` is for deployment only: it expects secrets in `.env`, publishes no ports, and attaches to an external reverse proxy network.
To run the app locally, use `make dev` from [Setup](#setup) instead.

Before first start, create a `.env` file from `.env.example` and set strong credentials:

```bash
cp .env.example .env
```

Then edit `.env` and set at minimum:

- `MONGO_ROOT_USERNAME`
- `MONGO_ROOT_PASSWORD`
- `APP_MONGO_URI` (should include `authSource=admin`)
- `REVIEW_REQUEST_DISCORD_WEBHOOK_URL` (the production Discord channel)

To send push notifications to the apps, also set the optional APNs and FCM credentials described in [Push notifications](docs/agents/notifications.md#configuration).
Wrap the service-account JSON in single quotes in `.env`.
They are credentials like the webhook below.

The development compose stack reads the same variable optionally.
When it is empty, submissions use the local sink; when it is set, local submissions use that configured webhook.
A separately deployed test environment should set the same variable to its test-channel URL.
Automated tests use mocked delivery and must not use any Discord webhook.

Discord webhook URLs are credentials.
Keep them in untracked environment or deployment-secret storage, rotate them if exposed, and never place them in application code or committed config.

The app build also needs `MONGO_URI` to exist at image build time, but it does not need live production credentials.
The compose file uses a non-secret placeholder build arg and passes the real connection string only as runtime env.

The compose file also pins stable container names for the app and MongoDB so the reverse proxy and maintenance commands do not change when the Compose project name changes.

```bash
docker compose up --build
```

That brings up the app and database together.
The app listens on port 3000 inside the Docker network, which makes it suitable for routing from a separate infra repo or reverse proxy stack.
Uploaded images are stored in a named Docker volume so they survive container restarts.

MongoDB authentication is enabled in this compose setup.
The app must connect using credentials through `APP_MONGO_URI`.

The production database image creates indexes on a fresh volume and no application users.
Create the first account explicitly after starting the stack:

```bash
docker compose exec app bun scripts/create-user.js <username>
```

The script uses the app container's configured MongoDB connection.
Demo accounts are seeded only by the development image used locally and in CI.
Existing database volumes and accounts are unchanged; rebuilding does not remove previously seeded accounts.
See [database setup](db/README.md).

If you are wiring this app to a separate Caddy stack, attach the app to the shared external Docker network named `caddy_net`.

The site includes a Google Analytics consent banner and a public settings dialog.
Visitors can change location access, light/dark theme, and analytics-cookie consent without logging in.
Choices apply immediately and are saved in the current browser for one year.
Open settings from the desktop navigation or phone menu without leaving the current page.
Light is the default, independently of the OS theme, and the saved theme renders on the first paint.

The banner and settings share analytics consent.
Google Consent Mode remains active when visitors decline: the Google script still loads and visits can be measured in a limited way without analytics cookies.
Advertising consent always remains denied.
Missing or malformed consent defaults to denied storage and an undecided choice in the UI; settings can still save if analytics is blocked.

The app image prepares the upload directory during image build and runs the SvelteKit server directly as the non-root `bun` user.

`TRUST_PROXY` is enabled in the compose stack so the app can respect forwarded client IP headers from your external proxy.

If your infra repo provides a reverse proxy, point it at the `app` service on port 3000 and route whichever host or path you need there.

### Image storage

Uploaded bar images are written at runtime to `/app/uploads/images` in the production container.
In the Docker setup, that path is backed by the named volume `app-images`, so the files persist across image rebuilds and container recreation as long as you keep the volume.

The `/images/<filename>` route validates the persisted filename and authorizes it through the review that references it before reading from the upload directory.
Images belonging to published or legacy reviews are public and use immutable caching.
Draft images require authentication and use private, no-store caching.

Avoid `docker compose down -v` or manually deleting the `app-images` volume if you want to keep uploaded files.

## Testing

Use `bun test` for the application and script tests.
`bun check` combines Bun type checking with Svelte diagnostics.
`bun lint` runs Bun’s formatter check, Markdown validation, Bun’s linter with the project ESLint rules, and repository checks.
Use `bun fmt` to format files or `bun run format` to also normalize Markdown sentences.
`bun run build` uses SvelteKit’s Vite pipeline to generate the server and browser assets.
The production image uses `bun build` to bundle the account creation script and its password policy.
The project includes unit tests (Bun) and integration tests (Playwright).

GitHub Actions runs every [`make ci FULL=1`](#run-the-ci-checks) check, which requires both suites, lint, typechecking, and OpenAPI validation.
The `bun run test:coverage` command uses Vitest under Bun to measure application TypeScript/JavaScript, including untested modules, and fails if lines, branches, functions, or statements fall below the coverage floor in `vite.config.ts`.
After improving coverage, run `bun run test:coverage:update` to raise the floor and commit the change.
See [CI and deployment setup](docs/deployment.md) for the coverage policy, required GitHub rules, and helper/restore tests.

### Run the CI checks

GitHub runs a [Syft and Grype security scan](docs/deployment.md#required-pr-checks-and-coverage) before the checks below.
The following commands run the check groups in a fresh container.
They need only Docker:

```bash
make check       # fast checks, about a minute: formatting, Markdown, lint, types, OpenAPI, unit tests, coverage
make ci          # make check plus Playwright; lists the backup/restore rehearsal as skipped
make ci FULL=1   # all matrix groups, including the backup/restore rehearsal
```

The rehearsal is the slowest check and only covers backups and deployment, so add `FULL=1` when changing those; GitHub Actions always runs it.
Both check the working tree as Git sees it: committed, changed, and new files, but not ignored ones; GitHub checks the PR merged into `main`.
Reports go to `ci-output/`, and each run ends with a summary of every check.
After installing the dependencies, and building the app for `make ci`, checks run side by side, longest first: up to three with 8 GB for Docker, and one at a time below about 4 GB.
`make ci JOBS=1` overrides it.
Each check's output is printed in one block when it finishes.
Playwright runs in three shards, each with its own MongoDB.
`make ci CHECKS=checks,rehearsal,integration-1` runs only those groups, including a named rehearsal; GitHub Actions runs each group as its own job.
`make ci` also starts seeded MongoDBs, and the backup/restore rehearsal uses the host's Docker daemon through its socket.
Runs from different checkouts can run at the same time, but a new run in the same checkout stops the previous one.

### Run all tests

```bash
bun run test
```

### Run unit tests only

```bash
bun run test:unit
```

### Run integration tests only

```bash
bun run test:integration
```

### What is covered by tests

- Slug generation helpers
- Overall rating calculation logic
- Review form sanitization and validation helpers
- Image MIME and file signature validation
- Request IP extraction behavior
- Audit logging normalization and error handling
- Login rate-limit behavior
- Public review statistics and its 24-hour cache
- Public map marker serialization, price labels, geocoding fallbacks/retries/throttling, and its 24-hour cache
- Browser-only home/detail distances, optional nearest sorting, saved-coordinate visibility, location permission failures/recovery, privacy, and cleanup
- Automatic client-side map location and camera behavior
- Public RSS publication dates, stable entry IDs, XML escaping, HTTP validators, and browser navigation that preserves the signed-in session
- API contracts, bearer/cookie isolation, expired/revoked sessions, draft detail/history/image access, rejected writes without mutations, malformed/oversized input and quotas, large image decoding/uploads, strong edit preconditions, cache validators, and publication conflicts

In Docker, run `bun test ./src/`, `bun check`, `bun lint`, and `bun run test:integration` inside the app container with `docker compose -f docker-compose.dev.yml exec app <command>`.
Install Playwright's system libraries as root and Chromium/Firefox as the container's normal app user:

```bash
docker compose -f docker-compose.dev.yml exec --user root app bun run playwright install-deps chromium firefox
docker compose -f docker-compose.dev.yml exec app bun run playwright install chromium firefox
```

The managed preview binds to `127.0.0.1` and uses a local mock webhook.
Use only a development/test database: shared fixtures temporarily reset quotas and restore them afterward.

### Dependency security

Run the complete `bun audit` after dependency updates, including development dependencies.
The pinned Bun 1.5.0 Alpine image contains production dependencies, compiled application code and the account creation script.
Run Bun commands in the development image or on the host.
In Docker:

```bash
docker compose -f docker-compose.dev.yml exec app bun audit
```

Run `make dev-rebuild` after dependency changes to refresh the dependency volumes while preserving MongoDB data.
See [dependency security and design decisions](docs/dependency-security.md) for the reviewed versions, runtime compatibility decisions, update commands, regression evidence, and audit results.

Security regressions include malicious external map attribution, cookie attribute injection, session renewal/revocation, and SVG/HEIC uploads with misleading MIME types.
The managed Playwright preview explicitly uses production mode to check production session cookies.

## User Management

All users must be created in the system before they can log in and create reviews.
Provision application accounts through the script below.

### Creating Users via Script

Use the provided script to create new users:

```bash
bun run create-user <username>
```

When running against an authenticated MongoDB, set `MONGO_URI` with credentials before running the script:

```bash
MONGO_URI='mongodb://<user>:<password>@mongo:27017/enstorstark?authSource=admin' bun run create-user <username>
```

For example, run the following command and paste a unique password from your password manager at the hidden prompt to provision `johan_2024`.

```bash
bun run create-user johan_2024
```

For automation, pass one password line from a secret source over redirected standard input using `bun run create-user --password-stdin <username>`.

**Username Requirements:**

- 3-31 characters
- Only lowercase letters, numbers, hyphens (-), and underscores (\_)
- Cannot include spaces or special characters

**Password Requirements:**

- Minimum 15 Unicode code points for account creation and sign-in
- Maximum 255 UTF-16 code units

### User Roles

All created users have the same permissions:

- Can log in to the application
- Can create new bar reviews as private drafts
- Can edit any existing bar review
- Can view and publish any draft
- Can select the full set of credited authors when creating/editing reviews

Editing is collaborative: at least one author must be selected.
A selected editor becomes primary; if the editor opts out, a selected existing primary is retained, otherwise the first selected author in checklist order becomes primary.
Remaining selections are stored as co-authors.

Publishing is also collaborative and one-way.
It preserves credited authors and records the publisher in the change history and audit log.
There is no role system or unpublish action.

## Seeding Demo Bars

Fill the development database with mixed demo bars (default 20).
The Docker development database creates the `dj` and `test` users when its Mongo volume is first initialized.

Every ten reviews contain six with complete beer data (33, 40 or 50 cl), one with explicitly unknown volume and brand, and three older reviews with missing optional fields.
Older records omit volume, attributes, coauthors, image focus, history and publication status; some also omit brand or price.
They remain public through the normal legacy fallback.
One of the six complete reviews is a private draft, so the default 20-record batch contains two drafts.

The mix includes regular and happy-hour prices, listed and custom beer brands, varied ratings, Swedish descriptions, bar attributes and image focal points.
Dates span recent weeks and past years, with some price-change history.
Fictional bars use addresses mainly in Göteborg, with Mölndal and Stockholm also represented.
Field coverage cycles predictably while names, prices, brands and rating details vary, so missing-data cases remain available on repeated runs.

With the Docker development stack:

```bash
docker compose -f docker-compose.dev.yml exec app bun run seed-bars
docker compose -f docker-compose.dev.yml exec app bun run seed-bars 12
docker compose -f docker-compose.dev.yml exec app bun run seed-bars 12 --fresh
```

On your machine, use `mongodb://localhost:27017/enstorstark` or the equivalent address with `127.0.0.1`.
Development Compose supplies `mongodb://mongo:27017/enstorstark`.
The seeder rejects credentials, custom ports, other databases and URI options before connecting.

```bash
bun run seed-bars
bun run seed-bars 12
bun run seed-bars 12 --fresh
```

`FRESH=1` is only for the Make command; `--fresh` is only for the Bun script command.
Fresh mode deletes every existing bar before creating the demo bars.
Seeding is disabled when `NODE_ENV=production` and stops without changing bars if the database contains no users.
Existing records are left alone unless fresh mode is requested.

## Creating Reviews

1. Log in at `/login` with your username and password
2. Select **Skapa utkast** in the homepage navigation to open `/admin/reviews/create`
3. Fill in the review details:

   - **Barens namn** (Bar Name)
   - **Adress** (Address)
   - **Författare** (Authors): Select everyone who contributed; at least one author is required, and you can deselect yourself
   - **Bild** (Image): Upload an image of the bar
   - **Din recension** (Description): Write your detailed review
   - **Betygsätt din upplevelse** (Ratings): Rate aspect 0-5 scale

4. Click **Spara utkast**.
   The fully validated review is saved as a private draft.
5. Open the draft detail page and click **Publicera recension** when it is ready for everyone.

All authenticated users can see drafts on the home page and management list.
Amber **Utkast** and green **Publicerad** badges make their status visible.
Anonymous visitors cannot find drafts in home/search or open their detail, history, or image URLs.

Reviews created before draft support have no `publicationStatus` field.
They remain public and editable without a migration; a missing status is interpreted as published.

## Editing Reviews

1. Go to a review page (drafts are visible only while logged in)
2. Log in and click "Redigera" (Edit); any authenticated user can edit the review
3. Modify the review details and the full author selection
4. Click submit to save changes; the selected editor becomes primary.
   If you opt out, a selected existing primary is retained, otherwise the first selected author in checklist order becomes primary

## RSS subscriptions

Anyone can follow new publications by adding the site's `/feed.xml` URL to an RSS reader.
The Swedish FAQ at `/about` links to the feed, and each page includes an RSS autodiscovery link.
For local development, use <http://localhost:5173/feed.xml> with `make dev` or `bun run dev`.
Subscriptions and polling intervals are managed by the reader; the app does not store subscribers.

The RSS 2.0 feed contains brief announcements for the 50 latest public reviews, including existing reviews when a reader first subscribes.
Anonymous and signed-in visitors receive the same feed: published reviews and legacy reviews without a `publicationStatus`, never drafts or unknown statuses.
Announcements contain the bar's name, address, overall rating, and a link to its full review.

Publication dates come from the earliest draft-to-published change-log entry, with `createdAt` as the fallback for reviews without publication history.
Reviews without a valid publication date are omitted.
Entries are ordered by publication date descending, then review ID descending.
An entry's ID uses the MongoDB review ID, so edits to the title, slug, or other fields refresh its content without creating another entry or changing its publication date.

The endpoint uses five-minute HTTP caching and content-based ETags for conditional requests.
Database failures return a Swedish HTTP 503 response with `no-store`.
The FAQ link uses full browser navigation so SvelteKit does not treat the XML endpoint as a review page or replace the navbar's signed-in state with an error page.
No additional configuration or database migration is required.

## Statistics

`/statistik` is public and always uses the same data for anonymous and logged-in visitors: published reviews plus legacy reviews without a `publicationStatus`.
Private drafts are never included.

The page shows the number of reviewed bars, the number with `Göteborg` in their address, average beer price, the cheapest and most expensive bar or tied bars, average overall rating, and the number and share of happy-hour findings.
Price and value averages, sample counts, rankings and brand comparisons exclude happy-hour prices.
Happy-hour reviews still count toward review totals and ratings.

**Totalt spenderat** estimates the reviewers' bill: each public active bar's saved whole-krona price (1–999) multiplied by its distinct credited reviewers, including happy-hour prices.
Count the primary author and co-authors once per bar, retaining credits for deleted accounts and supporting legacy string co-authors.
Blank/malformed credits and invalid prices contribute zero; no eligible spending returns 0 kr.
This assumes one beer per reviewer and uses current saved prices.

Statistics are calculated with a MongoDB aggregation and cached in each Bun process for 24 hours.
The cache is cleared immediately when a published review is edited or a draft is published, so normal review changes appear without waiting for the TTL.

Both review forms accept an optional **Volym (cl)**: a whole number from 1–200.
Leave it blank when the serving size is unknown, or clear it to remove a saved size.
Existing reviews are not backfilled with an assumed glass size.
Details show known volume and **kr/cl** (price divided by volume), such as 65 kr for 50 cl → 1,30 kr/cl.
Higher means more beer per krona; ratings remain unchanged.

The statistics page adds an overall average kr/cl, the five lowest and highest kr/cl entries, and one beer-brand table combining average price, price count and average kr/cl with its own volume-qualified sample count.
Missing volume data appears as `–`.
Every eligible regular-price review has equal weight in averages.
Reviews need both a valid size and price to count; unknown sizes are omitted from these metrics but still count in price-only statistics.
Happy-hour findings are counted separately.
Clearing sizes, editing prices, publication and deletion invalidate the same public statistics cache.
The API exposes nullable `beer.volumeCl` and the same value statistics; older clients that omit volume on an edit preserve the saved size.

Click a beer-brand table heading to sort that column, and click it again to reverse the order.
Names start in Swedish alphabetical order, prices and kr/cl lowest first, and counts highest first.
Numeric ties use Swedish brand order; missing kr/cl stays last in either direction.
Sorting uses unrounded values, applies only to the current page visit and resets to lowest price first on reload.
The same four-column table is used on phones, with narrower outer gutters and more row padding.
All columns remain visible without sideways scrolling; long brand names wrap while prices stay on one line.
Header sorting works at every screen size and resizing preserves the selected sort.

## Map

`/karta` is a public, mobile-first map of published reviews and legacy reviews without a `publicationStatus`.
Drafts are never returned to the map, including for signed-in visitors.

The map is rendered with bundled MapLibre GL JS and the free, keyless OpenFreeMap Liberty style.
MapLibre's stylesheet is bundled with the app, while the browser only fetches the map style and tiles from OpenFreeMap.
The existing Google Maps link on each review page is separate and remains unchanged.

Each marker has a permanently visible beer-price label when the review contains a valid price.
Happy-hour prices use an asterisk, for example `65 kr*`, with an accessible explanation.
The price is visual only: the marker button remains the sole click and keyboard-focus target.
MapLibre moves an outer, fixed-size marker wrapper, while hover and selection animations are applied only to the button inside it.
This separation keeps markers attached to their geographic positions while the map is panned or zoomed.

### Distance sorting and current location

With location enabled, opening the home page, a review detail page, or `/karta` asks the browser for location permission and starts `watchPosition` without a separate location button.
An existing browser permission decision is respected.
The shared browser helper uses balanced accuracy, permits a cached fix up to 15 seconds old, and gives each position attempt a 10-second timeout.
These values are not a polling interval: the browser decides how often to provide updates and may reduce them in a background tab.

Location is enabled by default.
Turn it off in settings to stop location requests throughout the site, including the review form's explicit location action.
The `location_enabled` cookie stores only `true` or `false`, never coordinates; a missing cookie enables location and an invalid value disables it.
Turning location off clears active watchers, browser positions, distances, and the map location marker.
Nearest sorting falls back to latest and links to settings.
Turning it on does not override a browser permission denial.
The settings dialog never starts location tracking itself.

Home sorting defaults to `Senaste`.
The optional `Närmast` selection (`sort=nearest`) orders matching bars by their unrounded straight-line distance, with newest-first ordering for ties.
The homepage renders 24 cards initially and automatically appends more while scrolling.
Search, filters and sorting cover the entire matching collection; nearest uses an on-demand index of saved bar positions without transmitting visitor coordinates.
Back restores the loaded list and scroll.
Without JavaScript, ordinary batch links keep all public reviews discoverable.
See [SEO and seamless browsing](docs/seo.md) for metadata, sitemap and Search Console rollout steps.
Search and attribute filters still apply.
Bars without saved coordinates remain visible at the end without a distance label.
Until a valid user position is available, nearest sorting falls back to newest first with a Swedish explanation; the selection stays active and recovers on a valid fix.
Permission errors are non-blocking and clear card/detail distances.

Cards and review details show the approximate Haversine distance beside Lucide's Route icon, formatted in Swedish with one decimal and kilometres (`1,2 km`).
This is not a walking or driving route length.
The page loaders read saved points for already-authorized reviews, without sending requests to Nominatim.
Missing results or a failed coordinate lookup leave reviews readable without distances.
Signed-in draft views can use already-saved coordinates; public reads never include draft or unknown-status review data.
Review documents and `/api/v1` remain unchanged; distance sorting is a web presentation feature and requires no migration or configuration.

The first valid position centers the map once while preserving its current zoom, bearing, and pitch.
If the visitor moves or operates the map before that first fix, automatic centering is skipped.
Later fixes update only the blue location dot and accuracy circle, so the visitor remains free to pan elsewhere.
The watcher, event listeners, and location marker are removed when leaving the map.

Current coordinates stay in page memory only while a home, review detail, or map page is open; each page clears its watcher on teardown.
They are never sent to the application server or Nominatim and are not logged, placed in analytics, cookies, or browser storage.
Consequently, live location updates create no Nominatim traffic and need no server-side throttle.
OpenFreeMap still receives ordinary style and tile requests and can process connection data, including the visitor's IP address and the requested map area.
Production must use HTTPS, and the global `Permissions-Policy` permits geolocation only for the same origin while keeping camera and microphone disabled.

### Address and marker caching

Verified venue coordinates are stored on the review.
Fallback geocodes are stored in MongoDB's `map_geocodes` collection under separate keys for addresses and named venues.
Valid geocodes are retained permanently.
An address that Nominatim cannot find is retried after 30 days; a temporary lookup failure is retried after one hour.

The assembled public marker list is cached in each app process for 24 hours and shares concurrent reads.
Expiry or invalidation only rebuilds that list from the persisted reviews and geocodes—it does **not** geocode every address again.
The marker-list cache is invalidated after a successful geocode, after publishing a review, or after editing a published review.
Draft creation and edits do not invalidate it.

Publication makes a verified selection available to the map immediately and queues an address lookup when coordinates are missing.
See [venue address suggestions](docs/agents/reviews.md#venue-address-suggestions) and [map policy](docs/agents/map.md#map-data-and-geocoding).

On first use, a map can have no markers even when reviews exist.
Once the interactive map is ready, a signed-in editor's browser asks `/karta/next-marker` to resolve at most one uncached public address.
Anonymous visitors can view cached markers but cannot trigger geocoding.
The server uses Nominatim with a process-wide single in-flight lookup and a minimum one-second interval, then persists the result before adding its marker.
This fills the cache gradually without a launch-time bulk import.
Invalid or unknown addresses do not receive a marker, which is why the UI intentionally does not show a “resolved/total” counter.

Every address first uses the exact saved text.
If that returns no results and the first comma-separated segment ends in a supported standalone street-type word followed by a house number, a second search removes only that street-type word.
For example, `Kullassepa tn 4, 10146 Tallinn, Estland` falls back to `Kullassepa 4, 10146 Tallinn, Estland`.
The fallback requests at most five address-layer results with address details and accepts a result only when road, house number, locality, and any supplied postcode match.
For Swedish postal addresses without that street-type fallback, the server can search for the published venue name and street and check the postal town.
See the [matching and retry rules](docs/agents/map.md#map-data-and-geocoding).

Geocode cache entries carry a strategy version.
Resolved entries are never reconsidered, while an older negative entry without the current strategy version can bypass its previous retry time once so improvements to the matching strategy take effect without a migration.
Current negative entries continue to observe the normal 30-day or one-hour retry period.

## Architecture and verification

[Architecture and rule ownership](docs/architecture.md) describes the request flows, module boundaries, and the implementation and tests for each important rule.

Runtime changes follow TDD: reproduce the behavior with a failing test before implementation, then cover relevant access-control and failure paths.
[AGENTS.md](AGENTS.md) makes this mandatory for coding agents, including tools without skills support; the repository-local [secure-tdd skill](.agents/skills/secure-tdd/SKILL.md) supplies the workflow.
API body limits, rate-limit ordering, image validation, version checks, and compatibility choices are documented in [docs/api.md](docs/api.md).

Run `bun test ./src/`, `bun check`, and `bun lint`; also run `bun run test:integration` for route, UI, authentication, or workflow changes.
Browser tests run serially with shared development/test database fixtures and a local mock Discord server.

## Technology Stack

- **Framework**: SvelteKit
- **Language**: TypeScript
- **Database**: MongoDB
- **Authentication**: server-side sessions
- **Password Hashing**: Argon2id via `Bun.password`
- **Styling**: Tailwind CSS

### Rating comparison helpers

Both review forms show counts of other active reviews within 250, 500 and 1,000 metres, plus the five nearest reviews, beside barhop potential.
Saved coordinates are reused; for an unknown address, **Använd min position** explicitly compares from the browser position without sending or storing it.
Counts disclose missing coordinates, include drafts for signed-in editors, and never set the rating automatically.
Statistics also lists regular-price averages and kr/cl by beer brand, including custom brands and separate price and volume-qualified sample counts.
