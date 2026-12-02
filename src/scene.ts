// Zip It: layout, the five garments' palettes, and the bakes (cloth textures, tooth sprites).
// Everything here is drawn once per resize; render.ts slices it into strips every frame.

export type LayerId = 'puffer' | 'fleece' | 'vest' | 'cardi' | 'base'
export const LAYERS: LayerId[] = ['puffer', 'fleece', 'vest', 'cardi', 'base']
export const ZIPPED = 4 // layers with a zip; LAYERS[4] is the thermal top

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** Ease-out-back with overshoot constant c (1.2: about 5% past the end). */
export const easeOutBack = (t: number, c = 1.2) => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3

/** Seeded random (mulberry32). Bakes use their own so they look the same on every load. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let q = a
    q = Math.imul(q ^ (q >>> 15), q | 1)
    q ^= q + Math.imul(q ^ (q >>> 7), q | 61)
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453
  return v - Math.floor(v)
}
/** 2D value noise in [0, 1]. */
export function noise(x: number, y: number, s = 0) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash(ix, iy, s)
  const b = hash(ix + 1, iy, s)
  const c = hash(ix, iy + 1, s)
  const d = hash(ix + 1, iy + 1, s)
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy)
}

// ---------- layout ----------

export interface Layout {
  w: number
  h: number
  dpr: number
  U: number
  /** Tooth pitch per side. */
  P: number
  cx: number
  /** Top stop: the shield's top edge when zipped. */
  yTop: number
  /** The shield's top edge when fully open. */
  yBot: number
  /** The box: the shield's lower edge when fully open; arc length is measured up from here. */
  yB: number
  /** Top of the collar (cloth above this is cut away). */
  collarTop: number
  /** Half the garment width (side seam to centre), 15 U. */
  half: number
  /** Texture width (side seam to side seam). */
  TW: number
  /** Left edge of the garment column on screen (0 on a phone). */
  colL: number
  colR: number
}

export function layoutFor(w: number, h: number, dpr: number): Layout {
  const U = Math.min(w / 22, h / 50)
  const half = 15 * U
  const cx = w / 2
  const yTop = 0.12 * h
  const yBot = 0.86 * h
  return {
    w,
    h,
    dpr,
    U,
    P: 0.5 * U,
    cx,
    yTop,
    yBot,
    yB: yBot + 3 * U,
    collarTop: yTop - 0.55 * U,
    half,
    TW: 2 * half,
    colL: Math.max(0, cx - half),
    colR: Math.min(w, cx + half),
  }
}

// ---------- palettes ----------

export interface ZipStyle {
  kind: 'mould' | 'coil' | 'metal'
  /** Tooth size in U. */
  tw: number
  th: number
  face: string
  hi: string
  lo: string
  tape: string
  tapeLo: string
  slider: string
  /** Plastic tab with a cord loop (puffer) or a plain metal tab. */
  cord: boolean
  /** Open half-gap, U. */
  G: number
  /** The care label's two lines: index into zip_care. */
  label: number
}

export const ZIP: Record<Exclude<LayerId, 'base'>, ZipStyle> = {
  puffer: { kind: 'mould', tw: 0.66, th: 0.36, face: '#F2E9D8', hi: '#FFFDF6', lo: '#C9BEA6', tape: '#B5351F', tapeLo: '#8E2516', slider: '#B9BDC4', cord: true, G: 5.5, label: 0 },
  fleece: { kind: 'coil', tw: 0.5, th: 0.26, face: '#2E3A59', hi: '#6A7AA6', lo: '#161D31', tape: '#263150', tapeLo: '#1A2238', slider: '#2E3A59', cord: false, G: 4.5, label: 2 },
  vest: { kind: 'metal', tw: 0.56, th: 0.3, face: '#C9A24A', hi: '#F3DC9A', lo: '#7A5C18', tape: '#B8861C', tapeLo: '#8A6210', slider: '#C9A24A', cord: false, G: 5.5, label: 4 },
  cardi: { kind: 'metal', tw: 0.52, th: 0.28, face: '#8F949C', hi: '#D4D8DE', lo: '#4A4E55', tape: '#274C3D', tapeLo: '#1A3529', slider: '#8F949C', cord: false, G: 4.5, label: 6 },
}

/** Lining colour seen where a layer is caught or folded. */
export const LINING: Record<LayerId, string> = { puffer: '#B4B7BE', fleece: '#CDBFA5', vest: '#6B4A12', cardi: '#1E3F32', base: '#A9A49C' }

// ---------- colour helpers ----------

type RGB = [number, number, number]
export const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const rgba = (c: RGB | string, a = 1) => {
  const v = typeof c === 'string' ? hex(c) : c
  return `rgba(${v[0] | 0},${v[1] | 0},${v[2] | 0},${a})`
}
export const shade = (c: string, k: number) => {
  const v = hex(c)
  return rgba(k >= 0 ? mixc(v, [255, 255, 255], k) : mixc(v, [0, 0, 0], -k))
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w))
  c.height = Math.max(1, Math.ceil(h))
  return c
}

// ---------- the bakes ----------

export interface Bake {
  id: LayerId
  /** Cloth, side seam to side seam, full screen height, in texture px (ts per CSS px). Origin: (cx - half, 0). */
  tex: HTMLCanvasElement
  ts: number
  style: ZipStyle | null
  /** Tooth sprites for the left half (head pointing right) and the right half, at ss px per CSS px. */
  teeth: [HTMLCanvasElement, HTMLCanvasElement] | null
  ss: number
}

const LIGHT = (() => {
  const v = [-0.42, -0.62, 0.66]
  const n = Math.hypot(v[0], v[1], v[2])
  return v.map((x) => x / n)
})()
const HALF = (() => {
  const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1]
  const n = Math.hypot(v[0], v[1], v[2])
  return v.map((x) => x / n)
})()

interface BaffleOpts {
  base: string
  lit: string
  fold: string
  seam: string
  /** Baffle height, U. */
  B: number
  seed: number
  gloss: number
}

/** The collar's top edge on the texture: it curves down a little toward the sides. */
const collarEdge = (L: Layout, X: number) => L.collarTop + 0.9 * L.U * ((X - L.half) / L.half) ** 2

/** Down-filled nylon: a height field (each baffle a half-cylinder, wrinkles near the seams), lit from the
 *  upper left with a soft specular, baked at half resolution; stitches and grain drawn crisp on top. */
function bakeBaffled(L: Layout, ts: number, o: BaffleOpts): HTMLCanvasElement {
  const { U, half, TW, h } = L
  const r = ts / 2
  const gw = Math.ceil(TW * r) + 2
  const gh = Math.ceil(h * r) + 2
  const H = new Float32Array(gw * gh)
  const collarBot = L.yTop + 2.3 * U
  const B = o.B * U
  for (let gy = 0; gy < gh; gy++) {
    const Y = gy / r
    let t: number
    let b: number
    let amp: number
    if (Y < collarBot) {
      t = clamp((Y - L.collarTop) / (collarBot - L.collarTop), 0, 1)
      b = -1
      amp = 1.15
    } else {
      const q = (Y - collarBot) / B
      b = Math.floor(q)
      t = q - b
      amp = 1
    }
    const bulge = Math.pow(Math.sin(Math.PI * t), 0.7)
    const edge = Math.pow(1 - Math.sin(Math.PI * t), 2.2)
    for (let gx = 0; gx < gw; gx++) {
      const X = gx / r
      const c = Math.abs(X - half)
      const pinch = 0.42 + 0.58 * smooth(0.9 * U, 3.4 * U, c)
      const puff = 0.82 + 0.36 * noise(X / (3.2 * U), b * 7.3 + 0.5, o.seed)
      const crease = (noise(X / (0.42 * U), b * 3.1 + (t < 0.5 ? 0 : 40), o.seed + 1) - 0.5) * edge * 0.55
      const fine = (noise(X / (1.3 * U), Y / (0.5 * U), o.seed + 2) - 0.5) * 0.06
      H[gy * gw + gx] = (bulge * pinch * puff * amp + crease + fine) * 0.95 * U
    }
  }
  const sm = canvas(gw, gh)
  const sctx = sm.getContext('2d')!
  const img = sctx.createImageData(gw, gh)
  const base = hex(o.base)
  const lit = hex(o.lit)
  const fold = hex(o.fold)
  const step = 2 / r
  for (let gy = 1; gy < gh - 1; gy++) {
    for (let gx = 1; gx < gw - 1; gx++) {
      const i = gy * gw + gx
      const X = gx / r
      let nx = -(H[i + 1] - H[i - 1]) / step
      let ny = -(H[i + gw] - H[i - gw]) / step
      let nz = 1
      nx += ((X - half) / half) * 0.45 // the torso curves away at the sides
      const n = Math.hypot(nx, ny, nz)
      nx /= n
      ny /= n
      nz /= n
      const dif = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2])
      const nh = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2])
      const hn = clamp(H[i] / (0.95 * U), 0, 1.2)
      const ao = 0.58 + 0.42 * Math.sqrt(clamp(hn, 0, 1))
      const s = (0.28 + 0.9 * dif) * ao
      const col = s < 0.78 ? mixc(fold, base, clamp(s / 0.78, 0, 1) ** 1.2) : mixc(base, lit, clamp((s - 0.78) / 0.4, 0, 1))
      const sp = (Math.pow(nh, 46) * 0.5 + Math.pow(nh, 9) * 0.1) * o.gloss
      const k = i * 4
      img.data[k] = clamp(col[0] + sp * 255, 0, 255)
      img.data[k + 1] = clamp(col[1] + sp * 245, 0, 255)
      img.data[k + 2] = clamp(col[2] + sp * 240, 0, 255)
      img.data[k + 3] = 255
    }
  }
  sctx.putImageData(img, 0, 0)
  const tex = canvas(TW * ts, h * ts)
  const g = tex.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(sm, 1, 1, gw - 2, gh - 2, 0, 0, (gw - 2) * (ts / r), (gh - 2) * (ts / r))
  g.scale(ts, ts)
  // nylon grain: a fine diagonal weave
  const pat = canvas(6, 6)
  const pg = pat.getContext('2d')!
  pg.strokeStyle = 'rgba(255,255,255,0.5)'
  pg.lineWidth = 1
  pg.beginPath()
  pg.moveTo(0, 6)
  pg.lineTo(6, 0)
  pg.stroke()
  g.save()
  g.globalAlpha = 0.05
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = g.createPattern(pat, 'repeat')!
  g.fillRect(0, 0, tex.width, tex.height)
  g.restore()
  // seams: a dark groove and a dashed stitch
  const seams: number[] = [collarBot]
  for (let y = collarBot + B; y < h + B; y += B) seams.push(y)
  for (const y of seams) {
    g.strokeStyle = 'rgba(40,10,5,0.22)'
    g.lineWidth = 0.22 * U
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(TW, y)
    g.stroke()
    g.strokeStyle = o.seam
    g.lineWidth = 0.1 * U
    g.setLineDash([0.25 * U, 0.12 * U])
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(TW, y)
    g.stroke()
    g.setLineDash([])
  }
  return tex
}

/** Brushed fleece: matt, short random nap, two long soft folds. */
function bakeFleece(L: Layout, ts: number): HTMLCanvasElement {
  const { U, TW, h, half } = L
  const tex = canvas(TW * ts, h * ts)
  const g = tex.getContext('2d')!
  g.scale(ts, ts)
  g.fillStyle = '#E6D9C2'
  g.fillRect(0, 0, TW, h)
  // mottling: low-frequency light and dark
  const mw = Math.ceil(TW / 6)
  const mh = Math.ceil(h / 6)
  const m = canvas(mw, mh)
  const mg = m.getContext('2d')!
  const md = mg.createImageData(mw, mh)
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) {
      const v = noise(x / 9, y / 9, 11) * 0.7 + noise(x / 3, y / 3, 12) * 0.3
      const k = (y * mw + x) * 4
      const c = v > 0.5 ? 255 : 60
      md.data[k] = c
      md.data[k + 1] = c * 0.95
      md.data[k + 2] = c * 0.85
      md.data[k + 3] = Math.abs(v - 0.5) * 70
    }
  mg.putImageData(md, 0, 0)
  g.imageSmoothingQuality = 'high'
  g.drawImage(m, 0, 0, TW, h)
  // two long soft folds, from the chest toward the hem at each side
  const folds = [
    [half - 7 * U, L.yTop + 4 * U, half - 10 * U, h, -1],
    [half + 6 * U, L.yTop + 7 * U, half + 9.5 * U, h, 1],
  ]
  for (const [x0, y0, x1, y1] of folds) {
    for (const [off, col] of [
      [-0.9, 'rgba(255,250,240,0.16)'],
      [0.9, 'rgba(90,70,40,0.13)'],
    ] as const) {
      g.strokeStyle = col
      g.lineWidth = 2.2 * U
      g.lineCap = 'round'
      g.filter = `blur(${U * 0.9}px)`
      g.beginPath()
      g.moveTo(x0 + off * U, y0)
      g.quadraticCurveTo((x0 + x1) / 2 + off * U * 2, (y0 + y1) / 2, x1 + off * U, y1)
      g.stroke()
    }
  }
  g.filter = 'none'
  // the torso curves away at the sides; light from the upper left
  const side = g.createLinearGradient(0, 0, TW, 0)
  side.addColorStop(0, 'rgba(60,40,20,0.20)')
  side.addColorStop(0.3, 'rgba(255,255,255,0.05)')
  side.addColorStop(0.6, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(60,40,20,0.28)')
  g.fillStyle = side
  g.fillRect(0, 0, TW, h)
  // nap: 14,000 short strokes per megapixel (device pixels)
  const R = rng(7)
  const n = Math.round(((TW * h * ts * ts) / 1e6) * 14000)
  g.lineWidth = 0.7 / ts + 0.35
  g.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    const x = R() * TW
    const y = R() * h
    const a = R() * Math.PI * 2
    const l = (2 + R() * 2) / ts + 0.6
    g.strokeStyle = R() < 0.5 ? 'rgba(244,236,221,0.32)' : 'rgba(190,176,150,0.3)'
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  // the collar band: a seam and a little more shade
  const cb = L.yTop + 1.9 * U
  g.fillStyle = 'rgba(80,60,30,0.07)'
  g.fillRect(0, L.collarTop, TW, cb - L.collarTop)
  g.strokeStyle = 'rgba(120,100,70,0.35)'
  g.lineWidth = 0.12 * U
  g.beginPath()
  g.moveTo(0, cb)
  g.lineTo(TW, cb)
  g.stroke()
  // flatlock side panels: a cover-stitch seam on the chest
  g.strokeStyle = 'rgba(150,130,100,0.28)'
  g.lineWidth = 0.08 * U
  g.setLineDash([0.18 * U, 0.1 * U])
  for (const s of [-1, 1]) {
    g.beginPath()
    g.moveTo(half + s * 9 * U, cb)
    g.bezierCurveTo(half + s * 8 * U, L.yTop + 7 * U, half + s * 9.5 * U, L.yTop + 12 * U, half + s * 11 * U, h)
    g.stroke()
  }
  g.setLineDash([])
  return tex
}

/** Rib knit with rows of V stitches, and a ribbed band beside the zip. */
function bakeKnit(L: Layout, ts: number): HTMLCanvasElement {
  const { U, TW, h, half } = L
  const tex = canvas(TW * ts, h * ts)
  const g = tex.getContext('2d')!
  g.scale(ts, ts)
  g.fillStyle = '#2F5D4A'
  g.fillRect(0, 0, TW, h)
  const R = rng(17)
  const sw = 0.5 * U
  const sh = 0.5 * U
  g.lineCap = 'round'
  g.lineWidth = 0.17 * U
  for (let y = L.collarTop - sh; y < h + sh; y += sh * 0.82) {
    for (let x = -sw; x < TW + sw; x += sw) {
      const c = Math.abs(x + sw / 2 - half)
      if (c < 2.2 * U) continue
      const j = (R() - 0.5) * 0.05 * U
      const v = R() * 0.12
      g.strokeStyle = shade('#3E7A61', v)
      g.beginPath()
      g.moveTo(x + 0.06 * U, y + j)
      g.lineTo(x + sw / 2, y + sh)
      g.stroke()
      g.strokeStyle = shade('#1E3F32', v * 0.5)
      g.beginPath()
      g.moveTo(x + sw - 0.06 * U, y + j)
      g.lineTo(x + sw / 2, y + sh)
      g.stroke()
    }
  }
  // the ribbed bands beside the zip
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const x = half + s * (1.15 * U + k * 0.3 * U)
      g.fillStyle = k % 2 ? '#24503F' : '#3A7259'
      g.fillRect(s > 0 ? x : x - 0.3 * U, L.collarTop, 0.3 * U, h)
    }
  }
  const side = g.createLinearGradient(0, 0, TW, 0)
  side.addColorStop(0, 'rgba(0,0,0,0.3)')
  side.addColorStop(0.3, 'rgba(255,255,255,0.04)')
  side.addColorStop(0.6, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(0,0,0,0.36)')
  g.fillStyle = side
  g.fillRect(0, 0, TW, h)
  // collar: a ribbed band with a seam
  const cb = L.yTop + 1.6 * U
  g.fillStyle = 'rgba(0,0,0,0.12)'
  g.fillRect(0, cb - 0.1 * U, TW, 0.2 * U)
  return tex
}

/** Heather-grey rib with a crew neck (no zip). */
function bakeThermal(L: Layout, ts: number): HTMLCanvasElement {
  const { U, TW, h, half } = L
  const tex = canvas(TW * ts, h * ts)
  const g = tex.getContext('2d')!
  g.scale(ts, ts)
  g.fillStyle = '#B9B4AC'
  g.fillRect(0, 0, TW, h)
  const rw = 0.3 * U
  for (let x = 0, k = 0; x < TW; x += rw, k++) {
    g.fillStyle = k % 2 ? '#A9A49C' : '#C6C1B9'
    g.fillRect(x, 0, rw * 0.55, h)
  }
  const R = rng(23)
  for (let i = 0; i < 3000 * ((TW * h) / (390 * 844)); i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(240,236,228,0.55)' : 'rgba(110,104,96,0.45)'
    g.fillRect(R() * TW, R() * h, 0.12 * U + R() * 0.15 * U, 0.06 * U)
  }
  const side = g.createLinearGradient(0, 0, TW, 0)
  side.addColorStop(0, 'rgba(40,30,20,0.32)')
  side.addColorStop(0.3, 'rgba(255,255,255,0.06)')
  side.addColorStop(0.62, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(40,30,20,0.4)')
  g.fillStyle = side
  g.fillRect(0, 0, TW, h)
  // crew neck. Through the neck hole you see the inside of the back and the back neckband, in shade.
  const ny = L.collarTop + 2.2 * U // the hole's centre
  const rx = 4.3 * U
  const ry = 2.6 * U
  g.save()
  g.beginPath()
  g.ellipse(half, ny, rx, ry, 0, 0, Math.PI * 2)
  g.clip()
  const ins = g.createLinearGradient(0, ny - ry, 0, ny + ry)
  ins.addColorStop(0, '#8E8A83')
  ins.addColorStop(0.5, '#A6A29B')
  ins.addColorStop(1, '#8A867F')
  g.fillStyle = ins
  g.fillRect(half - rx, ny - ry, 2 * rx, 2 * ry)
  // inside ribs, fainter
  for (let x = half - rx, k = 0; x < half + rx; x += rw, k++) {
    g.fillStyle = k % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'
    g.fillRect(x, ny - ry, rw * 0.55, 2 * ry)
  }
  // the back neckband: a rib arc across the top of the hole
  g.strokeStyle = '#99958E'
  g.lineWidth = 0.9 * U
  g.beginPath()
  g.ellipse(half, ny + 0.9 * U, rx * 0.98, ry * 1.25, 0, 1.08 * Math.PI, 1.92 * Math.PI)
  g.stroke()
  g.strokeStyle = 'rgba(0,0,0,0.12)'
  g.lineWidth = 0.08 * U
  for (let k = -14; k <= 14; k++) {
    const a = 1.5 * Math.PI + k * 0.028 * Math.PI
    const x0 = half + Math.cos(a) * rx * 0.98
    const y0 = ny + 0.9 * U + Math.sin(a) * ry * 1.25
    g.beginPath()
    g.moveTo(x0, y0 - 0.45 * U)
    g.lineTo(x0, y0 + 0.45 * U)
    g.stroke()
  }
  // the front band casts a soft shadow onto the inside
  const sh = g.createRadialGradient(half, ny - ry * 1.1, ry * 0.4, half, ny - ry * 0.2, ry * 2.2)
  sh.addColorStop(0, 'rgba(0,0,0,0)')
  sh.addColorStop(1, 'rgba(20,15,10,0.22)')
  g.fillStyle = sh
  g.fillRect(half - rx, ny - ry, 2 * rx, 2 * ry)
  g.restore()
  // the front rib band around the hole
  g.strokeStyle = '#B2ADA5'
  g.lineWidth = 1.0 * U
  g.beginPath()
  g.ellipse(half, ny, rx + 0.5 * U, ry + 0.5 * U, 0, 0, Math.PI)
  g.stroke()
  g.save()
  g.beginPath()
  g.ellipse(half, ny, rx + 1.0 * U, ry + 1.0 * U, 0, 0, Math.PI)
  g.ellipse(half, ny, rx, ry, 0, Math.PI, 0, true)
  g.clip()
  g.strokeStyle = 'rgba(0,0,0,0.1)'
  g.lineWidth = 0.08 * U
  for (let k = 0; k <= 40; k++) {
    const a = (k / 40) * Math.PI
    g.beginPath()
    g.moveTo(half + Math.cos(a) * rx, ny + Math.sin(a) * ry)
    g.lineTo(half + Math.cos(a) * (rx + U), ny + Math.sin(a) * (ry + U))
    g.stroke()
  }
  g.restore()
  g.strokeStyle = 'rgba(255,255,255,0.22)'
  g.lineWidth = 0.1 * U
  g.beginPath()
  g.ellipse(half, ny, rx + 0.1 * U, ry + 0.1 * U, 0, 0.05 * Math.PI, 0.95 * Math.PI)
  g.stroke()
  g.strokeStyle = 'rgba(60,50,40,0.28)'
  g.lineWidth = 0.1 * U
  g.beginPath()
  g.ellipse(half, ny, rx + 1.0 * U, ry + 1.0 * U, 0, 0.03 * Math.PI, 0.97 * Math.PI)
  g.stroke()
  // above the shoulders: cut away (the same line as the other layers' collars)
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = '#000'
  g.beginPath()
  g.moveTo(0, -1)
  for (let X = 0; X <= TW + 1; X += U * 0.5) {
    const c = L.collarTop + 0.6 * U + 1.6 * U * ((X - half) / half) ** 2
    g.lineTo(X, Math.abs(X - half) < rx ? Math.min(c, ny - ry * Math.sqrt(Math.max(0, 1 - ((X - half) / rx) ** 2)) + 0.0) : c)
  }
  g.lineTo(TW + 1, -1)
  g.closePath()
  g.fill()
  g.globalCompositeOperation = 'source-over'
  return tex
}

/** Tape (and its top-stitch) down the centre, and the collar's top edge cut away. */
function finishZipCloth(L: Layout, tex: HTMLCanvasElement, ts: number, st: ZipStyle, seam: string, rolled: string) {
  const { U, TW, h, half } = L
  const g = tex.getContext('2d')!
  g.setTransform(ts, 0, 0, ts, 0, 0)
  // the shell folds over the tape: a soft shadow on the cloth beside it
  for (const s of [-1, 1]) {
    const x0 = half + s * 1.15 * U
    const gr = g.createLinearGradient(x0, 0, x0 + s * 0.9 * U, 0)
    gr.addColorStop(0, 'rgba(0,0,0,0.22)')
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gr
    g.fillRect(Math.min(x0, x0 + s * 0.9 * U), 0, 0.9 * U, h)
    // tape: 1.0 U each side, woven
    const tx0 = half + s * 0.15 * U
    const tg = g.createLinearGradient(tx0, 0, half + s * 1.15 * U, 0)
    tg.addColorStop(0, st.tapeLo)
    tg.addColorStop(0.35, st.tape)
    tg.addColorStop(1, shade(st.tape, -0.12))
    g.fillStyle = tg
    g.fillRect(Math.min(tx0, half + s * 1.15 * U), 0, U, h)
    g.fillStyle = 'rgba(255,255,255,0.07)'
    for (let y = 0; y < h; y += 0.16 * U) g.fillRect(Math.min(tx0, half + s * 1.15 * U), y, U, 0.05 * U)
    // top-stitch on the cloth beside the tape
    g.strokeStyle = seam
    g.lineWidth = 0.08 * U
    g.setLineDash([0.22 * U, 0.12 * U])
    g.beginPath()
    g.moveTo(half + s * 1.45 * U, 0)
    g.lineTo(half + s * 1.45 * U, h)
    g.stroke()
    g.setLineDash([])
  }
  // centre: nothing between the tapes (the teeth cover it)
  g.clearRect(half - 0.15 * U, 0, 0.3 * U, h)
  // the collar's top edge: a rolled lip with a highlight, then cut away above
  g.beginPath()
  for (let X = 0; X <= TW; X += U * 0.5) g.lineTo(X, collarEdge(L, X))
  g.strokeStyle = rolled
  g.lineWidth = 0.5 * U
  g.stroke()
  g.beginPath()
  for (let X = 0; X <= TW; X += U * 0.5) g.lineTo(X, collarEdge(L, X) + 0.32 * U)
  g.strokeStyle = 'rgba(255,255,255,0.22)'
  g.lineWidth = 0.1 * U
  g.stroke()
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = '#000'
  g.beginPath()
  g.moveTo(0, -1)
  for (let X = 0; X <= TW + 1; X += U * 0.5) g.lineTo(X, collarEdge(L, X))
  g.lineTo(TW + 1, -1)
  g.closePath()
  g.fill()
  g.globalCompositeOperation = 'source-over'
  g.setTransform(1, 0, 0, 1, 0, 0)
}

/** One tooth, lit from the upper left. Left half: head pointing right. */
function bakeTooth(st: ZipStyle, U: number, ss: number, right: boolean): HTMLCanvasElement {
  const w = st.tw * U
  const t = st.th * U
  const pad = 0.2 * U
  const c = canvas((w + 2 * pad) * ss, (t + 2 * pad) * ss)
  const g = c.getContext('2d')!
  g.setTransform(right ? -ss : ss, 0, 0, ss, right ? c.width : 0, 0)
  // in this frame the head points to +x for both; for the right tooth the light is mirrored back below
  const x0 = pad
  const y0 = pad
  const lx = right ? 1 : -1 // light's x side in this (possibly mirrored) frame
  const rr = (x: number, y: number, ww: number, hh: number, r: number) => {
    g.beginPath()
    g.roundRect(x, y, ww, hh, r)
  }
  // contact shadow
  g.save()
  g.filter = `blur(${0.05 * U * ss}px)`
  g.fillStyle = 'rgba(30,15,5,0.45)'
  rr(x0 - lx * 0.04 * U, y0 + 0.07 * U, w, t, t * 0.35)
  g.fill()
  g.restore()
  if (st.kind === 'coil') {
    // a coil element: a rounded bead with a highlight arc
    const gr = g.createLinearGradient(0, y0, 0, y0 + t)
    gr.addColorStop(0, st.hi)
    gr.addColorStop(0.35, st.face)
    gr.addColorStop(1, st.lo)
    g.fillStyle = gr
    g.beginPath()
    g.ellipse(x0 + w / 2, y0 + t / 2, w / 2, t / 2, 0, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(200,215,255,0.55)'
    g.lineWidth = 0.05 * U
    g.beginPath()
    g.ellipse(x0 + w / 2, y0 + t / 2, w / 2 - 0.06 * U, t / 2 - 0.05 * U, 0, Math.PI * 1.1, Math.PI * 1.75)
    g.stroke()
    return c
  }
  // body: the tape end (x0) is narrower, the head (x0 + w) is a rounded scoop
  const gr = g.createLinearGradient(0, y0, 0, y0 + t)
  gr.addColorStop(0, st.hi)
  gr.addColorStop(0.28, st.face)
  gr.addColorStop(0.72, st.face)
  gr.addColorStop(1, st.lo)
  g.fillStyle = gr
  rr(x0, y0, w, t, st.kind === 'mould' ? t * 0.32 : t * 0.22)
  g.fill()
  // the head: slightly bulged, a nub that hooks the other side
  g.fillStyle = gr
  g.beginPath()
  g.ellipse(x0 + w - t * 0.38, y0 + t / 2, t * 0.42, t * 0.56, 0, 0, Math.PI * 2)
  g.fill()
  // lit top edge, dark lower edge
  g.strokeStyle = st.hi
  g.lineWidth = 0.05 * U
  g.beginPath()
  g.moveTo(x0 + t * 0.3, y0 + 0.04 * U)
  g.lineTo(x0 + w - t * 0.5, y0 + 0.04 * U)
  g.stroke()
  g.strokeStyle = st.kind === 'mould' ? 'rgba(90,70,40,0.55)' : 'rgba(20,10,0,0.55)'
  g.lineWidth = 0.05 * U
  g.beginPath()
  g.moveTo(x0 + t * 0.2, y0 + t - 0.02 * U)
  g.lineTo(x0 + w - t * 0.35, y0 + t - 0.02 * U)
  g.stroke()
  if (st.kind === 'metal') {
    // a pressed notch and a specular glint
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fillRect(x0 + w * 0.45, y0 + t * 0.35, w * 0.12, t * 0.3)
    g.fillStyle = 'rgba(255,255,255,0.7)'
    g.fillRect(x0 + w * 0.2, y0 + t * 0.2, w * 0.18, t * 0.12)
  } else {
    // moulded plastic: a soft gloss dot
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.beginPath()
    g.ellipse(x0 + w * (right ? 0.62 : 0.32), y0 + t * 0.3, w * 0.12, t * 0.1, 0, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

export function bakeLayer(L: Layout, id: LayerId): Bake {
  const ts = L.dpr
  const ss = L.dpr * 2
  if (id === 'base') return { id, tex: bakeThermal(L, ts), ts, style: null, teeth: null, ss }
  const st = ZIP[id]
  let tex: HTMLCanvasElement
  if (id === 'puffer') {
    tex = bakeBaffled(L, ts, { base: '#D8432F', lit: '#F0705A', fold: '#9E2A1E', seam: '#8A2318', B: 3.2, seed: 3, gloss: 1 })
    finishZipCloth(L, tex, ts, st, '#8A2318', '#7A1E14')
  } else if (id === 'vest') {
    tex = bakeBaffled(L, ts, { base: '#E0A82E', lit: '#F5CB62', fold: '#A87412', seam: '#8E6210', B: 2.0, seed: 5, gloss: 0.6 })
    finishZipCloth(L, tex, ts, st, '#8E6210', '#8A5E10')
  } else if (id === 'fleece') {
    tex = bakeFleece(L, ts)
    finishZipCloth(L, tex, ts, st, 'rgba(150,130,100,0.55)', '#D4C6AC')
  } else {
    tex = bakeKnit(L, ts)
    finishZipCloth(L, tex, ts, st, 'rgba(20,50,38,0.8)', '#24503F')
  }
  return { id, tex, ts, style: st, teeth: [bakeTooth(st, L.U, ss, false), bakeTooth(st, L.U, ss, true)], ss }
}
