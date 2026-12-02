#!/usr/bin/env node
/**
 * Builds both:
 *   1. Full headless daemon bundle (`out/fcm-daemon/kettu-daemon-bundle.tar.gz`) containing all
 *      10 daemon workers (`main.cjs`, `agent-host.cjs`, `remote-host.cjs`, `terminal-host.cjs`,
 *      `device-host.cjs`, `plugin-host.cjs`, `cline-host.cjs`, `session-router.cjs`,
 *      `thread-worker.cjs`, `usage-worker.cjs`, `chunks/`, `quickjs.wasm`) with the fork version
 *      embedded cleanly without dirtying `package.json`.
 *   2. Standalone self-contained `remote-host.cjs` (backwards-compatible single-file FCM patch).
 *
 * Writes `SHA256SUMS.txt`, `manifest.json`, and `latest.json` (for Android & fork self-updaters).
 *
 * Usage:
 *   node tools/fcm-daemon/sync-and-build.mjs [--skip-tests] [--version <ver>] [--repo <owner/repo>]
 */
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const outDir = path.join(repoRoot, 'out/fcm-daemon')
const daemonOutDir = path.join(repoRoot, 'out/daemon')
const standaloneRemotePath = path.join(outDir, 'remote-host.cjs')
const fullBundlePath = path.join(outDir, 'kettu-daemon-bundle.tar.gz')
const forkVersionFile = path.join(__dirname, 'fork-version.txt')
const pkgJsonPath = path.join(repoRoot, 'package.json')

const skipTests = process.argv.includes('--skip-tests')

function argValue(flag) {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null
}

function run(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  execFileSync(cmd, args, { cwd: repoRoot, stdio: 'inherit', ...opts })
}

function capture(cmd, args) {
  return execFileSync(cmd, args, { cwd: repoRoot, encoding: 'utf8' }).trim()
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

const ghRepo = argValue('--repo') || process.env.GH_REPO || 'gaoao-3/Kettu'
const forkVersion = (
  argValue('--version') ||
  (fs.existsSync(forkVersionFile) ? fs.readFileSync(forkVersionFile, 'utf8').trim() : '') ||
  '0.0.0-fluid1'
).replace(/^v/i, '')

if (!skipTests) {
  run('npx', [
    'vitest',
    'run',
    'src/shared/remote/push.test.ts',
    'src/remote-host/notifications.test.ts',
    'src/remote-host/push-sender.test.ts',
    'src/daemon/update.test.ts',
    'src/daemon/remote-updater.test.ts',
  ])
}

// Temporarily inject the fork version into package.json for `vite build` so `main.cjs` reports
// the exact fork version (e.g. `0.1.42-fluid1`) while keeping `package.json` clean for upstream sync.
const originalPkgRaw = fs.readFileSync(pkgJsonPath, 'utf8')
try {
  const pkgObj = JSON.parse(originalPkgRaw)
  pkgObj.version = forkVersion
  fs.writeFileSync(pkgJsonPath, JSON.stringify(pkgObj, null, 2) + '\n', 'utf8')

  // 1. Full headless daemon bundle (all workers + chunks + quickjs.wasm)
  run('npx', ['vite', 'build', '-c', 'vite.daemon.config.mts'])

  // 2. Standalone zero-chunk remote-host.cjs (backwards-compatible FCM-only patch)
  run('npx', ['vite', 'build', '-c', 'tools/fcm-daemon/vite.remote-host.config.mts'])
} finally {
  fs.writeFileSync(pkgJsonPath, originalPkgRaw, 'utf8')
}

if (!fs.existsSync(path.join(daemonOutDir, 'main.cjs')) || !fs.existsSync(path.join(daemonOutDir, 'remote-host.cjs'))) {
  throw new Error(`Expected full daemon build under ${daemonOutDir}`)
}
if (!fs.existsSync(standaloneRemotePath)) {
  throw new Error(`Expected standalone bundle not found at ${standaloneRemotePath}`)
}

const standaloneText = fs.readFileSync(standaloneRemotePath, 'utf8')
if (/require\(["']\.\/chunks\//.test(standaloneText)) {
  throw new Error('Standalone remote-host.cjs must not depend on ./chunks/ files')
}
if (!standaloneText.includes('KETTU_FCM_PUSH_URL')) {
  throw new Error('Built remote-host.cjs is missing FCM push support')
}

fs.mkdirSync(outDir, { recursive: true })
run('tar', ['-czf', fullBundlePath, '-C', daemonOutDir, '.'])

const remoteSha = sha256File(standaloneRemotePath)
const remoteSize = fs.statSync(standaloneRemotePath).size
const bundleSha = sha256File(fullBundlePath)
const bundleSize = fs.statSync(fullBundlePath).size
const headCommit = capture('git', ['rev-parse', 'HEAD'])
const upstreamBase = (() => {
  try {
    return capture('git', ['merge-base', 'HEAD', 'upstream/main'])
  } catch {
    try {
      return capture('git', ['merge-base', 'HEAD', 'origin/upstream-main'])
    } catch {
      return capture('git', ['rev-parse', 'HEAD~1'])
    }
  }
})()

const tag = `v${forkVersion}`
const nowMs = Date.now()
const recentChanges = (() => {
  try {
    return capture('git', ['log', '--no-merges', '--pretty=format:- %s (`%h`)', '-n', '10'])
  } catch {
    return ''
  }
})()

fs.writeFileSync(
  path.join(outDir, 'SHA256SUMS.txt'),
  `${remoteSha}  remote-host.cjs\n${bundleSha}  kettu-daemon-bundle.tar.gz\n`,
  'utf8',
)

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(
    {
      version: forkVersion,
      tag,
      commit: headCommit,
      upstreamBase,
      builtAt: new Date(nowMs).toISOString(),
      size: remoteSize,
      sha256: remoteSha,
      bundle: {
        file: 'kettu-daemon-bundle.tar.gz',
        size: bundleSize,
        sha256: bundleSha,
      },
    },
    null,
    2,
  ) + '\n',
  'utf8',
)

fs.writeFileSync(
  path.join(outDir, 'latest.json'),
  JSON.stringify(
    {
      version: forkVersion,
      tag,
      publishedAt: nowMs,
      releaseUrl: `https://github.com/${ghRepo}/releases/tag/${tag}`,
      url: `https://github.com/${ghRepo}/releases/download/${tag}/kettu-daemon-bundle.tar.gz`,
      size: bundleSize,
      sha256: bundleSha,
      notes: recentChanges,
    },
    null,
    2,
  ) + '\n',
  'utf8',
)

console.log(`Built full daemon bundle (${(bundleSize / 1024).toFixed(1)} KiB) SHA-256: ${bundleSha}`)
console.log(`Built standalone remote-host.cjs (${(remoteSize / 1024).toFixed(1)} KiB) SHA-256: ${remoteSha}`)
console.log(`Fork daemon version: ${forkVersion} (${tag})`)
