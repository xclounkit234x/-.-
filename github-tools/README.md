# GX XK GitHub Toolkit

Browser-based repository workspace for the GX Launcher fork. Served as a multi-file HTTPS app with no build step.

## Offline PWA
- The launcher registers the root-scoped service worker from the first page visit.
- The service worker warms the launcher shell and begins downloading the complete Monaco Editor 0.52.2 AMD `min/vs` distribution from jsDelivr, including language contributions, themes, fonts and worker scripts.
- Monaco assets are stored under same-origin cache URLs so the editor can load offline after the first online cache finishes.
- Offline Setup can additionally cache selected game clients. Browser storage is best-effort; the app requests persistent storage where supported and reports partial shell-cache failures.
- GitHub API operations still require an internet connection.

## GitHub Toolkit
- GitHub account/repository browsing, Monaco text editing and commits.
- Password-protected multi-token vault in IndexedDB. Tokens are encrypted with AES-GCM using a PBKDF2-derived key; the password and derived key are not persisted.
- Individual token deletion, lock/unlock, clear-all and encrypted JSON backup import/export.
- Binary-safe file upload/download through Git database blob/tree/commit APIs, multiple files, directory upload, ZIP extraction, per-file destination rename and ZIP folder/repository export.
- Terminal captures runtime errors and provides a JavaScript scratchpad. `window.GXToolkit` exposes safe helper methods for repository refresh, file refresh, upload and ZIP export; it does not expose the saved-token vault.
- Browser upload safety cap: 90 MiB per file. GitHub regular Git objects have a hard 100 MB ceiling; larger assets need Git LFS or Release assets. Git LFS files are not served by GitHub Pages as ordinary static assets.

## Mod Studio
- IndexedDB-backed file workspace for installed mods and custom files.
- Create, edit, rename, delete, import multiple files, import folders, extract ZIP archives, export individual files and export folders as ZIP.
- JavaScript mods are synchronized into the existing EFI mod filesystem and enabled mod list. Other file types remain in the Studio's own IndexedDB workspace.

## Security and limitations
- Use fine-grained GitHub personal access tokens with minimum repository permissions.
- AES-GCM protects saved token records at rest, but any malicious JavaScript executing on this origin can access a token while the vault is unlocked or a GitHub session is connected.
- ZIP extraction supports stored and deflate entries (not ZIP64) and enforces per-entry safety limits. ZIP export is uncompressed and capped at 500 MiB.
- Offline caching, IndexedDB quotas, Monaco workers, ChromeOS/Windows installation, and GitHub binary transfer still require real-browser testing on the deployment origin.
