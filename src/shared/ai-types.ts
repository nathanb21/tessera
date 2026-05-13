export type AiProvider = 'claude' | 'codex'

export type ProviderStatus =
  | { available: true; account?: string | null }
  | { available: false; reason: string; fix?: string }

export interface AiAvailability {
  claude: ProviderStatus
  codex: ProviderStatus
  any: boolean
}

export interface AiRunOptions {
  provider: AiProvider
  prompt: string
  /** Free-form context appended to the prompt body (eg HTML page contents). */
  context?: string
  /** If true, allow web search / fetch tools. */
  allowWeb?: boolean
  /** JSON schema requested for structured output. */
  jsonSchema?: Record<string, unknown>
  /** Optional override of the model identifier per call. */
  model?: string
  /** Soft timeout in ms; reject if not done in time. */
  timeoutMs?: number
  /**
   * If set, the main process attaches all images stored against this
   * collection coin (both DB-stored and remote URL images) to the call
   * by writing them to a temp dir and exposing scoped file-Read access
   * to the model.
   */
  attachCollectionImages?: number
  /**
   * Same temp-dir + Read-tool plumbing as attachCollectionImages, but for
   * raw images that aren't yet attached to a coin (e.g. a "create coin
   * from photo" flow where the row doesn't exist yet).
   */
  attachInlineImages?: Array<
    | { kind: 'data'; data: ArrayBuffer | Uint8Array; mime: string }
    | { kind: 'url'; url: string }
  >
}

export interface AiUsage {
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  costUsd?: number
}

export interface AiResult {
  provider: AiProvider
  text: string
  /** Parsed JSON if jsonSchema requested and the response was valid JSON. */
  json?: unknown
  usage?: AiUsage
  durationMs: number
  model?: string
}

export interface AiApi {
  detect: () => Promise<AiAvailability>
  run: (opts: AiRunOptions) => Promise<AiResult>
}
