import { spawn } from 'node:child_process'
import { platform } from 'node:os'
import type { AiResult, AiRunOptions } from '@shared/ai-types'

const isWin = platform() === 'win32'

interface ClaudeJsonEnvelope {
  type?: string
  subtype?: string
  result?: string
  total_cost_usd?: number
  usage?: {
    input_tokens?: number
    output_tokens?: number
  }
  model?: string
  is_error?: boolean
  error?: string
}

export async function runClaude(
  opts: AiRunOptions & { _imageDir?: string }
): Promise<AiResult> {
  const started = Date.now()
  const fullPrompt = opts.context
    ? `${opts.prompt}\n\n--- CONTEXT ---\n${opts.context}`
    : opts.prompt

  const args: string[] = ['-p', '--output-format', 'json', '--no-session-persistence']

  if (opts.model) args.push('--model', opts.model)

  const tools: string[] = []
  if (opts.allowWeb) tools.push('WebSearch', 'WebFetch')
  if (opts._imageDir) {
    tools.push('Read')
    args.push('--add-dir', opts._imageDir)
  }
  if (tools.length > 0) args.push('--allowedTools', tools.join(','))
  args.push('--disallowedTools', 'Bash,Edit,Write,NotebookEdit')

  if (opts.jsonSchema) {
    const schemaPrelude =
      '\n\nRespond ONLY with a JSON object that matches this JSON Schema. No prose, no code fences:\n' +
      JSON.stringify(opts.jsonSchema)
    args[args.indexOf('-p') + 1] // no-op, just for clarity
    return await spawnClaude(args, fullPrompt + schemaPrelude, started, opts)
  }

  return await spawnClaude(args, fullPrompt, started, opts)
}

function spawnClaude(
  args: string[],
  promptToStdin: string,
  started: number,
  opts: AiRunOptions
): Promise<AiResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      shell: isWin,
      windowsHide: true,
      env: {
        ...process.env,
        CLAUDE_CODE_SKIP_PROMPT_HISTORY: '1'
      }
    })

    let stdout = ''
    let stderr = ''

    child.stdout.on('data', (b) => (stdout += b.toString()))
    child.stderr.on('data', (b) => (stderr += b.toString()))

    const timeout = setTimeout(
      () => {
        try {
          child.kill('SIGTERM')
        } catch {
          /* ignore */
        }
        reject(new Error(`Claude call timed out after ${opts.timeoutMs ?? 90000}ms`))
      },
      opts.timeoutMs ?? 90000
    )

    child.on('error', (err) => {
      clearTimeout(timeout)
      reject(new Error(`Failed to spawn claude: ${err.message}`))
    })

    child.on('exit', (code) => {
      clearTimeout(timeout)
      if (code !== 0) {
        reject(
          new Error(
            `claude exited with code ${code}.\nStderr: ${stderr.trim() || '(empty)'}\nStdout: ${stdout.slice(0, 500)}`
          )
        )
        return
      }
      try {
        const env = parseClaudeJson(stdout)
        if (env.is_error) {
          reject(new Error(env.error ?? 'Claude returned an error'))
          return
        }
        const text = (env.result ?? '').trim()
        const result: AiResult = {
          provider: 'claude',
          text,
          usage: {
            inputTokens: env.usage?.input_tokens,
            outputTokens: env.usage?.output_tokens,
            costUsd: env.total_cost_usd
          },
          model: env.model,
          durationMs: Date.now() - started
        }
        if (opts.jsonSchema) {
          result.json = tryParseJson(text)
        }
        resolve(result)
      } catch (e) {
        reject(new Error(`Failed to parse claude output: ${(e as Error).message}\n${stdout.slice(0, 500)}`))
      }
    })

    child.stdin.write(promptToStdin)
    child.stdin.end()
  })
}

function parseClaudeJson(stdout: string): ClaudeJsonEnvelope {
  const trimmed = stdout.trim()
  if (!trimmed) return {}
  // The last line is usually the result envelope.
  const lines = trimmed.split('\n').filter((l) => l.trim().startsWith('{'))
  const last = lines[lines.length - 1] ?? trimmed
  return JSON.parse(last) as ClaudeJsonEnvelope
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
        /* fall through */
      }
    }
    return undefined
  }
}
