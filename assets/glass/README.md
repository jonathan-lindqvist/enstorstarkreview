# Glass

Generates the glass SVGs for the logo and the rating glasses.

- `make build` writes the glasses in `variants.mjs` and `logo.svg` to `output/`.
- `make verify` checks the output against `SHA256SUMS`.
- `make lock` updates `SHA256SUMS`.

The font is Comic Relief, see [fonts/README.md](fonts/README.md).

After a build, `node scripts/generate-images.js` from the repository root copies the SVGs to the web and renders PNGs only where SVG is unsupported: the social image and the favicon fallback.
