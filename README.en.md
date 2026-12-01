<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-horizontal-dark.svg">
    <img src="./assets/lockup-horizontal.svg" alt="Kettu" width="280">
  </picture>
  <br>
  Headless Daemon · Fluid Community Fork
</h1>

<p>
  <a href="https://github.com/gaoao-3/Kettu/releases/latest"><img src="https://img.shields.io/github/v/release/gaoao-3/Kettu?include_prereleases&label=release&style=flat-square&labelColor=3f3f46&color=fa5615" alt="Latest release"></a>
  <a href="https://github.com/gaoao-3/Kettu/releases"><img src="https://img.shields.io/github/downloads/gaoao-3/Kettu/total?label=downloads&style=flat-square&labelColor=3f3f46&color=15803d" alt="Downloads"></a>
  <a href="https://github.com/KettuAI/Kettu"><img src="https://img.shields.io/badge/upstream-KettuAI%2FKettu-6366f1?style=flat-square&labelColor=3f3f46" alt="Upstream KettuAI/Kettu"></a>
  <a href="#install"><img src="https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-2563eb?style=flat-square&labelColor=3f3f46" alt="Supported platforms"></a>
  <a href="#agents"><img src="https://img.shields.io/badge/agents-48-0f766e?style=flat-square&labelColor=3f3f46" alt="48 coding agents"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-71717a?style=flat-square&labelColor=3f3f46" alt="AGPL-3.0 License"></a>
</p>

<h3>Beauty is productivity — an upstream-synced, customizable Kettu headless daemon fork.</h3>

<p>
  A continuously synced community fork of <a href="https://github.com/KettuAI/Kettu"><b>KettuAI/Kettu</b></a> — keeping every official desktop and daemon capability with automated daily upstream tracking, plus <b>full headless daemon bundle releases (<code>kettu-daemon-bundle.tar.gz</code>)</b>, <b>end-to-end encrypted Android FCM push</b>, and one-tap remote updates integrated with <a href="https://github.com/gaoao-3/android"><b>gaoao-3/android</b></a>.
</p>

<p>
  <a href="#install"><b>Install</b></a> ·
  <a href="https://github.com/gaoao-3/android">Android Fork</a> ·
  <a href="https://github.com/KettuAI/Kettu">Upstream Desktop</a> ·
  <a href="https://app.kettu.sh">Web App</a> ·
  <a href="https://www.kettu.sh">Website</a> ·
  <a href="https://www.kettu.sh/docs/">Docs</a> ·
  <a href="https://github.com/KettuAI/relay">Self-Hosted Relay</a> ·
  <a href="./ROADMAP.md">Roadmap</a> ·
  <a href="https://kettu.sh/discord">Discord</a> ·
  <a href="https://t.me/KettuAI">Telegram</a> ·
  <a href="./README.md">简体中文</a>
</p>

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-dark.webp">
    <img src="./assets/hero-light.webp" width="100%" alt="Kettu running Claude Code and Codex side by side: a syntax-highlighted file diff waiting for one-key approval on the left, and a structured multi-step question card on the right">
  </picture>
</p>

<a id="install"></a>

## Download & Install

### One-Liner Full Headless Daemon Bundle (Recommended)

On any Linux or macOS machine that already has the base official Kettu daemon installed, run the command below to atomically upgrade to this fork's **full headless daemon bundle** (all 10 daemon entrypoints + `chunks/` + `quickjs.wasm`, SHA-256 verified, first-time backup of original daemon, preserving local Node and native `node-pty`):

```sh
curl -fsSL https://github.com/gaoao-3/Kettu/releases/latest/download/install-fork-daemon.sh | bash
```

> Pair with the companion [Android Fluid Fork (`gaoao-3/android`)](https://github.com/gaoao-3/android/releases/latest) to check for `gaoao-3/Kettu` updates and run remote daemon upgrades directly from your phone. To restore the backed-up official daemon at any time, run `install-fork-daemon.sh --restore`.

<details>
<summary><b>Lightweight <code>remote-host.cjs</code> hot-patch only (zero session interruption / Windows)</b></summary>

<br>

If you only want the legacy zero-interruption `remote-host.cjs` FCM patch (`fcm-daemon-latest` channel):

```sh
# Linux / macOS — patch and install background auto-watcher
curl -fsSL https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.sh | bash -s -- --install-watcher
```

```powershell
# Windows (PowerShell)
irm https://github.com/gaoao-3/Kettu/releases/download/fcm-daemon-latest/install-fcm-daemon.ps1 | iex
```

See [`tools/fcm-daemon/README.md`](./tools/fcm-daemon/README.md) for all installer options and restore commands.

</details>

### What This Fork Adds (Continuously Synced with `KettuAI/Kettu`)

- **Full Headless Daemon Bundle CI & Releases**: Builds the complete daemon via `vite.daemon.config.mts` into `kettu-daemon-bundle.tar.gz`, publishing versioned Latest Releases (`v0.1.42-fluidN`), `latest.json`, `manifest.json`, and `SHA256SUMS.txt` on every push to `main` so custom daemon features across any worker/module ship cleanly.
- **Zero-Knowledge E2EE Android FCM Push**: Native end-to-end encrypted offline push and cross-device `withdraw` support, designed to pair with [`gaoao-3/android`](https://github.com/gaoao-3/android).
- **Automated Daily Upstream Sync**: GitHub Actions mirrors `KettuAI/Kettu:main` into `upstream-main` daily and opens a sync PR (or conflict Issue) automatically.
- **Conflict-Free Versioning**: Fork versions live in [`tools/fcm-daemon/fork-version.txt`](./tools/fcm-daemon/fork-version.txt) and are injected into the daemon build without mutating `package.json`.

### Official Clients & Initial Base Install

If you have not installed Kettu yet, install the official desktop app or base daemon first, then apply this fork bundle. Kettu is free and open source, and everything on your own computers and local network works **without an account**.

| Platform          | Target & Requirements                                                                | Download                                                                                                                                                                                                                                        |
| :---------------- | :----------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Headless Daemon (Fork)** | Linux / macOS · Full daemon bundle (requires base Kettu runtime)             | [**Latest Releases**](https://github.com/gaoao-3/Kettu/releases/latest) · [`install-fork-daemon.sh`](https://github.com/gaoao-3/Kettu/releases/latest/download/install-fork-daemon.sh)                                                          |
| **Android (Fork)** | Native Kotlin app · 120Hz motion scheduler, Live Updates, E2EE FCM, fork updater    | [**Download `Kettu.apk`**](https://github.com/gaoao-3/android/releases/latest/download/Kettu.apk) · [GitHub Releases](https://github.com/gaoao-3/android/releases/latest)                                                                       |
| **macOS (Upstream)** | Apple silicon & Intel · Signed and notarized `.dmg`                               | [**Download for macOS**](https://www.kettu.sh/download/) · [Upstream Releases](https://github.com/KettuAI/Kettu/releases/latest)                                                                                                                |
| **Windows (Upstream)** | x64 & Arm64 · `setup.exe` _(unsigned preview: click **More info → Run anyway**)_ | [**Download for Windows**](https://www.kettu.sh/download/) · [Upstream Releases](https://github.com/KettuAI/Kettu/releases/latest)                                                                                                             |
| **Linux (Upstream)** | x64 & Arm64 · `.AppImage` _(requires `libfuse2`, or `libfuse2t64` on Ubuntu 24.04+)_ | [**x64 `.AppImage`**](https://download.kettu.sh/latest/download/Kettu-x86_64.AppImage) · [**Arm64 `.AppImage`**](https://download.kettu.sh/latest/download/Kettu-arm64.AppImage) · [Upstream Releases](https://github.com/KettuAI/Kettu/releases/latest) |
| **iPhone & iPad** | Native SwiftUI app · Requires iOS 18+ and Kettu on a computer                        | [**Join Public Beta on TestFlight**](https://testflight.apple.com/join/zsbFyAPQ) · [Source](https://github.com/KettuAI/ios)                                                                                                                     |
| **HarmonyOS**     | Community-driven native ArkTS & ArkUI app · HarmonyOS NEXT (API 12+)                 | [**Source & Contribute (`KettuAI/harmonyos`)**](https://github.com/KettuAI/harmonyos)                                                                                                                                                           |
| **Web**           | Any modern browser · Reach your computers from any network                           | [**Open `app.kettu.sh`**](https://app.kettu.sh)                                                                                                                                                                                                 |

<details>
<summary><b>Fresh base daemon install, Docker & self-hosted relay</b></summary>

<br>

**Daemon on a Linux or macOS dev machine** ([documentation](https://www.kettu.sh/docs/devices/daemon/)):

```sh
curl -fsSL https://kettu.sh/install | sh
# Then switch to this fork's full daemon bundle:
curl -fsSL https://github.com/gaoao-3/Kettu/releases/latest/download/install-fork-daemon.sh | bash
```

_(You can also add any SSH machine directly from the desktop app under **Settings › Hosts** — Kettu sets itself up there automatically.)_

**Docker** (`amd64` and `arm64`, keeping host identity in the `kettu` volume and projects in `/workspace`):

```sh
docker run -d --name kettu -p 4567:4567 -v kettu:/home/node -v ~/code:/workspace ghcr.io/kettuai/kettu
docker exec kettu kettu direct add <your-server-address>:4567
docker exec -it kettu kettu pair
```

**Self-hosted relay** ([`KettuAI/relay`](https://github.com/KettuAI/relay) — run your own end-to-end encrypted relay and web client with no Kettu account):

```sh
curl -fsSL https://kettu.sh/relay/install | sudo sh -s -- --domain relay.example.com
```

</details>

## Highlights

### Run Every Agent Side by Side, Under Your Control

- **Bring your own agents**: Drives 48 coding agents — Claude Code, Codex, OpenCode, Pi, Cline, DeepSeek, Google Antigravity, and more — using the CLIs, subscriptions, and credentials already on your machine.
- **Parallel panes & Git worktrees**: Split a window into up to nine panes and isolate parallel sessions in dedicated Git worktrees that Kettu creates and cleans up. Sidebar indicators show at a glance which session is working, waiting for you, or finished.
- **Seamless hand-offs & steering**: Hand a conversation to another agent between turns with full context carried over, fork from any reply even mid-run, queue follow-ups, or steer a running turn.
- **Transparent approvals**: Inspect syntax-highlighted file diffs and flagged risky commands before anything runs. Answer multi-step agent questions in structured option cards and track live step plans in the top bar.

### A Complete Workbench Right Beside the Session

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/workbench-dark.webp">
    <img src="./assets/workbench-light.webp" width="100%" alt="A Kettu session alongside the unified single-row side panel showing an artifact tab, project files, git diffs, and status">
  </picture>
</p>

- **Unified side panel**: Files, diffs, Git status, per-session terminals, the session board, side chat, and artifacts live in one clean row of tabs right next to the thread.
- **Interactive artifacts & publishing**: Preview pages, documents, slide decks, and canvases as agents build them. Annotate elements for the agent, edit directly, export to Word or PowerPoint, or publish to `kettu.page` (private, access-code protected, or public).
- **Code, PDF & Office previews**: Browse and edit project files in tabs with built-in previews for PDFs, Word documents, and Excel spreadsheets, plus live GitHub PR and issue status badges inside replies.
- **Browser, mobile simulators & computer use**: Let agents drive a built-in browser or interact with iOS simulators, Android emulators, physical phones, and desktop apps — and take over control yourself at any moment.

### Multi-Agent Workflows, Universal Plugins & Usage Insights

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/workflows-dark.webp">
    <img src="./assets/workflows-light.webp" width="100%" alt="A visual multi-agent workflow flowchart orchestrating Research, Design, Plan, Build, Code review on Codex, and Ship">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/marketplace-dark.webp">
    <img src="./assets/marketplace-light.webp" width="100%" alt="The Kettu Marketplace showing official sandboxed plugins for Linear, Feishu/Lark, ntfy, and Sentry alongside skills, MCP servers, and workflows">
  </picture>
</p>

- **Visual multi-agent workflows**: Run complex tasks through multi-stage flowcharts — such as research, design, implementation on Claude Code, and cross-review on Codex — pausing automatically at human review gates, with a unified **Overview** for every active task.
- **Install once, use across every agent**: The built-in **Marketplace** brings together sandboxed Kettu plugins (Linear, Feishu / Lark, Sentry, ntfy, and more), skills, workflows, and one-click OAuth MCP servers — shared across all your agents from one place.
- **Routines & plan-limit rings**: Schedule recurring agent runs as **Routines**, and monitor token usage, daily costs, and real-time subscription rate-limit windows across every account on the **Usage** grid.

### Everywhere You Go — End-to-End Encrypted

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/mobile-dark.webp">
    <img src="./assets/mobile-light.webp" width="100%" alt="Kettu running natively on iOS and Android: multi-computer session inbox, inline code diff approval, and structured agent questions on mobile">
  </picture>
</p>

- **Native iOS & Android apps**: Keep every computer's sessions in your pocket with needs-you requests surfaced first. Approve edits, answer questions, inspect artifacts, or start new tasks from anywhere — including lock-screen notifications.
- **Any browser, local network, or SSH**: Connect from [`app.kettu.sh`](https://app.kettu.sh) with zero port forwarding or VPN, pair directly over Wi-Fi / Tailscale / SSH with a QR code and no account, or link another desktop Kettu instance.
- **Self-hostable relay**: Need strict compliance or full infrastructure ownership? Deploy [`kettu-relay`](https://github.com/KettuAI/relay) — a single Go binary or Docker container that also serves the web client — on your own server in one command.
- **Local-first privacy**: Your code, sessions, and agent credentials stay on your own machines. Kettu collects no telemetry on your conversations or usage, and every remote connection is end-to-end encrypted so relays only forward ciphertext they cannot read.

<a id="agents"></a>

## Supported Agents

Kettu integrates deeply with Claude Code, Codex, OpenCode, Pi, Cline, and DeepSeek Harness through their native SDKs and servers, and supports 42 additional harnesses over the Agent Client Protocol (ACP).

<details>
<summary><b>View all 48 supported agents</b></summary>

<br>

|                                                                     |                                                                             |                                                       |                                                                                     |
| :------------------------------------------------------------------ | :-------------------------------------------------------------------------- | :---------------------------------------------------- | :---------------------------------------------------------------------------------- |
| [Claude Code](https://github.com/anthropics/claude-code)            | [Codex](https://github.com/openai/codex)                                    | [OpenCode](https://opencode.ai)                       | [Pi](https://pi.dev)                                                                |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | [fast-agent](https://fast-agent.ai)                                         | [Minion Code](https://github.com/femto/minion-code)   | [Auggie CLI](https://github.com/augmentcode/auggie)                                 |
| [Codebuddy Code](https://www.codebuddy.cn/cli/)                     | [DeepAgents](https://docs.langchain.com/oss/javascript/deepagents/overview) | [DimCode](https://dimagent.cn/)                       | [Dirac](https://dirac.run)                                                          |
| [GLM Agent](https://github.com/stefandevo/glm-acp-agent)            | [Nova](https://www.compassap.ai/portfolio/nova.html)                        | [Qoder CLI](https://qoder.com)                        | [siGit Code](https://github.com/getsigit/sigit)                                     |
| [Agoragentic](https://agoragentic.com)                              | [Autohand Code](https://www.autohand.ai/cli/)                               | [Cursor](https://cursor.com/docs/cli/acp)             | [Kimi Code CLI](https://moonshotai.github.io/kimi-cli/)                             |
| [Amp](https://ampcode.com)                                          | [goose](https://block.github.io/goose/)                                     | [Kilo Code](https://kilo.ai)                          | [Gemini CLI](https://github.com/google-gemini/gemini-cli)                           |
| [GitHub Copilot](https://github.com/github/copilot-cli)             | [Qwen Code](https://github.com/QwenLM/qwen-code)                            | [Grok](https://x.ai/cli)                              | [Cline](https://cline.bot/cli)                                                      |
| [Factory Droid](https://factory.ai/product/cli)                     | [OMP (Oh My Pi)](https://omp.sh)                                            | [Hermes Agent](https://hermes-agent.nousresearch.com) | [Muse Code](https://dev.meta.ai)                                                    |
| [CodeWhale](https://codewhale.net)                                  | [Bob](https://bob.ibm.com)                                                  | [MiniMax Code](https://agent.minimax.io)              | [Harn](https://harnlang.com)                                                        |
| [Kimchi](https://kimchi.dev)                                        | [Google Antigravity](https://antigravity.google)                            | [Devin](https://docs.devin.ai/cli)                    | [Cortex Code](https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code-cli) |
| [Corust Agent](https://corust.ai)                                   | [crow-cli](https://github.com/crow-cli/crow-cli)                            | [Junie](https://junie.jetbrains.com)                  | [Mistral Vibe](https://github.com/mistralai/mistral-vibe)                           |
| [Poolside](https://poolside.ai)                                     | [Stakpak](https://stakpak.dev)                                              | [VT Code](https://github.com/vinhnx/VTCode)           | [Qoder CN](https://qoder.cn)                                                        |

</details>

## Open-Source Ecosystem

| Repository                                                    | Description                                                                                        |
| :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------- |
| [**gaoao-3/Kettu**](https://github.com/gaoao-3/Kettu)         | This fork — upstream-synced headless daemon (full bundle + E2EE Android FCM push)                  |
| [**gaoao-3/android**](https://github.com/gaoao-3/android)     | Companion Android Fluid Fork (120Hz motion scheduler, Live Updates, E2EE FCM, fork updater)        |
| [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu)         | Upstream desktop workbench (macOS, Windows, Linux), headless daemon, and web client                |
| [**KettuAI/ios**](https://github.com/KettuAI/ios)             | Native SwiftUI app for iPhone and iPad (iOS 18+)                                                   |
| [**KettuAI/android**](https://github.com/KettuAI/android)     | Upstream native Kotlin & Jetpack Compose app for Android (Android 8.0+)                            |
| [**KettuAI/harmonyos**](https://github.com/KettuAI/harmonyos) | Community-driven native ArkTS & ArkUI app for HarmonyOS NEXT (API 12+)                             |
| [**KettuAI/relay**](https://github.com/KettuAI/relay)         | Lightweight Go self-hosted relay server (`kettu-relay`) for end-to-end encrypted remote access     |
| [**KettuAI/plugins**](https://github.com/KettuAI/plugins)     | Official sandboxed plugins published to the Kettu Marketplace (`@kettu-labs`)                      |
| [**KettuAI/workflows**](https://github.com/KettuAI/workflows) | Official multi-agent workflow definitions for the Kettu Marketplace                                |
| [**KettuAI/themes**](https://github.com/KettuAI/themes)       | Community and official color themes catalog                                                        |

## Upstream Attribution & Feedback

- **Upstream project**: Built on [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu) with full attribution to the original authors and contributors.
- **Issues & feedback**: Report fork-specific daemon bundle or FCM push issues in [gaoao-3/Kettu Issues](https://github.com/gaoao-3/Kettu/issues/new); report general upstream issues in [KettuAI/Kettu Issues](https://github.com/KettuAI/Kettu/issues/new/choose).
- **Development & security**: See [CONTRIBUTING.md](./CONTRIBUTING.md) to build from source, and [SECURITY.md](./SECURITY.md) to report vulnerabilities privately.

## License

[AGPL-3.0](./LICENSE) (with the affectUI exception in [LICENSE-EXCEPTION](./LICENSE-EXCEPTION)). The plugin API types and examples in [`packages/plugin-api`](./packages/plugin-api) are licensed under [MIT](./packages/plugin-api/LICENSE).
