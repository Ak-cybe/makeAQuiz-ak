/*
 * Adapted from Symbiote for MakeAQuiz
 * https://github.com/vishalx0707/vishal-portfolio-site/blob/b9bdf83a11634cec3085f5070dfe9be9e436d8d3/symbiote/symbiote.js
 * Copyright (c) 2026 Vishal Kaithoju. MIT license in public/symbiote-LICENSE.txt.
 */

type Point = {
  x: number
  y: number
  r: number
  phase: number
  nx?: number
  ny?: number
  light?: number
  glint?: number
}

// Only animate the switch. next-themes owns the root class and saved preference.
export function startThemeInk(
  button: HTMLElement,
  spreading: boolean,
  apply: (dark: boolean) => void,
) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches || document.hidden || !window.Path2D ||
      !window.CSS?.supports('mix-blend-mode', 'difference')) {
    apply(spreading)
    return
  }

  const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
  const ms = mobile ? (spreading ? 1280 : 1140) : spreading ? 1780 : 1620
  const rect = button.getBoundingClientRect()
  const wash = layer('wash')
  const ink = layer('ink')
  const events = new AbortController()
  let dark = spreading
  let frame: number
  let timeout: number

  function resetTimeout() {
    window.clearTimeout(timeout)
    timeout = window.setTimeout(finish, ms + 1000)
  }

  function finish() {
    if (events.signal.aborted) return
    events.abort()
    window.clearTimeout(timeout)
    cancelAnimationFrame(frame)
    wash.remove()
    ink.remove()
    wash.width = ink.width = 0
    apply(dark)
  }

  try {
    const render = makeField(ink, wash, rect.left + rect.width / 2, rect.top + rect.height / 2, spreading, mobile)
    if (!render) {
      finish()
      return
    }
    document.body.append(wash, ink)
    const passive = { signal: events.signal, passive: true }
    for (const event of ['resize', 'scroll', 'pagehide'])
      window.addEventListener(event, finish, passive)
    document.addEventListener('visibilitychange', finish, passive)
    reduced.addEventListener('change', finish, passive)
    window.visualViewport?.addEventListener('resize', finish, passive)
    ink.addEventListener('contextlost', finish, passive)
    wash.addEventListener('contextlost', finish, passive)

    let previous = performance.now()
    let progress = spreading ? 0 : 1
    function paint(now: number) {
      if (events.signal.aborted) return
      const elapsed = now - previous
      if (elapsed > 250) return finish()
      if (elapsed >= 15) {
        previous = now
        progress = clamp(progress + (dark ? elapsed : -elapsed) / ms)
        if (progress === 0 || progress === 1) return finish()
        try {
          render(progress)
        } catch {
          return finish()
        }
      }
      frame = requestAnimationFrame(paint)
    }
    resetTimeout()
    frame = requestAnimationFrame(paint)
    return {
      finish,
      reverse() {
        dark = !dark
        resetTimeout()
        return dark
      },
    }
  } catch {
    finish()
  }
}

function layer(name: 'ink' | 'wash') {
  const canvas = document.createElement('canvas')
  canvas.dataset.symbiote = name
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    display: 'block',
    width: '100%',
    height: '100%',
    maxWidth: 'none',
    maxHeight: 'none',
    pointerEvents: 'none',
    zIndex: '2147483647',
    margin: '0',
    border: '0',
    padding: '0',
    background: 'transparent',
    mixBlendMode: name === 'wash' ? 'difference' : 'normal',
  })
  return canvas
}

// Keep artwork in its original colors. Measure visible rectangles once per sweep.
function makeWash(canvas: HTMLCanvasElement, spreading: boolean, w: number, h: number) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.scale(canvas.width / w, canvas.height / h)
  const holes: [number, number, number, number][] = []
  for (const el of document.querySelectorAll('img, video, canvas, .gradient-hero, .gradient-primary, .gradient-accent')) {
    const r = el.getBoundingClientRect()
    if (r.bottom <= 0 || r.top >= h || r.right <= 0 || r.left >= w) continue
    holes.push([r.left, r.top, r.width, r.height])
  }
  return (boundary: Path2D) => {
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    if (!spreading) boundary.rect(0, 0, w, h)
    ctx.clip(boundary, 'evenodd')
    ctx.fillStyle = spreading ? '#f5f5f5' : '#ffffff'
    ctx.fillRect(0, 0, w, h)
    for (const hole of holes) ctx.clearRect(...hole)
    ctx.restore()
  }
}

const { min, max, hypot, sin, cos, PI } = Math
const tau = 2 * PI
const clamp = (u: number) => max(0, min(1, u))
function smooth(u: number) {
  const s = clamp(u)
  return s * s * (3 - 2 * s)
}

// Draw contours with a changing cross section instead of constant-width strokes.
// Highlights follow the normals of the strand and break up around each bend.
function ribbon(
  c: CanvasRenderingContext2D, points: Point[], color: string, offset: number,
  thickness: number | ((point: Point) => number), closed = false,
) {
  const count = points.length
  const path = new Path2D()
  for (const side of [1, -1]) {
    for (let j = 0; j <= count; j++) {
      const n = closed ? j % count : min(j, count - 1)
      const p = points[side === 1 ? n : count - 1 - n]
      const half = typeof thickness === 'number' ? thickness : thickness(p)
      const d = p.r * (offset + side * half)
      path.lineTo(p.x + p.nx * d, p.y + p.ny * d)
    }
  }
  c.fillStyle = color
  c.fill(path)
}

function coat(c: CanvasRenderingContext2D, points: Point[], closed = false) {
  // Round tight turns before offsetting the spine into two edges.
  if (!closed) {
    for (let pass = 0; pass < 2; pass++) {
      let prev = points[0]
      for (let i = 1; i < points.length - 1; i++) {
        const p = points[i],
          next = points[i + 1]
        const x = (prev.x + 2 * p.x + next.x) / 4,
          y = (prev.y + 2 * p.y + next.y) / 4
        prev = p
        points[i] = { ...p, x, y }
      }
    }
  }
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const prev = points[i - 1] || (closed ? points[points.length - 1] : p)
    const next = points[i + 1] || (closed ? points[0] : p)
    const dx = next.x - prev.x,
      dy = next.y - prev.y
    const length = hypot(dx, dy) || 1
    p.nx = -dy / length
    p.ny = dx / length
    const facing = 0.55 * p.nx + 0.83 * p.ny
    p.light = smooth(0.57 + 0.48 * facing + 0.34 * sin(p.phase))
    p.glint = smooth(2.8 * (p.light - 0.67) + 0.27 * cos(1.7 * p.phase))
  }
  // Paint a narrow contact shadow along the body, avoiding a full-screen blur.
  c.save()
  c.translate(0, 2)
  ribbon(c, points, '#00091a14', 0, 1.2, closed)
  ribbon(c, points, '#00091a1a', 0, 1.07, closed)
  c.restore()
  ribbon(c, points, '#040508', 0, 1, closed)
  ribbon(c, points, '#11151d', -0.29, (p) => 0.31 * p.light, closed)
  ribbon(c, points, '#28313e', -0.44, (p) => 0.16 * p.light, closed)
  ribbon(c, points, '#627589', -0.49, (p) => 0.07 * p.glint, closed)
  ribbon(c, points, '#c1d4e5', -0.51, (p) => 0.026 * p.glint * p.glint, closed)
  ribbon(c, points, '#1b232e', 0.69, (p) => 0.14 * (1 - 0.8 * p.light), closed)
  ribbon(c, points, '#8e9bae', 0.7, (p) => 0.032 * smooth(0.75 - p.light + 0.32 * cos(p.phase)), closed)
}

function makeField(
  canvas: HTMLCanvasElement, wash: HTMLCanvasElement, x: number, y: number,
  spreading: boolean, mobile: boolean,
) {
  const root = document.documentElement
  const w = root.clientWidth,
    h = root.clientHeight
  if (!w || !h) return null
  const far = hypot(max(x, w - x), max(y, h - y))
  const scale = min(mobile ? min(w, h) / 530 : 1.55, far / 1110)
  // A bounded, CPU-backed drawing surface keeps ribbon tessellation off the GPU.
  const dpr = min(1.25, devicePixelRatio, Math.sqrt((mobile ? 540000 : 1250000) / (w * h)))
  canvas.width = wash.width = Math.ceil(w * dpr)
  canvas.height = wash.height = Math.ceil(h * dpr)
  const c = canvas.getContext('2d', { willReadFrequently: true })
  const shade = makeWash(wash, spreading, w, h)
  if (!c || !shade) return null
  c.scale(canvas.width / w, canvas.height / h)
  const count = mobile ? 36 : 54
  const arms = Array.from({ length: count }, (_, i) => {
    const angle = (tau * (i + 0.31 * sin(i * 31))) / count
    const seed = 3.71 * i
    return {
      angle,
      seed,
      dx: cos(angle),
      dy: sin(angle),
      length: 153 + 80 * sin(8.6 * i) + 46 * cos(i * 17),
      size: 20 + 8 * cos(i * 5.6) + 5 * sin(i * 7.8),
      speed: 17 + 4 * sin(i * 7),
      side: i % 2 ? 1 : -1,
    }
  })
  const segments = mobile ? 160 : 352
  const trunkSteps = mobile ? 26 : 48,
    forkSteps = mobile ? 12 : 22
  const rootSteps = mobile ? 6 : 12
  const angles = Array.from({ length: segments }, (_, i) => {
    const a = (i * tau) / segments
    return { a, dx: cos(a), dy: sin(a) }
  })
  return (t: number) => {
    c.clearRect(0, 0, w, h)
    const pulse = sin(PI * t)
    const strength = scale * smooth(t * 3.8) * smooth((1 - t) * 4.4)
    const radius = (far + 8) * (0.62 * t + 0.38 * smooth(t))
    const wave = t * 7.5
    function boundary(a: number) {
      const folds =
        44 * sin(5 * a + wave * 0.4) +
        33 * cos(9 * a - wave * 0.36) +
        20 * sin(16 * a + wave * 0.7) +
        8 * cos(29 * a - wave) +
        4 * sin(43 * a + wave)
      return radius + folds * strength
    }
    const rim = []
    const path = new Path2D()
    for (const { a, dx, dy } of angles) {
      const r = boundary(a)
      const px = x + dx * r,
        py = y + dy * r
      const phase = 23 * a + wave
      rim.push({ x: px, y: py, r: strength * (11 + 4 * sin(phase) + 3 * cos(7 * a - wave)), phase })
      path.lineTo(px, py)
    }
    path.closePath()
    shade(path)
    if (strength < 0.01) return
    coat(c, rim, true)

    for (const { angle, seed, dx, dy, length, size, speed, side } of arms) {
      const base = boundary(angle)
      const bx = x + dx * base,
        by = y + dy * base
      if (bx < -90 * scale || bx > w + 90 * scale || by < -90 * scale || by > h + 90 * scale) continue
      // The tip finds purchase, stretches out and waits while the root catches up.
      // On release, adhesion holds each tip a little longer before it lets go.
      const cycle = t * speed + seed
      const grip = smooth(0.5 + 0.5 * sin(cycle))
      const pull = spreading ? 1 : 0.88 + 0.34 * smooth(0.45 + 0.65 * sin(cycle - 1))
      const reach = strength * (length * (0.74 + 0.32 * grip) + 14 * sin(cycle * 0.63)) * pull
      const thickness = (size * strength * (0.91 - 0.24 * grip)) / Math.sqrt(pull)
      const bend = 0.55 + 0.45 * pulse
      // Sample along a trail fixed in page coordinates. As the root advances,
      // the same bends travel down the body rather than sliding over the page.
      function trail(distance: number) {
        const k = distance / scale
        return (
          (25 * sin(k * 0.025 + seed) + 10 * cos(k * 0.049 + seed * 3) + 22 * sin(k * 0.014 - seed)) *
          strength *
          bend
        )
      }
      const start = trail(base)
      function center(u: number) {
        const distance = base + reach * u
        const offset =
          trail(distance) -
          start * (1 - smooth(u * 1.4)) +
          strength * u * (11 * sin(cycle - 5 * u) + 18 * side * cos(cycle * 0.52 - 6 * u))
        return { x: x + dx * distance - dy * offset, y: y + dy * distance + dx * offset }
      }
      const points = []
      // A submerged root narrows into the dark surface behind the advancing rim.
      for (let i = rootSteps; i > 0; i--) {
        const v = i / rootSteps
        const distance = base - 58 * strength * v
        const offset = (trail(distance) - start) * 0.56
        points.push({
          x: x + distance * dx - offset * dy,
          y: y + distance * dy + offset * dx,
          r: thickness * (1 - smooth(v)),
          phase: (distance / scale) * 0.064 - wave + seed,
        })
      }
      for (let i = 0; i <= trunkSteps; i++) {
        const u = i / trunkSteps
        const phase = ((base + reach * u) / scale) * 0.064 - wave + seed
        const taper = 0.72 * (1 - u) ** 2 + 0.28 * (1 - u) + 0.08
        const bulge = (0.15 * sin(phase) + 0.09 * cos(phase * 1.86)) * smooth(u * 6)
        const tip = 0.11 * grip * smooth((u - 0.84) * 9)
        const r = thickness * (taper * (1 + bulge) + tip) * Math.sqrt(clamp((1 - u) * 18))
        points.push({ ...center(u), r, phase })
      }
      // Smaller filaments split away from the trunk on their own rhythm.
      const forks = length > (mobile ? 205 : 140) ? 2 : 1
      for (let j = 0; j < forks; j++) {
        const fork = []
        const origin = j ? 0.53 : 0.25
        const sign = j ? -side : side
        const split = seed + j * 2 + wave * 1.43
        const span = 0.53 + 0.2 * sin(split)
        for (let i = 0; i <= forkSteps; i++) {
          const u = i / forkSteps
          const p = center(origin + u * span)
          const spread = sign * strength * u * (49 + 22 * sin(split + 4 * u) + 13 * sin(seed - u * 9))
          fork.push({
            x: p.x - dy * spread,
            y: p.y + dx * spread,
            r: thickness * (j ? 0.16 : 0.25) * (1 - u) ** 1.25,
            phase: split + u * 9,
          })
        }
        coat(c, fork)
      }
      coat(c, points)
    }
  }
}
