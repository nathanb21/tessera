# Tessera

A desktop app for cataloguing a coin collection and tracking eBay / Vinted
listings, with AI-powered identification, appraisal, and authenticity checks.

Built as a personal project. The README is here to remind future-me how the
moving parts fit together.

## What it does

**Collection tab.** Catalogue coins you own. Each has photos, year, country,
denomination, mint mark, composition, grade, purchase price/date/source, and
notes. Click a row to view; click *Appraise* to run an AI valuation and get a
saved value range + reasoning markdown.

**Research tab.** Track listings you're watching (eBay/Vinted/elsewhere). Each
listing has the same coin descriptor fields plus listing-side fields
(price/currency/seller/URL/status), an AI value estimate range, and an
authenticity-concern flag for suspected replicas. Mark-as-purchased copies the
listing into the Collection with all its photos.

**Three add paths on each tab:**

- *Add manually* — typed form, no AI.
- *Add from photos* (AI) — drop or paste photos + optional context. Two-stage
  AI: fast identification (showing alternatives when the design fits multiple
  coins), then background enrichment + appraisal.
- *Add from listing* (Research-only, AI) — paste an eBay/Vinted URL. The page
  is scraped server-side for OG/JSON-LD images, fed to Stage 1 for fast title
  detection, then Stage 2 enriches + appraises + authenticity-checks in the
  background.

## Stack

- **Electron 33** + **electron-vite** (main / preload / renderer bundles)
- **React 19** + **Vite 6** + **Tailwind v4** in the renderer
- **TypeScript** everywhere (separate `tsconfig.node.json` / `tsconfig.web.json`)
- **better-sqlite3** for local persistence (`app.getPath('userData')/tessera.db`)
- **react-markdown** + **remark-gfm** for rendering AI prose
- **`@fontsource-variable/space-grotesk`** + **`@fontsource/dm-mono`** —
  bundled fonts (no Google CDN, CSP-safe)

### AI providers

Tessera supports **Claude** (via `claude` CLI subprocess) and **Codex** (via
`@openai/codex-sdk`). Both use the user's existing subscription credentials —
no API key required if the relevant CLI is logged in:

- Claude — `claude login` (Pro/Max). The Anthropic Agent SDK isn't allowed to
  use subscription credentials, so the CLI is the way in.
- Codex — `codex login`. The SDK auto-discovers `~/.codex/auth.json`.

Provider detection runs at startup; the UI hides AI features when neither
provider is connected. Heavy work is pinned to `claude-opus-4-7` for Claude;
Stage-1 fast identification uses `claude-haiku-4-5`. Codex models aren't pinned
— uses your account's default.

## Setup

```bash
pnpm install
pnpm dev          # runs electron-vite dev (hot reload renderer, fresh main bundle on restart)
```

Useful scripts:

```bash
pnpm typecheck      # tsc --noEmit on both node + web configs
pnpm build          # produces out/main, out/preload, out/renderer
pnpm start          # build then run the packaged-style preview
pnpm package:win    # full Windows installer + portable .exe in release/
pnpm release:publish  # uploads release/*.exe to GitHub Releases (gh CLI based)
```

## Build & release

The Windows build pipeline:

1. **`pnpm build:icon`** runs `scripts/build-icon.mjs` to make a proper
   multi-resolution BMP-format `build/icon.ico` from `build/icon.png` using
   `png-to-ico`. Required because `rcedit` rejects Vista-style PNG-embedded
   ICOs.
2. **`electron-vite build`** bundles main/preload/renderer into `out/`.
3. **`electron-builder --win`** packages two artifacts:
   - `release/Tessera-<version>-x64-setup.exe` — NSIS installer
   - `release/Tessera-<version>-x64-portable.exe` — single-file portable
4. **`scripts/after-pack.cjs`** runs `rcedit` directly to embed the icon and
   version metadata onto the unpacked `Tessera.exe`. We skip
   electron-builder's built-in rcedit path because it pulls in the
   `winCodeSign` toolkit, whose archive contains macOS dylib symlinks that
   fail to extract on Windows without admin or Developer Mode.

The .exe is unsigned (no code-signing certificate), so Windows SmartScreen
shows *"Windows protected your PC"* on first run — click *More info → Run
anyway*.

`pnpm release:publish` shells out to `gh` to create a GitHub release tagged
`v<version>` and upload both .exe files. Idempotent — re-running for the same
version reuses the release and replaces same-named assets.

## Schema notes

Two main tables: `collection` and `research`, intentionally separate. Image
storage uses `coin_images` (collection-side) and `research_images`
(research-side) tables, each supporting up to 8 photos per row stored as
either BLOB data or remote URL. `mark-as-purchased` copies all research_images
to coin_images so photos travel with the coin.

`coin_appraisals` is append-only history. The most-recent appraisal's value
range is denormalised onto `collection.estimated_value_*` so the table column
renders without a join.

Images are served to the renderer via a privileged `tessera-image://` Electron
protocol:

- `tessera-image://coin/{id}` → `coin_images.id` BLOB
- `tessera-image://research-image/{id}` → `research_images.id` BLOB
- `tessera-image://research/{id}` → legacy single-image `research.image_data`
  (back-compat)

## Design

The visual language is documented in `DESIGN.md` (in the project root). The
short version: two-tone navy + cream, Space Grotesk + DM Mono, no accent
colour — coin imagery carries the warmth. Light mode only.

Design tokens live in `src/renderer/src/index.css` under `@theme`.

## Project structure

```
src/
  main/          electron main process (DB, IPC, AI orchestration, image protocol)
  preload/       contextBridge exposing window.tessera.* to the renderer
  shared/        types shared across main + renderer
  renderer/
    index.html
    src/
      App.tsx
      ai/         provider detection, prompt input, thinking indicator
      components/ Button, Field, Modal, Thumbnail, Markdown, Toast, etc.
      forms/      CoinForm (shared between manual add modals)
      lib/        format helpers, image src resolvers
      tasks/      TaskProvider (background AI task store)
      views/      AppraiseModal, ImportFromListingModal, PhotoImportModal,
                  AddResearchPhotosModal, ViewCollectionModal,
                  ViewResearchModal, Collection, Research, etc.
scripts/        build-icon.mjs, after-pack.cjs, release-github.mjs
build/          electron-builder resources (icon.png/.ico)
resources/      runtime-bundled assets (icon used at BrowserWindow init)
out/            electron-vite build output (gitignored)
release/        electron-builder output (gitignored)
```

## Known caveats

- The `--no-session-persistence` Claude CLI flag is unverified on every
  installed version; if your `claude` errors on it, check `claude --help`
  and swap to the current equivalent.
- Codex SDK's "use subscription auth" path can silently mint a billable API
  key inside the user's API org on some platforms (see
  [openai/codex#2000](https://github.com/openai/codex/issues/2000)) — so
  "logged in with ChatGPT Plus" doesn't always equal zero charges.
- eBay listing pages return 403 to plain Node fetches; the scraper falls
  through to a hidden BrowserWindow path (`src/main/listing-meta.ts`) that
  loads the page like a real browser. Slower, but reliable.
- Country names are normalised against an ISO 3166-1 short-name lookup in
  `src/main/country.ts` so "Great Britain" / "GB" / "Britain" all canonicalise
  to "United Kingdom". Historical/colonial issuers pass through unchanged.
