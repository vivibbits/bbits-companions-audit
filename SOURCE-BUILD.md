# Build from source for review

On Windows, install Node.js, Rust with the MSVC target, and the standard Tauri Windows prerequisites. From this folder:

    npm ci
    npm run preview
    npm run installer

Preview starts a local browser version. Installer builds a native Windows package. The audit build has the same reviewed Companion code paths but is intentionally missing the raw Ash Bed model; it is not a reproducible copy of the official binary. The official v0.1.10 installer is unsigned. Version 0.1.10 can check the public GitHub Releases feed and open the download page. In-app installation requires a signed update and is not available in this release.
