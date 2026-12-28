/**
 * Generated from openapi/v1.yaml by scripts/generate-api-types.js.
 * Do not edit by hand. Run `bun run api:types` after changing the contract.
 */

export interface paths {
    "/bar-awards": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the bar award categories and current winners. */
        get: operations["listBarAwards"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/bar-awards/{category}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Assign, replace or clear an award winner.
         * @description Any reviewer can choose any published review. Send the category version from
         *     the list to avoid overwriting a newer assignment. A null reviewId clears the winner.
         */
        put: operations["setBarAwardWinner"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/images/{filename}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                filename: string;
            };
            cookie?: never;
        };
        /**
         * Download a review photo.
         * @description Use the `image.url` of a review instead of building this path. Images of drafts need
         *     authentication. Published images are immutable and can be cached forever.
         *
         *     Without `preview`, the response is the original upload, which can be several megabytes
         *     and tens of megapixels. Lists and detail screens should request a preview: a WebP scaled
         *     to at most 768 (`card-v1`) or 1280 (`detail-v1`) pixels wide, never enlarged. A preview
         *     has the same access rules and cache headers as the original.
         *     Responsive photo presets `photo-480-v2`, `photo-768-v2`, `photo-1280-v2`,
         *     `photo-1920-v2`, and `photo-2560-v2` use quality-90 WebP at the named maximum width.
         *     Legacy presets retain their existing bytes and quality.
         */
        get: operations["getImage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/map": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get map markers for published reviews with known coordinates.
         * @description Coordinates come from the published review's verified place selection or the server's
         *     cached venue or address coordinates. A review without coordinates has no marker.
         *     Clients must never send the device location to this API.
         */
        get: operations["getMap"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/map/geocoding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Geocode at most one published review address that has no marker.
         * @description Reviewers call this after the map is shown. The server makes at most one address
         *     attempt per call and returns 204 when there is nothing to do or another attempt is
         *     active. After an empty address search, the server may look up a Swedish venue by
         *     its published name and street and verify its postal town within the same attempt.
         */
        post: operations["resolveNextMapMarker"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/nearby-reviews": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Count reviewed bars near an address, for the barhop rating.
         * @description The same comparison as the web review form, beside the barhop rating. The center is the
         *     selected venue's verified position, when supplied, or a saved position for the same
         *     normalized address. The server never geocodes a new address and never accepts a
         *     device location. Counts include drafts, so the endpoint requires a token. When editing,
         *     pass the review's slug as `exclude`: that review is left out of the counts, but its own
         *     saved address can still be the center. Distances are approximate, as the crow flies.
         */
        get: operations["getNearbyReviews"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/place-suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Find a venue and address while editing a review.
         * @description Search worldwide with a bias toward Göteborg. Results may include published review addresses
         *     and OpenStreetMap data. When the shared OpenStreetMap quota is exhausted, published review
         *     matches can still be returned. If there are none, the response is 429.
         */
        post: operations["searchPlaceSuggestions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/push-devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Register or refresh this device for notifications about new reviews.
         * @description The apps call this when notifications are on and the push token, the signed-in user
         *     or the APNs environment changes, and at least once a month. Devices that do not
         *     refresh within 60 days are forgotten.
         *
         *     A device registered with a valid bearer token belongs to that user, who gets no
         *     notification about a review they are credited on or publish. Without a token the
         *     device is anonymous, so registering again after signing out detaches it from the user.
         *     An invalid or expired token is a 401 and changes nothing.
         *
         *     The IP quota is consumed before parsing, including malformed requests. The JSON body
         *     must be at most 4 KiB.
         */
        put: operations["registerPushDevice"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/push-devices/removal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Stop notifications to this device.
         * @description The apps call this when the user turns notifications off. Anyone holding the push
         *     token may remove it; an unknown token is also a 204. The IP quota and the 4 KiB body
         *     limit are the same as for registration.
         */
        post: operations["unregisterPushDevice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/review-metadata": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Rating aspects, overall-rating rules, beer brands and input limits.
         * @description Clients render rating labels and build the review form from this data.
         */
        get: operations["getReviewMetadata"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/review-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask the reviewers to review a bar.
         * @description Uses the same validation, rate limits and Discord delivery as the web form.
         *     The IP quota is consumed before parsing, including malformed requests. The JSON
         *     body must be at most 16 KiB. Only valid submissions consume the global delivery quota.
         */
        post: operations["createReviewRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reviews": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List reviews.
         * @description Anonymous clients get only published reviews. Authenticated clients also get drafts.
         *     The search matches the title, location, description, beer brand and authors.
         *     Use `sort=updated` to see the most recently updated reviews first.
         */
        get: operations["listReviews"];
        put?: never;
        /**
         * Create a draft review.
         * @description New reviews are always drafts. Publish them with the publication endpoint.
         *     The response and Location refer to the created review at readback, even if its slug changes concurrently.
         *     The JSON body must be at most 22 MiB; decoded images must be at most 15 MiB.
         */
        post: operations["createReview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reviews/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        /**
         * Get one review.
         * @description Drafts return 404 to anonymous clients.
         */
        get: operations["getReview"];
        /**
         * Replace the editable fields of a review.
         * @description Any reviewer may edit any review. Send every editable field; omit `image` to keep the
         *     current photo and `attributes` to keep the current attributes. The publication status is never changed. The slug may change, so use
         *     the returned review's `slug` afterwards.
         *     If the review is renamed concurrently, the response still refers to the same review ID.
         *     The JSON body must be at most 22 MiB. If-Match requires a current strong entity tag;
         *     wildcard and weak-only preconditions return 412 and never permit an unconditional overwrite.
         */
        put: operations["updateReview"];
        post?: never;
        /**
         * Delete a review.
         * @description Any reviewer may delete any review, draft or published, like on the web. The review is
         *     hidden from every reader afterwards; its history and photo stay on the server, and
         *     copies that browsers or shared caches already hold can remain. A deleted review returns
         *     404 everywhere, including a second delete. If-Match requires a current strong entity tag,
         *     so a review that changed since the client read it is never deleted.
         */
        delete: operations["deleteReview"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reviews/{slug}/history": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        /** Get the change history of a review, newest first. */
        get: operations["getReviewHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reviews/{slug}/publication": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish a draft review.
         * @description Publication is one-way and keeps the credited authors.
         *     If the review is renamed concurrently, the response still refers to the same review ID.
         *     Publication prepares the public map marker independently of notification delivery.
         *     A manual address may resolve in the background or remain eligible for a later retry.
         */
        post: operations["publishReview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with a username and password.
         * @description Uses the same credential checks, rate limits (per IP and per username) and audit
         *     events as the web login. Sessions expire after 14 days of inactivity or 30 days
         *     after sign-in, whichever comes first. If a valid bearer token is supplied, successful
         *     sign-in revokes that session and issues a new token. Other sessions stay active.
         *     Passwords shorter than 15 Unicode code points are rejected as invalid credentials.
         *     The IP limit is consumed before body parsing, including malformed requests. The
         *     JSON body must be at most 16 KiB; structurally valid bodies also consume the username limit.
         */
        post: operations["createSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/sessions/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get the signed-in user and the token expiry. */
        get: operations["getCurrentSession"];
        put?: never;
        post?: never;
        /** Sign out and invalidate the token. */
        delete: operations["deleteCurrentSession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/statistics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get statistics for published reviews. */
        get: operations["getStatistics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List reviewer usernames for the author picker. */
        get: operations["listUsers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        BarAttribute: {
            key: components["schemas"]["BarAttributeKey"];
            /** @description Swedish label. */
            label: string;
        };
        /** @enum {string} */
        BarAttributeKey: "quiz" | "liveMusic" | "boardGames" | "shuffleboard" | "darts" | "billiards" | "karaoke" | "sportsTv";
        /** @description Bar features such as quiz or darts, in display order, without duplicates. */
        BarAttributes: components["schemas"]["BarAttributeKey"][];
        BarAward: {
            key: components["schemas"]["BarAwardKey"];
            label: string;
            version: components["schemas"]["BarAwardVersion"];
            winner: components["schemas"]["BarAwardWinner"] | null;
        };
        BarAwardAssignment: {
            reviewId: components["schemas"]["BarAwardReviewId"] | null;
            version: components["schemas"]["BarAwardVersion"] & unknown;
        };
        /** @enum {string} */
        BarAwardKey: "bast-sunkhak" | "bast-pris" | "bast-lage" | "bast-vibe" | "basta-uteservering" | "basta-kvarterskrog" | "basta-pubquiz" | "bast-for-en-barrunda" | "bast-olutbud" | "basta-fatolen" | "basta-personal";
        BarAwardList: {
            categories: components["schemas"]["BarAward"][];
        };
        BarAwardReviewId: string;
        BarAwardVersion: number;
        BarAwardWinner: {
            id: components["schemas"]["BarAwardReviewId"];
            slug: string;
            title: string;
        };
        Beer: {
            /** @description Null when the brand is unknown, including older reviews without a brand. */
            brand: string | null;
            isHappyHourPrice: boolean;
            /** @description Null for older reviews without a valid price. */
            priceKr: number | null;
            /** @description Serving size in centilitres, or null when unknown. */
            volumeCl: number | null;
        };
        /** @description Price statistics for regular prices only. The legacy happyHourReviewCount field is always zero. */
        BeerBrandPrice: {
            averagePriceKr: number;
            brand: string;
            happyHourReviewCount: number;
            reviewCount: number;
        };
        /** @description Value statistics for regular prices only. The legacy happyHourReviewCount field is always zero. */
        BeerBrandValue: {
            averageKrPerCl: number;
            brand: string;
            happyHourReviewCount: number;
            reviewCount: number;
        };
        BeerInput: {
            /** @description A suggested brand from the metadata, another brand name, or null when the brand is unknown. */
            brand: string | null;
            isHappyHourPrice: boolean;
            priceKr: number;
            /** @description Optional serving size. Omission preserves an existing value on update; null clears it. */
            volumeCl?: number | null;
        };
        FieldError: {
            /** @description Swedish message that clients can show next to the field. */
            detail: string;
            /**
             * @description JSON Pointer (RFC 6901) into the request body. Empty for the whole body.
             * @example /title
             * @example /beer/priceKr
             * @example /ratings/atmosphere
             */
            pointer: string;
        };
        /** @enum {string} */
        ImageContentType: "image/jpeg" | "image/png" | "image/webp";
        ImageFocus: {
            x: number;
            y: number;
        };
        /** @description Images above 55,000,000 pixels (width times height) return 422 validation_failed. */
        ImageUpload: {
            contentType: components["schemas"]["ImageContentType"];
            /** @description Standard base64 without a data-URL prefix. Convert HEIC to JPEG first. */
            data: string;
        };
        MapMarker: {
            attributes: components["schemas"]["BarAttributes"];
            /** @description Null when the review has no valid price. */
            beer: {
                isHappyHourPrice: boolean;
                priceKr: number;
            } | null;
            latitude: number;
            location: string;
            longitude: number;
            overallRating: number;
            slug: string;
            title: string;
        };
        NearbyReview: {
            distanceMetres: number;
            slug: string;
            title: string;
        };
        NearbyReviews: {
            /** @description False when no review with this address has a saved position. */
            addressKnown: boolean;
            /** @description The radii that `summary.counts` refers to, in order. */
            radiiMetres: number[];
            /** @description Null when the address is unknown or no other review has a known position. */
            summary: {
                /** @description Cumulative number of other reviews within each radius, including drafts. */
                counts: number[];
                /** @description Other reviews with a known position. */
                locatedCount: number;
                /** @description Up to five reviews within the largest radius, nearest first. */
                nearest: components["schemas"]["NearbyReview"][];
                /** @description All other active reviews, located or not. */
                totalCount: number;
            } | null;
        };
        OverallRatingThreshold: {
            minimumWeightedScore: number;
            rating: number;
        };
        PlaceSuggestion: {
            address: string;
            name: string;
            /**
             * Format: uuid
             * @description Optional reference to a verified position. Valid for 24 hours and only for the associated address.
             */
            placeSelectionId?: string;
            /** @description Preview coordinates for the associated placeSelectionId. */
            position?: {
                latitude: number;
                longitude: number;
            };
            /**
             * @description Distinguishes suggestions that have the same name and address but different positions.
             * @enum {string}
             */
            source?: "publishedReview" | "openStreetMap";
        };
        PlaceSuggestions: {
            suggestions: components["schemas"]["PlaceSuggestion"][];
        };
        PlaceSuggestionSearch: {
            query: string;
        };
        PriceComparisonPoint: {
            beerPriceKr: number;
            /** @description Null when the volume is unknown; the value gates then assume 40 cl. */
            beerVolumeCl: number | null;
            isHappyHourPrice: boolean;
            slug: string;
            title: string;
            /** @description The review's Prisvärdhet aspect rating; null for older reviews without it. */
            valueRating: number | null;
        };
        /** @description RFC 9457 problem details with a machine-readable `code`. */
        Problem: {
            code: components["schemas"]["ProblemCode"];
            /** @description Swedish message that clients can show. */
            detail: string;
            errors?: components["schemas"]["FieldError"][];
            status: number;
            /** @description Short English summary for logs. */
            title: string;
        };
        /** @enum {string} */
        ProblemCode: "bad_request" | "unauthorized" | "invalid_credentials" | "not_found" | "validation_failed" | "duplicate_slug" | "already_published" | "concurrent_update" | "precondition_failed" | "precondition_required" | "payload_too_large" | "unsupported_media_type" | "rate_limited" | "service_unavailable" | "internal_error";
        /** @enum {string} */
        PublicationStatus: "draft" | "published";
        PushDeviceRegistration: {
            /**
             * @description Required for `ios` and not allowed for `android`. Debug builds use `sandbox`;
             *     TestFlight and App Store builds use `production`.
             * @enum {string}
             */
            apnsEnvironment?: "sandbox" | "production";
            /** @enum {string} */
            platform: "ios" | "android";
            token: components["schemas"]["PushToken"];
        };
        PushDeviceRemoval: {
            token: components["schemas"]["PushToken"];
        };
        /**
         * @description The APNs device token as hexadecimal (iOS) or the Firebase Cloud Messaging
         *     registration token (Android).
         */
        PushToken: string;
        /** @enum {string} */
        RatingKey: "atmosphere" | "service" | "selection" | "quality" | "price" | "cleanliness" | "soundLevel" | "barhopPotential";
        RatingMetric: {
            description: string;
            key: components["schemas"]["RatingKey"];
            label: string;
            weight: number;
        };
        /** @description Aspect ratings from 0 to 5. */
        Ratings: {
            atmosphere: number;
            barhopPotential: number;
            cleanliness: number;
            price: number;
            quality: number;
            selection: number;
            service: number;
            soundLevel: number;
        };
        /** @description Whole-number aspect ratings from 0 to 5. */
        RatingsInput: {
            atmosphere: number;
            barhopPotential: number;
            cleanliness: number;
            price: number;
            quality: number;
            selection: number;
            service: number;
            soundLevel: number;
        };
        Review: {
            attributes: components["schemas"]["BarAttributes"];
            /** @description Primary author. */
            author: string;
            beer: components["schemas"]["Beer"];
            coAuthors: string[];
            /** Format: date-time */
            createdAt: string;
            /** @description Markdown. */
            description: string;
            id: string;
            image: components["schemas"]["ReviewImage"];
            /** @description Street address. */
            location: string;
            overallRating: number;
            publicationStatus: components["schemas"]["PublicationStatus"];
            ratings: components["schemas"]["Ratings"];
            slug: string;
            title: string;
            /** Format: date-time */
            updatedAt: string;
        };
        ReviewCreateRequest: components["schemas"]["ReviewFields"] & {
            image: components["schemas"]["ImageUpload"];
        };
        ReviewFieldChange: {
            after: string;
            before: string;
            field: string;
            /** @description Swedish field label. */
            label: string;
        };
        ReviewFields: {
            /**
             * @description Optional. When omitted, a new review gets no attributes and an edit keeps the
             *     current attributes. Send an empty array to remove all attributes.
             */
            attributes?: components["schemas"]["BarAttributes"];
            /**
             * @description Credited reviewers. The signed-in user becomes the primary author when selected;
             *     otherwise an existing primary author, then the first selection.
             */
            authors: string[];
            beer: components["schemas"]["BeerInput"];
            /** @description Markdown. */
            description: string;
            imageFocus: components["schemas"]["ImageFocus"];
            location: string;
            /** @description Optional. The server uses the suggested overall rating when it is omitted. */
            overallRating?: number;
            /**
             * Format: uuid
             * @description Optional place selection for the supplied address when creating or editing a review. An expired or mismatched reference leaves the existing position unchanged if the address still matches.
             */
            placeSelectionId?: string;
            ratings: components["schemas"]["RatingsInput"];
            /**
             * @description Optional. When omitted, the server derives a lowercase ASCII slug from the
             *     title, converting accented letters and common variants such as ø and ł to
             *     their ASCII equivalents. Slugs reserved for site routes result in a 422
             *     validation_failed error at /slug, including when derived from the title.
             */
            slug?: string;
            title: string;
        };
        ReviewHistory: {
            entries: components["schemas"]["ReviewHistoryEntry"][];
            slug: string;
            title: string;
        };
        ReviewHistoryEntry: {
            changes: components["schemas"]["ReviewFieldChange"][];
            /** Format: date-time */
            updatedAt: string;
            updatedBy: string;
        };
        ReviewImage: {
            /** @description Sanitized original dimensions, available for new or replaced photos. Older photos may omit this field. */
            readonly dimensions?: {
                height: number;
                width: number;
            };
            /** @description Horizontal focus point in percent for cropping. */
            focusX: number;
            /** @description Vertical focus point in percent for cropping. */
            focusY: number;
            /** @description Path relative to the server origin, for example `/api/v1/images/<file>`. */
            url: string;
        };
        ReviewList: {
            reviews: components["schemas"]["Review"][];
        };
        ReviewMap: {
            markers: components["schemas"]["MapMarker"][];
        };
        ReviewMetadata: {
            /** @description Selectable bar attributes in display order. */
            barAttributes: components["schemas"]["BarAttribute"][];
            /** @description Suggested brands. Any other brand name is also accepted. */
            beerBrands: string[];
            limits: {
                beerBrandMaxLength: number;
                beerPriceMaxKr: number;
                beerPriceMinKr: number;
                beerVolumeMaxCl: number;
                beerVolumeMinCl: number;
                descriptionMaxLength: number;
                imageContentTypes: components["schemas"]["ImageContentType"][];
                /** @description Maximum decoded image size. */
                imageMaxBytes: number;
                /** @description Maximum image width times height in pixels. */
                imageMaxPixels: number;
                locationMaxLength: number;
                maxAuthors: number;
                slugMaxLength: number;
                titleMaxLength: number;
            };
            /**
             * @description The suggested overall rating is the highest `rating` whose
             *     `minimumWeightedScore` is at most the weighted sum of the aspect ratings, else 0.
             *     Reviewers may choose another value.
             */
            overallRating: {
                maximum: number;
                minimum: number;
                thresholds: components["schemas"]["OverallRatingThreshold"][];
            };
            /** @description Aspects in display order. The weights add up to 1. */
            ratingMetrics: components["schemas"]["RatingMetric"][];
        };
        ReviewRequestAccepted: {
            /** @description Swedish confirmation for the user. */
            message: string;
        };
        ReviewRequestCreateRequest: {
            barName: string;
            location: string;
            motivation?: string;
        };
        /**
         * @default latest
         * @enum {string}
         */
        ReviewSort: "latest" | "updated" | "oldest" | "score";
        /** @description Statistics for public active reviews. Price and value averages, sample counts, rankings and brand aggregates exclude happy hour prices. Review counts and ratings include happy hour reviews; happy hour findings are counted separately. Estimated reviewer spending includes happy hour prices. */
        ReviewStatistics: {
            averageBeerPrice: number | null;
            /** @description Arithmetic mean of each eligible regular-price review's price divided by its volume (kr/cl), excluding happy hour. */
            averageKrPerCl: number | null;
            averageRating: number | null;
            beerBrandPrices: components["schemas"]["BeerBrandPrice"][];
            beerBrandValues: components["schemas"]["BeerBrandValue"][];
            /** @description Lowest kr/cl first. */
            bestValueBars: components["schemas"]["ValueStatisticBar"][];
            cheapestBars: components["schemas"]["StatisticBar"][];
            /** @description Legacy count of reviews in the selected set with Göteborg in the stored address. */
            gothenburgReviews: number;
            /** @description Happy hour findings as a percentage of all valid price entries, including happy hour; null when none exist. */
            happyHourPercentage: number | null;
            /** @description Number of public active happy hour reviews with a valid price. */
            happyHourReviewCount: number;
            mostExpensiveBars: components["schemas"]["StatisticBar"][];
            /** @description One point per public active review with a valid whole-krona price (1–999), for comparing value ratings with price per centilitre. Unlike the other price statistics, happy hour prices are included and marked; clients leave them out of the value gates. Unordered. */
            priceComparison: components["schemas"]["PriceComparisonPoint"][];
            /** @description Number of valid regular-price entries, excluding happy hour. */
            priceReviewCount: number;
            /** @description Positive estimated spending per credited reviewer in the selected region, using the same rules as totalReviewerSpendKr. Sorted by spending descending, then by username. */
            reviewerSpending: {
                totalSpentKr: number;
                username: string;
            }[];
            /** @description Estimated spending in SEK: each public active review's valid whole-krona price (1–999), including happy hour, multiplied by its distinct credited reviewer count. Counts the primary author and co-authors, including legacy string co-authors and credits for deleted accounts. Blank or malformed credits and invalid prices contribute zero. Returns zero when no spending qualifies. */
            totalReviewerSpendKr: number;
            totalReviews: number;
            valueReviewCount: number;
            /** @description Highest kr/cl first. */
            worstValueBars: components["schemas"]["ValueStatisticBar"][];
        };
        ReviewUpdateRequest: components["schemas"]["ReviewFields"] & {
            image?: components["schemas"]["ImageUpload"];
        };
        Session: {
            /**
             * Format: date-time
             * @description The earlier of the inactivity deadline and the absolute session deadline.
             */
            expiresAt: string;
            user: components["schemas"]["User"];
        };
        SessionCreated: components["schemas"]["Session"] & {
            /** @description Store it in the Keychain or Android encrypted storage. */
            token: string;
        };
        SessionCreateRequest: {
            password: string;
            username: string;
        };
        StatisticBar: {
            beerPriceKr: number;
            isHappyHourPrice: boolean;
            slug: string;
            title: string;
        };
        User: {
            username: string;
        };
        UserList: {
            users: components["schemas"]["User"][];
        };
        ValueStatisticBar: components["schemas"]["StatisticBar"] & {
            beerVolumeCl: number;
            krPerCl: number;
        };
    };
    responses: {
        /** @description The body is not valid JSON. */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /**
         * @description The request conflicts with the current state. `code` is `duplicate_slug`,
         *     `already_published` or `concurrent_update`.
         */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Another image is being processed. Retry after the given time. */
        ImageUploadBusy: {
            headers: {
                "Retry-After": components["headers"]["RetryAfter"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The server could not complete the request. */
        InternalError: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The resource does not exist or is not visible to this client. */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The cached representation is still current. */
        NotModified: {
            headers: {
                "Cache-Control": components["headers"]["PublicDataCacheControl"];
                ETag: components["headers"]["ETag"];
                [name: string]: unknown;
            };
            content?: never;
        };
        /** @description The request body or image is too large. */
        PayloadTooLarge: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The `If-Match` value is not the current `ETag`. Reload and try again. */
        PreconditionFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The `If-Match` header is missing. */
        PreconditionRequired: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Too many requests. */
        RateLimited: {
            headers: {
                "Retry-After": components["headers"]["RetryAfter"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The supplied validator matches the review representation visible to this client. */
        ReviewNotModified: {
            headers: {
                "Cache-Control": components["headers"]["ReviewCacheControl"];
                ETag: components["headers"]["ETag"];
                [name: string]: unknown;
            };
            content?: never;
        };
        /** @description A required service is not available. Try again later. */
        ServiceUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Authentication is missing, invalid or expired. */
        Unauthorized: {
            headers: {
                "WWW-Authenticate"?: string;
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The request body is not `application/json`. */
        UnsupportedMediaType: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /**
         * @description One or more fields are invalid. Structural schema validation stops at the first
         *     failure; clients should correct that field and retry. See `errors`.
         */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        Slug: string;
    };
    requestBodies: never;
    headers: {
        /** @description Entity tag of the response. Send it back in `If-None-Match` or `If-Match`. */
        ETag: string;
        /** @description These public-only reads use `private, no-cache` with authentication and `no-cache` for anonymous callers. */
        PublicDataCacheControl: string;
        /** @description Seconds to wait before a retry. */
        RetryAfter: number;
        /** @description Authenticated review reads are `private, no-store`. Anonymous reads use `no-cache`. */
        ReviewCacheControl: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listBarAwards: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The full category catalog, including categories without a winner. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["PublicDataCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BarAwardList"];
                };
            };
            304: components["responses"]["NotModified"];
            500: components["responses"]["InternalError"];
        };
    };
    setBarAwardWinner: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category: components["schemas"]["BarAwardKey"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BarAwardAssignment"];
            };
        };
        responses: {
            /** @description The selection was saved. Read the list for the current version. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            500: components["responses"]["InternalError"];
        };
    };
    getImage: {
        parameters: {
            query?: {
                /** @description Give at most once. Any other value is `400` with code `bad_request`. */
                preview?: "card-v1" | "detail-v1" | "photo-480-v2" | "photo-768-v2" | "photo-1280-v2" | "photo-1920-v2" | "photo-2560-v2";
            };
            header?: never;
            path: {
                filename: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The image bytes. A preview is always `image/webp`. */
            200: {
                headers: {
                    /** @description Inline display with a server-controlled filename matching the image format. */
                    "Content-Disposition"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": string;
                    "image/png": string;
                    "image/webp": string;
                };
            };
            /** @description The `preview` value is unknown or given more than once. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            404: components["responses"]["NotFound"];
            /** @description Too many previews are being generated. Retry after the given time. */
            503: {
                headers: {
                    "Retry-After": components["headers"]["RetryAfter"];
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getMap: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Map markers. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["PublicDataCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewMap"];
                };
            };
            304: components["responses"]["NotModified"];
        };
    };
    resolveNextMapMarker: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A new marker was resolved. Returns the updated map. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewMap"];
                };
            };
            /** @description No marker was resolved. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getNearbyReviews: {
        parameters: {
            query: {
                /** @description The address entered in the form. Give it exactly once. */
                address: string;
                /** @description Slug of the review being edited. Give it at most once. */
                exclude?: string;
                /** @description Venue selection for this address. Give it at most once. Expired or mismatched references fall back to the saved address position. */
                placeSelectionId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The comparison. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NearbyReviews"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
    searchPlaceSuggestions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlaceSuggestionSearch"];
            };
        };
        responses: {
            /** @description Up to five suggestions. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlaceSuggestions"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            500: components["responses"]["InternalError"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
    registerPushDevice: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PushDeviceRegistration"];
            };
        };
        responses: {
            /** @description The device is registered. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
    unregisterPushDevice: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PushDeviceRemoval"];
            };
        };
        responses: {
            /** @description The device gets no more notifications. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["BadRequest"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
    getReviewMetadata: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Review metadata. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["PublicDataCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewMetadata"];
                };
            };
            304: components["responses"]["NotModified"];
        };
    };
    createReviewRequest: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewRequestCreateRequest"];
            };
        };
        responses: {
            /** @description The request was accepted for the reviewers. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewRequestAccepted"];
                };
            };
            400: components["responses"]["BadRequest"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["ServiceUnavailable"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
    listReviews: {
        parameters: {
            query?: {
                search?: string;
                sort?: components["schemas"]["ReviewSort"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matching reviews in the requested order. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["ReviewCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewList"];
                };
            };
            304: components["responses"]["ReviewNotModified"];
        };
    };
    createReview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewCreateRequest"];
            };
        };
        responses: {
            /** @description Draft created. */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    /** @description API path of the new review. */
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Review"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            409: components["responses"]["Conflict"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            500: components["responses"]["InternalError"];
            503: components["responses"]["ImageUploadBusy"];
        };
    };
    getReview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The review. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["ReviewCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Review"];
                };
            };
            304: components["responses"]["ReviewNotModified"];
            404: components["responses"]["NotFound"];
        };
    };
    updateReview: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description The strong `ETag` from the last read of this review. A list is accepted when it
                 *     contains the current strong tag. Wildcards are rejected, even in a list; weak
                 *     tags never match. A missing header returns 428, a nonmatching header returns 412.
                 */
                "If-Match": string;
            };
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewUpdateRequest"];
            };
        };
        responses: {
            /** @description Review updated. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Review"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            428: components["responses"]["PreconditionRequired"];
            500: components["responses"]["InternalError"];
            503: components["responses"]["ImageUploadBusy"];
        };
    };
    deleteReview: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description The strong `ETag` from the last read of this review. Wildcards and weak tags are
                 *     rejected. A missing header returns 428, a nonmatching header returns 412.
                 */
                "If-Match": string;
            };
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Review deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            428: components["responses"]["PreconditionRequired"];
            500: components["responses"]["InternalError"];
        };
    };
    getReviewHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The change history. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["ReviewCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewHistory"];
                };
            };
            304: components["responses"]["ReviewNotModified"];
            404: components["responses"]["NotFound"];
        };
    };
    publishReview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: components["parameters"]["Slug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The published review. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Review"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            500: components["responses"]["InternalError"];
        };
    };
    createSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SessionCreateRequest"];
            };
        };
        responses: {
            /** @description Signed in. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionCreated"];
                };
            };
            400: components["responses"]["BadRequest"];
            /** @description Wrong username or password. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            413: components["responses"]["PayloadTooLarge"];
            415: components["responses"]["UnsupportedMediaType"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
        };
    };
    getCurrentSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The current session. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    deleteCurrentSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getStatistics: {
        parameters: {
            query?: {
                /**
                 * @description Cumulative geography. `goteborg` covers Greater Gothenburg, `sverige` covers Sweden,
                 *     and `varlden` includes every public review. The first two use saved map positions.
                 *     Supply the parameter at most once.
                 */
                region?: "goteborg" | "sverige" | "varlden";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Statistics. */
            200: {
                headers: {
                    "Cache-Control": components["headers"]["PublicDataCacheControl"];
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewStatistics"];
                };
            };
            304: components["responses"]["NotModified"];
            /** @description The region is invalid or occurs more than once. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listUsers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Reviewers, sorted with Swedish collation. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserList"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
}
