# Map reads and geocoding

This directory separates stored map reads from external address lookup.
It owns address matching, Nominatim transport, persisted geocode claims/results, marker serialization, and coordination.
[review-map.ts](../review-map.ts) composes one production service per Bun process.

[Server overview](../README.md) · [Browser map](../../components/README.md#map-and-visitor-preferences) · [Detailed map policy](../../../../docs/agents/map.md)

## Read cached markers

```mermaid
flowchart TD
    Caller["Web map / API map / refreshed<br/>editor map"] -->|"get public map"| Service["service.ts"]
    Service -->|"24-hour result; pending reads<br/>shared"| Cache["async-cache"]
    Cache -->|"miss or invalidation"| Markers["markers.ts"]
    Markers -->|"public active reviews"| Bars[("bars")]
    Markers -->|"published review points<br/>and fallback addresses"| Coordinates["coordinates.ts"]
    Coordinates -->|"read venue and address keys"| Geocodes[("map_geocodes")]
    Markers -->|"serialized markers"| Cache
```

[venue-key.ts](venue-key.ts) builds the persisted key from the name and address without parsing a search query.
Marker reads never call Nominatim.
Expiry rebuilds the list from persisted data, not a bulk address refresh.
Home/detail distances and review guidance reuse saved coordinates through the read-only coordinate loader.
Missing coordinates can omit a marker without making the review invalid.

On first publication, the verified point already stored on the review becomes visible.
If a lookup is needed, the service queues the newly public address behind any active geocoding work.
The stored review stays published if the lookup fails.

## Resolve one address

```mermaid
sequenceDiagram
    participant Route as Authenticated web / API<br/>endpoint
    participant Service as service.ts
    participant Resolver as resolver.ts
    participant Store as geocodes.ts / MongoDB
    participant Lookup as nominatim.ts
    Route->>Service: Resolve at most one public address
    alt Another geocoding call is active in this process
        Service-->>Route: No marker (HTTP 204)
    else Available
        Service->>Resolver: Try unresolved public reviews until one attempt is made
        Resolver->>Store: Claim address
        opt Fresh claim
            Resolver->>Lookup: Exact address and optional strict street fallback
            Lookup-->>Resolver: Lookup outcome
            Resolver->>Store: Save result if still current and claimed
        end
        opt Saved or cached empty address and eligible Swedish venue
            Resolver->>Store: Claim venue key
            opt Fresh claim
                Resolver->>Lookup: Search public name and street, verify town if needed
                Lookup-->>Resolver: Lookup outcome
                Resolver->>Store: Save result if still current and claimed
            end
        end
        Resolver-->>Service: Resolution outcome
        opt New coordinates saved
            Service->>Service: Invalidate map and regional statistics caches
        end
        Service-->>Route: New marker or no marker
    end
```

[resolver.ts](resolver.ts) handles both queued publications and editor retries.
Only skipped reviews leave the editor's attempt available for another review.
[service.ts](service.ts) returns no result to concurrent geocoding callers rather than sharing the first caller's marker.
[geocodes.ts](geocodes.ts) also uses persisted address claims to prevent duplicate work.
Resolved entries are permanent; current-strategy `not_found` retries after 30 days, `failed` after one hour.
Older negative strategy versions can become eligible once earlier.

[nominatim.ts](nominatim.ts) allows at most three searches per address attempt, at least one second apart.
It rechecks the public review after each wait and validates the whole response before matching.
Only zero exact results permit the address fallback.
[address.ts](address.ts) validates the fallback's road, house number, locality, and supplied postcode.
[venue.ts](venue.ts) matches Swedish venues under the [map policy](../../../../docs/agents/map.md#map-data-and-geocoding).
A cached empty exact search can be reused for a different venue at that address.
The web endpoint additionally requires a same-origin request.
Neither transport accepts visitor GPS coordinates for geocoding; the browser uses its location only for local display/comparisons.

Check [service tests](service.test.ts), [coordinate tests](coordinates.test.ts), and [browser map tests](../../../../tests/review-map.test.ts).
Timing and retry constants live in [policy.ts](policy.ts).
