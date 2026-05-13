import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Codex } from '@openai/codex-sdk'
import type { AiResult, AiRunOptions, AiUsage } from '@shared/ai-types'

function ensureEphemeralCodexHome(): string {
  const ephemeral = join(app.getPath('userData'), 'codex-ephemeral')
  if (!existsSync(ephemeral)) mkdirSync(ephemeral, { recursive: true })

  const realHome = process.env.CODEX_HOME ?? join(homedir(), '.codex')
  const realAuth = join(realHome, 'auth.json')
  const ephemeralAuth = join(ephemeral, 'auth.json')

  if (existsSync(realAuth)) {
    copyFileSync(realAuth, ephemeralAuth)
  }
  return ephemeral
}

export async function runCodex(
  opts: AiRunOptions & { _imageDir?: string }
): Promise<AiResult> {
  const started = Date.now()
  const codexHome = ensureEphemeralCodexHome()

  const codex = new Codex({
    env: {
      ...process.env,
      CODEX_HOME: codexHome
    }
  })

  const threadOpts: Record<string, unknown> = {
    model: opts.model,
    webSearchEnabled: opts.allowWeb === true,
    sandboxMode: 'read-only',
    skipGitRepoCheck: true
  }
  if (opts._imageDir) threadOpts.additionalDirectories = [opts._imageDir]

  const thread = codex.startThread(threadOpts as Parameters<typeof codex.startThread>[0])

  const fullPrompt = opts.context
    ? `${opts.prompt}\n\n--- CONTEXT ---\n${opts.context}`
    : opts.prompt

  const ac = new AbortController()
  const timeout = setTimeout(() => ac.abort(), opts.timeoutMs ?? 90000)

  try {
    const runOpts: Record<string, unknown> = { signal: ac.signal }
    if (opts.jsonSchema) runOpts.outputSchema = opts.jsonSchema

    const { events } = await thread.runStreamed(fullPrompt, runOpts as never)

    let finalText = ''
    const usage: AiUsage = {}

    for await (const ev of events as AsyncIterable<CodexEvent>) {
      if (ev.type === 'turn.completed') {
        const u = ev.usage
        if (u) {
          usage.inputTokens = u.input_tokens ?? u.inputTokens
          usage.outputTokens = u.output_tokens ?? u.outputTokens
          usage.totalTokens = u.total_tokens ?? u.totalTokens
        }
      } else if (ev.type === 'item.completed' && ev.item) {
        const item = ev.item
        if (item.type === 'message' || item.type === 'agent_message') {
          if (typeof item.text === 'string') finalText = item.text
        }
      }
    }

    const result: AiResult = {
      provider: 'codex',
      text: finalText.trim(),
      usage,
      model: opts.model,
      durationMs: Date.now() - started
    }
    if (opts.jsonSchema) {
      result.json = tryParseJson(result.text)
    }
    return result
  } finally {
    clearTimeout(timeout)
  }
}

interface CodexEvent {
  type: string
  usage?: {
    input_tokens?: number
    output_tokens?: number
    total_tokens?: number
    inputTokens?: number
    outputTokens?: number
    totalTokens?: number
  }
  item?: {
    type: string
    text?: string
  }
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]+?)```/)
    if (fenced) {
      try {
        return JSON.parse(fenced[1])
      } catch {
        /* ignore */
      }
    }
    return undefined
  }
}
