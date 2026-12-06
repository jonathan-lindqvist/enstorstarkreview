# Glass

Generates the glass SVGs for the logo and the rating glasses.

- `make build` writes the glasses in `variants.mjs` and `logo.svg` to `output/`.
- `make verify` checks the output against `SHA256SUMS`.
- `make lock` updates `SHA256SUMS`.

The font is Comic Relief, see [fonts/README.md](fonts/README.md).

After a build, `node scripts/generate-images.js` from the repository root renders the web, iOS and Android images, and `node mobile/ios/scripts/android-icon.mjs` the Android launcher icons.
The web and iOS use the SVGs as they are; Android, the social image and the favicon fallback get PNGs.
