#!/usr/bin/env bash
# Kettu Fork Full Headless Daemon Updater (Linux & macOS)
#
# Installs the full `out/daemon/` JS bundle (main.cjs, agent-host.cjs, remote-host.cjs,
# terminal-host.cjs, device-host.cjs, plugin-host.cjs, session-router.cjs, etc.) from
# `gaoao-3/Kettu` Releases into the latest installed headless Kettu version while preserving
# the bundled Node.js runtime and native `daemon/node_modules` (`node-pty`).
#
# Quick one-liner:
#   curl -fsSL https://github.com/gaoao-3/Kettu/releases/latest/download/install-fork-daemon.sh | bash
#
# Flags:
#   --local-bundle <path>  Install from a local kettu-daemon-bundle.tar.gz instead of GitHub
#   --release-url <url>    Override release download base URL
#   --version <ver>        Target specific installed version directory under versions/<ver>
#   --no-restart           Replace files only; do not restart kettu daemon
#   --restore              Restore original official daemon/ directory from backup
set -euo pipefail

RELEASE_BASE="${KETTU_FORK_DAEMON_URL:-https://github.com/gaoao-3/Kettu/releases/latest/download}"
LOCAL_BUNDLE=""
TARGET_VERSION=""
NO_RESTART=0
ACTION="install"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local-bundle)
      LOCAL_BUNDLE="${2:-}"
      shift 2
      ;;
    --release-url)
      RELEASE_BASE="${2:-}"
      shift 2
      ;;
    --version)
      TARGET_VERSION="${2:-}"
      shift 2
      ;;
    --no-restart)
      NO_RESTART=1
      shift
      ;;
    --restore)
      ACTION="restore"
      shift
      ;;
    -h|--help)
      sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

log() {
  printf '[kettu-fork-daemon] %s\n' "$*"
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

detect_kettu_data_dir() {
  if [[ -n "${KETTU_DATA_DIR:-}" && -d "$KETTU_DATA_DIR" ]]; then
    echo "$KETTU_DATA_DIR"
    return
  fi
  if [[ "$(uname -s)" == "Darwin" ]]; then
    if [[ -d "$HOME/Library/Application Support/kettu/versions" ]]; then
      echo "$HOME/Library/Application Support/kettu"
      return
    fi
  fi
  echo "${XDG_DATA_HOME:-$HOME/.local/share}/kettu"
}

detect_latest_version_dir() {
  local versions_dir="$1"
  if [[ -n "$TARGET_VERSION" ]]; then
    local explicit="$versions_dir/$TARGET_VERSION"
    if [[ ! -d "$explicit/daemon" ]]; then
      echo "Version directory not found or missing daemon/: $explicit" >&2
      return 1
    fi
    echo "$explicit"
    return
  fi
  if [[ ! -d "$versions_dir" ]]; then
    echo "Kettu versions directory not found: $versions_dir" >&2
    return 1
  fi
  local best=""
  best="$(find "$versions_dir" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -exec basename {} \; | sort -V | tail -n 1 || true)"
  if [[ -z "$best" || ! -d "$versions_dir/$best/daemon" ]]; then
    echo "No installed Kettu daemon version found under $versions_dir" >&2
    return 1
  fi
  echo "$versions_dir/$best"
}

restart_daemon() {
  if [[ "$NO_RESTART" -eq 1 ]]; then
    log "Skipping daemon restart (--no-restart)."
    return 0
  fi
  if [[ "$(uname -s)" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    if systemctl --user is-active --quiet kettu.service 2>/dev/null; then
      log "Restarting systemd user service kettu.service..."
      systemctl --user restart kettu.service
      return 0
    fi
  fi
  if [[ "$(uname -s)" == "Darwin" ]] && command -v launchctl >/dev/null 2>&1; then
    local uid
    uid="$(id -u)"
    if launchctl print "gui/${uid}/sh.kettu.daemon" >/dev/null 2>&1; then
      log "Restarting launchd service sh.kettu.daemon..."
      launchctl kickstart -k "gui/${uid}/sh.kettu.daemon"
      return 0
    fi
  fi
  log "Daemon service manager not detected; please restart Kettu daemon manually if running."
}

DATA_DIR="$(detect_kettu_data_dir)"
VERSIONS_DIR="$DATA_DIR/versions"
VER_DIR="$(detect_latest_version_dir "$VERSIONS_DIR")"
VER_NAME="$(basename "$VER_DIR")"
DAEMON_DIR="$VER_DIR/daemon"
BACKUP_DIR="$VER_DIR/daemon.orig-$VER_NAME"

if [[ "$ACTION" == "restore" ]]; then
  if [[ ! -d "$BACKUP_DIR" ]]; then
    echo "No backup found at $BACKUP_DIR" >&2
    exit 1
  fi
  log "Restoring original daemon files from $BACKUP_DIR..."
  find "$DAEMON_DIR" -mindepth 1 -maxdepth 1 ! -name 'node_modules' -exec rm -rf {} +
  cp -a "$BACKUP_DIR"/. "$DAEMON_DIR"/
  restart_daemon
  log "Restored official daemon $VER_NAME."
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

BUNDLE_TAR="$TMP_DIR/kettu-daemon-bundle.tar.gz"
if [[ -n "$LOCAL_BUNDLE" ]]; then
  if [[ ! -f "$LOCAL_BUNDLE" ]]; then
    echo "Local bundle not found: $LOCAL_BUNDLE" >&2
    exit 1
  fi
  cp -f "$LOCAL_BUNDLE" "$BUNDLE_TAR"
else
  log "Downloading full fork daemon bundle from $RELEASE_BASE..."
  curl -fsSL "$RELEASE_BASE/kettu-daemon-bundle.tar.gz" -o "$BUNDLE_TAR"
  if [[ -n "${KETTU_CHECKSUMS:-}" ]]; then
    printf '%s\n' "$KETTU_CHECKSUMS" > "$TMP_DIR/SHA256SUMS.txt"
  else
    curl -fsSL "$RELEASE_BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt"
  fi
  EXPECTED_SHA="$(awk '$2 == "kettu-daemon-bundle.tar.gz" {print $1; exit}' "$TMP_DIR/SHA256SUMS.txt")"
  ACTUAL_SHA="$(sha256_file "$BUNDLE_TAR")"
  if [[ -z "$EXPECTED_SHA" || "$EXPECTED_SHA" != "$ACTUAL_SHA" ]]; then
    echo "SHA-256 verification failed! expected=$EXPECTED_SHA actual=$ACTUAL_SHA" >&2
    exit 1
  fi
  log "Verified SHA-256: $ACTUAL_SHA"
fi

STAGE_DIR="$TMP_DIR/stage"
mkdir -p "$STAGE_DIR"
tar -xzf "$BUNDLE_TAR" -C "$STAGE_DIR"

if [[ ! -f "$STAGE_DIR/main.cjs" || ! -f "$STAGE_DIR/remote-host.cjs" ]]; then
  echo "Invalid daemon bundle: missing main.cjs or remote-host.cjs" >&2
  exit 1
fi

if [[ ! -d "$BACKUP_DIR" ]]; then
  log "Backing up original official daemon/ to $BACKUP_DIR (excluding node_modules)..."
  mkdir -p "$BACKUP_DIR"
  find "$DAEMON_DIR" -mindepth 1 -maxdepth 1 ! -name 'node_modules' -exec cp -a {} "$BACKUP_DIR"/ \;
fi

log "Updating daemon files in $DAEMON_DIR (preserving native node_modules)..."
find "$DAEMON_DIR" -mindepth 1 -maxdepth 1 ! -name 'node_modules' ! -name 'remote-host.cjs.orig-*' -exec rm -rf {} +
cp -a "$STAGE_DIR"/. "$DAEMON_DIR"/

NEW_VER="$("$VER_DIR/node/bin/node" "$DAEMON_DIR/main.cjs" --version 2>/dev/null || echo "updated")"
log "Installed fork daemon bundle ($NEW_VER) into $VER_DIR."
restart_daemon
log "Done!"
