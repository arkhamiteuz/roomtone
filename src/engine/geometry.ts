import { bounds, inside, materials, type Material, type Room, type Vec3 } from './model'

export const EPS = 1e-5
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const offset = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t]
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

export function geometry(room: Room) {
  const count = room.points.length
  const planes = new Float32Array((count + 2) * 8)
  room.points.forEach(([x, y], i) => {
    const [bx, by] = room.points[(i + 1) % count]
    const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy)
    const nx = -dy / length, ny = dx / length
    planes.set([nx, ny, 0, nx * x + ny * y, x, y, dx / length, dy / length], i * 8)
  })
  planes.set([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, -1, -room.height, 0, 0, 0, 0], count * 8)
  const lengths = Float32Array.from(room.points.map(([x, y], i) => {
    const b = room.points[(i + 1) % count]
    return Math.hypot(b[0] - x, b[1] - y)
  }))
  const patches = room.points.map((_, i) => room.treatments.filter(patch => patch.wall === i).reverse())
  const base = [...room.walls, room.floor, room.ceiling]
  const box = bounds(room.points)
  const normal = (i: number): Vec3 => [planes[i * 8], planes[i * 8 + 1], planes[i * 8 + 2]]
  function coordinate(i: number, x: number, y: number) {
    const j = i * 8
    return ((x - planes[j + 4]) * planes[j + 6] + (y - planes[j + 5]) * planes[j + 7]) / lengths[i]
  }
  function material(i: number, x: number, y: number, z: number): Material {
    if (i < count && patches[i].length) {
      const u = coordinate(i, x, y), h = z / room.height
      for (const p of patches[i]) if (u >= p.u0 && u <= p.u1 && h >= p.z0 && h <= p.z1) return p.material
    }
    if (i === count + 1 && room.cloud) {
      const u = (x - box[0]) / (box[2] - box[0]), v = (y - box[1]) / (box[3] - box[1])
      const cloud = room.cloud
      if (u >= cloud.x0 && u <= cloud.x1 && v >= cloud.y0 && v <= cloud.y1) return cloud.material
    }
    return base[i]
  }
  function contains(i: number, p: Vec3) {
    if (i >= count) return inside(room.points, p[0], p[1])
    const u = coordinate(i, p[0], p[1])
    return u >= -EPS && u <= 1 + EPS && p[2] >= -EPS && p[2] <= room.height + EPS
  }
  // The caller reuses its hit buffer throughout the hot loop.
  function hit(x: number, y: number, z: number, dx: number, dy: number, dz: number, out: Float32Array) {
    let best = Infinity, index = -1
    for (let i = 0; i < planes.length; i += 8) {
      const nx = planes[i], ny = planes[i + 1], nz = planes[i + 2]
      const heading = nx * dx + ny * dy + nz * dz
      if (heading >= -EPS) continue
      const t = (planes[i + 3] - nx * x - ny * y - nz * z) / heading
      if (t <= EPS || t >= best) continue
      const face = i / 8
      if (face < count) {
        const hz = z + dz * t
        const along = (x + dx * t - planes[i + 4]) * planes[i + 6] + (y + dy * t - planes[i + 5]) * planes[i + 7]
        if (hz < -EPS || hz > room.height + EPS || along < -EPS || along > lengths[face] + EPS) continue
      }
      best = t
      index = face
    }
    out[0] = best
    out[1] = index
  }
  const query = new Float32Array(2)
  function visible(a: Vec3, b: Vec3) {
    const d = sub(b, a), distance = Math.hypot(...d)
    const ray = unit(d)
    // Offset from both surfaces so only intervening geometry blocks the path.
    const start = offset(a, ray, .0002)
    hit(...start, ...ray, query)
    return query[0] >= distance - .0005
  }
  function mirror(i: number, p: Vec3) {
    const n = normal(i)
    return offset(p, n, 2 * (planes[i * 8 + 3] - dot(p, n)))
  }
  function onPlane(i: number, from: Vec3, to: Vec3) {
    const n = normal(i), d = sub(to, from)
    const denominator = dot(d, n)
    if (Math.abs(denominator) < EPS) return null
    const t = (planes[i * 8 + 3] - dot(from, n)) / denominator
    if (t <= EPS || t >= 1 - EPS) return null
    const p = offset(from, d, t)
    return contains(i, p) ? p : null
  }
  return { count, planes, lengths, material, normal, coordinate, visible, hit, mirror, onPlane }
}

export function estimateDecay(room: Room) {
  const g = geometry(room)
  const area = Math.abs(room.points.reduce((a, p, i) => {
    const q = room.points[(i + 1) % g.count]
    return a + p[0] * q[1] - p[1] * q[0]
  }, 0) / 2)
  const volume = area * room.height
  const surface = 2 * area + g.lengths.reduce((a, b) => a + b, 0) * room.height
  const absorption = materials[room.floor].absorption.map((a, band) => area * (a + materials[room.ceiling].absorption[band]))
  if (room.cloud) {
    const [x0, y0, x1, y1] = bounds(room.points)
    const c = room.cloud, cells = 32
    let covered = 0
    for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
      const u = c.x0 + (c.x1 - c.x0) * (x + .5) / cells
      const v = c.y0 + (c.y1 - c.y0) * (y + .5) / cells
      if (inside(room.points, x0 + (x1 - x0) * u, y0 + (y1 - y0) * v)) covered++
    }
    const cloudArea = covered / (cells * cells) * (x1 - x0) * (y1 - y0) * (c.x1 - c.x0) * (c.y1 - c.y0)
    materials[c.material].absorption.forEach((a, b) => { absorption[b] += cloudArea * (a - materials[room.ceiling].absorption[b]) })
  }
  // Integrate non-overlapping patch cells exactly, respecting the visible top layer.
  for (let i = 0; i < g.count; i++) {
    const patches = room.treatments.filter(p => p.wall === i)
    const us = [...new Set([0, 1, ...patches.flatMap(p => [p.u0, p.u1])])].sort((a, b) => a - b)
    const zs = [...new Set([0, 1, ...patches.flatMap(p => [p.z0, p.z1])])].sort((a, b) => a - b)
    for (let u = 1; u < us.length; u++) for (let z = 1; z < zs.length; z++) {
      const um = (us[u - 1] + us[u]) / 2, zm = (zs[z - 1] + zs[z]) / 2
      const patch = patches.findLast(p => um > p.u0 && um < p.u1 && zm > p.z0 && zm < p.z1)
      const cell = (us[u] - us[u - 1]) * (zs[z] - zs[z - 1]) * g.lengths[i] * room.height
      materials[patch?.material ?? room.walls[i]].absorption.forEach((a, b) => { absorption[b] += a * cell })
    }
  }
  return absorption.map((a, b) => .161 * volume / (-surface * Math.log(Math.max(.001, 1 - a / surface)) + 4 * volume * [0.00008, .0006, .003][b]))
}
