// Zip It: one frame. The active layer is drawn as cloth strips placed by arc length along the curved
// opening (render plan fixes 1 to 3); teeth ride the same curve; the layer beneath is a cached closed image.
import { type Bake, type Layout, type ZipStyle, LINING, ZIP, ZIPPED, clamp, easeOutBack, easeOutCubic, lerp, rng, shade, smooth } from './scene'

const DEG = Math.PI / 180

/** The state of one zipped layer: everything a frame needs, nothing it has to remember. */
export interface ZipState {
  /** Shield top (CSS px): L.yTop zipped, L.yBot fully open. */
  sy: number
  /** How far each half is toward its parked sliver (0 open in place, 1 parked, over 1 overshoot); -1 when the
   *  layer is not springing apart or swinging back. */
  springL: number
  springR: number
  /** How far each half's curved edge has straightened (0..1). */
  straightL: number
  straightR: number
  /** Pull tab: angle (0 = hanging down, + toward +x), lift 0..1, length stretch (1 = rest). */
  tabA: number
  tabLift: number
  tabStretch: number
  /** Snag: tension in px (finger travel past the stop, up to 3 U); -1 when not caught. */
  snag: number
  /** Lining in the slider's mouth, 0..1 (it flicks out when freed). */
  pinch: number
}

/** The spring-apart at t ms (one half): ease-out-back over 420 ms, the edge straight after 150 ms. */
export const springAt = (t: number): [number, number] => (t < 0 ? [0, 0] : [easeOutBack(clamp(t / 420, 0, 1), 1.2), clamp(t / 150, 0, 1)])

export interface View {
  /** Active layer 0..3, or 4 for the thermal top (nothing zipped). */
  layer: number
  z: ZipState
  /** ms since each layer's spring-apart began (its label swing); index by layer. */
  labelT: number[]
  /** Heat packs: corner lift 0..1 each. */
  packLift: number[]
  /** Collar shiver at the top stop, px. */
  shiver: number
  /** Cat hairs on the fleece still there (bit k). */
  hairs: number
  /** Heat pack corner taps: ms since the last tap per pack (the corner lifts 10 degrees and drops). */
  packTap: number[]
}

export const zipState = (L: Layout): ZipState => ({ sy: L.yTop, springL: -1, springR: -1, straightL: 0, straightR: 0, tabA: 0, tabLift: 0, tabStretch: 1, snag: -1, pinch: 0 })

/** Screen x of a parked layer's inner edge (its sliver), left and right. */
export const sliverX = (L: Layout, i: number): [number, number] => [L.colL + 0.7 * L.U * (i + 1), L.colR - 0.7 * L.U * (i + 1)]

/** Label rows: 22%, 34%, 46% and 58% of the track, from the top. */
export const labelY = (L: Layout, i: number) => L.yTop + [0.22, 0.34, 0.46, 0.58][i] * (L.yBot - L.yTop)

/** The half-gap g (centre line to tooth line) at screen y, for one half of the active layer. */
export function gapFn(L: Layout, st: ZipStyle, z: ZipState, i: number, side: -1 | 1): (y: number) => number {
  const { U, P } = L
  const G = st.G * U
  const g0 = 0.45 * U
  const open = (y: number) => {
    // above the top stop the collar carries on straight
    const d = z.sy - Math.max(y, L.yTop)
    if (d <= 0) return 0
    // the two teeth at the shield's shoulders are only part-way open
    const m = 0.3 + 0.7 * smooth(0.5 * P, 2 * P, d)
    return m * (g0 + (G - g0) * (1 - Math.exp(-d / (4 * U))))
  }
  const e = side < 0 ? z.springL : z.springR
  if (e < 0) return open
  const f = side < 0 ? z.straightL : z.straightR
  const [xl, xr] = sliverX(L, i)
  const target = side < 0 ? L.cx - xl : xr - L.cx
  return (y: number) => lerp(open(y) * (1 - f) + G * f, target, e)
}

/** The tooth line of one half, integrated up from the box by arc length. */
interface Curve {
  y: Float32Array
  g: Float32Array
  s: Float32Array
  n: number
  gf: (y: number) => number
}

function buildCurve(L: Layout, gf: (y: number) => number, sMax: number): Curve {
  const N = Math.ceil(L.h + 40 * L.U)
  const y = new Float32Array(N)
  const g = new Float32Array(N)
  const s = new Float32Array(N)
  let n = 0
  let yy = L.yB
  let gg = gf(yy)
  let ss = 0
  y[0] = yy
  g[0] = gg
  s[0] = 0
  n = 1
  while (ss < sMax && n < N) {
    yy -= 1
    const g2 = gf(yy)
    ss += Math.hypot(1, g2 - gg)
    gg = g2
    y[n] = yy
    g[n] = gg
    s[n] = ss
    n++
  }
  return { y, g, s, n, gf }
}

/** Screen y, half-gap and slope dg/dy of the tooth line at material arc length sg (sg < 0: below the box). */
function at(L: Layout, c: Curve, sg: number): [number, number, number] {
  if (sg <= 0) {
    const y = L.yB - sg
    return [y, c.gf(y), (c.gf(y + 1) - c.gf(y - 1)) / 2]
  }
  let lo = 0
  let hi = c.n - 1
  if (sg >= c.s[hi]) return [c.y[hi] - (sg - c.s[hi]), c.g[hi], 0]
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (c.s[m] < sg) lo = m
    else hi = m
  }
  const t = (sg - c.s[lo]) / (c.s[hi] - c.s[lo] || 1)
  const y = lerp(c.y[lo], c.y[hi], t)
  const g = lerp(c.g[lo], c.g[hi], t)
  const a = Math.max(0, lo - 1)
  const b = Math.min(c.n - 1, hi + 1)
  const dg = (c.g[b] - c.g[a]) / (c.y[b] - c.y[a] || -1)
  return [y, g, dg]
}

// ---------- small cached sprites ----------

let fadeR: HTMLCanvasElement | null = null
/** A horizontal ramp, opaque black on the left to clear on the right. */
function fade(): HTMLCanvasElement {
  if (fadeR) return fadeR
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 2
  const g = c.getContext('2d')!
  const gr = g.createLinearGradient(0, 0, 64, 0)
  gr.addColorStop(0, 'rgba(0,0,0,1)')
  gr.addColorStop(0.35, 'rgba(0,0,0,0.45)')
  gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 2)
  fadeR = c
  return c
}

// ---------- the active layer ----------

interface Row {
  /** Rest y of the strip's top, and its height. */
  v0: number
  vh: number
  /** Screen y of the strip's middle at the inner edge minus its rest middle. */
  drop: number
  g: number
  /** dg/dy at the row: the strip is skewed by it so the inner edge is a line, not a staircase. */
  dg: number
  k: number
  y: number
}

const NC = 4 // mesh columns across the inner band

/** Strips from the collar down to arc length fromJ * P. Each is at most a pitch tall, and thinner where the
 *  opening curves fast, so neighbouring strips' drops differ by under a pixel and the baffles keep their shape. */
function rows(L: Layout, c: Curve, fromJ: number, toJ: number): Row[] {
  const { P, yB, half, U } = L
  const out: Row[] = []
  const span = half - 0.15 * U
  const drop = (sg: number) => at(L, c, sg)[0] - (yB - sg)
  const end = fromJ * P
  let sg = (toJ + 1) * P
  let d1 = drop(sg)
  while (sg > end + 0.01) {
    let h = Math.min(P, sg - end)
    let d2 = drop(sg - h)
    const dd = Math.abs(d2 - d1)
    if (dd > 0.7 && h > 1.5) {
      h = Math.max(1.5, (h * 0.7) / dd)
      d2 = drop(sg - h)
    }
    const sMid = sg - h / 2
    const [y, g, dg] = at(L, c, sMid)
    const k = Math.max(0.5, 1 - g / span)
    out.push({ v0: yB - sg, vh: h, drop: y - (yB - sMid), g, dg: clamp(dg, -2.5, 2.5), k, y })
    sg -= h
    d1 = d2
  }
  return out
}

/** The drop across the inner band: none at its outer end, all of it at the opening, steepest near the opening. */
const prof = (t: number) => t * t

// ---------- the open half as one warped sheet ----------
// The cloth is drawn through a continuous map from rest (u, v) on the texture to the screen: each row of the
// half slides down by the drop at its arc length, more toward the opening (prof), and is pulled in by k; the
// inner edge rides the tooth line. A triangle mesh draws it (each triangle clipped, its texture placed by one
// affine transform), so the baffles stay whole pillows round the curve instead of strips sheared apart.

/** The fold shadow over the inner 1.4 U of each half and the lit lip on the left (it faces the light), as a
 *  crop of the texture around the centre (u from half - SH to half + SH), drawn over the mesh at the row's
 *  opening. Same cloth, same alpha: nothing shows where there is no cloth (no box above the collar's edge). */
const SH = 3.8 // U: wide enough to hold the inner two mesh columns whole
const shaded = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
function shadeTex(L: Layout, B: Bake): HTMLCanvasElement {
  const got = shaded.get(B.tex)
  if (got) return got
  const { U, half, h } = L
  const ts = B.ts
  const c = document.createElement('canvas')
  c.width = Math.ceil(2 * SH * U * ts)
  c.height = B.tex.height
  const g = c.getContext('2d')!
  const u0 = half - SH * U
  g.drawImage(B.tex, -Math.round(u0 * ts), 0)
  g.globalCompositeOperation = 'source-atop'
  g.setTransform(ts, 0, 0, ts, -Math.round(u0 * ts), 0)
  const F = fade()
  for (const side of [-1, 1] as const) {
    const xe = half + side * 1.15 * U // the cloth's edge, where the tape starts (rest)
    g.globalAlpha = 0.36
    if (side < 0) {
      g.save()
      g.translate(xe, 0)
      g.scale(-1, 1)
      g.drawImage(F, 0, 0, 1.4 * U, h)
      g.restore()
      g.globalAlpha = 0.22
      g.fillStyle = '#fff'
      g.fillRect(xe - 0.14 * U, 0, 0.12 * U, h)
    } else {
      g.drawImage(F, xe, 0, 1.4 * U, h)
    }
  }
  shaded.set(B.tex, c)
  return c
}

/** One textured triangle: rest points (u, v) to screen points (x, y), CSS px; the source rect [s0, s1] in u
 *  and [t0, t1] in v bounds what may be sampled (a little past the triangle inside the sheet, none past its
 *  edges); the clip is pushed out 0.5 device px so neighbours overlap and no seam shows. */
function tri(ctx: CanvasRenderingContext2D, img: CanvasImageSource, ts: number, uo: number, dpr: number, p: number[], s0: number, s1: number, t0: number, t1: number) {
  const [u0, v0, x0, y0, u1, v1, x1, y1, u2, v2, x2, y2] = p
  const du1 = u1 - u0
  const dv1 = v1 - v0
  const du2 = u2 - u0
  const dv2 = v2 - v0
  const det = du1 * dv2 - du2 * dv1
  if (Math.abs(det) < 1e-9) return
  const a = ((x1 - x0) * dv2 - (x2 - x0) * dv1) / det
  const c = ((x2 - x0) * du1 - (x1 - x0) * du2) / det
  const b = ((y1 - y0) * dv2 - (y2 - y0) * dv1) / det
  const d = ((y2 - y0) * du1 - (y1 - y0) * du2) / det
  // the clip: each edge moved out by e (device px), corners mitred, capped
  const X = [x0 * dpr, x1 * dpr, x2 * dpr]
  const Y = [y0 * dpr, y1 * dpr, y2 * dpr]
  const orient = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]) > 0 ? 1 : -1
  const nx: number[] = []
  const ny: number[] = []
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3
    const ex = X[j] - X[i]
    const ey = Y[j] - Y[i]
    const n = Math.hypot(ex, ey) || 1
    nx.push((orient * ey) / n)
    ny.push((-orient * ex) / n)
  }
  const e = 0.5
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const p = (i + 2) % 3 // the edge before vertex i
    const mx = nx[p] + nx[i]
    const my = ny[p] + ny[i]
    const dot = 1 + nx[p] * nx[i] + ny[p] * ny[i]
    const f = Math.min(3, 1 / Math.max(dot, 1e-3))
    const px = X[i] + mx * e * f
    const py = Y[i] + my * e * f
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.clip()
  // texture px -> device px
  ctx.setTransform((a * dpr) / ts, (b * dpr) / ts, (c * dpr) / ts, (d * dpr) / ts, (x0 - a * u0 - c * v0 + a * uo) * dpr, (y0 - b * u0 - d * v0 + b * uo) * dpr)
  const sx = (s0 - uo) * ts
  const sy = t0 * ts
  const sw = (s1 - s0) * ts
  const sh = (t1 - t0) * ts
  if (sw > 0 && sh > 0) ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh)
  ctx.restore()
}

/** The open part of one half, from arc length sTop down to sBot, as a warped mesh; then its fold shadow. */
function cloth(ctx: CanvasRenderingContext2D, L: Layout, B: Bake, c: Curve, side: -1 | 1, sTop: number, sBot: number) {
  const { dpr, half, U, TW, h, P, yB, cx } = L
  const ts = B.ts
  const span = half - 0.15 * U
  const uIn = half + side * 0.15 * U
  const uOut = uIn + side * 7 * U
  // columns, outer seam to inner edge
  const us: number[] = [side < 0 ? 0 : TW, uOut]
  for (let n = 1; n < NC; n++) us.push(lerp(uOut, uIn, n / NC))
  us.push(uIn)
  const ts_: number[] = us.map((u) => clamp((u - uOut) / (uIn - uOut), 0, 1))
  // rows, top to bottom: at most two pitches apart, closer where the map bends (a row's middle may stray
  // at most 0.3 px from the straight line between its ends)
  type R = { v: number; drop: number; k: number; xi: number; g: number }
  const rowAt = (sg: number): R => {
    const [y, g] = at(L, c, sg)
    const v = yB - sg
    return { v, drop: y - v, k: Math.max(0.5, 1 - g / span), xi: cx + side * (g + 0.15 * U), g }
  }
  const rs: R[] = []
  let sg = sTop
  let r = rowAt(sg)
  rs.push(r)
  while (sg > sBot + 0.01) {
    let hh = Math.min(2 * P, sg - sBot)
    let n = rowAt(sg - hh)
    for (let i = 0; i < 6 && hh > 0.5; i++) {
      const mid = rowAt(sg - hh / 2)
      if (Math.abs(mid.drop - (r.drop + n.drop) / 2) < 0.3 && Math.abs(mid.g - (r.g + n.g) / 2) < 0.3) break
      hh /= 2
      n = mid
    }
    sg -= hh
    r = n
    rs.push(r)
  }
  const pt = (R: R, j: number): [number, number] => [R.xi + (us[j] - uIn) * R.k, R.v + R.drop * prof(ts_[j])]
  const m = 1 / ts + 0.6 // source margin past an inner seam of the mesh
  // rows still closed (no gap, no drop) are the texture as it is: one plain copy for each run of them
  const flat = (R: R) => R.g < 1e-4 && Math.abs(R.drop) < 1e-4
  const lo = Math.min(us[0], uIn)
  const hi = Math.max(us[0], uIn)
  const plain = (v0: number, v1: number) => {
    const a = Math.max(0, v0)
    const b = Math.min(h, v1)
    if (b <= a) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.drawImage(B.tex, lo * ts, a * ts, (hi - lo) * ts, (b - a) * ts, cx - half + lo, a, hi - lo, b - a)
  }
  // the fold shadow: over the inner columns the shaded crop is drawn, as strong as the row is open (fully open
  // rows take it instead of the plain cloth; part-open ones take the cloth, then the crop over it, faded)
  const S = shadeTex(L, B)
  const uS = Math.round((half - SH * U) * ts) / ts
  const jS = us.findIndex((u, j) => j > 0 && Math.abs(u - uIn) <= (SH - 0.1) * U)
  const quad = (img: CanvasImageSource, uo: number, A: R, Bq: R, j: number) => {
    const ua = us[j]
    const ub = us[j + 1]
    // past the outer seam and the inner edge there is nothing to sample
    const lo = Math.min(ua, ub)
    const hi = Math.max(ua, ub)
    const s0 = Math.max(uo, lo === 0 || lo === uIn ? lo : lo - m)
    const s1 = hi === TW || hi === uIn ? hi : hi + m
    const tA = Math.max(0, A.v - m)
    const tB = Math.min(h, Bq.v + m)
    const [xa, ya] = pt(A, j)
    const [xb, yb] = pt(A, j + 1)
    const [xc, yc] = pt(Bq, j)
    const [xd, yd] = pt(Bq, j + 1)
    tri(ctx, img, ts, uo, dpr, [ua, A.v, xa, ya, ub, A.v, xb, yb, ua, Bq.v, xc, yc], s0, s1, tA, tB)
    tri(ctx, img, ts, uo, dpr, [ub, A.v, xb, yb, ub, Bq.v, xd, yd, ua, Bq.v, xc, yc], s0, s1, tA, tB)
  }
  let run = -1
  for (let i = 0; i + 1 < rs.length; i++) {
    const A = rs[i]
    const Bq = rs[i + 1]
    const f = flat(A) && flat(Bq)
    if (f && run < 0) run = i
    if (f) continue
    if (run >= 0) {
      plain(rs[run].v, A.v)
      run = -1
    }
    if (Math.max(A.v, Bq.v) < 0 || Math.min(A.v, Bq.v) > h) continue
    const o = clamp((A.g + Bq.g) / 2 / (1.6 * U), 0, 1)
    for (let j = 0; j + 1 < us.length; j++) {
      const sh = j >= jS && o >= 0.02
      if (sh && o >= 0.98) quad(S, uS, A, Bq, j)
      else quad(B.tex, 0, A, Bq, j)
      if (sh && o < 0.98) {
        ctx.globalAlpha = o
        quad(S, uS, A, Bq, j)
        ctx.globalAlpha = 1
      }
    }
  }
  if (run >= 0) plain(rs[run].v, rs[rs.length - 1].v)
}

interface Tooth {
  x: number
  y: number
  a: number
  side: -1 | 1
}

function teeth(L: Layout, c: Curve, side: -1 | 1, out: Tooth[]) {
  const { P, U, yB, yTop, cx } = L
  const off = side < 0 ? 0.25 : 0.75
  for (let m = 0; ; m++) {
    const sg = (m + off) * P
    if (yB - sg < yTop + 0.2 * U) break
    const [y, g, dg] = at(L, c, sg)
    // head direction: toward the centre, tilted with the edge
    const hx = -side
    const hy = side < 0 ? dg : dg
    const n = Math.hypot(hx, hy)
    const ex = cx + side * g
    out.push({ x: ex - (0.28 * U * hx) / n, y: y - (0.28 * U * hy) / n, a: Math.atan2(hy, hx) - (side > 0 ? Math.PI : 0), side })
  }
}

function drawTeeth(ctx: CanvasRenderingContext2D, L: Layout, B: Bake, list: Tooth[]) {
  const { dpr } = L
  const s = dpr / B.ss
  const [tl, tr] = B.teeth!
  list.sort((p, q) => p.y - q.y)
  for (const t of list) {
    const spr = t.side < 0 ? tl : tr
    const cs = Math.cos(t.a) * s
    const sn = Math.sin(t.a) * s
    ctx.setTransform(cs, sn, -sn, cs, t.x * dpr, t.y * dpr)
    ctx.drawImage(spr, -spr.width / 2, -spr.height / 2)
  }
}

/** A small block of the zip's material (top stops, the box, the pin). */
function block(ctx: CanvasRenderingContext2D, st: ZipStyle, x: number, y: number, w: number, h: number, r: number) {
  const gr = ctx.createLinearGradient(x, y, x + w * 0.4, y + h)
  gr.addColorStop(0, st.hi)
  gr.addColorStop(0.4, st.face)
  gr.addColorStop(1, st.lo)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetX = 1.5
  ctx.shadowOffsetY = 2
  ctx.fillStyle = gr
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'
  ctx.lineWidth = 0.6
  ctx.beginPath()
  ctx.moveTo(x + r, y + 0.6)
  ctx.lineTo(x + w - r, y + 0.6)
  ctx.stroke()
}

export interface Ctx {
  ctx: CanvasRenderingContext2D
  L: Layout
  bakes: Bake[]
  /** Cat hairs still on the fleece (bit k). */
  hairs?: number
  /** Care label lines, two per layer. */
  care: readonly string[]
  font: string
}

/** Draws a zipped layer (index i) in state z: halves, teeth, box, slider. `beneathLit` 0..1 is how lit the layer under it is. */
export function drawZip(C: Ctx, i: number, z: ZipState, labelT: number) {
  const { ctx, L } = C
  const B = C.bakes[i]
  const st = B.style!
  const { dpr, U, P, yB, cx, h } = L
  const springing = z.springL >= 0 || z.springR >= 0
  const sMax = yB - L.collarTop + 2 * P
  const gL = gapFn(L, st, z, i, -1)
  const gR = gapFn(L, st, z, i, 1)
  const cL = buildCurve(L, gL, sMax)
  const cR = buildCurve(L, gR, sMax)
  const jTop = Math.ceil((yB - L.collarTop) / P)
  const jBot = -Math.ceil((h - yB) / P) - 1
  // rows below the shield top are meshed and straight: one blit per half
  const jMesh = springing ? jBot : Math.max(jBot, Math.floor((yB - z.sy) / P) - 1)
  const rL = rows(L, cL, jMesh, jTop)
  const rR = rows(L, cR, jMesh, jTop)
  const opening = springing || z.sy > L.yTop + 0.5

  if (opening) {
    // the layer beneath is inside the jacket: a little darker until this one is out of the way
    const e = springing ? clamp(Math.max(0, z.springL), 0, 1) : 0
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = `rgba(20,8,4,${0.16 * (1 - e)})`
    ctx.fillRect(0, 0, L.w, h)
    // inner shadow 1.6 U in from both edges, heavier lower right: each half's silhouette casts a soft
    // shadow into the opening (the silhouette itself is covered by the half a moment later)
    for (const side of [-1, 1] as const) {
      const rr = (side < 0 ? rL : rR).filter((r) => r.v0 > L.collarTop + 0.8 * U)
      if (!rr.length) continue
      const o = 1 - e * 0.7
      ctx.save()
      ctx.beginPath()
      ctx.rect(L.colL, 0, L.colR - L.colL, h)
      ctx.clip()
      ctx.shadowColor = `rgba(10,4,2,${(side < 0 ? 0.62 : 0.42) * o})`
      ctx.shadowBlur = (side < 0 ? 1.3 : 1.0) * U * dpr
      ctx.shadowOffsetX = (side < 0 ? 0.3 : -0.12) * U * dpr
      ctx.shadowOffsetY = 0.35 * U * dpr
      ctx.beginPath()
      const far = side < 0 ? L.cx - L.half : L.cx + L.half
      ctx.moveTo(far, rr[0].y - P)
      for (const r of rr) ctx.lineTo(cx + side * (r.g + 0.1 * U), r.y + r.dg * 0)
      const last = rr[rr.length - 1]
      ctx.lineTo(cx + side * (last.g + 0.1 * U), springing ? h + 2 * U : last.y + P)
      ctx.lineTo(far, springing ? h + 2 * U : last.y + P)
      ctx.closePath()
      ctx.fillStyle = '#140804'
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // this layer's care label: sewn to the inside of the left half, so it is drawn under it
  if (springing && labelT >= 0) {
    const ly = labelY(L, i)
    drawLabel(C, i, cx - gL(ly), ly, labelT)
  }

  // the cloth
  const tex = B.tex
  const ts = B.ts
  if (jMesh > jBot) {
    const yM = yB - jMesh * P
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const lw = L.half - 0.15 * U
    ctx.drawImage(tex, 0, yM * ts, lw * ts, (h - yM) * ts, cx - L.half, yM, lw, h - yM)
    ctx.drawImage(tex, (L.half + 0.15 * U) * ts, yM * ts, lw * ts, (h - yM) * ts, cx + 0.15 * U, yM, lw, h - yM)
  }
  cloth(ctx, L, B, cL, -1, (jTop + 1) * P, jMesh * P)
  cloth(ctx, L, B, cR, 1, (jTop + 1) * P, jMesh * P)

  if (i === 1 && C.hairs) drawHairs(C, C.hairs, gL, gR)

  // the chain: a dark slit behind the meshed teeth, then the teeth
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  if (!springing) {
    ctx.fillStyle = 'rgba(25,12,6,0.85)'
    ctx.fillRect(cx - 0.2 * U, z.sy, 0.4 * U, yB - z.sy)
    ctx.fillStyle = st.tapeLo
    ctx.fillRect(cx - 0.2 * U, yB, 0.4 * U, h - yB)
  }
  const list: Tooth[] = []
  teeth(L, cL, -1, list)
  teeth(L, cR, 1, list)
  drawTeeth(ctx, L, B, list)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  // top stops and the box (left, rides with the slider) and pin (right)
  const sTop = yB - L.yTop + 0.1 * U
  for (const side of [-1, 1] as const) {
    const [y, g] = at(L, side < 0 ? cL : cR, sTop)
    const x = cx + side * g
    block(ctx, st, side < 0 ? x - 0.62 * U : x - 0.02 * U, y - 0.5 * U, 0.64 * U, 0.42 * U, 0.12 * U)
  }
  const gbL = gL(yB)
  const gbR = gR(yB)
  block(ctx, st, cx + gbR + 0.0 * U - 0.05 * U, yB - 0.2 * U, 0.55 * U, 1.3 * U, 0.15 * U)
  block(ctx, st, cx - gbL - 1.2 * U, yB - 0.1 * U, 1.45 * U, 1.05 * U, 0.2 * U)

  // the snag: puckers radiating from the pinch, then the lining in the slider's mouth
  const sx = cx - (springing ? gL(z.sy + 1.5 * U) : 0)
  if (z.snag >= 0) drawPuckers(ctx, L, sx, z.sy, z.snag)
  if (z.pinch > 0.01) drawPinch(ctx, L, sx, z.sy, z.pinch * clamp(0.6 + Math.max(0, z.snag) / (3 * U), 0, 1))
  drawSlider(C, st, sx, z.sy, z)
}

// ---------- three pale cat hairs on the fleece's chest (the cat is elsewhere) ----------

/** Rest positions (from the centre line, in U) of the three hairs: two on the left half, one on the right. */
export const HAIRS: readonly [number, number, number][] = [
  [-2.7, 3.6, 0.5],
  [-3.6, 5.3, -0.7],
  [2.4, 6.6, 2.4],
]

export function hairAt(L: Layout, k: number, g = 0): [number, number] {
  const [hx, hy] = HAIRS[k]
  return [L.cx + hx * L.U + (hx < 0 ? -g : g), L.yTop + hy * L.U]
}

function drawHairs(C: Ctx, mask: number, gL: (y: number) => number, gR: (y: number) => number) {
  const { ctx, L } = C
  const { U, dpr } = L
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineCap = 'round'
  for (let k = 0; k < HAIRS.length; k++) {
    if (!(mask & (1 << k))) continue
    const [, , a] = HAIRS[k]
    const y0 = L.yTop + HAIRS[k][1] * U
    const [x, y] = hairAt(L, k, (HAIRS[k][0] < 0 ? gL : gR)(y0))
    const l = 1.5 * U
    const dx = Math.cos(a) * l
    const dy = Math.sin(a) * l
    ctx.strokeStyle = 'rgba(90,70,50,0.25)'
    ctx.lineWidth = 0.1 * U
    ctx.beginPath()
    ctx.moveTo(x - dx / 2 + 0.06 * U, y - dy / 2 + 0.08 * U)
    ctx.quadraticCurveTo(x + 0.3 * U, y + 0.35 * U, x + dx / 2 + 0.06 * U, y + dy / 2 + 0.08 * U)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(252,250,244,0.95)'
    ctx.lineWidth = 0.07 * U
    ctx.beginPath()
    ctx.moveTo(x - dx / 2, y - dy / 2)
    ctx.quadraticCurveTo(x + 0.3 * U, y + 0.3 * U, x + dx / 2, y + dy / 2)
    ctx.stroke()
  }
}

// ---------- slider and tab ----------

function shieldPath(ctx: CanvasRenderingContext2D, U: number) {
  const W = 2.3 * U
  const H = 3.0 * U
  const Wb = 1.25 * U
  const r = 0.28 * U
  ctx.beginPath()
  ctx.moveTo(-W / 2 + r, 0)
  ctx.lineTo(W / 2 - r, 0)
  ctx.quadraticCurveTo(W / 2, 0, W / 2, r)
  ctx.bezierCurveTo(W / 2, 1.1 * U, Wb / 2 + 0.1 * U, 2.0 * U, Wb / 2, H - 0.5 * U)
  ctx.quadraticCurveTo(Wb / 2, H, 0, H)
  ctx.quadraticCurveTo(-Wb / 2, H, -Wb / 2, H - 0.5 * U)
  ctx.bezierCurveTo(-Wb / 2 - 0.1 * U, 2.0 * U, -W / 2, 1.1 * U, -W / 2, r)
  ctx.quadraticCurveTo(-W / 2, 0, -W / 2 + r, 0)
  ctx.closePath()
}

function metal(ctx: CanvasRenderingContext2D, col: string, x0: number, y0: number, x1: number, y1: number, enamel = false) {
  const gr = ctx.createLinearGradient(x0, y0, x1, y1)
  if (enamel) {
    gr.addColorStop(0, shade(col, 0.4))
    gr.addColorStop(0.3, shade(col, 0.1))
    gr.addColorStop(0.7, col)
    gr.addColorStop(1, shade(col, -0.45))
  } else {
    gr.addColorStop(0, shade(col, 0.6))
    gr.addColorStop(0.28, shade(col, 0.1))
    gr.addColorStop(0.5, shade(col, -0.12))
    gr.addColorStop(0.64, shade(col, 0.35))
    gr.addColorStop(1, shade(col, -0.5))
  }
  return gr
}

function tabPath(ctx: CanvasRenderingContext2D, U: number, len: number) {
  const w = 1.3 * U
  const top = -0.55 * U
  ctx.beginPath()
  ctx.moveTo(-w * 0.36, top)
  ctx.lineTo(w * 0.36, top)
  ctx.quadraticCurveTo(w * 0.42, top + 0.5 * U, w / 2, top + 1.1 * U)
  ctx.lineTo(w / 2, len - 0.5 * U)
  ctx.quadraticCurveTo(w / 2, len, 0, len)
  ctx.quadraticCurveTo(-w / 2, len, -w / 2, len - 0.5 * U)
  ctx.lineTo(-w / 2, top + 1.1 * U)
  ctx.quadraticCurveTo(-w * 0.42, top + 0.5 * U, -w * 0.36, top)
  ctx.closePath()
}

function drawSlider(C: Ctx, st: ZipStyle, x: number, y: number, z: ZipState) {
  const { ctx, L } = C
  const { dpr, U } = L
  const enamel = st.kind === 'coil'
  ctx.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr)
  // contact shadow
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 0.3 * U * dpr
  ctx.shadowOffsetX = 0.15 * U * dpr
  ctx.shadowOffsetY = 0.22 * U * dpr
  shieldPath(ctx, U)
  ctx.fillStyle = metal(ctx, st.slider, -1.15 * U, 0, 1.15 * U, 3 * U, enamel)
  ctx.fill()
  ctx.restore()
  // bevel: light upper left, dark lower right
  ctx.save()
  shieldPath(ctx, U)
  ctx.clip()
  const bv = ctx.createLinearGradient(-1.15 * U, 0, 1.15 * U, 3 * U)
  bv.addColorStop(0, 'rgba(255,255,255,0.8)')
  bv.addColorStop(0.45, 'rgba(255,255,255,0.1)')
  bv.addColorStop(0.55, 'rgba(0,0,0,0.1)')
  bv.addColorStop(1, 'rgba(0,0,0,0.55)')
  ctx.strokeStyle = bv
  ctx.lineWidth = 0.28 * U
  ctx.stroke()
  // the mouth: two channels where the rows go in, a wedge between them
  for (const s of [-1, 1]) {
    const mg = ctx.createLinearGradient(0, 0, 0, 0.34 * U)
    mg.addColorStop(0, 'rgba(10,6,4,0.85)')
    mg.addColorStop(1, 'rgba(10,6,4,0)')
    ctx.fillStyle = mg
    ctx.beginPath()
    ctx.ellipse(s * 0.52 * U, 0, 0.34 * U, 0.3 * U, 0, 0, Math.PI)
    ctx.fill()
  }
  ctx.restore()
  // the tab hangs from the bridge
  const lift = z.tabLift
  const fl = 0.55 + 0.45 * Math.cos(60 * DEG * lift)
  const len = 3.6 * U * fl * z.tabStretch
  const pivotY = 1.95 * U
  ctx.save()
  ctx.translate(0, pivotY)
  ctx.rotate(-z.tabA)
  // shadow on the slider and cloth: farther when lifted
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.38)'
  ctx.shadowBlur = (0.25 + 0.4 * lift) * U * dpr
  const so = (0.15 + 0.55 * lift) * U * dpr
  ctx.shadowOffsetX = so * 0.7
  ctx.shadowOffsetY = so
  tabPath(ctx, U, len)
  ctx.fillStyle = '#000'
  ctx.fill()
  ctx.restore()
  // thickness, seen when it is lifted
  if (lift > 0.05) {
    ctx.save()
    ctx.translate(0.1 * U * lift, 0.16 * U * lift)
    tabPath(ctx, U, len)
    ctx.fillStyle = st.cord ? '#A99B80' : shade(st.slider, -0.55)
    ctx.fill()
    ctx.restore()
  }
  tabPath(ctx, U, len)
  if (st.cord) {
    const tg = ctx.createLinearGradient(-0.65 * U, 0, 0.65 * U, 0)
    tg.addColorStop(0, '#FFFCF4')
    tg.addColorStop(0.35, '#F2E9D8')
    tg.addColorStop(1, '#C2B497')
    ctx.fillStyle = tg
  } else {
    ctx.fillStyle = metal(ctx, st.slider, -0.65 * U, -0.5 * U, 0.65 * U, len, enamel)
  }
  ctx.fill()
  ctx.strokeStyle = st.cord ? 'rgba(120,100,70,0.45)' : 'rgba(0,0,0,0.35)'
  ctx.lineWidth = 0.06 * U
  ctx.stroke()
  // a raised rim and a lit edge
  ctx.save()
  tabPath(ctx, U, len)
  ctx.clip()
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 0.16 * U
  ctx.translate(-0.05 * U, -0.05 * U)
  tabPath(ctx, U, len)
  ctx.stroke()
  ctx.restore()
  // the hole and, on the puffer, a red cord loop with a cream stopper
  const hy = len - 0.95 * U
  ctx.fillStyle = 'rgba(20,10,5,0.85)'
  ctx.beginPath()
  ctx.ellipse(0, hy, 0.36 * U, 0.24 * U * Math.max(0.6, fl), 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'
  ctx.lineWidth = 0.05 * U
  ctx.beginPath()
  ctx.ellipse(0, hy, 0.36 * U, 0.24 * U * Math.max(0.6, fl), 0, 0.1 * Math.PI, 0.9 * Math.PI)
  ctx.stroke()
  if (st.cord) drawCord(ctx, U, hy, z.tabA)
  ctx.restore()
  // the bridge, over the tab's ring
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.4)'
  ctx.shadowBlur = 0.12 * U * dpr
  ctx.shadowOffsetX = 0.06 * U * dpr
  ctx.shadowOffsetY = 0.1 * U * dpr
  ctx.beginPath()
  ctx.roundRect(-0.35 * U, 0.48 * U, 0.7 * U, 1.85 * U, 0.33 * U)
  const bg = ctx.createLinearGradient(-0.35 * U, 0, 0.35 * U, 0)
  bg.addColorStop(0, shade(st.slider, enamel ? 0.35 : 0.55))
  bg.addColorStop(0.45, shade(st.slider, 0.05))
  bg.addColorStop(1, shade(st.slider, -0.5))
  ctx.fillStyle = bg
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.lineWidth = 0.07 * U
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-0.15 * U, 0.7 * U)
  ctx.lineTo(-0.15 * U, 2.05 * U)
  ctx.stroke()
}

function drawCord(ctx: CanvasRenderingContext2D, U: number, hy: number, a: number) {
  // the loop hangs with gravity: un-rotate part of the tab's angle
  ctx.save()
  ctx.translate(0, hy)
  ctx.rotate(a * 0.6)
  const len = 2.3 * U
  const path = () => {
    ctx.beginPath()
    ctx.moveTo(-0.16 * U, 0)
    ctx.bezierCurveTo(-0.5 * U, len * 0.5, -0.32 * U, len, 0, len)
    ctx.bezierCurveTo(0.32 * U, len, 0.5 * U, len * 0.5, 0.16 * U, 0)
  }
  ctx.lineCap = 'round'
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetX = 2
  ctx.shadowOffsetY = 3
  path()
  ctx.strokeStyle = '#7E1F14'
  ctx.lineWidth = 0.3 * U
  ctx.stroke()
  ctx.restore()
  path()
  ctx.strokeStyle = '#C8372A'
  ctx.lineWidth = 0.2 * U
  ctx.stroke()
  path()
  ctx.strokeStyle = 'rgba(255,190,170,0.6)'
  ctx.lineWidth = 0.05 * U
  ctx.setLineDash([0.12 * U, 0.1 * U])
  ctx.stroke()
  ctx.setLineDash([])
  // the cord stopper
  const by = len * 0.42
  const sg = ctx.createLinearGradient(-0.3 * U, 0, 0.3 * U, 0)
  sg.addColorStop(0, '#FFFCF4')
  sg.addColorStop(0.4, '#F2E9D8')
  sg.addColorStop(1, '#B9AA8C')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.roundRect(-0.3 * U, by, 0.6 * U, 0.75 * U, 0.2 * U)
  ctx.fill()
  ctx.strokeStyle = 'rgba(100,80,50,0.5)'
  ctx.lineWidth = 0.04 * U
  ctx.stroke()
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let k = 1; k < 4; k++) ctx.fillRect(-0.3 * U, by + k * 0.18 * U, 0.6 * U, 0.03 * U)
  ctx.restore()
}

// ---------- the snag ----------

function drawPuckers(ctx: CanvasRenderingContext2D, L: Layout, x: number, y: number, tension: number) {
  const { U, dpr } = L
  const T = clamp(tension / (3 * U), 0, 1)
  const R = rng(91)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineCap = 'round'
  // the pinch drags the shell in toward the mouth: soft folds radiating sideways and down on both halves
  const fan = [200, 182, 165, 148, 132, -20, -2, 15, 32, 48]
  for (const d of fan) {
    const a = (d + (R() - 0.5) * 8) * DEG
    const l = (1.8 + 3.4 * T) * U * (0.75 + 0.45 * R())
    const r0 = 1.25 * U
    const ox = x + Math.cos(a) * r0
    const oy = y + 0.4 * U + Math.sin(a) * r0 * 0.7
    const x1 = x + Math.cos(a) * (r0 + l)
    const y1 = y + 0.4 * U + Math.sin(a) * (r0 + l) * 0.7
    const bend = (R() - 0.5) * 0.9 * U
    const mx = (ox + x1) / 2 - Math.sin(a) * bend
    const my = (oy + y1) / 2 + Math.cos(a) * bend
    const wd = (0.28 + 0.3 * T) * U
    for (const [dx, dy, col, ww] of [
      [0.1, 0.12, `rgba(60,8,4,${0.16 + 0.22 * T})`, 1],
      [-0.12, -0.12, `rgba(255,215,200,${0.12 + 0.2 * T})`, 0.55],
    ] as const) {
      const gr = ctx.createLinearGradient(ox, oy, x1, y1)
      gr.addColorStop(0, col)
      gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'))
      ctx.strokeStyle = gr
      ctx.lineWidth = wd * ww
      ctx.save()
      ctx.filter = `blur(${0.12 * U}px)`
      ctx.beginPath()
      ctx.moveTo(ox + dx * U, oy + dy * U)
      ctx.quadraticCurveTo(mx + dx * U, my + dy * U, x1 + dx * U, y1 + dy * U)
      ctx.stroke()
      ctx.restore()
    }
  }
}

/** A pinch of lining caught in the slider's mouth. */
function drawPinch(ctx: CanvasRenderingContext2D, L: Layout, x: number, y: number, p: number) {
  const { U, dpr } = L
  ctx.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr)
  const hgt = (1.0 + 0.8 * p) * U
  // a crumpled bunch: three soft lobes, wider than the mouth, pulled in at the base
  const path = () => {
    ctx.beginPath()
    ctx.moveTo(-0.55 * U, 0.35 * U)
    ctx.bezierCurveTo(-1.05 * U, -0.1 * U, -1.0 * U, -hgt * 0.7, -0.6 * U, -hgt * 0.72)
    ctx.bezierCurveTo(-0.5 * U, -hgt * 1.05, -0.05 * U, -hgt * 1.1, 0.05 * U, -hgt * 0.9)
    ctx.bezierCurveTo(0.2 * U, -hgt * 1.0, 0.75 * U, -hgt * 0.95, 0.7 * U, -hgt * 0.55)
    ctx.bezierCurveTo(1.05 * U, -hgt * 0.35, 0.95 * U, 0.0, 0.55 * U, 0.35 * U)
    ctx.closePath()
  }
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = 0.25 * U * dpr
  ctx.shadowOffsetX = 0.1 * U * dpr
  ctx.shadowOffsetY = 0.15 * U * dpr
  path()
  const lg = ctx.createLinearGradient(-0.8 * U, -hgt, 0.8 * U, 0.3 * U)
  lg.addColorStop(0, '#F2F3F6')
  lg.addColorStop(0.45, LINING.puffer)
  lg.addColorStop(1, '#5E6068')
  ctx.fillStyle = lg
  ctx.fill()
  ctx.restore()
  // satin sheen and the folds of the pinch
  ctx.save()
  path()
  ctx.clip()
  ctx.lineCap = 'round'
  for (const [x0, c, w] of [
    [-0.35, 'rgba(255,255,255,0.7)', 0.14],
    [0.1, 'rgba(40,40,50,0.45)', 0.1],
    [0.38, 'rgba(255,255,255,0.45)', 0.08],
  ] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = w * U
    ctx.beginPath()
    ctx.moveTo(x0 * U * 0.5, 0.4 * U)
    ctx.quadraticCurveTo(x0 * U * 1.3, -hgt * 0.45, x0 * U * 1.6, -hgt * 0.85)
    ctx.stroke()
  }
  // where it goes into the mouth: a dark crease
  const cg = ctx.createLinearGradient(0, -0.3 * U, 0, 0.4 * U)
  cg.addColorStop(0, 'rgba(30,30,40,0)')
  cg.addColorStop(1, 'rgba(30,30,40,0.6)')
  ctx.fillStyle = cg
  ctx.fillRect(-1.1 * U, -0.3 * U, 2.2 * U, 0.7 * U)
  ctx.restore()
}

// ---------- care labels ----------

/** A sewn-in care label: its left end is stitched under the half's inner edge at (x, y); t ms since it swung out. */
export function drawLabel(C: Ctx, i: number, x: number, y: number, t: number) {
  const { ctx, L } = C
  const { U, dpr } = L
  const p = clamp(t / 300, 0, 1)
  if (p <= 0) return
  const l1 = C.care[ZIP_LABEL(i)] || ''
  const l2 = C.care[ZIP_LABEL(i) + 1] || ''
  const sx = clamp(easeOutBack(p, 1.8), 0, 1.08)
  const ang = -6 * DEG * (easeOutCubic(p) + 0.5 * Math.sin(p * Math.PI * 2) * (1 - p))
  const h = 2.6 * U
  const pad = 1.35 * U // the part under the sliver (sewn end and teeth)
  let fs = 0.72 * U
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.font = `700 ${fs}px ${C.font}`
  let tw = Math.max(ctx.measureText(l1).width, (ctx.font = `400 ${fs}px ${C.font}`, ctx.measureText(l2).width))
  const room = 7 * U - pad - 0.5 * U
  if (tw > room) {
    fs = Math.max(0.6 * U, (fs * room) / tw)
    tw = (tw * fs) / (0.72 * U)
  }
  const w = Math.max(7 * U, pad + tw + 0.55 * U)
  ctx.setTransform(dpr, 0, 0, dpr, (x - 0.6 * U) * dpr, y * dpr)
  ctx.rotate(ang)
  ctx.scale(sx, 1)
  // shadow on the layer beneath
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 0.3 * U * dpr
  ctx.shadowOffsetX = 0.12 * U * dpr
  ctx.shadowOffsetY = 0.2 * U * dpr
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, 0.12 * U)
  ctx.fillStyle = '#FBFAF6'
  ctx.fill()
  ctx.restore()
  // woven satin: fine horizontal ribs and a soft sheen
  const sg = ctx.createLinearGradient(0, 0, 0, h)
  sg.addColorStop(0, 'rgba(255,255,255,0.6)')
  sg.addColorStop(0.5, 'rgba(255,255,255,0)')
  sg.addColorStop(1, 'rgba(120,110,95,0.18)')
  ctx.fillStyle = sg
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(120,110,95,0.07)'
  for (let yy = 0.1 * U; yy < h; yy += 0.11 * U) ctx.fillRect(0, yy, w, 0.03 * U)
  // the heat-cut far end, slightly wavy, and the stitch at the sewn end
  ctx.strokeStyle = 'rgba(150,140,120,0.5)'
  ctx.lineWidth = 0.05 * U
  ctx.beginPath()
  ctx.moveTo(w - 0.05 * U, 0.05 * U)
  ctx.lineTo(w - 0.05 * U, h - 0.05 * U)
  ctx.stroke()
  ctx.setLineDash([0.16 * U, 0.1 * U])
  ctx.strokeStyle = 'rgba(80,70,60,0.55)'
  ctx.beginPath()
  ctx.moveTo(0.95 * U, 0.15 * U)
  ctx.lineTo(0.95 * U, h - 0.15 * U)
  ctx.stroke()
  ctx.setLineDash([])
  // printed text
  ctx.fillStyle = '#26304C'
  ctx.textBaseline = 'middle'
  const two = l2 !== ''
  ctx.font = `700 ${fs}px ${C.font}`
  ctx.fillText(l1, pad, two ? h * 0.33 : h * 0.5)
  if (two) {
    ctx.font = `400 ${fs}px ${C.font}`
    ctx.fillText(l2, pad, h * 0.7)
  }
}

const ZIP_LABEL = (i: number) => [ZIP.puffer, ZIP.fleece, ZIP.vest, ZIP.cardi][i].label

// ---------- parked layers (slivers) ----------

/** A layer already opened: its halves squeezed to 50% and slid off to 0.7 U slivers at each edge, teeth and all. */
export function drawParked(C: Ctx, i: number, labelT: number) {
  const { ctx, L } = C
  const B = C.bakes[i]
  const st = B.style!
  const { dpr, U, P, yB, yTop, h, half } = L
  const [xl, xr] = sliverX(L, i)
  const k = 0.5
  // shadows cast on the layer beneath
  const F = fade()
  ctx.globalAlpha = 0.35
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.drawImage(F, xl - 0.2 * U, 0, 1.8 * U, h)
  ctx.setTransform(-dpr, 0, 0, dpr, 0, 0)
  ctx.drawImage(F, -xr - 0.2 * U, 0, 1.3 * U, h)
  ctx.globalAlpha = 1
  drawLabel(C, i, xl, labelY(L, i), labelT)
  const ts = B.ts
  const uIn = half - 0.15 * U
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.drawImage(B.tex, 0, 0, uIn * ts, h * ts, xl - 0.15 * U - uIn * k, 0, uIn * k, h)
  ctx.drawImage(B.tex, (half + 0.15 * U) * ts, 0, uIn * ts, h * ts, xr + 0.15 * U, 0, uIn * k, h)
  // the fold where the half turns back
  const list: Tooth[] = []
  for (const side of [-1, 1] as const) {
    const off = side < 0 ? 0.25 : 0.75
    const ex = side < 0 ? xl : xr
    for (let m = 0; ; m++) {
      const y = yB - (m + off) * P
      if (y < yTop + 0.2 * U) break
      list.push({ x: ex + side * 0.28 * U, y, a: 0, side })
    }
  }
  drawTeeth(ctx, L, B, list)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  block(ctx, st, xl - 0.62 * U, yTop - 0.4 * U, 0.64 * U, 0.42 * U, 0.12 * U)
  block(ctx, st, xr - 0.02 * U, yTop - 0.4 * U, 0.64 * U, 0.42 * U, 0.12 * U)
  block(ctx, st, xl - 1.2 * U, yB - 0.1 * U, 1.45 * U, 1.05 * U, 0.2 * U)
  block(ctx, st, xr - 0.05 * U, yB - 0.2 * U, 0.55 * U, 1.3 * U, 0.15 * U)
  drawSlider(C, st, xl, L.yBot, { ...zipState(L), sy: L.yBot, tabA: 4 * DEG })
}

// ---------- the thermal top and its heat packs ----------

export function drawBase(C: Ctx, packLift: number[]) {
  const { ctx, L } = C
  const B = C.bakes[ZIPPED]
  const { dpr, cx, half, h } = L
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.drawImage(B.tex, 0, 0, B.tex.width, B.tex.height, cx - half, 0, 2 * half, h)
  for (let k = 0; k < 3; k++) drawPack(C, k, packLift[k] ?? 0)
}

/** Heat pack k: centre, rotation, and which corner peels (0 top-right, 1 bottom-right, 2 top-left). */
export const PACKS = [
  { x: 3.0, y: 0.23, r: -7, c: 0 },
  { x: 1.2, y: 0.5, r: 5, c: 1 },
  { x: 3.6, y: 0.7, r: -3, c: 2 },
] as const

/** Screen position of pack k's peeling corner. */
export function packCorner(L: Layout, k: number): [number, number] {
  const p = PACKS[k]
  const [px, py] = packCentre(L, k)
  const U = L.U
  let lx = 2.5 * U - 0.6 * U
  let ly = -3.25 * U + 0.6 * U
  if (p.c === 1) ly = -ly
  if (p.c === 2) lx = -lx
  const a = p.r * DEG
  return [px + lx * Math.cos(a) - ly * Math.sin(a), py + lx * Math.sin(a) + ly * Math.cos(a)]
}

export function packCentre(L: Layout, k: number): [number, number] {
  const p = PACKS[k]
  return [L.cx + p.x * L.U, p.y * L.h]
}

export function drawPack(C: Ctx, k: number, lift: number, at?: [number, number]) {
  const { ctx, L } = C
  const { U, dpr } = L
  const p = PACKS[k]
  const [px, py] = at ?? packCentre(L, k)
  const w = 5 * U
  const hh = 6.5 * U
  ctx.setTransform(dpr, 0, 0, dpr, px * dpr, py * dpr)
  ctx.rotate(p.r * DEG)
  // put the peeling corner at the top right of this local frame
  if (p.c === 1) ctx.scale(1, -1)
  if (p.c === 2) ctx.scale(-1, 1)
  const fl = p.c === 1 ? -1 : 1 // un-flip text and light
  const c = (1.25 + 0.35 * lift) * U
  const A: [number, number] = [w / 2 - c, -hh / 2]
  const Bp: [number, number] = [w / 2, -hh / 2 + c]
  // the corner's peeled position: lifted toward the viewer, part-way to folded back
  const fold = 0.42 + 0.25 * lift
  const C2: [number, number] = [w / 2 - c * fold, -hh / 2 + c * fold]
  const body = () => {
    ctx.beginPath()
    ctx.moveTo(-w / 2 + 0.5 * U, -hh / 2)
    ctx.lineTo(A[0], A[1])
    ctx.lineTo(Bp[0], Bp[1])
    ctx.lineTo(w / 2, hh / 2 - 0.5 * U)
    ctx.quadraticCurveTo(w / 2, hh / 2, w / 2 - 0.5 * U, hh / 2)
    ctx.lineTo(-w / 2 + 0.5 * U, hh / 2)
    ctx.quadraticCurveTo(-w / 2, hh / 2, -w / 2, hh / 2 - 0.5 * U)
    ctx.lineTo(-w / 2, -hh / 2 + 0.5 * U)
    ctx.quadraticCurveTo(-w / 2, -hh / 2, -w / 2 + 0.5 * U, -hh / 2)
    ctx.closePath()
  }
  ctx.save()
  ctx.shadowColor = 'rgba(40,30,20,0.3)'
  ctx.shadowBlur = 0.2 * U * dpr
  ctx.shadowOffsetX = 0.06 * U * dpr
  ctx.shadowOffsetY = 0.1 * U * dpr
  body()
  ctx.fillStyle = '#F7F3EA'
  ctx.fill()
  ctx.restore()
  ctx.save()
  body()
  ctx.clip()
  // a pillow of iron powder: soft lumps, lit from the upper left
  const pg = ctx.createRadialGradient(-w * 0.2 * fl, -hh * 0.25 * fl, 0.5 * U, 0, 0, hh * 0.7)
  pg.addColorStop(0, 'rgba(255,255,255,0.5)')
  pg.addColorStop(1, 'rgba(150,135,110,0.2)')
  ctx.fillStyle = pg
  ctx.fillRect(-w / 2, -hh / 2, w, hh)
  const R = rng(31 + k)
  for (let q = 0; q < 14; q++) {
    ctx.fillStyle = `rgba(140,125,100,${0.04 + R() * 0.05})`
    ctx.beginPath()
    ctx.ellipse((R() - 0.5) * w * 0.8, (R() - 0.5) * hh * 0.8, 0.4 * U + R() * 0.5 * U, 0.3 * U + R() * 0.4 * U, R() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  // the printed pink border
  ctx.strokeStyle = '#E88A8A'
  ctx.lineWidth = 0.16 * U
  ctx.beginPath()
  ctx.roundRect(-w / 2 + 0.35 * U, -hh / 2 + 0.35 * U, w - 0.7 * U, hh - 0.7 * U, 0.3 * U)
  ctx.stroke()
  ctx.lineWidth = 0.05 * U
  ctx.beginPath()
  ctx.roundRect(-w / 2 + 0.62 * U, -hh / 2 + 0.62 * U, w - 1.24 * U, hh - 1.24 * U, 0.2 * U)
  ctx.stroke()
  ctx.restore()
  // print, upright in the pack's own frame
  ctx.save()
  if (p.c === 1) ctx.scale(1, -1)
  if (p.c === 2) ctx.scale(-1, 1)
  ctx.fillStyle = '#E26F6F'
  const fy = -0.9 * U
  ctx.beginPath()
  ctx.moveTo(0, fy - 1.2 * U)
  ctx.bezierCurveTo(0.9 * U, fy - 0.3 * U, 0.75 * U, fy + 0.6 * U, 0, fy + 0.7 * U)
  ctx.bezierCurveTo(-0.75 * U, fy + 0.6 * U, -0.85 * U, fy - 0.2 * U, -0.2 * U, fy - 0.6 * U)
  ctx.quadraticCurveTo(-0.15 * U, fy - 0.1 * U, 0.1 * U, fy)
  ctx.quadraticCurveTo(0.2 * U, fy - 0.6 * U, 0, fy - 1.2 * U)
  ctx.fill()
  ctx.fillStyle = '#F7F3EA'
  ctx.beginPath()
  ctx.ellipse(0, fy + 0.25 * U, 0.25 * U, 0.35 * U, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#D85C5C'
  ctx.font = `700 ${1.05 * U}px ${C.font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('暖', 0, 1.0 * U)
  ctx.font = `600 ${0.42 * U}px ${C.font}`
  ctx.fillStyle = 'rgba(200,90,90,0.8)'
  ctx.fillText('53°C · 12h', 0, 2.0 * U)
  ctx.textAlign = 'left'
  ctx.restore()
  // the peeled corner: shadow under it, then its paper backing side
  ctx.save()
  ctx.shadowColor = 'rgba(40,30,20,0.35)'
  ctx.shadowBlur = (0.2 + 0.3 * lift) * U * dpr
  ctx.shadowOffsetX = 0.12 * U * dpr * fl
  ctx.shadowOffsetY = (0.18 + 0.2 * lift) * U * dpr * fl
  ctx.beginPath()
  ctx.moveTo(A[0], A[1])
  ctx.lineTo(Bp[0], Bp[1])
  ctx.lineTo(C2[0], C2[1])
  ctx.closePath()
  const bg = ctx.createLinearGradient(A[0], A[1], C2[0], C2[1])
  bg.addColorStop(0, '#E9E3D6')
  bg.addColorStop(1, '#FFFFFF')
  ctx.fillStyle = bg
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(150,135,110,0.45)'
  ctx.lineWidth = 0.05 * U
  ctx.beginPath()
  ctx.moveTo(A[0], A[1])
  ctx.lineTo(Bp[0], Bp[1])
  ctx.stroke()
}

// ---------- the whole frame ----------

export function drawFrame(C: Ctx, v: View, beneath: (i: number) => CanvasImageSource | null) {
  const { ctx, L } = C
  const { dpr, w, h } = L
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#1B1614'
  ctx.fillRect(0, 0, w * dpr, h * dpr)
  if (v.layer >= ZIPPED) {
    drawBase(C, v.packLift)
  } else {
    const z = v.z
    const open = z.springL >= 0 || z.springR >= 0 || z.sy > L.yTop + 0.5
    if (open) {
      if (v.layer + 1 >= ZIPPED) drawBase(C, v.packLift)
      else {
        const img = beneath(v.layer + 1)
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        if (img) ctx.drawImage(img, 0, 0)
      }
    }
    drawZip(C, v.layer, z, v.labelT[v.layer] ?? -1)
  }
  for (let i = Math.min(v.layer, ZIPPED) - 1; i >= 0; i--) drawParked(C, i, v.labelT[i] ?? 1e9)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
