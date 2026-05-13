// Generate build/icon.ico from build/icon.png using png-to-ico.
//
// rcedit (the tool electron-builder uses to embed the icon into the .exe
// resources) does NOT accept Vista-style PNG-embedded ICO files — it needs
// classic multi-resolution BMP-format ICOs. png-to-ico produces exactly
// that, with sizes 16/24/32/48/64/128/256 packed into one file.
//
// Run before `pnpm package:win` (the script does this for you).

import pngToIco from 'png-to-ico'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'build', 'icon.png')
const dst = join(root, 'build', 'icon.ico')

const png = await readFile(src)
const ico = await pngToIco(png)
await writeFile(dst, ico)
console.log(`wrote ${ico.length.toLocaleString()} bytes → ${dst}`)
