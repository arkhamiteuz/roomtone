import { geometry, sub, unit } from './geometry'
import { BIN, BINS, buildIR, decayTime, integrated, irMetrics, randomGenerator, type Arrival } from './ir'
import { bounds, inside, materials, SAMPLE_RATE, signedArea, SPEED, type Bands, type Room, type Simulation, type Vec3 } from './model'

const AIR = [.00032, .0024, .012]
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const GRID = 64
const BOUNCES = 35
const RADIUS = .24

export function simulate(room: Room, rayCount = 15000): Simulation {
  const g = geometry(room), { source, receiver } = room
  const rayTotal = Math.max(500, Math.min(80000, Math.round(rayCount)))
  const rng = randomGenerator(159729), phase = randomGenerator(86411)
  const field = new Float32Array(BINS * 3), capture = new Float32Array(BINS * 3)
  const heat = new Float32Array(GRID * GRID * 3)
  const coverage = new Float32Array(BINS)
  const reflections = new Float32Array(g.count + 2), hotspots = new Float32Array(g.count)
  const hotspotEnergy = new Float32Array(g.count)
  const paths: Float32Array[] = [], arrivals: Arrival[] = []
  const box = bounds(room.points)
  const width = box[2] - box[0], depth = box[3] - box[1]
  const size = [width, depth, room.height]
  const volume = signedArea(room.points) * room.height
  const front = unit([source[0] - receiver[0], source[1] - receiver[1], 0])
  const panFor = (x: number, y: number) => .88 * (x * -front[1] + y * front[0]) / (Math.hypot(x, y) || 1)
  let onset = Infinity

  function imageArrival(vertices: Vec3[], surfaces: number[]) {
    let distance = 0
    const remaining: Bands = [1, 1, 1]
    for (let i = 1; i < vertices.length; i++) {
      const a = vertices[i - 1], b = vertices[i]
      if (!g.visible(a, b)) return
      distance += Math.hypot(...sub(b, a))
      if (i > surfaces.length) continue
      const mat = materials[g.material(surfaces[i - 1], ...b)]
      for (let band = 0; band < 3; band++) remaining[band] *= (1 - mat.absorption[band]) * (1 - mat.scattering)
    }
    const energy = remaining.map((v, b) => v * Math.exp(-AIR[b] * distance) / Math.max(.16, distance ** 2)) as Bands
    const time = distance / SPEED
    const from = vertices[vertices.length - 2]
    arrivals.push({ time, energy, pan: panFor(from[0] - receiver[0], from[1] - receiver[1]), direct: surfaces.length === 0 })
    onset = Math.min(onset, time)
    if (surfaces.length === 1) {
      const face = surfaces[0]
      reflections[face] = energy[0] + energy[1] + energy[2]
      if (face < g.count) hotspots[face] = g.coordinate(face, vertices[1][0], vertices[1][1])
    }
  }

  imageArrival([source, receiver], [])
  for (let a = 0; a < g.count + 2; a++) {
    const first = g.mirror(a, source)
    const bounce = g.onPlane(a, receiver, first)
    if (bounce) imageArrival([source, bounce, receiver], [a])
    for (let b = 0; b < g.count + 2; b++) {
      if (a === b) continue
      const second = g.onPlane(b, receiver, g.mirror(b, first))
      const near = second && g.onPlane(a, second, first)
      if (second && near) imageArrival([source, near, second, receiver], [a, b])
    }
  }

  const hit = new Float32Array(2), energy = new Float32Array(3)
  for (let ray = 0; ray < rayTotal; ray++) {
    let dz = 1 - 2 * (ray + .5) / rayTotal
    const radial = Math.sqrt(1 - dz * dz)
    let dx = radial * Math.cos(ray * GOLDEN), dy = radial * Math.sin(ray * GOLDEN)
    let [x, y, z] = source
    let total = 0, scattered = false
    const record = ray % Math.ceil(rayTotal / 150) === 0
    const path = record ? [...source] : undefined
    energy.fill(1)

    for (let bounce = 0; bounce <= BOUNCES; bounce++) {
      g.hit(x, y, z, dx, dy, dz, hit)
      const length = hit[0], face = hit[1]
      if (face < 0 || total / SPEED > (BINS - 1) * BIN) break
      const endX = x + dx * length, endY = y + dy * length, endZ = z + dz * length
      const rx = receiver[0] - x, ry = receiver[1] - y, rz = receiver[2] - z
      const projection = rx * dx + ry * dy + rz * dz
      if ((bounce > 2 || scattered) && projection > 0 && projection < length
        && rx * rx + ry * ry + rz * rz - projection ** 2 < RADIUS ** 2) {
        const distance = total + projection, time = distance / SPEED
        const idx = Math.min(BINS - 1, Math.floor(time / BIN)) * 3
        const received = [0, 1, 2].map(b => energy[b] * Math.exp(-AIR[b] * projection) * 4 / (rayTotal * RADIUS ** 2)) as Bands
        onset = Math.min(onset, time)
        if (time < (Number.isFinite(onset) ? onset : 0) + .048) {
          const fade = Math.min(1, Math.max(0, (.048 - (time - onset)) / .018))
          arrivals.push({ time, energy: received.map(v => v * fade) as Bands, pan: panFor(-dx, -dy), polarity: phase() < .5 ? -1 : 1 })
        }
        for (let b = 0; b < 3; b++) capture[idx + b] += received[b]
      }

      const firstBin = Math.floor(total / SPEED / BIN)
      const lastBin = Math.min(BINS - 1, Math.floor((total + length) / SPEED / BIN))
      const binMetres = SPEED * BIN
      for (let n = firstBin; n <= lastBin; n++) {
        const start = Math.max(0, n * binMetres - total)
        const end = Math.min(length, (n + 1) * binMetres - total)
        const fraction = (end - start) / binMetres / rayTotal
        coverage[n] += fraction
        for (let b = 0; b < 3; b++) field[n * 3 + b] += energy[b] * fraction * Math.exp(-AIR[b] * (start + end) / 2)
      }

      // Take the ray contribution through a thin listener-height slab and
      // bilinearly splat sampled path length to adjacent grid cells.
      const slab = .30
      const ha = Math.abs(dz) < 1e-8 ? -Infinity : (receiver[2] - slab - z) / dz
      const hb = Math.abs(dz) < 1e-8 ? Infinity : (receiver[2] + slab - z) / dz
      const from = Math.max(0, Math.min(ha, hb)), to = Math.min(length, Math.max(ha, hb))
      if (to > from && (Math.abs(dz) >= 1e-8 || Math.abs(z - receiver[2]) <= slab)) {
        const steps = Math.ceil((to - from) * Math.hypot(dx / width, dy / depth) * GRID / 2) || 1
        const step = (to - from) / steps
        for (let j = 0; j < steps; j++) {
          const t = from + (j + .5) * step
          const gx = Math.max(0, Math.min(GRID - 1.0001, ((x + dx * t - box[0]) / width) * GRID - .5))
          const gy = Math.max(0, Math.min(GRID - 1.0001, ((y + dy * t - box[1]) / depth) * GRID - .5))
          const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy
          const cell = (iy * GRID + ix) * 3
          for (let b = 0; b < 3; b++) {
            const value = energy[b] * Math.exp(-AIR[b] * t) * step / rayTotal
            heat[cell + b] += value * (1 - fx) * (1 - fy)
            heat[cell + 3 + b] += value * fx * (1 - fy)
            heat[cell + GRID * 3 + b] += value * (1 - fx) * fy
            heat[cell + (GRID + 1) * 3 + b] += value * fx * fy
          }
        }
      }
      if (path && path.length < 39) path.push(endX, endY, endZ)
      if (bounce === BOUNCES) break
      const mat = materials[g.material(face, endX, endY, endZ)]
      for (let b = 0; b < 3; b++) energy[b] *= (1 - mat.absorption[b]) * Math.exp(-AIR[b] * length)
      if (bounce === 0 && face < g.count && reflections[face] === 0) {
        const value = energy[1] / Math.max(.5, length * length)
        hotspots[face] += value * g.coordinate(face, endX, endY)
        hotspotEnergy[face] += value
      }
      if (Math.max(energy[0], energy[1], energy[2]) < 1e-8) break
      const n = face * 8, nx = g.planes[n], ny = g.planes[n + 1], nz = g.planes[n + 2]
      if (rng() < mat.scattering) {
        // Cosine-weighted diffuse reflection conserves the surviving band energy.
        const azimuth = rng() * Math.PI * 2, r = Math.sqrt(rng()), normalPart = Math.sqrt(1 - r * r)
        const a = r * Math.cos(azimuth), b = r * Math.sin(azimuth)
        dx = nx * normalPart - ny * a + (nz ? b : 0)
        dy = ny * normalPart + nx * a + (nz ? a : 0)
        dz = nz ? nz * normalPart : b
        scattered = true
      } else {
        const dot = 2 * (dx * nx + dy * ny + dz * nz)
        dx -= dot * nx; dy -= dot * ny; dz -= dot * nz
      }
      total += length
      x = endX + nx * .00008; y = endY + ny * .00008; z = endZ + nz * .00008
    }
    if (path && path.length > 3) paths.push(Float32Array.from(path))
  }

  for (let i = 0; i < g.count; i++) {
    if (reflections[i] > 0) continue
    hotspots[i] = hotspotEnergy[i] ? hotspots[i] / hotspotEnergy[i] : .5
    reflections[i] = hotspotEnergy[i] / rayTotal
  }

  const decay = [0, 1, 2].map(b => integrated(Float32Array.from({ length: BINS }, (_, i) => field[i * 3 + b])))
  // A Schroeder slope is biased once the configured bounce horizon cuts
  // off appreciable ray traffic. Fit energy density before that cutoff.
  const cutoffIndex = coverage.findIndex((weight, i) => i >= 5 && weight < .94)
  const cutoff = cutoffIndex < 0 ? BINS : cutoffIndex
  const rt = decay.map((curve, b) => {
    const reference = field[b]
    const cutoffLevel = field[cutoff * 3 + b] ?? 0
    const t = decayTime(curve, BIN, -5, -35) || decayTime(curve, BIN, -5, -25)
    if (t && cutoffLevel / reference < .00016) return t
    let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0, count = 0
    for (let i = 5; i < cutoff; i++) {
      const value = field[i * 3 + b]
      if (value < reference * .0004) break
      const x = i * BIN, y = 10 * Math.log10(value)
      count++; sumX += x; sumY += y; sumXX += x * x; sumXY += x * y
    }
    const slope = (count * sumXY - sumX * sumY) / (count * sumXX - sumX * sumX)
    return Number.isFinite(slope) && slope < -1 ? Math.min(12, -60 / slope) : Math.max(.03, t)
  }) as Bands

  const modes = size.flatMap((dimension, a) => [1, 2, 3, 4].map(order => ({
    axis: ['X axis', 'Y axis', 'Height'][a], order, hz: SPEED * order / (2 * dimension),
    coupling: Math.abs(Math.cos(Math.PI * order * (source[a] - (a === 2 ? 0 : box[a])) / dimension)
      * Math.cos(Math.PI * order * (receiver[a] - (a === 2 ? 0 : box[a])) / dimension)),
  }))).sort((a, b) => a.hz - b.hz)
  const corners = new Float32Array(g.count)
  // Rigid-wall axial standing-wave envelopes approximate low-frequency pressure.
  // The source coupling and traced low-band decay determine their contribution.
  const axial = modes.filter(m => m.hz <= 185 && m.hz >= 40)
  const lowAverage = heat.reduce((a, b, i) => a + (i % 3 === 0 ? b : 0), 0) / (GRID * GRID)
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const px = box[0] + (x + .5) * width / GRID, py = box[1] + (y + .5) * depth / GRID
    if (!inside(room.points, px, py)) continue
    const relative = [px - box[0], py - box[1], receiver[2]]
    const src = [source[0] - box[0], source[1] - box[1], source[2]]
    let modal = 0
    for (const m of axial) {
      const axis = m.axis === 'X axis' ? 0 : m.axis === 'Y axis' ? 1 : 2
      const k = Math.PI * m.order / size[axis]
      const weight = 1 / (1 + (Math.log2(m.hz / 125) * 1.6) ** 2)
      modal += (Math.cos(k * relative[axis]) * Math.cos(k * src[axis])) ** 2 * weight
    }
    const i = (y * GRID + x) * 3
    heat[i] += lowAverage * Math.min(4, rt[0] * 2) * modal / Math.max(1, axial.length) * 4
    room.points.forEach(([cx, cy], corner) => {
      if (Math.hypot(px - cx, py - cy) < Math.min(width, depth) * .14) corners[corner] += heat[i]
    })
  }

  if (!Number.isFinite(onset)) onset = Math.hypot(...sub(source, receiver)) / SPEED
  const renderField = field.slice()
  for (let b = 0; b < 3; b++) {
    const anchor = Math.floor(Math.min(rt[b] * .30, cutoff * BIN * .67, .34) / BIN)
    if (rt[b] < .65 || !field[anchor * 3 + b]) continue
    const reference = field[anchor * 3 + b]
    for (let i = anchor + 1; i < BINS; i++) {
      const predicted = reference * 10 ** (-6 * (i - anchor) * BIN / rt[b])
      const blend = Math.min(1, (i - anchor) / Math.max(1, cutoff - anchor))
      renderField[i * 3 + b] = field[i * 3 + b] * (1 - blend) + predicted * blend
    }
  }
  const ir = buildIR(arrivals, renderField, capture, rt, onset)
  return { ir, sampleRate: SAMPLE_RATE, rt, ...irMetrics(ir, onset), volume, modes, grid: { values: heat, size: GRID, bounds: box }, paths, decay, reflections, hotspots, corners, rays: rayTotal }
}
