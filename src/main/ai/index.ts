import type { AiResult, AiRunOptions } from '@shared/ai-types'
import { detectProviders } from './detect'
import { runClaude } from './claude'
import { runCodex } from './codex'
import {
  prepareCoinImages,
  prepareInlineImages,
  imagesPromptBlock,
  type PreparedImages
} from './images'

export { detectProviders }

export async function runAi(opts: AiRunOptions): Promise<AiResult> {
  let prep: PreparedImages | null = null
  if (opts.attachCollectionImages != null) {
    prep = await prepareCoinImages(opts.attachCollectionImages)
  } else if (opts.attachInlineImages && opts.attachInlineImages.length > 0) {
    prep = await prepareInlineImages(opts.attachInlineImages)
  }
  const augmented: AiRunOptions & { _imageDir?: string } = prep
    ? {
        ...opts,
        prompt: opts.prompt + '\n\n' + imagesPromptBlock(prep),
        _imageDir: prep.dir
      }
    : opts

  try {
    if (opts.provider === 'claude') return await runClaude(augmented)
    if (opts.provider === 'codex') return await runCodex(augmented)
    throw new Error(`Unknown AI provider: ${opts.provider as string}`)
  } finally {
    if (prep) await prep.cleanup()
  }
}
