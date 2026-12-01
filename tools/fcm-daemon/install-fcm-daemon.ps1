# Kettu Android FCM Daemon Auto-Patcher (Windows PowerShell)
#
# Quick one-liner:
#   irm https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.ps1 | iex
param(
  [string]$ReleaseBase = $(if ($env:KETTU_FCM_DAEMON_URL) { $env:KETTU_FCM_DAEMON_URL } else { "https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest" }),
  [string]$LocalFile = "",
  [switch]$NoRestart,
  [switch]$Restore
)

$ErrorActionPreference = "Stop"

function Write-Log($msg) {
  Write-Host "[kettu-fcm-daemon] $msg"
}

$dataDir = if ($env:KETTU_DATA_DIR) { $env:KETTU_DATA_DIR } else { Join-Path $env:LOCALAPPDATA "kettu" }
$versionsDir = Join-Path $dataDir "versions"
if (-not (Test-Path $versionsDir)) {
  throw "Kettu versions directory not found: $versionsDir"
}

$latestDir = Get-ChildItem -Path $versionsDir -Directory |
  Where-Object { -not $_.Name.StartsWith(".") -and (Test-Path (Join-Path $_.FullName "daemon\remote-host.cjs")) } |
  Sort-Object { try { [version]($_.Name -replace '-.*$','') } catch { [version]"0.0.0" } } |
  Select-Object -Last 1

if (-not $latestDir) {
  throw "No installed Kettu daemon version found under $versionsDir"
}

$ver = $latestDir.Name
$target = Join-Path $latestDir.FullName "daemon\remote-host.cjs"
$backup = Join-Path $latestDir.FullName "daemon\remote-host.cjs.orig-$ver"

if ($Restore) {
  if (-not (Test-Path $backup)) { throw "Backup not found: $backup" }
  Copy-Item -Force $backup $target
  Write-Log "Restored official remote-host.cjs for Kettu $ver."
} else {
  $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("kettu-fcm-" + [System.Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $tmpDir | Out-Null
  try {
    $staged = Join-Path $tmpDir "remote-host.cjs"
    if ($LocalFile) {
      Copy-Item -Force $LocalFile $staged
      $expectedSha = (Get-FileHash $staged -Algorithm SHA256).Hash.ToLowerInvariant()
    } else {
      Write-Log "Fetching latest FCM remote-host.cjs from $ReleaseBase ..."
      $sumsPath = Join-Path $tmpDir "SHA256SUMS.txt"
      Invoke-WebRequest -UseBasicParsing -Uri "$ReleaseBase/SHA256SUMS.txt" -OutFile $sumsPath
      $line = Get-Content $sumsPath | Where-Object { $_ -match "remote-host\.cjs$" } | Select-Object -First 1
      if (-not $line) { throw "Failed to parse SHA256SUMS.txt" }
      $expectedSha = ($line -split "\s+")[0].ToLowerInvariant()
      $currentSha = (Get-FileHash $target -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($currentSha -eq $expectedSha) {
        Write-Log "Kettu $ver daemon is already up-to-date ($($expectedSha.Substring(0,12))...)."
        return
      }
      Invoke-WebRequest -UseBasicParsing -Uri "$ReleaseBase/remote-host.cjs" -OutFile $staged
      $actualSha = (Get-FileHash $staged -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actualSha -ne $expectedSha) {
        throw "SHA-256 mismatch! expected=$expectedSha actual=$actualSha"
      }
    }

    $currentSha = (Get-FileHash $target -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($currentSha -eq $expectedSha) {
      Write-Log "Kettu $ver daemon is already up-to-date ($($expectedSha.Substring(0,12))...)."
      return
    }
    if (-not (Test-Path $backup)) {
      Copy-Item -Force $target $backup
      Write-Log "Backed up official daemon to $(Split-Path -Leaf $backup)."
    }
    Move-Item -Force $staged $target
    Write-Log "Patched Kettu $ver daemon successfully ($($expectedSha.Substring(0,12))...)."
  } finally {
    Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
  }
}

if (-not $NoRestart) {
  $procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*versions\$ver\daemon\remote-host.cjs*" }
  foreach ($p in $procs) {
    Write-Log "Restarting remote-host.cjs (PID $($p.ProcessId))..."
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}
