# Glass SVG

Generated SVG source for the logo and the rating glasses.
The glass is drawn in code, empty, filled to any height, or full with overflowing foam.
Run from this folder:

```
make build
```

This runs the tests, then writes one SVG per entry in `variants.mjs` to `output/`, plus `output/SHA256SUMS`.
`0.svg` … `3.svg` match the names in `static/rating-glass/`.

## Drawing

`reference/glass-full.svg` is the hand-drawn original at 100 %; `glass.mjs` keeps its handle, colours and overflowing foam.
The glass itself is a rustic paneled mug: an uneven oval rim with a lip, tapered panel lines, and a heavy foot.
The layers, bottom to top, are the white backing, the foam backing, the clear handle, the beer tint in the handle, the handle outline, the glass body, the liquid, the foam head, the glass details (rim, panels, and foot), the glass outline, the handle glint, and the overflowing foam.
The glass layers never depend on the fill, and `make test` checks that they are byte-identical at every level.
The liquid is clipped to the glass interior and rises from the bottom, 339 units at fill 1.
The handle stays clear glass until fill 1, where it gets the original beer tint over the whole handle.
Only fill 1 gets the overflowing foam; a partial fill gets a soft foam head without an ink outline instead, and fill 0 gets neither.
The white glint on the handle is only on a full glass; the glass has no glint, so it does not clash with the panels.
Every id is prefixed per variant, so several glasses can be inlined on one HTML page.

## Reproducibility

The build runs in a Node image pinned by digest, with no network, read-only sources, and a fixed environment.
`glass.mjs` must stay pure: no fonts, dates, randomness, or unformatted floats.
`SHA256SUMS` is committed and hashes every input, the Node version, and every output.

- `make verify` rebuilds and fails unless the result matches the committed `SHA256SUMS`.
- `make lock` rebuilds and replaces `SHA256SUMS`; commit it together with the source change.

The font is Comic Relief under the OFL; see [fonts/README.md](fonts/README.md) for its source and licence terms.
Add new source files to `INPUTS` in `build.mjs` so their changes are hashed.
