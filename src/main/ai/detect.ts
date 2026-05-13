import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import type { AiAvailability, ProviderStatus } from '@shared/ai-types'

const isWin = platform() === 'win32'

function probeBinary(cmd: string, arg = '--version'): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(cmd, [arg], { shell: isWin, windowsHide: true })
    let settled = false
    const done = (ok: boolean): void => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    child.on('error', () => done(false))
    child.on('exit', (code) => done(code === 0))
    setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* ignore */
      }
      done(false)
    }, 4000)
  })
}

function readJsonIfExists(path: string): Record<string, unknown> | null {
  try {
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, 'utf-8')) as Record<string, unknown>
  } catch {
    return null
  }
}

async function detectClaude(): Promise<ProviderStatus> {
  const credPath = join(homedir(), '.claude', '.credentials.json')
  const hasCreds = existsSync(credPath)
  const hasBin = await probeBinary('claude')
  if (!hasBin) {
    return {
      available: false,
      reason: 'Claude Code CLI not found on PATH.',
      fix: 'Install Claude Code (npm i -g @anthropic-ai/claude-code) then run `claude login`.'
    }
  }
  if (!hasCreds) {
    return {
      available: false,
      reason: 'Claude Code is installed but not logged in.',
      fix: 'Run `claude login` in a terminal.'
    }
  }
  const creds = readJsonIfExists(credPath)
  const account =
    typeof creds?.email === 'string'
      ? (creds.email as string)
      : typeof creds?.account === 'string'
        ? (creds.account as string)
        : null
  return { available: true, account }
}

async function detectCodex(): Promise<ProviderStatus> {
  const codexHome = process.env.CODEX_HOME ?? join(homedir(), '.codex')
  const authPath = join(codexHome, 'auth.json')
  const hasCreds = existsSync(authPath)
  const hasBin = await probeBinary('codex')
  if (!hasBin) {
    return {
      available: false,
      reason: 'Codex CLI not found on PATH.',
      fix: 'Install Codex (npm i -g @openai/codex) then run `codex login`.'
    }
  }
  if (!hasCreds) {
    return {
      available: false,
      reason: 'Codex is installed but not logged in.',
      fix: 'Run `codex login` in a terminal.'
    }
  }
  const creds = readJsonIfExists(authPath)
  const account =
    typeof creds?.email === 'string'
      ? (creds.email as string)
      : typeof (creds as { tokens?: { id_token?: string } })?.tokens?.id_token === 'string'
        ? 'ChatGPT account'
        : null
  return { available: true, account }
}

export async function detectProviders(): Promise<AiAvailability> {
  const [claude, codex] = await Promise.all([detectClaude(), detectCodex()])
  return { claude, codex, any: claude.available || codex.available }
}
