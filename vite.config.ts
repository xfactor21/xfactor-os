import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string

/**
 * Build identity (Phase 5, P1). The Build number is the GitHub Actions
 * run number of the workflow producing the artifact (monotonic, never
 * reused — the same sequence behind "Windows Build #170"). Local builds
 * show `dev-<shortSHA>`. `scripts/sync-version.mjs` writes the same
 * {version, build, commit, date} stamp to src/xfactor/buildStamp.json;
 * when present and current it wins, otherwise identity is computed here
 * so a bare `vite build` is always correctly stamped.
 */
function gitShortSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() || 'unknown'
  } catch {
    return 'unknown'
  }
}

interface BuildStamp { version: string; build: string; commit: string; date: string }

function computeBuildStamp(): BuildStamp {
  const commit = process.env.GITHUB_SHA?.slice(0, 7) || gitShortSha()
  const runNumber = process.env.XFACTOR_BUILD || process.env.GITHUB_RUN_NUMBER
  return {
    version: packageVersion,
    build: runNumber ? String(runNumber) : `dev-${commit}`,
    commit,
    date: new Date().toISOString().slice(0, 10),
  }
}

function loadBuildStamp(): BuildStamp {
  const stampPath = resolve(__dirname, 'src/xfactor/buildStamp.json')
  if (existsSync(stampPath)) {
    try {
      const stamp = JSON.parse(readFileSync(stampPath, 'utf8')) as BuildStamp
      if (stamp.version === packageVersion && stamp.build && stamp.commit) return stamp
    } catch { /* fall through to computed identity */ }
  }
  return computeBuildStamp()
}

const buildStamp = loadBuildStamp()

const isolationHeaders = {
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Opener-Policy': 'same-origin',
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Web demo mode: VITE_XFACTOR_DEMO=1 (via .env.demo / --mode demo, or
  // the deployment's env) produces the feature-limited demo build. The
  // flag is stamped into the bundle, the document title, and the
  // service-worker cache name so a demo deploy can never be mistaken
  // for — or served from the cache of — the full build.
  const demoBuild = loadEnv(mode, process.cwd(), '').VITE_XFACTOR_DEMO === '1'
  const swVersion = demoBuild ? `${packageVersion}-demo` : packageVersion
  return {
  define: {
    __XFACTOR_VERSION__: JSON.stringify(buildStamp.version),
    __XFACTOR_BUILD__: JSON.stringify(buildStamp.build),
    __XFACTOR_COMMIT__: JSON.stringify(buildStamp.commit),
    __XFACTOR_BUILD_DATE__: JSON.stringify(buildStamp.date),
    __XFACTOR_DEMO__: JSON.stringify(demoBuild),
  },
  plugins: [
    react(),
    {
      name: 'xfactor-version-stamp',
      transformIndexHtml(html, ctx) {
        const stamped = html
          .replaceAll('__XFACTOR_VERSION__', buildStamp.version)
          .replaceAll('__XFACTOR_BUILD__', buildStamp.build)
        if (!demoBuild) return stamped
        const demo = stamped.replaceAll('Controlled Chaos', 'Web Demo')
        // GA4 (same property as planet-x.co) on the public web demo only —
        // never in the desktop/Tauri build or the widget window. The
        // cross-domain linker stitches sessions across planet-x.co and
        // its tagged subdomains.
        if (!/[\\/]index\.html$/.test(ctx.filename)) return demo
        const gaTag = [
          '<script async src="https://www.googletagmanager.com/gtag/js?id=G-1SHC3B1ZYX"></script>',
          '<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}',
          "gtag('js',new Date());",
          "gtag('config','G-1SHC3B1ZYX',{linker:{domains:['planet-x.co','software.planet-x.co','xfactoros.planet-x.co','rea.planet-x.co']}});</script>",
        ].join('')
        return demo.replace('</head>', `${gaTag}</head>`)
      },
    },
    {
      // M5: service-worker cache names derive from the app version.
      // public/sw.js carries the __XFACTOR_VERSION__ placeholder; stamp
      // the emitted copy so each release gets fresh, versioned caches.
      name: 'xfactor-sw-version-stamp',
      closeBundle() {
        const swPath = resolve(__dirname, 'dist/sw.js')
        if (!existsSync(swPath)) return
        const stamped = readFileSync(swPath, 'utf8').replaceAll('__XFACTOR_VERSION__', swVersion)
        writeFileSync(swPath, stamped)
      },
    },
  ],
  // WebContainers requires cross-origin isolation for SharedArrayBuffer.
  // Keep the same headers on both dev and preview so CI/browser acceptance
  // exercises the same security boundary the Terminal expects in production.
  server: {
    headers: isolationHeaders,
  },
  preview: {
    headers: isolationHeaders,
  },
  build: {
    // Poppable Quick Capture widget: a real second Tauri window with its
    // own webview, so it needs its own HTML entry point (widget.html →
    // widget-main.tsx) alongside the main app.
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        widget: resolve(__dirname, 'widget.html'),
      },
    },
  },
  }
})
