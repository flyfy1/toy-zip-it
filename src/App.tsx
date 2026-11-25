import { useEffect, useRef } from 'react'
import { applyMeta } from './i18n'
import { startAnalytics, track } from './analytics'

// WIP scaffold: the zip renderer (src/game.ts, scene.ts, render.ts) is not written yet.
export default function App() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    applyMeta('zip')
    startAnalytics('zip')
    const c = ref.current!
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(innerWidth * dpr)
      c.height = Math.round(innerHeight * dpr)
      c.style.width = `${innerWidth}px`
      c.style.height = `${innerHeight}px`
      const g = c.getContext('2d')!
      g.fillStyle = '#1B1614'
      g.fillRect(0, 0, c.width, c.height)
    }
    fit()
    let first = true
    const down = () => {
      if (first) {
        first = false
        track('play_start')
      }
    }
    c.addEventListener('pointerdown', down)
    window.addEventListener('resize', fit)
    return () => {
      c.removeEventListener('pointerdown', down)
      window.removeEventListener('resize', fit)
    }
  }, [])

  return <canvas ref={ref} />
}
