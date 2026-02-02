import fs from 'node:fs/promises'
import path from 'node:path'
import pngToIco from 'png-to-ico'

const root = process.cwd()
const publicDir = path.join(root, 'public')
const srcPng = path.join(root, 'logo.png')
const outPng = path.join(publicDir, 'logo.png')
const outIco = path.join(publicDir, 'icon.ico')

async function main() {
  await fs.mkdir(publicDir, { recursive: true })

  // Copy logo into public/ so Vite and electron-builder package it reliably.
  await fs.copyFile(srcPng, outPng)

  // Generate Windows icon.
  const icoBuffer = await pngToIco(srcPng)
  await fs.writeFile(outIco, icoBuffer)

  console.log('OK:', outPng)
  console.log('OK:', outIco)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

