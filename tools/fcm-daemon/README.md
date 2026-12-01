# Kettu Fork Headless Daemon Release & Sync Tools

Builds and publishes this fork's **full headless daemon bundle** (`kettu-daemon-bundle.tar.gz`) as well as the legacy zero-interruption standalone `remote-host.cjs` FCM patch, tracking upstream `KettuAI/Kettu` updates automatically.

## Full Headless Daemon Install (Recommended)

Downloads the SHA-256 verified `kettu-daemon-bundle.tar.gz` (all 10 daemon entrypoints, `chunks/`, and `quickjs.wasm`), backs up the original `daemon/` once, preserves `daemon/node_modules` (`node-pty`), extracts atomically, and restarts the daemon service:

```bash
curl -fsSL https://github.com/gaoao-3/Kettu/releases/latest/download/install-fork-daemon.sh | bash
```

Options:
- `--version <ver>` — target a specific `~/.local/share/kettu/versions/<ver>` directory
- `--local-bundle <path>` — install from a local `kettu-daemon-bundle.tar.gz` tarball
- `--no-restart` — extract without restarting `kettu.service` / `launchd`
- `--restore` — restore the backed-up original `daemon.orig-<ver>` directory

## Legacy `remote-host.cjs` Hot-Patch (Zero Session Interruption)

### Linux / macOS

```bash
# One-time patch for the latest installed Kettu daemon:
curl -fsSL https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.sh | bash

# Recommended: patch AND install background auto-watcher (auto-repatches whenever Kettu upgrades):
curl -fsSL https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.sh | bash -s -- --install-watcher
```

### Windows (PowerShell)

```powershell
irm https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.ps1 | iex
```

## Restore / Remove Watcher

```bash
# Restore backed-up official remote-host.cjs:
~/.local/bin/kettu-fcm-daemon-sync.sh --restore

# Remove background watcher:
~/.local/bin/kettu-fcm-daemon-sync.sh --uninstall-watcher
```

## Release Pipeline & Versioning

1. **Fork version**: Set in [`fork-version.txt`](./fork-version.txt) (e.g. `0.1.42-fluid1`). `sync-and-build.mjs` temporarily injects this version into `package.json` during Vite bundling so `kettu --version` and remote host version checks report the exact fork release, then restores `package.json` cleanly in `finally` to avoid upstream merge conflicts.
2. **Fork Daemon Release CI** (`.github/workflows/sync-fcm-daemon.yml`):
   - Triggers on every push to `main` (ignoring Markdown/docs changes) or manual `workflow_dispatch`.
   - Runs Vitest push/notification unit tests and executes `node tools/fcm-daemon/sync-and-build.mjs`.
   - Publishes BOTH a versioned Latest Release (`v<fork-version>`) and the rolling `fcm-daemon-latest` release containing `kettu-daemon-bundle.tar.gz`, `remote-host.cjs`, `SHA256SUMS.txt`, `manifest.json`, `latest.json`, `install-fork-daemon.sh`, `install-fcm-daemon.sh`, and `install-fcm-daemon.ps1`.
3. **Daily Upstream Sync** (`.github/workflows/sync-upstream.yml`):
   - Mirrors `KettuAI/Kettu:main` into `upstream-main` daily and opens a sync PR (or conflict Issue) against `main`.
