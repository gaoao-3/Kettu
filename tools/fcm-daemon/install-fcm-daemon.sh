#!/usr/bin/env bash
# Kettu Android FCM Daemon Auto-Patcher & Auto-Watcher (Linux & macOS)
#
# Quick one-liner install:
#   curl -fsSL https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.sh | bash
#
# Install + enable automatic re-patching whenever official Kettu auto-updates:
#   curl -fsSL https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.sh | bash -s -- --install-watcher
#
# Flags:
#   --local-file <path>   Patch from a local remote-host.cjs instead of downloading from GitHub
#   --release-url <url>   Override release base URL (default: gaoao-3/Kettu fcm-daemon-latest)
#   --version <ver>       Patch a specific Kettu version under versions/<ver> instead of latest
#   --no-restart          Swap file only; do not restart remote-host.cjs
#   --install-watcher     Install background auto-sync watcher (systemd user on Linux / launchd on macOS)
#   --uninstall-watcher   Remove background auto-sync watcher
#   --restore             Restore original official remote-host.cjs from backup
set -euo pipefail

RELEASE_BASE="${KETTU_FCM_DAEMON_URL:-https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest}"
LOCAL_FILE=""
TARGET_VERSION=""
NO_RESTART=0
ACTION="patch"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local-file)
      LOCAL_FILE="${2:-}"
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
    --install-watcher|--watch)
      ACTION="install-watcher"
      shift
      ;;
    --uninstall-watcher)
      ACTION="uninstall-watcher"
      shift
      ;;
    --restore)
      ACTION="restore"
      shift
      ;;
    -h|--help)
      sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

log() {
  printf '[kettu-fcm-daemon] %s\n' "$*"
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
    if [[ ! -f "$explicit/daemon/remote-host.cjs" ]]; then
      echo "Version directory not found or missing daemon/remote-host.cjs: $explicit" >&2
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
  if [[ -z "$best" || ! -f "$versions_dir/$best/daemon/remote-host.cjs" ]]; then
    echo "No installed Kettu daemon version found under $versions_dir" >&2
    return 1
  fi
  echo "$versions_dir/$best"
}

restart_remote_host() {
  local ver="$1"
  if [[ "$NO_RESTART" -eq 1 ]]; then
    log "Skipping restart (--no-restart)."
    return
  fi
  if pgrep -f "versions/${ver}/daemon/remote-host.cjs" >/dev/null 2>&1; then
    log "Restarting remote-host.cjs for Kettu $ver (active agent sessions stay untouched)..."
    pkill -TERM -f "versions/${ver}/daemon/remote-host.cjs" || true
    sleep 1
    if pgrep -f "versions/${ver}/daemon/remote-host.cjs" >/dev/null 2>&1; then
      log "remote-host.cjs respawned cleanly."
    else
      log "remote-host.cjs stopped; supervisor will respawn it automatically."
    fi
  else
    log "remote-host.cjs is not currently running for $ver; patch will take effect on next start."
  fi
}

do_patch() {
  local data_dir versions_dir ver_dir ver target backup
  data_dir="$(detect_kettu_data_dir)"
  versions_dir="$data_dir/versions"
  ver_dir="$(detect_latest_version_dir "$versions_dir")"
  ver="$(basename "$ver_dir")"
  target="$ver_dir/daemon/remote-host.cjs"
  backup="$ver_dir/daemon/remote-host.cjs.orig-$ver"

  local tmp_dir
  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "${tmp_dir:-}"' EXIT

  local staged="$tmp_dir/remote-host.cjs"
  local expected_sha=""

  if [[ -n "$LOCAL_FILE" ]]; then
    if [[ ! -f "$LOCAL_FILE" ]]; then
      echo "Local file not found: $LOCAL_FILE" >&2
      exit 1
    fi
    cp "$LOCAL_FILE" "$staged"
    expected_sha="$(sha256_file "$staged")"
  else
    log "Fetching latest FCM remote-host.cjs from $RELEASE_BASE ..."
    curl -fsSL "$RELEASE_BASE/SHA256SUMS.txt" -o "$tmp_dir/SHA256SUMS.txt"
    expected_sha="$(awk '/remote-host\.cjs$/ {print $1; exit}' "$tmp_dir/SHA256SUMS.txt")"
    if [[ -z "$expected_sha" ]]; then
      echo "Failed to parse SHA256SUMS.txt from $RELEASE_BASE" >&2
      exit 1
    fi
    local current_sha
    current_sha="$(sha256_file "$target")"
    if [[ "$current_sha" == "$expected_sha" ]]; then
      log "Kettu $ver daemon is already up-to-date (SHA-256: ${expected_sha:0:12}…)."
      return 0
    fi
    curl -fsSL "$RELEASE_BASE/remote-host.cjs" -o "$staged"
    local actual_sha
    actual_sha="$(sha256_file "$staged")"
    if [[ "$actual_sha" != "$expected_sha" ]]; then
      echo "SHA-256 mismatch! expected=$expected_sha actual=$actual_sha" >&2
      exit 1
    fi
  fi

  local current_sha
  current_sha="$(sha256_file "$target")"
  if [[ "$current_sha" == "$expected_sha" ]]; then
    log "Kettu $ver daemon is already up-to-date (SHA-256: ${expected_sha:0:12}…)."
    return 0
  fi

  if [[ ! -f "$backup" ]]; then
    cp -p "$target" "$backup"
    log "Backed up official daemon to $(basename "$backup")."
  fi

  chmod 0644 "$staged"
  mv -f "$staged" "$target"
  log "Patched Kettu $ver daemon successfully (SHA-256: ${expected_sha:0:12}…)."
  restart_remote_host "$ver"
}

do_restore() {
  local data_dir versions_dir ver_dir ver target backup
  data_dir="$(detect_kettu_data_dir)"
  versions_dir="$data_dir/versions"
  ver_dir="$(detect_latest_version_dir "$versions_dir")"
  ver="$(basename "$ver_dir")"
  target="$ver_dir/daemon/remote-host.cjs"
  backup="$ver_dir/daemon/remote-host.cjs.orig-$ver"
  if [[ ! -f "$backup" ]]; then
    echo "Backup not found: $backup" >&2
    exit 1
  fi
  cp -p "$backup" "$target"
  log "Restored official remote-host.cjs for Kettu $ver."
  restart_remote_host "$ver"
}

do_install_watcher() {
  local data_dir versions_dir bin_dir script_path
  data_dir="$(detect_kettu_data_dir)"
  versions_dir="$data_dir/versions"
  bin_dir="$HOME/.local/bin"
  script_path="$bin_dir/kettu-fcm-daemon-sync.sh"
  mkdir -p "$bin_dir"

  if [[ -f "${BASH_SOURCE[0]:-}" && "${BASH_SOURCE[0]}" != "bash" ]]; then
    cp "${BASH_SOURCE[0]}" "$script_path"
  else
    curl -fsSL "$RELEASE_BASE/install-fcm-daemon.sh" -o "$script_path"
  fi
  chmod 0755 "$script_path"

  if [[ "$(uname -s)" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    local unit_dir="$HOME/.config/systemd/user"
    mkdir -p "$unit_dir"
    local proxy_lines=""
    if [[ -n "${HTTPS_PROXY:-${https_proxy:-}}" ]]; then
      proxy_lines+="Environment=HTTPS_PROXY=${HTTPS_PROXY:-$https_proxy}"$'\n'
    fi
    if [[ -n "${HTTP_PROXY:-${http_proxy:-}}" ]]; then
      proxy_lines+="Environment=HTTP_PROXY=${HTTP_PROXY:-$http_proxy}"$'\n'
    fi
    cat >"$unit_dir/kettu-fcm-daemon-sync.service" <<EOF
[Unit]
Description=Sync Kettu Android FCM remote-host.cjs patch
After=network-online.target

[Service]
Type=oneshot
Environment=KETTU_FCM_DAEMON_URL=$RELEASE_BASE
${proxy_lines}ExecStart=$script_path
EOF
    cat >"$unit_dir/kettu-fcm-daemon-sync.path" <<EOF
[Unit]
Description=Watch Kettu versions directory for auto-updates

[Path]
PathChanged=$versions_dir
Unit=kettu-fcm-daemon-sync.service

[Install]
WantedBy=default.target
EOF
    cat >"$unit_dir/kettu-fcm-daemon-sync.timer" <<EOF
[Unit]
Description=Periodically check for updated Kettu FCM remote-host.cjs

[Timer]
OnBootSec=2min
OnUnitActiveSec=6h
Persistent=true

[Install]
WantedBy=timers.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable --now kettu-fcm-daemon-sync.path kettu-fcm-daemon-sync.timer
    log "Installed systemd user path watcher + 6h timer."
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    local agent_dir="$HOME/Library/LaunchAgents"
    local plist="$agent_dir/sh.kettu.fcm-daemon-sync.plist"
    mkdir -p "$agent_dir"
    cat >"$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>sh.kettu.fcm-daemon-sync</string>
  <key>ProgramArguments</key><array><string>$script_path</string></array>
  <key>WatchPaths</key><array><string>$versions_dir</string></array>
  <key>StartInterval</key><integer>21600</integer>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
EOF
    launchctl unload "$plist" 2>/dev/null || true
    launchctl load "$plist"
    log "Installed macOS LaunchAgent watcher + 6h sync."
  else
    log "Unsupported init system for auto-watcher; script saved to $script_path (add it to cron manually)."
  fi

  do_patch
}

do_uninstall_watcher() {
  if [[ "$(uname -s)" == "Linux" ]] && command -v systemctl >/dev/null 2>&1; then
    local unit_dir="$HOME/.config/systemd/user"
    systemctl --user disable --now kettu-fcm-daemon-sync.path kettu-fcm-daemon-sync.timer 2>/dev/null || true
    rm -f "$unit_dir/kettu-fcm-daemon-sync.service" "$unit_dir/kettu-fcm-daemon-sync.path" "$unit_dir/kettu-fcm-daemon-sync.timer"
    systemctl --user daemon-reload
    log "Removed systemd user watcher and timer."
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    local plist="$HOME/Library/LaunchAgents/sh.kettu.fcm-daemon-sync.plist"
    launchctl unload "$plist" 2>/dev/null || true
    rm -f "$plist"
    log "Removed macOS LaunchAgent."
  fi
  rm -f "$HOME/.local/bin/kettu-fcm-daemon-sync.sh"
}

case "$ACTION" in
  patch) do_patch ;;
  restore) do_restore ;;
  install-watcher) do_install_watcher ;;
  uninstall-watcher) do_uninstall_watcher ;;
esac
