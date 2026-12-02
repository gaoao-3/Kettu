// `kettu update`: moves a daemon the install script installed to the latest release by running that
// release's install script, which checks the package, moves ~/.local/bin/kettu to it and points the
// service at it. The script and the checksums it checks the package against are taken from a place
// only with the release key's signature on both.

import path from 'node:path'
import { signedRelease, type SignedRelease } from './signed-release'

/** Names the one place to download releases from, laid out as GitHub's, as for install.sh. */
export const RELEASES_ENV = 'KETTU_RELEASES_URL'
export const DOWNLOADS = 'https://download.kettu.sh'
export const RELEASES = 'https://github.com/KettuAI/Kettu/releases'
export const FORK_RELEASES = 'https://github.com/gaoao-3/Kettu/releases'
export const FORK_INSTALL_SCRIPT = 'install-fork-daemon.sh'
export const FORK_BUNDLE_FILE = 'kettu-daemon-bundle.tar.gz'
/** Holds the checksums `kettu update` verified, which the install script then takes as they are. */
export const CHECKSUMS_ENV = 'KETTU_CHECKSUMS'

// The latest release's redirect is small; a place this slow is down.
const REQUEST_TIMEOUT_MS = 20_000
const FORK_VERSION_RE = /-fluid\d+(?:[.-]|$)/i
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/
const PRERELEASE_CHUNK_RE = /(\d+|[^\d.]+)/g
const SHA256_RE = /^[0-9a-f]{64}$/i

/** Whether a daemon version belongs to the Fluid community fork (e.g. `0.1.44-fluid1`). */
export function isForkVersion(version: string): boolean {
  return FORK_VERSION_RE.test(version.trim())
}

/** Picks the interpreter required by an install script's shebang (`bash` vs `/bin/sh`). */
export function shellForScript(script: string): string {
  const firstLine = script.split('\n', 1)[0] ?? ''
  return /^#!.*\bbash\b/.test(firstLine) ? 'bash' : '/bin/sh'
}

/** Kettu's download service and then GitHub, or the fork's releases for `-fluid` builds, or `pinned`. */
export function releaseSources(pinned: string | undefined, version?: string): string[] {
  const one = pinned?.trim()
  if (one) return [one]
  if (version && isForkVersion(version)) return [FORK_RELEASES]
  return [DOWNLOADS, RELEASES]
}

/** What `kettu update`'s requests say they are, which tells the service an update from a download. */
export function daemonUserAgent(version: string, platform: string, arch: string): string {
  return `Kettu-daemon/${version} (${platform}; ${arch})`
}

/**
 * The versions folder of a package the install script installed, which runs from
 * `<versions>/<version>/daemon`; null for a daemon run from a build, such as a checkout's out/.
 */
export function installedVersions(bundleDir: string): string | null {
  const versions = path.dirname(path.dirname(bundleDir))
  return path.basename(bundleDir) === 'daemon' && path.basename(versions) === 'versions'
    ? versions
    : null
}

/** The version of the release page an address names, as GitHub's latest release redirects. */
export function releaseVersion(location: string): string | null {
  return /\/tag\/v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\/?$/.exec(location)?.[1] ?? null
}

function comparePrerelease(a: string, b: string): number {
  const partsA = a.split('.')
  const partsB = b.split('.')
  const len = Math.min(partsA.length, partsB.length)
  for (let i = 0; i < len; i++) {
    const chunksA = partsA[i]!.match(PRERELEASE_CHUNK_RE) ?? []
    const chunksB = partsB[i]!.match(PRERELEASE_CHUNK_RE) ?? []
    const chunkLen = Math.min(chunksA.length, chunksB.length)
    for (let j = 0; j < chunkLen; j++) {
      const ca = chunksA[j]!
      const cb = chunksB[j]!
      const numA = /^\d+$/.test(ca)
      const numB = /^\d+$/.test(cb)
      if (numA && numB) {
        const diff = Number(ca) - Number(cb)
        if (diff !== 0) return diff
      } else if (ca !== cb) {
        return ca < cb ? -1 : 1
      }
    }
    if (chunksA.length !== chunksB.length) return chunksA.length - chunksB.length
  }
  return partsA.length - partsB.length
}

/** Compares two semver strings (including numeric-aware prerelease/fork tags like `-fluid2`). */
export function compareVersions(a: string, b: string): number {
  const ma = SEMVER_RE.exec(a.trim())
  const mb = SEMVER_RE.exec(b.trim())
  if (!ma || !mb) return 0
  for (let i = 1; i <= 3; i++) {
    const diff = Number(ma[i]) - Number(mb[i])
    if (diff !== 0) return diff
  }
  const preA = ma[4] ?? ''
  const preB = mb[4] ?? ''
  if (preA === preB) return 0
  if (!preA) return 1
  if (!preB) return -1
  return comparePrerelease(preA, preB)
}

/** Whether version `a` comes after `b` under semver (including `-fluidN` suffixes). */
export function isNewer(a: string, b: string): boolean {
  return compareVersions(a, b) > 0
}

export interface VerifiedRelease extends SignedRelease {
  fork?: boolean
  releaseBase?: string
}

/** Builds the CLI arguments for executing a verified upstream or fork install script. */
export function installArgsForRelease(
  bundleDir: string,
  version: string,
  release: VerifiedRelease,
  service: boolean,
): string[] {
  if (release.fork) {
    const installedDirName = path.basename(path.dirname(bundleDir))
    return [
      ...(release.releaseBase ? ['--release-url', release.releaseBase] : []),
      ...(installedDirName ? ['--version', installedDirName] : []),
      ...(service ? [] : ['--no-restart']),
    ]
  }
  return ['--version', version, ...(service ? [] : ['--no-service'])]
}

export class UpdateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UpdateError'
  }
}

export interface UpdateDeps {
  /** The version running. */
  version: string
  /** The folder of the running daemon's bundle. */
  bundleDir: string
  /** The places to try in order, laid out as GitHub's releases. */
  releases: string[]
  userAgent: string
  fetch: typeof fetch
  /** The keys the signatures must hold under; the release keys the app has built in by default. */
  keys?: readonly string[]
  /** Whether the daemon's service is installed, so the install sets it up again. */
  service: boolean
  /** Whether a daemon runs in the foreground, outside the service, which the update leaves be. */
  foreground: boolean
  /** Runs the verified install script with `args` and `env` and resolves to its exit code. */
  install(script: string, args: string[], env: Record<string, string>): Promise<number>
  write(text: string): void
}

type Requests = Pick<UpdateDeps, 'userAgent' | 'fetch'>
type Releases = Requests & { releases: string }

function request(deps: Requests, url: string, init: RequestInit = {}): Promise<Response> {
  return deps.fetch(url, {
    ...init,
    headers: { 'User-Agent': deps.userAgent },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
}

export async function latestVersion(deps: Releases) {
  const url = `${deps.releases}/latest`
  let location: string | null
  try {
    location = (await request(deps, url, { redirect: 'manual' })).headers.get('location')
  } catch (error) {
    throw new UpdateError(`Could not reach ${url}: ${(error as Error).message}`)
  }
  const version = location ? releaseVersion(location) : null
  if (!version) throw new UpdateError(`${url} names no release`)
  return version
}

async function fetchText(deps: Requests, url: string, label: string): Promise<string> {
  let response: Response
  try {
    response = await request(deps, url)
  } catch (error) {
    throw new UpdateError(`Could not reach ${url}: ${(error as Error).message}`)
  }
  if (!response.ok) throw new UpdateError(`${label}: it answered ${response.status}`)
  return response.text()
}

function hasValidForkBundleChecksum(checksums: string): boolean {
  for (const rawLine of checksums.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line)
    if (match && SHA256_RE.test(match[1]!) && match[2]!.trim() === FORK_BUNDLE_FILE) {
      return true
    }
  }
  return false
}

async function forkRelease(
  deps: Requests,
  releases: string,
  version: string,
): Promise<VerifiedRelease> {
  const releaseBase = `${releases}/download/v${version}`
  const scriptUrl = `${releaseBase}/${FORK_INSTALL_SCRIPT}`
  const checksumsUrl = `${releaseBase}/SHA256SUMS.txt`
  const [script, checksums] = await Promise.all([
    fetchText(deps, scriptUrl, scriptUrl),
    fetchText(deps, checksumsUrl, checksumsUrl),
  ])
  if (!script.startsWith('#!') || !script.includes(FORK_BUNDLE_FILE)) {
    throw new UpdateError(`${scriptUrl}: invalid fork install script`)
  }
  if (!hasValidForkBundleChecksum(checksums)) {
    throw new UpdateError(`${checksumsUrl}: missing valid SHA-256 entry for ${FORK_BUNDLE_FILE}`)
  }
  return { script, checksums, fork: true, releaseBase }
}

/**
 * The latest release, with its verified install script and checksums when it is newer than the one
 * running, from the first place that answers with them. A place whose latest is older than the one
 * running lags behind, so the next is asked, and a place whose files carry no signature that holds
 * is skipped as one that is down; only when every place that answered has nothing newer is there no
 * update.
 */
export async function latestRelease(
  deps: Pick<UpdateDeps, 'version' | 'releases' | 'userAgent' | 'fetch' | 'keys' | 'write'>,
): Promise<{ version: string; release: VerifiedRelease | null }> {
  let failure: unknown = new UpdateError('No place to download releases from')
  let stale: string | null = null
  const fork = isForkVersion(deps.version)
  for (const [index, releases] of deps.releases.entries()) {
    try {
      const version = await latestVersion({ ...deps, releases })
      if (isNewer(deps.version, version)) {
        stale = version
        const next = deps.releases[index + 1]
        if (next)
          deps.write(`${releases} offers ${version}, older than ${deps.version}; trying ${next}\n`)
        continue
      }
      if (!isNewer(version, deps.version)) return { version, release: null }
      const release = fork
        ? await forkRelease(deps, releases, version)
        : await signedRelease(deps, releases, version)
      return { version, release }
    } catch (error) {
      failure = error
      const next = deps.releases[index + 1]
      if (next) deps.write(`${(error as Error).message}; trying ${next}\n`)
    }
  }
  if (stale) return { version: stale, release: null }
  throw failure
}

/** Updates to the latest release and resolves to the exit code. */
export async function update(deps: UpdateDeps): Promise<number> {
  if (!installedVersions(deps.bundleDir)) {
    throw new UpdateError(
      'kettu update updates a daemon the install script installed; this one runs from ' +
        path.dirname(deps.bundleDir),
    )
  }
  const { version: latest, release } = await latestRelease(deps)
  if (release === null) {
    deps.write(`The Kettu daemon ${deps.version} is up to date.\n`)
    return 0
  }
  deps.write(`Updating the Kettu daemon from ${deps.version} to ${latest}\n`)
  // The script tries the same places in the same order for the package alone, which it checks
  // against the checksums verified here.
  const code = await deps.install(
    release.script,
    installArgsForRelease(deps.bundleDir, latest, release, deps.service),
    { [CHECKSUMS_ENV]: release.checksums },
  )
  if (code === 0 && deps.foreground) {
    deps.write(`The daemon running in the foreground runs ${latest} once you start it again.\n`)
  }
  return code
}
