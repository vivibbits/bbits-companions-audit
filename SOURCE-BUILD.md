# Build from source for review

On Windows, install Node.js, Rust with the MSVC target, and the standard Tauri Windows prerequisites. From this folder:

    npm ci
    npm run preview
    npm run installer

Preview starts a local browser version. Installer builds a native Windows package. The audit build has the same reviewed Companion code paths but is intentionally missing the raw Ash Bed model; it is not a reproducible copy of the official binary. The official first release is unsigned. The in-app legacy update shortcut may point at the old repository; use this repository's Releases page for the v0.1.7 download.
