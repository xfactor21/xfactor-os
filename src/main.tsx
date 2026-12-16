import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './xfactor/brand-refresh.css'
import './xfactor/tutorial.css'
import './modules/studio/draw/draw-pro.css'
import './modules/studio/wireframe-2.css'
import { installIncidentUx } from './xfactor/incidentUx'
import { installIncidentContextUx } from './xfactor/incidentContextUx'
import { installDrawProEnhancements } from './modules/studio/draw/drawProEnhancements'
import { installXfactorTutorial } from './xfactor/tutorial'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { startPlanetXAnalytics } from './services/planetxAnalytics'
import { registerPwaRuntime } from './pwaRuntime'

const root = document.getElementById('root')!
const boot = document.getElementById('xfactor-boot')

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

const runWhenIdle = (callback: () => void, timeout = 1400) => {
  const idleWindow = window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }
  if (typeof idleWindow.requestIdleCallback === 'function') idleWindow.requestIdleCallback(callback, { timeout })
  else window.setTimeout(callback, 180)
}

/**
 * Boot shell dismissal (M15): the shell leaves when the app signals it
 * is interactive (`xfactor:shell-interactive`, dispatched by ChaosDeck
 * on mount and by the root error boundary if it catches), not merely
 * after a paint. If chunks stall past 4s the shell explains the wait;
 * a 15s fallback guarantees the shell can never trap the user.
 */
let bootDismissed = false
const dismissBoot = () => {
  if (bootDismissed) return
  bootDismissed = true
  document.documentElement.dataset.xfactorReady = 'true'
  boot?.classList.add('boot-out')
  window.setTimeout(() => boot?.remove(), 220)

  // DOM enhancers are useful, but they do not get to compete with first paint.
  window.setTimeout(() => {
    installIncidentUx()
    installIncidentContextUx()
    installDrawProEnhancements()
    installXfactorTutorial()
  }, 0)
}

window.addEventListener('xfactor:shell-interactive', dismissBoot, { once: true })
window.setTimeout(() => {
  if (bootDismissed || !boot) return
  const hint = boot.querySelector('small')
  if (hint) hint.textContent = 'STILL LOADING — SLOW CONNECTION OR A HEAVY ROOM IS WAKING. YOUR WORKSPACE IS SAFE ON THIS DEVICE.'
}, 4000)
window.setTimeout(dismissBoot, 15000)

// Network/service-worker instrumentation is explicitly noncritical startup work.
runWhenIdle(() => {
  startPlanetXAnalytics()
  registerPwaRuntime()
})
