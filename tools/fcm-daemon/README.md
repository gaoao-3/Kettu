# Kettu Android FCM Daemon Auto-Sync

Automatically tracks upstream `KettuAI/Kettu` updates, builds a standalone cross-platform `remote-host.cjs` with end-to-end encrypted Android FCM support, and patches any installed official Kettu daemon without interrupting active agent sessions.

## Quick Install (One-Liner)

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

## Restore Official Daemon / Remove Watcher

```bash
# Restore backed-up official remote-host.cjs:
~/.local/bin/kettu-fcm-daemon-sync.sh --restore

# Remove background watcher:
~/.local/bin/kettu-fcm-daemon-sync.sh --uninstall-watcher
```

## How Auto-Sync Works

1. **Cloud CI** (`.github/workflows/sync-fcm-daemon.yml`) runs every 6 hours:
   - Fetches upstream `KettuAI/Kettu` `main` and rebases `feat/android-fcm-push` cleanly on top.
   - Runs push unit tests (`push.test.ts`, `notifications.test.ts`, `push-sender.test.ts`).
   - Builds a zero-chunk standalone `remote-host.cjs` via `tools/fcm-daemon/sync-and-build.mjs`.
   - Publishes `remote-host.cjs`, `SHA256SUMS.txt`, `manifest.json`, and install scripts to the rolling **`fcm-daemon-latest`** release.
2. **Local Watcher** (`systemd --user` path + timer on Linux, `LaunchAgent` on macOS):
   - Watches `~/.local/share/kettu/versions` (or `~/Library/Application Support/kettu/versions`) so whenever official Kettu auto-updates to a new version (`0.1.41`, `0.1.42`, ...), `remote-host.cjs` is automatically re-verified and patched within seconds.
   - Only restarts `remote-host.cjs` (active agent sessions remain untouched).
