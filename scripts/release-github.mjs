#!/usr/bin/env node
/**
 * Publish Tessera Windows release artifacts to GitHub Releases.
 *
 * Uses the GitHub REST API directly via Node fetch — no `gh` CLI install
 * required. Authenticates with a personal access token from .env.local.
 *
 * Idempotent: re-running for the same version will reuse the existing
 * release and replace any assets with the same filename, so a partial /
 * failed upload can be retried cleanly.
 *
 * Setup (one-time):
 *   1. Create a GitHub repo for Tessera (can auto-init with a README — no
 *      need to push the source yet if you just want the release flow).
 *   2. Create a fine-grained personal access token at
 *        github.com → Settings → Developer settings → Personal access tokens
 *        → Fine-grained → Generate new token
 *      Scope it to that single repo and grant *Contents: Read and write*.
 *      Save the token.
 *   3. Copy scripts/release-github.env.example → .env.local at the project
 *      root and fill in GITHUB_OWNER, GITHUB_REPO, GITHUB_TOKEN.
 *
 * Run:
 *   pnpm package:win        # build the installers
 *   pnpm release:publish    # create release, upload assets, print URLs
 *
 * The release gets tagged as `v<version>` from package.json (e.g. v0.1.0).
 * Bump the version in package.json before re-running for a new release.
 */

import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/* ── .env.local loader ──────────────────────────────────────────────── */
const envPath = join(root, '.env.local')
if (existsSync(envPath)) {
  for (const raw of readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    let value = m[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!(m[1] in process.env)) process.env[m[1]] = value
  }
}

/* ── config ─────────────────────────────────────────────────────────── */
const owner = process.env.GITHUB_OWNER
const repo = process.env.GITHUB_REPO
const token = process.env.GITHUB_TOKEN
const draftFlag = process.env.GITHUB_RELEASE_DRAFT === 'true'
const prereleaseFlag = process.env.GITHUB_RELEASE_PRERELEASE === 'true'

if (!owner || !repo || !token) {
  console.error(
    '× GITHUB_OWNER, GITHUB_REPO, GITHUB_TOKEN must all be set in .env.local.\n' +
      '  Copy scripts/release-github.env.example to .env.local and fill it in.'
  )
  process.exit(1)
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'))
const version = pkg.version
const tag = `v${version}`

/* ── tiny GitHub API helper ─────────────────────────────────────────── */
const API = 'https://api.github.com'

async function gh(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`GitHub API ${method} ${path} → ${res.status}: ${text.slice(0, 400)}`)
  }
  return res.status === 204 ? null : await res.json()
}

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

/* ── 1. find or create the release ──────────────────────────────────── */
console.log(`◇ Publishing ${tag} to github.com/${owner}/${repo}\n`)

let release
try {
  release = await gh('GET', `/repos/${owner}/${repo}/releases/tags/${tag}`)
  console.log(`  ↪ Release ${tag} already exists (id ${release.id}); reusing it.`)
} catch (e) {
  // Any non-2xx becomes a thrown error in our helper; treat 404-shaped errors
  // as "create it" and re-throw the rest.
  if (!String(e).includes('→ 404')) throw e
  console.log(`  ↪ Creating release ${tag}…`)
  release = await gh('POST', `/repos/${owner}/${repo}/releases`, {
    tag_name: tag,
    name: `Tessera ${version}`,
    body: `Tessera ${version} — Windows build.\n\nSee assets below.`,
    draft: draftFlag,
    prerelease: prereleaseFlag,
    generate_release_notes: false
  })
  console.log(`  ✓ Release created (id ${release.id}).`)
}

/* ── 2. upload each asset (deleting same-named existing first) ──────── */
const existingAssets = release.assets ?? []
const uploadHostUrl = release.upload_url.replace(/\{\?[^}]+\}$/, '')

const results = []

for (const name of assets) {
  const filePath = join(releaseDir, name)
  const size = statSync(filePath).size
  const sizeMb = (size / 1024 / 1024).toFixed(1)

  const dupe = existingAssets.find((a) => a.name === name)
  if (dupe) {
    console.log(`\n→ ${name} (${sizeMb} MB) — deleting existing asset to replace…`)
    await gh('DELETE', `/repos/${owner}/${repo}/releases/assets/${dupe.id}`)
  } else {
    console.log(`\n→ ${name} (${sizeMb} MB)`)
  }

  const handle = await open(filePath, 'r')
  try {
    const stream = handle.readableWebStream({ type: 'bytes' })
    let uploaded = 0
    let lastPct = 0
    const reporter = new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(chunk)
        uploaded += chunk.byteLength
        const pct = Math.floor((uploaded / size) * 100)
        if (pct - lastPct >= 5 || pct === 100) {
          const mb = (uploaded / 1024 / 1024).toFixed(1)
          process.stdout.write(`  ${String(pct).padStart(3)}%  (${mb} / ${sizeMb} MB)\n`)
          lastPct = pct
        }
      }
    })

    const uploadRes = await fetch(
      `${uploadHostUrl}?name=${encodeURIComponent(name)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(size)
        },
        body: stream.pipeThrough(reporter),
        duplex: 'half'
      }
    )
    if (!uploadRes.ok) {
      const text = await uploadRes.text()
      throw new Error(`upload ${name} → ${uploadRes.status}: ${text.slice(0, 400)}`)
    }
    const asset = await uploadRes.json()
    results.push({ name, sizeMb, url: asset.browser_download_url })
  } finally {
    await handle.close()
  }
}

/* ── 3. summary ─────────────────────────────────────────────────────── */
console.log(
  `\n✓ Done. Release: https://github.com/${owner}/${repo}/releases/tag/${tag}\n`
)
console.log('Direct download URLs:')
for (const r of results) {
  console.log(`\n  ${r.name} (${r.sizeMb} MB)`)
  console.log(`    ${r.url}`)
}
console.log()
