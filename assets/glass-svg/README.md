# Glass SVG

Generates the glass SVGs for the logo and the rating glasses.

- `make build` writes `output/*.svg` from `variants.mjs`.
- `make verify` checks the output against `SHA256SUMS`.
- `make lock` updates `SHA256SUMS`.

The font is Comic Relief, see [fonts/README.md](fonts/README.md).
