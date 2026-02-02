import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const ttfDir = path.join(root, 'node_modules', 'dejavu-fonts-ttf', 'ttf')
const outDir = path.join(root, 'src', 'lib', 'fonts')

const fonts = [
  { file: 'DejaVuSans.ttf', name: 'DejaVuSans', style: 'normal' },
  { file: 'DejaVuSans-Bold.ttf', name: 'DejaVuSans', style: 'bold' },
  { file: 'DejaVuSerif.ttf', name: 'DejaVuSerif', style: 'normal' },
  { file: 'DejaVuSerif-Bold.ttf', name: 'DejaVuSerif', style: 'bold' },
  { file: 'DejaVuSansMono.ttf', name: 'DejaVuSansMono', style: 'normal' },
]

async function main() {
  await fs.mkdir(outDir, { recursive: true })

  const fontExports = []

  for (const font of fonts) {
    const fontPath = path.join(ttfDir, font.file)
    const fontBuffer = await fs.readFile(fontPath)
    const base64 = fontBuffer.toString('base64')

    const varName = `${font.name}_${font.style}`.replace(/[^a-zA-Z0-9]/g, '_')
    const outFile = path.join(outDir, `${varName}.ts`)

    const content = `// Auto-generated font file: ${font.file}
export const ${varName} = "${base64}"
`

    await fs.writeFile(outFile, content)
    fontExports.push({ ...font, varName })
    console.log('✓', font.file)
  }

  // Create index.ts that exports all fonts and provides loader function
  const indexContent = `// Auto-generated font index
${fontExports.map(f => `import { ${f.varName} } from './${f.varName}'`).join('\n')}

export interface FontData {
  name: string
  style: 'normal' | 'bold'
  base64: string
}

export const fontData: FontData[] = [
${fontExports.map(f => `  { name: '${f.name}', style: '${f.style}', base64: ${f.varName} }`).join(',\n')}
]
`

  await fs.writeFile(path.join(outDir, 'index.ts'), indexContent)
  console.log('\n✓ fonts/index.ts')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
