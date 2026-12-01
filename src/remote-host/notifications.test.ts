import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { HostActivitySnapshot } from '@shared/host-control'
import { currentPrimitives } from '@shared/remote/primitives'
import {
  LIVE_ACTIVITY_V2,
  decodeSealed,
  openPush,
  parsePushRequest,
  type PushContent,
} from '@shared/remote/push'
import { importRelayKey, newRelaySeed, relayHostId } from '@shared/remote/relay'
import { DeviceStore } from './devices'
import { DeviceNotifications } from './notifications'

const APNS_TOKEN = 'a1'.repeat(32)
const START_TOKEN = 'b2'.repeat(32)
const OLD_UPDATE_TOKEN = 'c3'.repeat(32)
const NEW_UPDATE_TOKEN = 'd4'.repeat(32)

const EMPTY_ACTIVITY: HostActivitySnapshot = {
  running: [],
  error: [],
  ended: [],
  limit: null,
  waitingMeta: {},
}

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

async function setup(
  fetchImpl: typeof fetch,
  overrides: {
    fcmUrl?: string | null
    token?: () => string | null
    account?: () => string | null
    deviceAccount?: string | null
    mergeMs?: number
  } = {},
) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kettu-notif-'))
  dirs.push(dir)
  const devices = await DeviceStore.load(dir, () => {})
  const hostKey = await importRelayKey(await newRelaySeed())
  const hostId = await relayHostId(hostKey.publicKey)
  const deviceKey = await currentPrimitives().generateKeyPair(false)
  const paired = (await devices.add({
    publicKey: Buffer.from(deviceKey.publicKey).toString('base64'),
    name: 'iPhone',
    kind: 'ios',
    platform: 'ios',
    model: 'iPhone 17 Pro',
    ...(overrides.deviceAccount !== undefined ? { account: overrides.deviceAccount } : {}),
  }))!
  const notifications = new DeviceNotifications({
    devices,
    key: hostKey,
    hostId,
    url: 'https://push.example.test',
    ...(overrides.fcmUrl !== undefined ? { fcmUrl: overrides.fcmUrl } : {}),
    hostName: () => 'Studio',
    token: overrides.token ?? (() => 'access-token'),
    ...(overrides.account ? { account: overrides.account } : {}),
    showing: () => false,
    foreground: () => false,
    tell: () => {},
    storeKey: crypto.randomBytes(32),
    log: () => {},
    fetch: fetchImpl,
    mergeMs: overrides.mergeMs ?? 5,
    retry: { firstMs: 5, maxMs: 10, attempts: 2 },
  })
  return { dir, devices, paired, deviceKey, notifications }
}

async function decodeActivity(
  body: string,
  deviceKey: Awaited<ReturnType<ReturnType<typeof currentPrimitives>['generateKeyPair']>>,
) {
  const parsed = parsePushRequest(body)!
  const envelope = decodeSealed(parsed.push.sealed)!
  const opened = (await openPush(envelope, deviceKey))!
  const content = JSON.parse(new TextDecoder().decode(opened.body)) as PushContent
  return { parsed, content }
}

describe('DeviceNotifications Live Activity compatibility and lifecycle races', () => {
  it('preserves activity.version across end cleanup and delivers end before subsequent start without aborting', async () => {
    const delivered: { token: string; event: string; kind: string; aborted: boolean }[] = []
    let releaseEnd: () => void = () => {}
    const endGate = new Promise<void>((resolve) => {
      releaseEnd = resolve
    })
    let endStarted: () => void = () => {}
    const waitEndStarted = new Promise<void>((resolve) => {
      endStarted = resolve
    })
    let startSent: () => void = () => {}
    const waitStartSent = new Promise<void>((resolve) => {
      startSent = resolve
    })

    let env: Awaited<ReturnType<typeof setup>> | null = null
    env = await setup(async (_input, init) => {
      const { parsed, content } = await decodeActivity(init!.body as string, env!.deviceKey)
      const event = parsed.push.type === 'liveactivity' ? parsed.push.event : parsed.push.type
      if (event === 'end') {
        endStarted()
        await endGate
        delivered.push({
          token: parsed.token,
          event,
          kind: content.kind,
          aborted: init!.signal!.aborted,
        })
        return Response.json({ ok: true }, { status: 200 })
      }
      delivered.push({
        token: parsed.token,
        event,
        kind: content.kind,
        aborted: init!.signal!.aborted,
      })
      startSent()
      return Response.json({ ok: true }, { status: 200 })
    })

    const state = await env.notifications.update(env.paired.id, {
      target: {
        apns: { token: APNS_TOKEN, environment: 'production' },
        activity: { start: START_TOKEN, update: OLD_UPDATE_TOKEN, version: LIVE_ACTIVITY_V2 },
      },
      choices: { onlyAway: false },
    })
    expect(state).toMatchObject({
      target: {
        apns: true,
        activityStart: true,
        activityUpdate: true,
        activityVersion: LIVE_ACTIVITY_V2,
      },
    })

    // Empty activity ends the existing Live Activity and clears only the spent update token.
    env.notifications.setActivity(EMPTY_ACTIVITY)
    await waitEndStarted

    // While `end` is still in flight to the gateway, `version` must remain intact.
    expect(env.devices.push(env.paired.id)?.target?.activity).toEqual({
      start: START_TOKEN,
      version: LIVE_ACTIVITY_V2,
    })

    // A new waiting permission request arrives while `end` is still in flight.
    env.notifications.setWaiting({ 's-next': ['req-1'] })
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(delivered).toEqual([])

    releaseEnd()
    await waitStartSent
    env.notifications.stop()

    expect(delivered).toEqual([
      { token: OLD_UPDATE_TOKEN, event: 'end', kind: 'waiting', aborted: false },
      { token: START_TOKEN, event: 'start', kind: 'waiting', aborted: false },
    ])
  })

  it('never sends running push-to-start to legacy iOS devices and still sends waiting and end', async () => {
    const delivered: { token: string; event: string; content: PushContent }[] = []
    let env: Awaited<ReturnType<typeof setup>> | null = null
    env = await setup(async (_input, init) => {
      const { parsed, content } = await decodeActivity(init!.body as string, env!.deviceKey)
      const event = parsed.push.type === 'liveactivity' ? parsed.push.event : parsed.push.type
      delivered.push({ token: parsed.token, event, content })
      return Response.json({ ok: true }, { status: 200 })
    })

    const state = await env.notifications.update(env.paired.id, {
      target: {
        apns: { token: APNS_TOKEN, environment: 'production' },
        activity: { start: START_TOKEN },
      },
      choices: { onlyAway: false },
    })
    expect(state).toMatchObject({
      target: { apns: true, activityStart: true, activityUpdate: false },
    })
    expect((state as { target: Record<string, unknown> }).target).not.toHaveProperty(
      'activityVersion',
    )

    // Running session sends zero activity pushes to a legacy device.
    env.notifications.setActivity({
      ...EMPTY_ACTIVITY,
      running: [
        {
          sessionId: 's-run',
          agentId: 'codex',
          title: 'Background build',
          turnStartedAt: Date.now(),
          parentId: null,
        },
      ],
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(delivered).toEqual([])

    // Waiting permission request sends a legacy-compatible waiting start with count.
    env.notifications.setWaiting({ 's-run': ['req-1'] })
    await expect.poll(() => delivered.length).toBe(1)
    expect(delivered[0]).toMatchObject({
      token: START_TOKEN,
      event: 'start',
      content: { kind: 'waiting', count: 1, sessionId: 's-run' },
    })

    // Device reports its update token; clearing waiting ends the activity even while still running.
    await env.notifications.update(env.paired.id, {
      target: {
        apns: { token: APNS_TOKEN, environment: 'production' },
        activity: { start: START_TOKEN, update: OLD_UPDATE_TOKEN },
      },
    })
    env.notifications.setWaiting({})
    await expect.poll(() => delivered.length).toBe(2)
    expect(delivered[1]).toMatchObject({
      token: OLD_UPDATE_TOKEN,
      event: 'end',
      content: { kind: 'waiting', count: 0 },
    })
    env.notifications.stop()
  })

  it('ignores a stale 410 unregistered response for an older activity update token', async () => {
    let releaseEnd: () => void = () => {}
    const endGate = new Promise<void>((resolve) => {
      releaseEnd = resolve
    })
    let endStarted: () => void = () => {}
    const waitEndStarted = new Promise<void>((resolve) => {
      endStarted = resolve
    })

    const seenTokens: string[] = []
    const env = await setup(async (_input, init) => {
      const parsed = parsePushRequest(init!.body as string)!
      seenTokens.push(parsed.token)
      if (parsed.token === OLD_UPDATE_TOKEN) {
        endStarted()
        await endGate
        return Response.json({ error: 'unregistered' }, { status: 410 })
      }
      return Response.json({ ok: true }, { status: 200 })
    })

    await env.notifications.update(env.paired.id, {
      target: {
        apns: { token: APNS_TOKEN, environment: 'production' },
        activity: { start: START_TOKEN, update: OLD_UPDATE_TOKEN, version: LIVE_ACTIVITY_V2 },
      },
      choices: { onlyAway: false },
    })

    // Trigger `end` for OLD_UPDATE_TOKEN.
    env.notifications.setActivity(EMPTY_ACTIVITY)
    await waitEndStarted

    // While the old `end` is still in flight, a new session starts and the device reports a new update token.
    env.notifications.setActivity({
      ...EMPTY_ACTIVITY,
      running: [
        {
          sessionId: 's-new',
          agentId: 'claude-code',
          title: 'Active session',
          turnStartedAt: Date.now(),
          parentId: null,
        },
      ],
    })
    await env.notifications.update(env.paired.id, {
      target: {
        apns: { token: APNS_TOKEN, environment: 'production' },
        activity: { start: START_TOKEN, update: NEW_UPDATE_TOKEN, version: LIVE_ACTIVITY_V2 },
      },
    })

    releaseEnd()
    await expect.poll(() => seenTokens).toContain(NEW_UPDATE_TOKEN)
    await new Promise((resolve) => setTimeout(resolve, 25))

    // The stale 410 for OLD_UPDATE_TOKEN must not wipe NEW_UPDATE_TOKEN.
    expect(env.devices.push(env.paired.id)?.target?.activity).toEqual({
      start: START_TOKEN,
      update: NEW_UPDATE_TOKEN,
      version: LIVE_ACTIVITY_V2,
    })
    env.notifications.stop()
  })
})

describe('DeviceNotifications Android FCM delivery', () => {
  const FCM_TOKEN = 'fcm-device-token:APA91bTestTokenValue_0123456789'

  it('delivers sealed alert and withdraw pushes via a dedicated self-hosted FCM gateway without an account token', async () => {
    const requests: { url: string; auth: string | null; body: string }[] = []
    const env = await setup(
      async (input, init) => {
        const headers = new Headers(init?.headers)
        requests.push({
          url: String(input),
          auth: headers.get('authorization'),
          body: String(init?.body ?? ''),
        })
        return Response.json({ ok: true }, { status: 200 })
      },
      {
        fcmUrl: 'https://fcm-gateway.example.test:8787',
        token: () => null,
      },
    )

    const updated = await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false },
    })
    expect(updated).not.toBeNull()
    expect(updated).not.toBe('invalid')
    if (updated && updated !== 'invalid') {
      expect(updated.target.apns).toBe(false)
      expect(updated.target.fcm).toBe(true)
    }

    env.notifications.setWaiting({ 'sess-fcm-1': ['req-1'] })
    env.notifications.attention({
      kind: 'permission',
      sessionId: 'sess-fcm-1',
      requestId: 'req-1',
      title: 'Run tests',
      body: 'Claude Code wants to run vitest',
      inFront: false,
      devices: [],
    })
    await expect.poll(() => requests.length).toBe(1)
    expect(requests[0].url).toBe('https://fcm-gateway.example.test:8787/v1/push')
    expect(requests[0].auth).toBeNull()
    const first = await decodeActivity(requests[0].body, env.deviceKey)
    expect(first.parsed).toMatchObject({
      platform: 'fcm',
      token: FCM_TOKEN,
      push: { type: 'alert' },
    })
    expect(first.content).toMatchObject({
      kind: 'permission',
      sessionId: 'sess-fcm-1',
      requestId: 'req-1',
    })

    // Answering/clearing the waiting request withdraws the notification over a silent background push.
    env.notifications.setWaiting({})
    await expect.poll(() => requests.length).toBe(2)
    const second = await decodeActivity(requests[1].body, env.deviceKey)
    expect(second.parsed).toMatchObject({
      platform: 'fcm',
      token: FCM_TOKEN,
      push: { type: 'background' },
    })
    expect(second.content).toMatchObject({
      kind: 'withdraw',
      sessionId: 'sess-fcm-1',
    })
    env.notifications.stop()
  })

  it('falls back to the primary push gateway with Bearer auth when no dedicated fcmUrl is set, and drops stale tokens on 410', async () => {
    const requests: { url: string; auth: string | null }[] = []
    const env = await setup(async (input, init) => {
      const headers = new Headers(init?.headers)
      requests.push({ url: String(input), auth: headers.get('authorization') })
      return Response.json({ error: 'unregistered' }, { status: 410 })
    })

    await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false },
    })

    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-fcm-2',
      title: 'Done',
      body: 'Reply finished',
      inFront: false,
      devices: [],
    })
    await expect.poll(() => requests.length).toBe(1)
    expect(requests[0]).toEqual({
      url: 'https://push.example.test/v1/push',
      auth: 'Bearer access-token',
    })
    await expect.poll(() => env.devices.push(env.paired.id)?.target).toBeNull()
    env.notifications.stop()
  })

  it('never leaks Kettu accessToken to a dedicated FCM gateway even when signed in', async () => {
    const requests: { url: string; auth: string | null }[] = []
    const env = await setup(
      async (input, init) => {
        const headers = new Headers(init?.headers)
        requests.push({ url: String(input), auth: headers.get('authorization') })
        return Response.json({ ok: true }, { status: 200 })
      },
      {
        fcmUrl: 'https://fcm-gateway.example.test:8787',
        token: () => 'super-secret-kettu-account-token',
      },
    )

    await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false },
    })

    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-fcm-no-bearer',
      title: 'Done',
      body: 'No bearer leak',
      inFront: false,
      devices: [],
    })
    await expect.poll(() => requests.length).toBe(1)
    expect(requests[0]).toEqual({
      url: 'https://fcm-gateway.example.test:8787/v1/push',
      auth: null,
    })
    env.notifications.stop()
  })

  it('blocks pushes to devices belonging to another Kettu account and cancels queued pushes on account switch', async () => {
    const requests: string[] = []
    let currentAccount: string | null = 'acc_alpha'
    const env = await setup(
      async (input) => {
        requests.push(String(input))
        return Response.json({ ok: true }, { status: 200 })
      },
      {
        fcmUrl: 'https://fcm-gateway.example.test:8787',
        account: () => currentAccount,
        deviceAccount: 'acc_alpha',
        mergeMs: 30,
      },
    )

    await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false },
    })

    // Queue a push while on acc_alpha, then immediately switch to acc_beta before merge window fires.
    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-before-switch',
      title: 'Before switch',
      body: 'Should be cancelled on switch',
      inFront: false,
      devices: [],
    })
    currentAccount = 'acc_beta'
    env.notifications.accountChanged()

    // Also emit a new event under acc_beta: acc_alpha device must never receive it.
    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-after-switch',
      title: 'Beta secret',
      body: 'Must never reach acc_alpha phone',
      inFront: false,
      devices: [],
    })

    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(requests).toHaveLength(0)

    // Switching back to acc_alpha restores delivery without re-pairing.
    currentAccount = 'acc_alpha'
    env.notifications.accountChanged()
    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-back-alpha',
      title: 'Back to alpha',
      body: 'Allowed again',
      inFront: false,
      devices: [],
    })
    await expect.poll(() => requests.length).toBe(1)
    env.notifications.stop()
  })

  it('rechecks muted sessions and preference toggles before delivering queued pushes', async () => {
    const requests: string[] = []
    const env = await setup(
      async (input) => {
        requests.push(String(input))
        return Response.json({ ok: true }, { status: 200 })
      },
      {
        fcmUrl: 'https://fcm-gateway.example.test:8787',
        mergeMs: 35,
      },
    )

    await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false, turnEnded: true, muted: [] },
    })

    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-muted-midflight',
      title: 'Muted session',
      body: 'Should be dropped',
      inFront: false,
      devices: [],
    })

    // Mute the session before the merge window fires.
    await env.notifications.update(env.paired.id, {
      choices: { muted: ['sess-muted-midflight'] },
    })

    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(requests).toHaveLength(0)
    env.notifications.stop()
  })

  it('aborts in-flight pushes when a device is forgotten', async () => {
    let aborted = false
    let started: () => void = () => {}
    const waitStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const env = await setup(
      async (_input, init) => {
        started()
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      },
      {
        fcmUrl: 'https://fcm-gateway.example.test:8787',
      },
    )

    await env.notifications.update(env.paired.id, {
      target: { fcm: { token: FCM_TOKEN } },
      choices: { onlyAway: false },
    })
    env.notifications.attention({
      kind: 'turn-ended',
      sessionId: 'sess-forget',
      title: 'Abort me',
      body: 'In flight',
      inFront: false,
      devices: [],
    })
    await waitStarted
    env.notifications.forget(env.paired.id)
    await expect.poll(() => aborted).toBe(true)
    env.notifications.stop()
  })
})
