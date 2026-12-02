// Zip It: game loop, input and state. Phase 1: the scene, a plain drag, the spring-apart, and the
// scripted ?shot= states for the stills. Coasting, the snag model, sound and the 梗 layer come next.
import { type Bake, type Layout, LAYERS, ZIPPED, bakeLayer, clamp, layoutFor } from './scene'
import { type Ctx, type View, drawFrame, drawZip, zipState } from './render'
import { runLoop, setupCanvas } from './engine/juice'
import { list } from './i18n'

export interface GameEvents {
  onFirst: () => void
  /** The thermal top is showing (true) or a layer is back on (false). */
  onBase: (at: boolean) => void
}

export interface GameApi {
  dispose: () => void
}

const DEV = import.meta.env.DEV
const Q = new URLSearchParams(location.search)
const DEG = Math.PI / 180
const FONT = '"PingFang SC","Hiragino Sans","Noto Sans SC","Noto Sans JP",ui-sans-serif,system-ui,sans-serif'

export function startGame(canvas: HTMLCanvasElement, ev: GameEvents): GameApi {
  let L!: Layout
  let bakes: Bake[] = []
  let C!: Ctx
  const closed: (HTMLCanvasElement | null)[] = []
  const view: View = { layer: 0, z: zipState(layoutFor(1, 1, 1)), labelT: [-1, -1, -1, -1], packLift: [0, 0, 0], shiver: 0 }
  let dirty = true
  let frozen = false

  /** The layer under the active one, zipped, cached as one image. */
  const beneath = (i: number) => {
    if (!closed[i]) {
      const c = document.createElement('canvas')
      c.width = Math.round(L.w * L.dpr)
      c.height = Math.round(L.h * L.dpr)
      const ctx = c.getContext('2d')!
      drawZip({ ...C, ctx }, i, zipState(L), -1)
      closed[i] = c
    }
    return closed[i]
  }

  const { stage, dispose: disposeCanvas } = setupCanvas(canvas, (s) => {
    const was = L ? (view.z.sy - L.yTop) / (L.yBot - L.yTop) : 0
    L = layoutFor(s.w, s.h, s.dpr)
    bakes = LAYERS.map((id) => bakeLayer(L, id))
    closed.length = 0
    C = { ctx: s.ctx, L, bakes, care: list('zip_care'), font: FONT }
    view.z.sy = L.yTop + clamp(was, 0, 1) * (L.yBot - L.yTop)
    dirty = true
  })
  void stage

  // ---------- input (phase 1: a plain relative drag) ----------
  let drag: { id: number; y0: number; sy0: number; dead: boolean } | null = null
  let first = true
  const pivot = () => [L.cx, view.z.sy + 1.95 * L.U]
  const aimTab = (x: number, y: number) => {
    const [px, py] = pivot()
    view.z.tabA = clamp(Math.atan2(x - px, y - py), -150 * DEG, 150 * DEG)
  }
  const down = (e: PointerEvent) => {
    if (frozen) return
    if (first) {
      first = false
      ev.onFirst()
    }
    canvas.setPointerCapture?.(e.pointerId)
    drag = { id: e.pointerId, y0: e.clientY, sy0: view.z.sy, dead: view.layer >= ZIPPED || view.z.springL >= 0 }
    if (!drag.dead) {
      view.z.tabLift = 1
      aimTab(e.clientX, e.clientY)
    }
    dirty = true
  }
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id || drag.dead) return
    const z = view.z
    z.sy = clamp(drag.sy0 + (e.clientY - drag.y0), L.yTop, L.yBot)
    aimTab(e.clientX, e.clientY)
    if (z.sy >= L.yBot) {
      z.springL = 0
      z.springR = -40
      view.labelT[view.layer] = 0
      drag.dead = true
    }
    dirty = true
  }
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    drag = null
    view.z.tabLift = 0
    view.z.tabA = 0
    dirty = true
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const stop = runLoop((dt) => {
    if (frozen) {
      if (dirty) drawFrame(C, view, beneath)
      dirty = false
      return
    }
    const ms = dt * 1000
    for (let i = 0; i < ZIPPED; i++) if (view.labelT[i] >= 0 && i !== view.layer) view.labelT[i] += ms
    const z = view.z
    if (z.springL >= 0) {
      z.springL += ms
      z.springR += ms
      view.labelT[view.layer] = z.springL
      if (z.springR >= 420) {
        view.labelT[view.layer] = z.springL
        view.layer++
        view.z = zipState(L)
        if (view.layer >= ZIPPED) ev.onBase(true)
      }
      dirty = true
    }
    if (view.labelT.some((t) => t >= 0 && t < 400)) dirty = true
    if (dirty) drawFrame(C, view, beneath)
    dirty = false
  })

  // ---------- dev: ?shot=<name> sets the state directly and freezes ----------
  const shot = (name: string) => {
    frozen = true
    const z = view.z
    const U = L.U
    const T = L.yBot - L.yTop
    if (name === 'half') {
      z.sy = L.yTop + 0.5 * T
      // a finger down to the lower right: the tab lifts toward it
      const [px, py] = pivot()
      z.tabA = Math.atan2(L.cx + 3 * U - px, z.sy + 9 * U - py)
      z.tabLift = 1
    } else if (name === 'sprung') {
      z.sy = L.yBot
      const t = Number(Q.get('t')) || 200
      z.springL = t
      z.springR = t - 40
      z.tabA = 18 * DEG
      view.labelT[0] = t
    } else if (name === 'snag') {
      // closing, caught 62% of the way up; the finger is above and pulling
      z.sy = L.yBot - 0.62 * T
      z.snag = 2.4 * U
      const [px, py] = pivot()
      z.tabA = clamp(Math.atan2(L.cx + 6 * U - px, z.sy - 2.5 * U - py), -150 * DEG, 150 * DEG)
      z.tabLift = 1
      z.tabStretch = 1.1
    } else if (name === 'base' || name === 'card') {
      view.layer = ZIPPED
      view.labelT = [1e9, 1e9, 1e9, 1e9]
      if (name === 'base') ev.onBase(true)
    } else {
      z.tabA = 3 * DEG
    }
    drawFrame(C, view, beneath)
    if (name === 'card') {
      // the share card from a sample peak: the base, 37 runs, 426 teeth a second, one snag
      void import('./card').then(async (m) => {
        const card = await m.makeCard('zip', { snap: null, data: { n: 37, f: 426, s: 1, l: 4 } })
        const W = window as unknown as { __card?: string; __shotReady?: boolean }
        W.__card = card.canvas.toDataURL('image/png')
        const ctx = C.ctx
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.fillStyle = '#1B1614'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        const k = Math.min(canvas.width / card.canvas.width, canvas.height / card.canvas.height)
        ctx.drawImage(card.canvas, (canvas.width - card.canvas.width * k) / 2, (canvas.height - card.canvas.height * k) / 2, card.canvas.width * k, card.canvas.height * k)
        W.__shotReady = true
      })
      return
    }
    const w = window as unknown as { __zip?: unknown; __shotReady?: boolean; __bakes?: unknown }
    w.__zip = { sy: z.sy, cx: L.cx, U, yTop: L.yTop, yBot: L.yBot }
    w.__bakes = bakes
    w.__shotReady = true
  }
  const shotName = DEV ? Q.get('shot') : null
  if (shotName) shot(shotName)

  return {
    dispose() {
      stop()
      disposeCanvas()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
    },
  }
}
