import { spawn } from 'node:child_process'
import process from 'node:process'

const kids = []
let stopping = false

function launch(args) {
  const child = spawn(process.execPath, args, { stdio: 'inherit' })
  kids.push(child)
  child.on('exit', (code, signal) => {
    if (signal || stopping) return
    if (code) stop(code)
  })
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const kid of kids) {
    if (kid.exitCode == null) kid.kill()
  }
  setTimeout(() => process.exit(code), 150)
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
launch(['server/index.mjs'])
launch(['node_modules/vite/bin/vite.js'])
