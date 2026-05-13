// electron-builder afterPack hook: embed our custom icon (and version
// metadata) into the freshly-packed .exe using `rcedit` directly.
//
// We do this manually because electron-builder's normal rcedit path
// pulls in the `winCodeSign` toolkit, whose archive contains macOS
// dylib symlinks that fail to extract on Windows machines without
// Developer Mode or admin rights. The `rcedit` npm package wraps a
// standalone rcedit.exe and has no such dependency, so it works on any
// stock Windows install.

const path = require('path')
// rcedit v5 exports `{ rcedit }` as a named export rather than as a default.
const { rcedit } = require('rcedit')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const productName = context.packager.appInfo.productName
  const exePath = path.join(context.appOutDir, `${productName}.exe`)
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico')

  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: productName,
      FileDescription: 'Tessera — coin collection & research assistant',
      CompanyName: 'Nathan Berks',
      LegalCopyright: `Copyright © ${new Date().getFullYear()} Nathan Berks`,
      OriginalFilename: `${productName}.exe`
    },
    'file-version': context.packager.appInfo.version,
    'product-version': context.packager.appInfo.version
  })

  console.log(`[afterPack] Icon + version metadata embedded into ${exePath}`)
}
