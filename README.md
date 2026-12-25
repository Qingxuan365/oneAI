**English** | [简体中文](README.zh-CN.md)

# OneAI

**A desktop workbench for coding, video production and writing with AI CLIs.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%2F11-0078d4)
![Electron 31](https://img.shields.io/badge/Electron-31-47848f)

OneAI runs Codex, Claude Code, Kimi Code, OpenCode and other AI coding CLIs side by side, each in its own real terminal, inside one window. Sessions stay alive while you switch between tasks and folders, and quota, usage and accounts are visible at a glance.

## Why OneAI

Working with several AI coding CLIs usually means a pile of terminal windows. It is hard to tell which one is still working, which account each one is logged in with, and how much quota is left. OneAI puts them in one sidebar, grouped by project folder, and keeps every terminal running in the background while you work in another.

## Highlights

- **Learning statistics**: manually log learning dates, content and minutes in Dashboard, set a daily goal, and view 7-day or 30-day trends. Records stay on this device.
- **Three project workflows.** Run development and QA scripts, start a Remotion animation or an OpenChatCut footage edit, and mark up Markdown drafts. Video projects offer aspect-ratio and frame-rate presets (16:9, 9:16, 3:4 at 30 or 60 fps), starter files are written in the current interface language, and the script or brief opens automatically after creation. OneAI recognizes video and writing projects from their directory structure, and the home screen adds shortcuts to the current workflow. Review video frames or text, then send approved notes to a running AI task; Codex and Claude Code auto-submit, while other CLIs insert the note into the composer for you to send.
- **Artifact and draft comparison.** Preview earlier versions of the same artifact, compare stills or two video cuts side by side with synchronized playback and frame alignment, mark up the current cut at a timestamp or frame, or inspect detailed Markdown changes against a snapshot or Git.
- **Editing and export.** Edit subtitles and fix Chinese typography, browse and insert image assets in batches, and edit Markdown beside its preview. Copy rich text or export standalone HTML in three typographic themes (default, technical column, serif), with project-local images safely inlined and a counter for unverified `[source?]` markers.

- **Folder tree with many tasks**: tasks are grouped under project folders, each with a status light, a Git branch badge and the latest message of its session. On Windows, detected shell commands keep Claude Code, Codex, Antigravity and Kimi Code tasks marked as running even when the terminal is quiet. The sidebar Running entry shows every live terminal as cards, two per row, with a live screen snapshot; click a card to jump into it.
- **Parallel agents in worktrees**: start a task in its own Git worktree and branch so several agents can edit one repository at once, then merge it back or discard it from the task menu. Task rows show the diff against the original branch, clickable local server ports, run time and estimated cost, and a "Needs me" list gathers tasks with new results or waiting for input.
- **Split view and collaboration**: display two or four terminals, define agent steps with dependencies and manually approve results. Open the Git manager to inspect task worktrees, review a file, hand it off or add a diff to a workflow.
- **Persistent terminals**: built on xterm.js and Windows ConPTY (`node-pty`). Switching tasks or folders keeps terminals running. An optional close-to-tray setting keeps them running with the window hidden.
- **Two-line status bar**: the top row shows task status, the active model, remaining 5-hour and weekly quota, and the clock. The bottom row shows session tokens, cache hit rate, cost, context usage, CPU, GPU, memory, and network speed.
- **Multiple accounts**: run several Codex, Claude Code, Kimi Code and Grok Build accounts in parallel. "Add account" creates the directory and opens browser sign-in for you. An account is only a config directory plus environment variables, and OneAI never reads or copies your credentials.
- **Analytics Dashboard**: sidebar Dashboard (`Ctrl + Shift + D`) with multi-range KPI cards, a rolling 12-month activity heatmap, token / cost / session trends, Top 5 drill-downs, token composition, multi-group live account quotas and a sortable model table (plus the legacy weekly usage panel via `Ctrl + Shift + U`), all read from local session records.
- **Session history**: browse and resume past Claude Code, Codex, Kimi Code, Antigravity and OpenCode sessions.
- **Project tree & file preview**: open the right-side project directory tree drawer (`Ctrl + Shift + E`) to browse, filter and insert relative paths into the terminal, or Ctrl + click a path for a preview with syntax highlighting and a code minimap. Beyond code and images, the preview plays video and audio, renders Markdown, HTML pages and CSV tables, opens PDF, Excel, PowerPoint and Word (.docx) files, and lists archive contents without extracting; files beyond the preview limits get a hint and an “Open with default app” button. Maximize the drawer to browse files beside their contents; UTF-8 text files up to 1 MB, including HTML, code and Markdown, support source editing and saving with external-change conflict checks. Markdown and TXT previews also offer Chinese typography checks and one-click fixes. Text selected in a preview can be sent to the current task with its path and line numbers, and videos pick up a same-name subtitle file, showing it over the picture with a clickable cue list and a button to send the current timestamp to the task.
- **Area and scrolling screenshots**: **Screenshot** in the sidebar footer selects an area of the OneAI window to copy, save as PNG, or send straight to the current task or any other running task; for a scrolling screenshot, scroll with the mouse wheel and the frames are stitched into one tall image.
- **Any CLI**: installed CLIs are detected from your `PATH`, and any other command can be added as a custom CLI.
- **Appearance & ambiance**: macOS Liquid Glass visual design with three glass materials, 16 themes (light, dark, eye-care and editor palettes), 6 built-in macOS-style wallpapers or custom local backgrounds, and toggleable workspace rain & snow ambient effects.
- **English, Simplified Chinese and Traditional Chinese**, plus a short first-run guide with one-click installation for common CLIs.

See [docs/features.md](docs/features.md) for the detailed behavior of every feature.

## Supported CLIs

OneAI supports nine CLIs. At startup it looks up their commands on your `PATH` and offers the ones it finds. The list lives in [`src/main/known-clis.json`](src/main/known-clis.json), and Settings → CLI updates lists the ones installed on this computer.

Antigravity, Claude Code, Codex, Grok Build, Kimi Code, MiniMax Code, OpenCode, Qoder and ZCode.

A CLI that is not listed can be added under Settings → CLI updates with a name and a start command. All CLIs run in a normal terminal. Extra features depend on each CLI's local session format:

| | Quota | Task summary | Session history | Usage statistics | Multiple accounts |
| --- | :---: | :---: | :---: | :---: | :---: |
| Codex | yes | yes | yes | yes | yes |
| Claude Code | yes | yes | yes | yes | yes |
| Kimi Code | yes | yes | yes | not yet | yes |
| Antigravity | yes | | yes | yes | switch only |
| Grok Build | | | | | yes |
| MiniMax Code | | | | | |
| OpenCode | | | yes | | |
| Qoder | | | | | |
| ZCode | | | | | |
| Custom CLIs | | | | | |

A custom CLI that wraps Claude Code, Codex or Kimi Code can set a "Session format" to show task summaries and the default account's quota in the status bar.

## Install

OneAI currently runs on **Windows 10 / 11 (x64)**, because it relies on the Windows ConPTY API. The AI CLIs themselves are not bundled: install the ones you want separately and make sure their commands are on your `PATH`.

- **Installer**: download `OneAI-Setup-<version>.exe` from the [latest release](https://github.com/Qingxuan365/oneAI/releases/latest) and run it.
- **From source**: see below.

On first launch OneAI asks for the interface language, then shows a short guide. After that, add a project folder, click the "+" next to it and pick a CLI.

## Build from source

Requires Node.js 18 or newer.

```bash
npm install
npm run dev              # start the workbench in development mode
npm run build            # type-check and build
npm run build:win        # installer: release/OneAI-Setup-<version>.exe
npm run build:portable   # portable build (optional): release/OneAI-Portable-<version>.exe
```

If an old artifact is locked and cannot be overwritten, write the new one to a separate directory:

```bash
npm run build:win -- --config.directories.output=release/ui-polish
```

### Checks

```bash
npm run check:ui     # UI regression check in a hidden Electron window (themes, layout, keyboard, terminal, settings, onboarding)
npm run check:main   # main-process and shared logic unit tests (PTY, TOML, music, summaries, file preview)
npm run check:i18n   # every UI string has an English translation
node scripts/check-ambient.mjs  # shared rain/snow clock: focus, visibility, reduced motion
```

Check artifacts are written to `.tmp/ui-polish/`.

## Tech stack

Electron 31, React 18, TypeScript, Tailwind CSS, Lucide React, `@xterm/xterm`, `node-pty`, Vite 5 and `vite-plugin-electron`.

## Privacy

OneAI runs locally and has no telemetry. History, summaries, and usage are generated from local CLI session files. OneAI checks GitHub Releases for updates at startup by default. You can turn off this check in Settings → About. Kimi Code quota lookups use your Kimi Code login to query `api.kimi.com`. If you add online music, OneAI connects to the configured streams or playlists to play them. The CLIs you start in the terminals connect to their own services.

## Contributing

Issues and pull requests are welcome. Project conventions, directory layout and checks are described in [AGENTS.md](AGENTS.md) (written in Chinese). In short: commit messages are written in English, every user-facing string goes through `t()` with an entry in `src/shared/en.ts`, and `npm run check:ui`, `npm run check:main` and `npm run check:i18n` should pass.

## Contributors

- [Claude](https://claude.com/claude-code) (Anthropic) -- AI pair programmer; much of the code, tests and documentation was written with Claude Code.
- [Codex](https://openai.com/codex) (OpenAI) -- AI pair programmer; also used to write and review code and documentation.
- [Gemini](https://gemini.google.com) (Google) -- AI pair programmer; also used via Antigravity to build, optimize and verify features and documentation.

## License

[MIT](LICENSE)
