# Companion Windows release

These workflows belong to the standalone source snapshot exported from the
shared Desktop Dev entry point. Keep `release/` in the exported repository at
the root path `desktop-public/release/`.

## Continuous integration

`windows.yml` builds the reviewed source on pull requests and pushes to `main`.
It runs the frontend build, the browser smoke test, an unsigned Windows NSIS
installer build, and uploads the installer for manual download. This does not
need updater signing secrets or publish a release.

## Signed installer updates

Set up the `companion-signing` GitHub environment with `TAURI_UPDATE_PUBLIC_KEY`
as an environment variable, and `TAURI_SIGNING_PRIVATE_KEY` plus its optional
password as environment secrets. Use the same updater key on every signed
release. The repository's Tauri updater public key is embedded into the build.

Run **Prepare Windows release** on `main` with the version recorded in
`package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`,
`src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`.

The workflow always builds and exposes an unsigned installer artifact. Set
`publish_signed_release` to `true` to request the signed build and draft GitHub
release. That choice uses the `companion-signing` environment. The workflow
fails before the signed build if required keys are absent or the version files
disagree. The draft includes the installer, `latest.json`, and `SHA256.txt`.
Review it before publishing so the updater feed and downloaded installer are
released together.

The standard CI installer can be sideloaded for local testing. Windows may
show its usual reputation prompt because CI binaries are unsigned. Configure
the production signing key before enabling signed releases.

## Local release checks

Use Windows x64 with Node 24, Rust stable, and the Visual C++ build tools.
Install dependencies with `npm ci`, then run `npm run build` and
`npm run test:browser`. Build an unsigned installer with `npm run installer`.

For a signed installer, set the three Tauri signing environment values and run
`node desktop-public/release/build-signed-installer.mjs`. From the repository
root, follow with `node desktop-public/release/prepare-release-assets.mjs
--signed`. This produces the updater manifest, installer, and checksum in
`release-assets/`.
