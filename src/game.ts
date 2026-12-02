// Zip It: game loop, input, the zip model (relative drag, coasting, the end stops, the spring-apart, the outer
// layer swinging back), the snag, "Mum's coming", the portals, GA and the dev ?shot= states.
import { type Bake, type Layout, LAYERS, ZIPPED, bakeLayer, clamp, easeOutCubic, layoutFor } from './scene'
import { type Ctx, type View, HAIRS, drawFrame, drawLabel, drawPack, drawZip, hairAt, labelY, packCorner, springAt, zipState } from './render'
import { haptic, runLoop, setupCanvas } from './engine/juice'
import { sfx } from './sfx'
import { act, track } from './analytics'
import { list } from './i18n'
import { offer } from './share'

export type LineId = 'zip_base' | 'zip_snag' | 'zip_chin' | 'zip_r50'

export interface GameEvents {
  onFirst: () => void
  /** The thermal top is showing (true) or a layer is back on (false). */
  onBase: (at: boolean) => void
  /** Runs this session (one end stop to the other). */
  onRuns: (n: number) => void
  /** A deadpan line (App holds them to one per 8 s). */
  onLine: (id: LineId) => void
  /** Share peaks: the base reached (quiet after the first), the first re-dress and run 50 (quiet). */
  onPeak: (quiet: boolean) => void
  /** "Mum's coming" is running or done. */
  onAuto?: (running: boolean) => void
}

export interface GameApi {
  dispose: () => void
  /** "Mum's coming": the four layers swing in and zip themselves, innermost first. */
  mum: () => void
  /** Numbers for the card: runs, fastest teeth per second, snags, layers. */
  data: () => { n: number; f: number; s: number; l: number }
  /** A wide picture for the card: the base laid flat, the four labels and the three heat packs. */
  snap: () => HTMLCanvasElement | null
}

const DEV = import.meta.env.DEV
const Q = new URLSearchParams(location.search)
const DEG = Math.PI / 180
const FONT = '"PingFang SC","Hiragino Sans","Noto Sans SC","Noto Sans JP",ui-sans-serif,system-ui,sans-serif'
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

type Mode = 'idle' | 'drag' | 'coast' | 'spring' | 'back' | 'auto'

export function startGame(canvas: HTMLCanvasElement, ev: GameEvents): GameApi {
  let L!: Layout
  let bakes: Bake[] = []
  let C!: Ctx
  const closed: (HTMLCanvasElement | null)[] = []
  const view: View = { layer: 0, z: zipState(layoutFor(1, 1, 1)), labelT: [-1, -1, -1, -1], packLift: [0, 0, 0], shiver: 0, hairs: 7, packTap: [1e9, 1e9, 1e9] }
  let dirty = true
  let frozen = false

  /** The layer under the active one, zipped, cached as one image. */
  const beneath = (i: number) => {
    if (!closed[i]) {
      const c = document.createElement('canvas')
      c.width = Math.round(L.w * L.dpr)
      c.height = Math.round(L.h * L.dpr)
      const ctx = c.getContext('2d')!
      drawZip({ ...C, ctx, hairs: view.hairs }, i, zipState(L), -1)
      closed[i] = c
    }
    return closed[i]
  }

  const { dispose: disposeCanvas } = setupCanvas(canvas, (s) => {
    const was = L ? (view.z.sy - L.yTop) / (L.yBot - L.yTop) : 0
    L = layoutFor(s.w, s.h, s.dpr)
    bakes = LAYERS.map((id) => bakeLayer(L, id))
    closed.length = 0
    C = { ctx: s.ctx, L, bakes, care: list('zip_care'), font: FONT, hairs: view.hairs }
    view.z.sy = L.yTop + clamp(was, 0, 1) * (L.yBot - L.yTop)
    dirty = true
  })
  const T = () => L.yBot - L.yTop

  // ---------- session numbers ----------
  let runs = 0
  let lastEnd: 'top' | 'bot' = 'top'
  let peakTps = 0
  let snags = 0
  let deepest = 0
  let layerOpens = 0
  let baseN = 0
  let redressN = 0
  let playAt = 0
  let wasBase = false
  let mumPressed = false
  let mumSnagDone = false
  const secs = () => (playAt ? Math.round((performance.now() - playAt) / 1000) : 0)
  const ga = (e: string, p: Record<string, number | string> = {}) => {
    track(e, p)
    if (DEV) ((window as unknown as { __ga?: unknown[] }).__ga ??= []).push([e, p])
  }

  // ---------- motion state ----------
  let mode: Mode = 'idle'
  let v = 0 // slider speed px/s, + down
  let coastFromBox = false
  let springT = 0
  let backT = 0
  let stopT = 1e9 // ms since the top stop (rebound and shiver)
  let tabW = 0 // tab angular speed
  let teethAcc = 0 // teeth under the finger since the last haptic tick
  let lastTick = 0
  const samples: [number, number][] = [] // [ms, finger y]

  interface Drag {
    id: number
    y0: number
    sy0: number
    x: number
    y: number
    dead: boolean
    t0: number
    x0: number
    yy0: number
  }
  let drag: Drag | null = null

  // ---------- the snag ----------
  let closingRuns = 0
  let lastSnagRun = -99
  let armed = false
  let snagY = 0
  let snag: { at: number; t0: number; pulls: number; over: boolean; auto: number } | null = null
  let pinchOut = -1 // ms since freed (the lining flicks out)

  const pickArm = (auto: boolean) => {
    closingRuns++
    if (auto) armed = !mumSnagDone
    else armed = (snags === 0 && closingRuns === 4) || (closingRuns - lastSnagRun >= 6 && Math.random() < 1 / 8)
    snagY = L.yBot - (auto ? 2 / 3 : 0.55 + Math.random() * 0.15) * T()
  }

  // ---------- end stops ----------
  const endRun = (end: 'top' | 'bot') => {
    if (lastEnd !== end) {
      runs++
      act('zip')
      ev.onRuns(runs)
      if (runs === 50) {
        ev.onLine('zip_r50')
        ev.onPeak(true)
      }
    }
    lastEnd = end
  }

  const startSpring = (coast: boolean) => {
    mode = 'spring'
    springT = 0
    coastFromBox = coast
    v = 0
    if (drag) drag.dead = true
    endRun('bot')
    sfx.box(view.layer)
    window.setTimeout(() => sfx.swish(view.layer), 60)
    haptic([8, 30, 16])
    view.labelT[view.layer] = 0
  }

  const finishSpring = () => {
    const i = view.layer
    layerOpens++
    deepest = Math.max(deepest, i + 1)
    act('layer')
    ga('layer_open', { layer: LAYERS[i], n: layerOpens, secs: secs(), coast: coastFromBox ? 1 : 0 })
    view.layer++
    view.z = zipState(L)
    lastEnd = 'top'
    mode = 'idle'
    if (view.layer >= ZIPPED) {
      baseN++
      wasBase = true
      ga('base_reached', { n: baseN, secs: secs(), zips: runs })
      ev.onBase(true)
      ev.onLine('zip_base')
      ev.onPeak(baseN > 1)
    }
  }

  /** The layer outside the active one swings back in, open, its slider at the box. */
  const startBack = () => {
    const i = view.layer - 1
    if (i < 0) return
    if (view.layer >= ZIPPED) ev.onBase(false)
    view.layer = i
    view.z = { ...zipState(L), sy: L.yBot, springL: 1, springR: 1, straightL: 1, straightR: 1 }
    view.labelT[i] = -1
    mode = 'back'
    backT = 0
    v = 0
    sfx.swish(i)
  }

  const finishBack = () => {
    const z = view.z
    z.springL = z.springR = -1
    z.straightL = z.straightR = 0
    lastEnd = 'bot'
    sfx.engage(view.layer)
    haptic(8)
    if (view.layer === 0) pickArm(false)
    mode = drag && !drag.dead ? 'drag' : 'idle'
    if (drag) {
      drag.y0 = drag.y
      drag.sy0 = z.sy
    }
  }

  const topStop = (speed: number) => {
    endRun('top')
    armed = false
    if (speed > 300) {
      stopT = 0
      sfx.clack(view.layer)
      haptic(14)
      if (view.layer === 0 && speed > 1500) ev.onLine('zip_chin')
    }
    if (view.layer === 0 && wasBase) {
      wasBase = false
      redressN++
      act('redress')
      ga('redress', { n: redressN, auto: mumPressed ? 1 : 0 })
      if (redressN === 1) ev.onPeak(true)
      mumPressed = false
    }
  }

  /** Moves the active slider toward `target` (CSS y of the shield top). */
  const slide = (target: number, finger: boolean) => {
    const z = view.z
    const prev = z.sy
    if (snag) {
      const stop = snag.at
      if (target < stop) {
        // pulling harder does not free it: it creeps 0.4 tooth at most; the cloth puckers; it creaks
        const ten = Math.min(3 * L.U, stop - target)
        z.snag = ten
        z.sy = stop - 0.4 * L.P * (ten / (3 * L.U))
        z.tabStretch = 1 + 0.12 * (ten / (3 * L.U))
        if (ten > 2 * L.U && !snag.over) {
          snag.over = true
          snag.pulls++
        }
        if (ten < 1 * L.U) snag.over = false
        sfx.creak(ten / (3 * L.U))
      } else {
        z.snag = 0
        z.tabStretch = 1
        z.sy = Math.min(target, L.yBot)
        sfx.creak(0)
        if (target >= stop + 3 * L.P) {
          // backing down 3 teeth frees it
          snags++
          lastSnagRun = closingRuns
          act('snag')
          ga('snag', { n: snags, ms: Math.round(performance.now() - snag.t0), pulls: snag.pulls, auto: snag.auto })
          if (snag.auto) mumSnagDone = true
          snag = null
          armed = false
          z.snag = -1
          pinchOut = 0
          sfx.release()
          haptic(8)
        }
      }
      dirty = true
      return
    }
    // entering the snag band from below, closing, on the puffer
    if (view.layer === 0 && target < prev) {
      if (armed && prev >= snagY && target < snagY) {
        z.sy = snagY
        snag = { at: snagY, t0: performance.now(), pulls: 0, over: false, auto: mode === 'auto' ? 1 : 0 }
        z.snag = 0
        z.pinch = 1
        v = 0
        sfx.thud()
        haptic(18)
        if (snags === 0) ev.onLine('zip_snag')
        if (mode === 'coast' || mode === 'auto') mode = 'idle'
        if (drag) {
          drag.y0 = drag.y
          drag.sy0 = snagY
        }
        dirty = true
        return
      }
    }
    z.sy = clamp(target, L.yTop, L.yBot)
    if (finger) {
      const teeth = Math.abs(z.sy - prev) / L.P
      teethAcc += teeth
      const now = performance.now()
      if (teethAcc >= 3 && now - lastTick > 35) {
        teethAcc = 0
        lastTick = now
        haptic(4)
      }
    }
    if (z.sy <= L.yTop && prev > L.yTop) topStop(Math.abs(v))
    if (z.sy >= L.yBot && prev < L.yBot) startSpring(!finger)
    dirty = true
  }

  // ---------- input ----------
  let first = true
  const pivot = () => [L.cx, view.z.sy + 1.95 * L.U]
  const tabTarget = () => {
    if (!drag || drag.dead) return clamp(-0.02 * v * DEG, -60 * DEG, 60 * DEG)
    const [px, py] = pivot()
    return clamp(Math.atan2(drag.x - px, drag.y - py), -150 * DEG, 150 * DEG)
  }
  const down = (e: PointerEvent) => {
    if (frozen) return
    sfx.unlock()
    if (first) {
      first = false
      playAt = performance.now()
      ev.onFirst()
    }
    canvas.setPointerCapture?.(e.pointerId)
    const busy = mode === 'spring' || mode === 'back' || mode === 'auto'
    drag = { id: e.pointerId, y0: e.clientY, sy0: view.z.sy, x: e.clientX, y: e.clientY, dead: busy, t0: performance.now(), x0: e.clientX, yy0: e.clientY }
    samples.length = 0
    samples.push([performance.now(), e.clientY])
    if (!busy && view.layer < ZIPPED) {
      // the tab flips toward the finger and the slider seats, in this frame
      mode = 'drag'
      v = 0
      view.z.tabLift = 1
      view.z.tabA = tabTarget()
      tabW = 0
      sfx.seat(view.layer)
      haptic(6)
      if (snag) drag.sy0 = view.z.sy
    }
    dirty = true
  }
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    drag.x = e.clientX
    drag.y = e.clientY
    const now = performance.now()
    samples.push([now, e.clientY])
    while (samples.length > 2 && now - samples[0][0] > 60) samples.shift()
    if (drag.dead || mode !== 'drag') {
      // at the base (or on a closed layer, below), pulling up brings the outer layer back
      if (!drag.dead && view.layer >= ZIPPED && drag.yy0 - e.clientY > 1.2 * L.U) startBack()
      dirty = true
      return
    }
    const target = drag.sy0 + (e.clientY - drag.y0)
    if (target < L.yTop - 1.2 * L.U && view.layer > 0 && !snag && view.z.sy <= L.yTop + 0.5) {
      startBack()
      return
    }
    const dt = Math.max(1, now - (samples.length > 1 ? samples[samples.length - 2][0] : now - 16)) / 1000
    const prev = view.z.sy
    slide(target, true)
    v = (view.z.sy - prev) / dt
    peakTps = Math.max(peakTps, Math.round((2 * Math.abs(velocity())) / L.P))
  }
  const velocity = () => {
    if (samples.length < 2) return 0
    const [t0, y0] = samples[0]
    const [t1, y1] = samples[samples.length - 1]
    return t1 - t0 > 4 ? ((y1 - y0) / (t1 - t0)) * 1000 : 0
  }
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    const d = drag
    drag = null
    view.z.tabLift = 0
    const quick = performance.now() - d.t0 < 250 && Math.hypot(e.clientX - d.x0, e.clientY - d.yy0) < 8
    if (quick) tap(e.clientX, e.clientY)
    if (mode === 'drag') {
      v = snag ? 0 : velocity()
      mode = Math.abs(v) > 40 ? 'coast' : 'idle'
      if (snag) {
        view.z.snag = 0
        view.z.tabStretch = 1
        sfx.creak(0)
        // let go on a snag: the slider settles back on the stop
        view.z.sy = snag.at
      }
    }
    dirty = true
  }

  /** A tap (under 8 px, under 250 ms): a cat hair on the fleece, or a heat pack's peeling corner. */
  const tap = (x: number, y: number) => {
    const U = L.U
    if (view.layer >= ZIPPED) {
      for (let k = 0; k < 3; k++) {
        const [cx, cy] = packCorner(L, k)
        if (Math.hypot(x - cx, y - cy) < 2.2 * U) {
          view.packTap[k] = 0
          sfx.crinkle()
          haptic(5)
          offer('zip', 'pack', () => packCorner(L, k))
          return
        }
      }
      return
    }
    // the fleece shows when it is active, or through the puffer's opening
    const fleece = view.layer === 1 || (view.layer === 0 && view.z.sy > L.yTop + 0.3 * T())
    if (!fleece || !view.hairs) return
    for (let k = 0; k < HAIRS.length; k++) {
      if (!(view.hairs & (1 << k))) continue
      const [hx, hy] = hairAt(L, k, view.layer === 1 ? 0 : 0)
      if (Math.hypot(x - hx, y - hy) < 3 * U) {
        view.hairs &= ~(1 << k)
        C.hairs = view.hairs
        closed[1] = null
        sfx.click(5200, 0.05)
        offer('zip', 'hair', () => [hx, hy] as const)
        dirty = true
        return
      }
    }
  }

  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  // ---------- "Mum's coming" ----------
  let auto: { i: number; phase: 'swing' | 'zip'; t: number } | null = null
  const mum = () => {
    if (view.layer < ZIPPED || mode === 'auto') return
    sfx.unlock()
    mumPressed = true
    ev.onBase(false)
    ev.onAuto?.(true)
    auto = { i: ZIPPED - 1, phase: 'swing', t: 0 }
    mode = 'auto'
    view.layer = auto.i
    view.z = { ...zipState(L), sy: L.yBot, springL: 1, springR: 1, straightL: 1, straightR: 1 }
    view.labelT[auto.i] = -1
    sfx.swish(auto.i)
    dirty = true
  }
  const stepAuto = (ms: number) => {
    if (!auto) return
    const a = auto
    a.t += ms
    const z = view.z
    const SW = REDUCED ? 200 : 300
    if (a.phase === 'swing') {
      const p = 1 - easeOutCubic(clamp(a.t / SW, 0, 1))
      z.springL = z.springR = p
      z.straightL = z.straightR = p
      if (a.t >= SW) {
        z.springL = z.springR = -1
        z.straightL = z.straightR = 0
        sfx.engage(a.i)
        lastEnd = 'bot'
        a.phase = 'zip'
        a.t = 0
        if (a.i === 0) pickArm(true)
      }
      return
    }
    // zip itself up in 380 ms, in its own voice
    const prev = z.sy
    const p = clamp(a.t / 380, 0, 1)
    const target = L.yBot - (p * p * (3 - 2 * p)) * T()
    v = ((target - prev) / Math.max(1, ms)) * 1000
    slide(target, false)
    if (snag) {
      // caught: Mum is on her way; free it by hand
      auto = null
      ev.onAuto?.(false)
      return
    }
    if (z.sy <= L.yTop) {
      if (a.i === 0) {
        auto = null
        mode = 'idle'
        v = 0
        ev.onAuto?.(false)
        return
      }
      a.i--
      a.phase = 'swing'
      a.t = 0
      view.layer = a.i
      view.z = { ...zipState(L), sy: L.yBot, springL: 1, springR: 1, straightL: 1, straightR: 1 }
      view.labelT[a.i] = -1
      v = 0
      sfx.swish(a.i)
    }
  }

  // ---------- the loop ----------
  let lastSy = view.z.sy
  const stop = runLoop((dt) => {
    if (frozen) {
      if (dirty) drawFrame(C, view, beneath)
      dirty = false
      return
    }
    const ms = dt * 1000
    const z = view.z
    // labels of parked layers keep swinging out
    for (let i = 0; i < ZIPPED; i++) if (view.labelT[i] >= 0 && view.labelT[i] < 400 && i !== view.layer) (view.labelT[i] += ms), (dirty = true)
    for (let k = 0; k < 3; k++)
      if (view.packTap[k] < 400) {
        view.packTap[k] += ms
        const p = view.packTap[k] / 400
        view.packLift[k] = Math.sin(Math.PI * Math.min(1, p * 1.6)) * (1 - p) * 1.2
        dirty = true
      } else view.packLift[k] = 0
    if (mode === 'coast') {
      const a = -Math.sign(v) * (900 + 1.2 * Math.abs(v))
      const nv = v + a * dt
      const prev = z.sy
      if (Math.sign(nv) !== Math.sign(v) || Math.abs(nv) < 20) {
        v = 0
        mode = 'idle'
      } else {
        v = nv
        slide(z.sy + v * dt, false)
        peakTps = Math.max(peakTps, Math.round((2 * Math.abs(v)) / L.P))
        if (z.sy <= L.yTop && prev > L.yTop) {
          v = 0
          if (mode === 'coast') mode = 'idle'
        }
      }
    }
    if (mode === 'spring') {
      springT += ms
      const [eL, fL] = springAt(REDUCED ? springT * 1.4 : springT)
      const [eR, fR] = springAt((REDUCED ? springT * 1.4 : springT) - 40)
      z.springL = eL
      z.straightL = fL
      z.springR = eR
      z.straightR = fR
      view.labelT[view.layer] = springT
      if (springT >= 460) finishSpring()
      dirty = true
    }
    if (mode === 'back') {
      backT += ms
      const p = 1 - easeOutCubic(clamp(backT / 300, 0, 1))
      z.springL = z.springR = p
      z.straightL = z.straightR = p
      if (backT >= 300) finishBack()
      dirty = true
    }
    if (mode === 'auto') {
      stepAuto(ms)
      dirty = true
    }
    // the lining flicks out when freed
    if (pinchOut >= 0) {
      pinchOut += ms
      z.pinch = Math.max(0, 1 - pinchOut / 150)
      if (pinchOut > 150) pinchOut = -1
      dirty = true
    }
    // top stop: a 0.3 U rebound in 120 ms, the collar shivers 0.1 U for 160 ms
    if (stopT < 200) {
      stopT += ms
      const r = stopT < 120 ? Math.sin((Math.PI * stopT) / 120) * 0.3 * L.U : 0
      if (mode !== 'drag' && view.z.sy <= L.yTop + 0.3 * L.U + 0.01) view.z.sy = L.yTop + r
      view.shiver = REDUCED || stopT > 160 ? 0 : Math.sin(stopT * 0.2) * 0.1 * L.U * (1 - stopT / 160)
      dirty = true
    }
    // the tab: a spring toward the finger while held, a pendulum trailing the motion after
    const held = !!drag && !drag.dead && mode === 'drag'
    const target = tabTarget()
    const fr = held ? 6 : 2.2
    const zeta = held ? 0.5 : 0.18
    const w0 = 2 * Math.PI * fr
    const acc = -w0 * w0 * (z.tabA - target) - 2 * zeta * w0 * tabW
    tabW += acc * dt
    z.tabA = clamp(z.tabA + tabW * dt, -150 * DEG, 150 * DEG)
    if (Math.abs(tabW) > 0.02 || Math.abs(z.tabA - target) > 0.002) dirty = true
    // the voice follows the slider's real speed
    const sv = (z.sy - lastSy) / Math.max(dt, 0.001)
    lastSy = z.sy
    if (mode === 'spring' || mode === 'back' || snag) sfx.zip(0, view.layer, L.P, dt)
    else sfx.zip(sv, view.layer, L.P, dt)
    if (dirty) drawFrame(C, view, beneath)
    dirty = false
  })

  // ---------- session end ----------
  const hide = () => {
    sfx.hush()
    if (runs > 0 || deepest > 0) ga('session_zips', { zips: runs, layers: deepest, peak: peakTps, snags, secs: secs() })
  }
  addEventListener('pagehide', hide)
  const vis = () => document.hidden && sfx.hush()
  document.addEventListener('visibilitychange', vis)

  // ---------- the card's picture: the base laid flat ----------
  const snap = (): HTMLCanvasElement | null => {
    if (!L) return null
    const k = 2
    const W = 780
    const H = 364
    const c = document.createElement('canvas')
    c.width = W * k
    c.height = H * k
    const g = c.getContext('2d')!
    // the thermal top, tiled across
    const base = bakes[ZIPPED]
    const sy = labelY(L, 0) - 1.2 * L.U
    for (let x = 0; x < W; x += L.half) g.drawImage(base.tex, (L.half * 0.4) * base.ts, sy * base.ts, L.half * base.ts, H * base.ts, x * k, 0, L.half * k + 1, H * k)
    const U = L.U * 1.3
    const SL = { ...L, dpr: k, U }
    const S: Ctx = { ...C, ctx: g, L: SL }
    // the slivers: four zip edges on each side, outermost at the edge
    for (let i = ZIPPED - 1; i >= 0; i--) {
      g.setTransform(k, 0, 0, k, 0, 0)
      const st = bakes[i].style!
      for (const side of [-1, 1]) {
        const x = side < 0 ? 0.7 * U * i : W - 0.7 * U * (i + 1)
        g.fillStyle = st.tape
        g.fillRect(x, 0, 0.7 * U, H)
        for (let y = 0.15 * U; y < H; y += 0.5 * U) {
          g.fillStyle = st.lo
          g.fillRect(x + 0.2 * U, y + 0.06 * U, 0.34 * U, 0.3 * U)
          g.fillStyle = st.face
          g.fillRect(x + 0.18 * U, y, 0.34 * U, 0.28 * U)
        }
      }
    }
    // left: the four care labels, stacked, poking out from the slivers
    for (let i = 0; i < ZIPPED; i++) drawLabel(S, i, 0.7 * U * ZIPPED + 0.2 * U, 0.4 * U + i * ((H - 3.4 * U) / 3), 1e9)
    // right: the three heat packs in a row
    for (let p = 0; p < 3; p++) drawPack(S, p, 0, [W * 0.5 + p * 6.4 * U, H / 2 + (p - 1) * 0.5 * U])
    return c
  }

  // ---------- dev: ?shot=<name> sets the state directly and freezes ----------
  const shot = (name: string) => {
    frozen = true
    const z = view.z
    const U = L.U
    // dev: the same state on an inner layer (the ones above it parked)
    if (Q.get('layer')) {
      view.layer = Number(Q.get('layer'))
      view.labelT = view.labelT.map((t, k) => (k < view.layer ? 1e9 : t))
    }
    if (name === 'half') {
      z.sy = L.yTop + 0.5 * T()
      const [px, py] = pivot()
      z.tabA = Math.atan2(L.cx + 3 * U - px, z.sy + 9 * U - py)
      z.tabLift = 1
    } else if (name === 'sprung') {
      const t = Number(Q.get('t')) || 120
      z.sy = L.yBot
      ;[z.springL, z.straightL] = springAt(t)
      ;[z.springR, z.straightR] = springAt(t - 40)
      z.tabA = 18 * DEG
      view.labelT[0] = t
    } else if (name === 'snag') {
      z.sy = L.yBot - 0.62 * T()
      z.snag = 2.4 * U
      z.pinch = 1
      const [px, py] = pivot()
      z.tabA = clamp(Math.atan2(L.cx + 6 * U - px, z.sy - 2.5 * U - py), -150 * DEG, 150 * DEG)
      z.tabLift = 1
      z.tabStretch = 1.1
    } else if (name === 'base' || name === 'card') {
      view.layer = ZIPPED
      view.labelT = [1e9, 1e9, 1e9, 1e9]
      if (name === 'base') ev.onBase(true)
    } else if (name === 'og') {
      z.sy = L.yTop + 0.45 * T()
      z.tabA = -35 * DEG
      z.tabLift = 1
    } else {
      z.tabA = 3 * DEG
    }
    drawFrame(C, view, beneath)
    const w = window as unknown as { __zip?: unknown; __shotReady?: boolean; __card?: string; __zipPerf?: number }
    if (Q.get('perf')) {
      // dev: one frame of this state, drawn and rasterised (ms, mean of 60)
      const t0 = performance.now()
      for (let n = 0; n < 60; n++) {
        drawFrame(C, view, beneath)
        C.ctx.getImageData(0, 0, 1, 1)
      }
      w.__zipPerf = (performance.now() - t0) / 60
    }
    w.__zip = { sy: z.sy, cx: L.cx, U, yTop: L.yTop, yBot: L.yBot }
    if (name === 'card') {
      runs = 37
      peakTps = 426
      snags = 1
      void import('./card').then(async (m) => {
        const card = await m.makeCard('zip', { snap: snap(), data: { n: 37, f: 426, s: 1, l: 4 } })
        w.__card = card.canvas.toDataURL('image/png')
        const ctx = C.ctx
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.fillStyle = '#1B1614'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        const kk = Math.min(canvas.width / card.canvas.width, canvas.height / card.canvas.height)
        ctx.drawImage(card.canvas, (canvas.width - card.canvas.width * kk) / 2, (canvas.height - card.canvas.height * kk) / 2, card.canvas.width * kk, card.canvas.height * kk)
        w.__shotReady = true
      })
      return
    }
    w.__shotReady = true
  }
  const shotName = DEV ? Q.get('shot') : null
  if (shotName) shot(shotName)
  if (DEV) (window as unknown as { __zipApi?: unknown }).__zipApi = { view, mode: () => mode, runs: () => runs }

  return {
    dispose() {
      stop()
      disposeCanvas()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', vis)
    },
    mum,
    data: () => ({ n: runs, f: peakTps, s: snags, l: deepest }),
    snap,
  }
}
