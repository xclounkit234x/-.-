# GX XK GitHub Toolkit

Browser-based GitHub workspace for the GX Launcher fork.

## Entry point
Open `/github-tools.html` over HTTPS.

## Current foundation
- Multi-file HTML/CSS/ES module application; no build step.
- GitHub REST API client for account validation, repository listing, file browsing and file commits.
- Monaco Editor 0.52.2 AMD distribution loaded through a same-origin service-worker cache path.
- The service worker downloads the complete `monaco-editor@0.52.2/min/vs/` file tree from jsDelivr on first online visit, including language contributions, editor assets, themes, fonts and AMD worker modules. This is a large first-run download; leave the page open until the cache reports complete.
- Cached Monaco assets are served from same-origin URLs so the editor can initialize offline after the initial cache has completed.
- GitHub operations require an internet connection.
- Personal access tokens remain in JavaScript memory and are not persisted to browser storage.

## Security notes
Use a fine-grained GitHub PAT with the minimum required repository permissions. The console scratchpad executes JavaScript in the page context; only run code you trust. The app does not send tokens to the Monaco CDN. Monaco files are fetched from jsDelivr; GitHub API calls are sent to `api.github.com`.

## Monaco license
Monaco Editor is distributed under the MIT License. See the upstream package license: https://github.com/microsoft/monaco-editor/blob/main/LICENSE

## Known first-pass limitations
- The editor currently handles text files returned by GitHub's Contents API; large/binary file workflows need dedicated handling.
- File commits are made through the Contents API, one file per commit. Batch multi-file commits and richer Git operations are planned.
- Offline editor availability depends on completing the first-run Monaco precache while online and having enough browser storage.
