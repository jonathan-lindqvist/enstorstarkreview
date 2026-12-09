# Glass

Run `make -C assets/glass build` from the repository root to regenerate the web and native artwork in one pass.
The Docker image pins Node, uses the root lockfile for Sharp, and builds for Linux amd64 so regeneration and CI use the same renderer.

`make -C assets/glass verify` runs the generator tests and compares every generated file with its shipped copy.
It generates in a temporary directory, reports missing or stale files, and leaves the checkout untouched.
The required CI workflow runs it in the checks group.

`lettering.mjs` stores the handwritten title and ribbon lettering as SVG outlines traced from the original artwork (`git show 3e35fe4:static/logo.png`).
`glass.mjs` supplies the same mug geometry to the logo and every rating variant.
The web rating stamps use shared square framing and a white keyline over photos.
The full mug also supplies the artwork inside the circular native badges.

The full logo supplies both favicon formats, and Android, the social image and the favicon fallback use PNGs.
The legacy Android launcher and Play Store icons use the logo placement in `mobile/ios/Darwin/AppIcon.icon/icon.json`.
The Android adaptive and themed layers center the logo within the Android mask.
