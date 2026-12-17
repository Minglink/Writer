<div align="center">

# Writer

**Source version 0.2.7 · Windows and Android**

**A Local-First AI Writing Agent Workbench for Web-Novel & Long-Form Fiction Authors (Windows Desktop + Android Mobile)**

*Stay in full command of million-word serials — every foreshadowing thread, character arc, and cliffhanger. Finish a scene at your desk, pick up seamlessly on your phone.*

[![Release](https://img.shields.io/github/v/release/Minglink/Writer?style=flat-square&label=Release&color=8B5E34)](https://github.com/Minglink/Writer/releases/latest)
[![Windows Download](https://img.shields.io/badge/Windows_x64-Installer_v0.2.7-2C2824?style=flat-square&logo=windows)](https://github.com/Minglink/Writer/releases/tag/v0.2.7)
[![Android Download](https://img.shields.io/badge/Android-APK_v0.2.7-3D6F56?style=flat-square&logo=android)](https://github.com/Minglink/Writer/releases/tag/v0.2.7)
[![Mobile Repo](https://img.shields.io/badge/Mobile_Source-Writer--Mobile-6E5A44?style=flat-square&logo=github)](https://github.com/Minglink/Writer-Mobile)
[![Agent Kernel](https://img.shields.io/badge/Kernel-DeepSeek_Harness-2F6668?style=flat-square)](./packages/agent-runtime/src/dsh)
[![Architecture](https://img.shields.io/badge/Electron-5--Process_Isolated-40845A?style=flat-square&logo=electron)](./apps/desktop)
[![License](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-A94F47?style=flat-square)](./LICENSE)
[![QQ Group](https://img.shields.io/badge/QQ_Group-1138597895-2F6668?style=flat-square)](#community--support)

[简体中文](./README.md) · **English** · [Illustrated Guide (ZH)](./docs/USER_GUIDE.md) · [Architecture Handoff (ZH)](./docs/ARCHITECTURE_AND_AI_HANDOFF.md) · [Android Repo](https://github.com/Minglink/Writer-Mobile) · [Download v0.2.7](https://github.com/Minglink/Writer/releases/tag/v0.2.7) · [AI Tech Forum](https://openorigin.link/) · [QQ Group: 1138597895](#community--support)

</div>

---

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-workbench-light.png" alt="Writer v0.2.1 Warm Book-Page 3-Pane Long-Form Workbench" width="100%" />
</p>

## Why Writer?

Writing a million-word serialized web novel is fundamentally different from drafting a short article:

- **Continuity breaks at scale**: By chapter 200, subtle items, injuries, power-system rules, and uncollected foreshadowing threads buried in early chapters become nearly impossible to track manually.
- **Generic chat UIs leak spoilers & lose context**: Re-pasting worldbuilding wastes time, and revising Chapter 18 when you've already written Chapter 80 often causes generic LLMs to leak future twists ("omniscient spoiler pollution").
- **Silent overwrites ruin authorial voice**: Most AI writing tools overwrite prose with stiff clichés and offer no line-by-line diff review.
- **Cross-device friction**: When inspiration strikes away from your PC, generic mobile note apps break desktop project schemas and continuity metadata.
- **Eye fatigue during marathon sessions**: Stark white or harsh high-contrast dark screens punish authors writing 5,000–10,000 words a night.

**Writer** solves these exact problems — combining local-first UTF-8 Markdown storage, an 800-chapter zero-lag memory & Lorebook engine, a 76+ free open-source **Expert Skill Marketplace**, four dedicated **Creative Studios**, a 6-role **Writers' Room**, direct multi-platform AI subscription login, and byte-level **WebDAV sync between Windows Desktop and Android Mobile**.

---

## Search, find-and-replace & draft safety in v0.2.6

- **Windows instant full-book search & jump-back**: Paginates results beyond 50 matches, indexes unsaved in-memory edits without forcing auto-save, and fixes IME composition, CRLF line-ending offsets, and cross-chapter return navigation.
- **Android find-and-replace, pre-restore backup & large-book virtualization**: Adds single/batch replace with undo, automatic backup before snapshot restore, a quick Chinese fiction punctuation bar, virtualized 800+ chapter directory & search lists, prev/next chapter stepping, and abortable AI generation.

## Update reminders in v0.2.5

Writer checks for stable releases at startup and every six hours while active. Review the release notes before downloading, ask for a reminder in 24 hours, or skip an optional version. A failed background check stays quiet.

- On Windows, select the profile icon → Updates. Confirm the restart after the download finishes.
- On Android, open Settings → About → Check for updates. Writer verifies the APK size and SHA-256 before opening the system installer. Install the APK manually once if you are upgrading from v0.2.4 or earlier.

## Account management in v0.2.4

- Open Settings → Subscription models → All accounts to search by provider, email, plan, group or note. Review availability and quotas, switch the primary account, or disable an account.
- On Android, open Settings → Model accounts to add separate API accounts for the same provider. Choose a default for writing. Disabling it clears the default so that drafts stay on the device until you choose another account.
- The recycle bin keeps encrypted credentials on the device. Restore an account and enable it when ready, or permanently delete it. Android uses the same debug signing certificate as the previous APK.

## Writing and sync improvements in v0.2.3

- The mobile bookshelf previews your current draft. Tap Continue Writing to reopen the last chapter and tab you used in each book.
- Writer attempts to save pending edits when the app moves to the background. You can retry failed saves, and a failed load preserves the existing file.
- Mobile checks which files belong in a new WebDAV space and stops uploading if it detects damaged records. Desktop groups sync records by work to avoid repeated comparisons.

## What's New in v0.2.1

### 1. Studio Launchpad, Dual Eye-Care Themes & 800-Chapter Instant Workbench
Jump from a single-line spark to a structured novel with one-click genre skeletons, `23ms` cold open on 800+ chapter serials, single-file TXT novel auto-splitting, and a two-stage **Target Task Pipeline** (Chapter Card → Prose Drafting → 0-Token De-AI Audit → Continuity Ledger).

| Studio Launchpad & Genre Skeletons | Warm Charcoal Night Mode (`#1B1A18`) |
| :---: | :---: |
| ![Writer v0.2.1 Launchpad](./docs/images/showcase/v021-desktop-launchpad-light.png) | ![Writer v0.2.1 Dark Workbench](./docs/images/showcase/v021-desktop-workbench-dark.png) |

### 2. Android Mobile Companion (`Writer-0.2.1-android.apk`) & Lossless WebDAV Sync
Now available on Android ([source at `Minglink/Writer-Mobile`](https://github.com/Minglink/Writer-Mobile)) with 100% `@writer/contracts` & `SyncRemote` WebDAV protocol compatibility:

- **Write at your desk, continue on your phone**: Pair via `writer.sync.join` connection codes over Jianguoyun or standard HTTPS WebDAV. Syncs long-form novels, short stories, scripts, academic papers, Material Libraries, and custom Skill Libraries with automatic conflict-backup protection.
- **Full Mobile Feature Parity**: Includes all 5 creation spaces, 7-seat Writers' Room with **Blind Scene Actor Sandbox**, all 5 Creative Studios (Brainhole, Imitation + `4-gram` overlap check, Character Theater, Book Decomposition, Title/Blurb Identity), cross-stage search, 0-Token De-AI Manuscript Audit, and Android Keystore encrypted BYOK API support.

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-device-sync.png" alt="Desktop WebDAV Cross-Device Sync" width="100%" />
</p>

| Android 17 Native Bookshelf | Mobile Writers' Room & Diff Gate | Mobile Imitation & `4-gram` Check | Mobile WebDAV Sync |
| :---: | :---: | :---: | :---: |
| ![Android Bookshelf](./docs/images/showcase/mobile/v021-android-native-bookshelf.png) | ![Mobile Writers Room](./docs/images/showcase/mobile/v021-mobile-02-writers-room.png) | ![Mobile Imitation Check](./docs/images/showcase/mobile/v021-mobile-04-studio-imitation.png) | ![Mobile WebDAV Sync](./docs/images/showcase/mobile/v021-mobile-05-webdav-sync.png) |

### 3. Expert Marketplace (76+ Free Open-Source Skills + 9 Team Presets) & 9-Platform Subscription Pool
- **Built-In Expert Marketplace**: Access **76+ curated free open-source writing skills** and **9 genre-tuned specialist team presets** with zero license keys required.
- **9 Direct Subscription Platforms**: `Google Antigravity` (bundled OAuth client + multi-endpoint failover), `Google Gemini CLI`, `OpenAI Codex (ChatGPT)`, `GitHub Copilot`, `Claude (Pro / Max)`, `Kiro (AWS)`, `Cursor`, `Windsurf`, and `CodeBuddy` — with automatic system-proxy/PAC resolution, manual callback URL fallback, primary-first account failover, and OS `SafeStorage` encryption.

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-expert-market.png" alt="Expert Marketplace - 76 Free Open-Source Skills and 9 Team Presets" width="100%" />
</p>

### 4. Four Creative Studios & Five Creation Spaces
- **Imitation Studio 3.0** (200–400 word Golden Lead trials + 7-char overlap dedupe guard), **Brainhole Studio**, **Character Theater** (full-persona blind roleplay), and **Story Graph & 5-Layer Snowflake Tree**.
- **5 Dedicated Workspaces**: **Long-Form Novel**, **Short Fiction**, **Screenplay**, **Academic Writing** (`CiteKey` reference cards), and **Murder Mystery**.

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-studios-light.png" alt="Imitation Studio 3.0 with 7-Character Overlap Protection" width="100%" />
</p>

---

## System Architecture

<p align="center">
  <img src="./docs/images/system-architecture.svg" alt="Writer 5-Process System Architecture" width="100%" />
</p>

Writer enforces strict process isolation across five Electron processes (**Renderer**, **Main**, **Core Utility**, **Agent Utility**, and **Tool Utility**) connected via Zod-validated IPC envelopes (`@writer/contracts`), powered by the **DeepSeek Harness** LLM & tool execution seams (`packages/agent-runtime/src/dsh/`).

---

## Getting Started

Download the latest `v0.2.7` installers from [**GitHub Releases**](https://github.com/Minglink/Writer/releases/tag/v0.2.7):

- **Windows 10 / 11 (x64)**: [`Writer-0.2.7-win-x64.exe`](https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-win-x64.exe)
- **Android 7.0+ (`arm64-v8a` / `x86_64`)**: [`Writer-0.2.7-android.apk`](https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-android.apk) ([Mobile Source Repository](https://github.com/Minglink/Writer-Mobile))

Or run Desktop from source (`Node.js >= 24`, `pnpm >= 11`):

```bash
git clone https://github.com/Minglink/Writer.git
cd Writer
pnpm install
pnpm dev
```

---

## Community & Support

- **QQ Group**: `1138597895`
- **AI Tech Forum**: [https://openorigin.link/](https://openorigin.link/)
- **Issues & Feedback**: [GitHub Issues](https://github.com/Minglink/Writer/issues)

---

## License

Released under the **[PolyForm Noncommercial License 1.0.0](./LICENSE)**. Free for personal creation, research, academic exchange, and noncommercial use; commercial sale or paid SaaS hosting requires prior authorization.
