#!/usr/bin/env node
/**
 * Publish Tessera Windows release artifacts to GitHub Releases via the gh CLI.
 *
 * Idempotent: re-running for the same version reuses the existing release
 * and replaces same-named assets so a half-failed upload can be retried.
 *
 * Prerequisites:
 *   - gh CLI installed and authenticated (`gh auth login`)
 *   - Project pushed to a GitHub repo (gh reads the `origin` remote to
 *     figure out owner/repo)
 *
 * Run:
 *   pnpm package:win       # build the installers
 *   pnpm release:publish   # tag, create release, upload assets, print URLs
 *
 * Bump `"version"` in package.json before running for a new release; the
 * release is tagged as v<version>.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/* ── small gh wrapper ───────────────────────────────────────────────── */
function gh(args, { capture = false, allowFail = false } = {}) {
  const result = spawnSync('gh', args, {
    cwd: root,
    encoding: 'utf-8',
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : ['inherit', 'inherit', 'inherit']
  })
  if (result.error?.code === 'ENOENT') {
    console.error('× gh CLI not found on PATH. Install from https://cli.github.com/')
    process.exit(1)
  }
  if (result.status !== 0 && !allowFail) {
    const detail = capture ? `${result.stdout ?? ''}${result.stderr ?? ''}` : ''
    console.error(`× gh ${args.join(' ')} failed (exit ${result.status})${detail ? '\n' + detail : ''}`)
    process.exit(1)
  }
  return result
}

/* ── sanity checks ──────────────────────────────────────────────────── */
const auth = gh(['auth', 'status'], { capture: true, allowFail: true })
if (auth.status !== 0) {
  console.error('× Not authenticated with gh CLI. Run `gh auth login` and try again.')
  process.exit(1)
}

const repo = gh(['repo', 'view', '--json', 'nameWithOwner,url'], {
  capture: true,
  allowFail: true
})
if (repo.status !== 0) {
  console.error(
    "× Couldn't read the current repo via gh. Make sure you're inside the project, an `origin` remote is set, and the repo exists on GitHub."
  )
  process.exit(1)
}
const { nameWithOwner, url: repoUrl } = JSON.parse(repo.stdout)

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'))
const version = pkg.version
const tag = `v${version}`

/* ── locate the artifacts ───────────────────────────────────────────── */
const releaseDir = join(root, 'release')
if (!existsSync(releaseDir)) {
  console.error(`× ${releaseDir} doesn't exist. Run \`pnpm package:win\` first.`)
  process.exit(1)
}
const assets = readdirSync(releaseDir)
  .filter((f) => /^Tessera-.*\.exe$/.test(f))
  .sort()
if (assets.length === 0) {
  console.error("× No Tessera-*.exe files in release/. Run `pnpm package:win` first.")
  process.exit(1)
}
const assetPaths = assets.map((name) => join(releaseDir, name))

/* ── 1. find or create the release ──────────────────────────────────── */
console.log(`◇ Publishing ${tag} to ${nameWithOwner}\n`)

const view = gh(['release', 'view', tag, '--json', 'url,assets'], {
  capture: true,
  allowFail: true
})
const releaseExists = view.status === 0

if (releaseExists) {
  console.log(`  ↪ Release ${tag} already exists; replacing same-named assets.`)
  const existing = JSON.parse(view.stdout).assets ?? []
  for (const name of assets) {
    if (existing.some((a) => a.name === name)) {
      console.log(`     deleting old ${name}…`)
      gh(['release', 'delete-asset', tag, name, '-y'])
    }
  }
  console.log()
  for (const path of assetPaths) {
    const size = statSync(path).size
    const sizeMb = (size / 1024 / 1024).toFixed(1)
    console.log(`→ ${path.split(/[\\/]/).pop()} (${sizeMb} MB)`)
    gh(['release', 'upload', tag, path])
  }
} else {
  console.log(`  ↪ Creating release ${tag} and uploading assets.\n`)
  for (const path of assetPaths) {
    const size = statSync(path).size
    const sizeMb = (size / 1024 / 1024).toFixed(1)
    console.log(`→ ${path.split(/[\\/]/).pop()} (${sizeMb} MB)`)
  }
  console.log()
  gh([
    'release',
    'create',
    tag,
    ...assetPaths,
    '--title',
    `Tessera ${version}`,
    '--notes',
    `Tessera ${version} — Windows build. See assets below.`
  ])
}

/* ── 2. summary with browser-friendly URLs ──────────────────────────── */
const final = gh(['release', 'view', tag, '--json', 'url,assets'], { capture: true })
const finalData = JSON.parse(final.stdout)

console.log(`\n✓ Done. Release page: ${finalData.url}\n`)
console.log('Direct download URLs (paste these to share):')
// browser_download_url isn't exposed by `gh --json` directly, but it follows
// a strict pattern: replace /tag/ with /download/ in the release URL, then
// append the asset filename.
const downloadBase = finalData.url.replace('/tag/', '/download/')
for (const a of finalData.assets ?? []) {
  if (!assets.includes(a.name)) continue
  const sizeMb = (a.size / 1024 / 1024).toFixed(1)
  console.log(`\n  ${a.name} (${sizeMb} MB)`)
  console.log(`    ${downloadBase}/${encodeURIComponent(a.name)}`)
}
console.log()
