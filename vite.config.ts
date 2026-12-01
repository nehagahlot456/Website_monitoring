import { type ChildProcess, spawn } from 'node:child_process'
import { connect } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))
// Same PORT the backend reads (server/index.ts), so both can be moved together.
const backendPort = Number(process.env.PORT) || 3001

function backendAccepting(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(backendPort, 'localhost')
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

// The backend takes several seconds to come up (tsx + loading Lighthouse), on first start and
// again after every --watch restart, while Vite is ready almost instantly — so an open tab's
// requests used to hit a closed port and fail with ECONNREFUSED. Holding them until the port
// accepts connections turns that window into a short delay instead of an error.
async function waitForBackend(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (!(await backendAccepting()) && Date.now() < deadline) await sleep(250)
}

// Starts the Lighthouse backend alongside the Vite dev server, so that however the dev
// server gets launched — `npm run dev`, `npm run dev:client`, an IDE "run" button, a bare
// `vite` — the API it proxies to is actually up. Without this, /api/analyze 502s with a
// confusing ECONNREFUSED unless you happened to start server/index.ts separately.
function backendDevServer(): Plugin {
  let child: ChildProcess | undefined
  return {
    name: 'perfscope-backend-dev-server',
    apply: 'serve',
    configureServer(server) {
      // Added directly (not via a returned post-hook), so it runs ahead of Vite's /api proxy.
      server.middlewares.use('/api', (_req, _res, next) => {
        waitForBackend().then(() => next(), next)
      })
      // Node's own --watch (with tsx as a loader) rather than `tsx watch`: under `npm run dev`
      // stdin is a pipe from concurrently, and `tsx watch` hangs forever before starting the
      // app when stdin is an open pipe — so nothing ever listened on 3001. stdin is ignored
      // here too, since the backend never reads it.
      child = spawn(process.execPath, ['--env-file-if-exists=.env', '--disable-warning=ExperimentalWarning', '--watch', '--import', 'tsx', 'server/index.ts'], {
        cwd: projectRoot,
        stdio: ['ignore', 'inherit', 'inherit'],
      })
      const stop = () => child?.kill()
      server.httpServer?.once('close', stop)
      process.once('exit', stop)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), backendDevServer()],
  server: {
    // Forwards /api requests to the Lighthouse backend (see server/index.ts).
    proxy: {
      '/api': {
        target: `http://localhost:${backendPort}`,
        changeOrigin: true,
      },
    },
  },
})
