# Glass

Generates the glass SVGs for the logo and the rating glasses.

- `make build` writes the glasses in `variants.mjs` and `logo.svg` to `output/`.
- `make verify` checks the output against `SHA256SUMS`.
- `make lock` updates `SHA256SUMS`.

`lettering.mjs` stores the handwritten title and ribbon lettering as SVG outlines traced from the original artwork (`git show aa9237e:static/logo.png`).
`glass.mjs` supplies the same mug geometry to the logo and every rating variant.
The full mug variant supplies both native rating stamps, and the complete logo supplies both favicon formats.

After a build, `node scripts/generate-images.js` from the repository root renders the web, iOS and Android images, and `node mobile/ios/scripts/android-icon.mjs` the Android launcher icons.
The web and iOS use the SVGs as they are; Android, the social image and the favicon fallback get PNGs.
