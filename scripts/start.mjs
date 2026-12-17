import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import process from 'node:process'

process.env.NODE_ENV ??= 'production'

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit' })
    child.on('exit', (code) => (code ? reject(new Error('No se pudo preparar la página.')) : resolve()))
  })
}

if (!existsSync('dist/index.html')) {
  await run(['node_modules/vite/bin/vite.js', 'build'])
}

await import('../server/index.mjs')
