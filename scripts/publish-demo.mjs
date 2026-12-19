// Publishes dist-demo/ to the gh-pages branch, which GitHub Pages serves at
// https://edualves96.github.io/peladinhas/. Run `npm run build:demo` first.
// gh-pages only ever holds the latest demo build, so each publish replaces it.
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'

const dir = 'dist-demo'
if (!existsSync(`${dir}/index.html`)) {
  console.error('No demo build found. Run: npm run build:demo')
  process.exit(1)
}

const git = (args, cwd) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim()
const remote = git(['remote', 'get-url', 'origin'])
const source = git(['rev-parse', '--short', 'HEAD'])

rmSync(`${dir}/.git`, { recursive: true, force: true })
try {
  git(['init', '-q', '-b', 'gh-pages'], dir)
  git(['add', '-A'], dir)
  git(['commit', '-q', '-m', `Demo build from ${source}`], dir)
  git(['push', '-q', '--force', remote, 'gh-pages'], dir)
  console.log(`Published the demo build of ${source} to gh-pages.`)
} finally {
  rmSync(`${dir}/.git`, { recursive: true, force: true })
}
