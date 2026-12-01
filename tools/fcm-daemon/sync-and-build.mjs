#!/usr/bin/env node
/**
 * Builds the standalone self-contained `remote-host.cjs` with Android FCM support,
 * verifies zero external chunk dependencies, and writes SHA256SUMS.txt + manifest.json.
 *
 * Usage:
 *   node tools/fcm-daemon/sync-and-build.mjs [--skip-tests]
 */
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const outDir = path.join(repoRoot, 'out/fcm-daemon')
const bundlePath = path.join(outDir, 'remote-host.cjs')
const skipTests = process.argv.includes('--skip-tests')

function run(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  execFileSync(cmd, args, { cwd: repoRoot, stdio: 'inherit', ...opts })
}

function capture(cmd, args) {
  return execFileSync(cmd, args, { cwd: repoRoot, encoding: 'utf8' }).trim()
}

if (!skipTests) {
  run('npx', [
    'vitest',
    'run',
    'src/shared/remote/push.test.ts',
    'src/remote-host/notifications.test.ts',
    'src/remote-host/push-sender.test.ts',
  ])
}

run('npx', ['vite', 'build', '-c', 'tools/fcm-daemon/vite.remote-host.config.mts'])

if (!fs.existsSync(bundlePath)) {
  throw new Error(`Expected bundle not found at ${bundlePath}`)
}

const content = fs.readFileSync(bundlePath)
const text = content.toString('utf8')
if (/require\(["']\.\/chunks\//.test(text)) {
  throw new Error('Standalone remote-host.cjs must not depend on ./chunks/ files')
}
if (!text.includes('KETTU_FCM_PUSH_URL')) {
  throw new Error('Built remote-host.cjs is missing FCM push support')
}

const sha256 = crypto.createHash('sha256').update(content).digest('hex')
const headCommit = capture('git', ['rev-parse', 'HEAD'])
const upstreamBase = (() => {
  try {
    return capture('git', ['merge-base', 'HEAD', 'upstream/main'])
  } catch {
    return capture('git', ['rev-parse', 'HEAD~1'])
  }
})()
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))

fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), `${sha256}  remote-host.cjs\n`, 'utf8')
fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(
    {
      version: pkg.version ?? '0.0.0',
      commit: headCommit,
      upstreamBase,
      builtAt: new Date().toISOString(),
      size: content.length,
      sha256,
    },
    null,
    2,
  ) + '\n',
  'utf8',
)

console.log(`Built standalone remote-host.cjs (${(content.length / 1024).toFixed(1)} KiB)`)
console.log(`SHA-256: ${sha256}`)
