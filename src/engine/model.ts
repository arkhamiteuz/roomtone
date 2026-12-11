export type Point = [number, number]
export type Vec3 = [number, number, number]
export type Bands = [number, number, number]

export const materials = {
  Concrete: { absorption: [0.02, 0.03, 0.05], scattering: 0.07, color: '#8b91a7' },
  Glass: { absorption: [0.18, 0.04, 0.03], scattering: 0.04, color: '#62c6df' },
  Drywall: { absorption: [0.29, 0.05, 0.07], scattering: 0.10, color: '#a9a1cd' },
  Wood: { absorption: [0.15, 0.07, 0.06], scattering: 0.14, color: '#c99870' },
  'Heavy Curtain': { absorption: [0.14, 0.55, 0.72], scattering: 0.26, color: '#e089af' },
  'Acoustic Foam': { absorption: [0.15, 0.85, 0.95], scattering: 0.31, color: '#a18aff' },
  'Bass Trap': { absorption: [0.65, 0.85, 0.90], scattering: 0.37, color: '#44d9b7' },
}
export type Material = keyof typeof materials
export type Treatment = { wall: number; u0: number; u1: number; z0: number; z1: number; material: 'Acoustic Foam' | 'Bass Trap' }
export type Cloud = { x0: number; x1: number; y0: number; y1: number; material: Treatment['material'] }
export type Room = {
  points: Point[]
  height: number
  walls: Material[]
  floor: Material
  ceiling: Material
  source: Vec3
  receiver: Vec3
  treatments: Treatment[]
  cloud?: Cloud
}
export type Simulation = {
  ir: [Float32Array, Float32Array]
  sampleRate: number
  rt: Bands
  edt: number
  clarity: number
  volume: number
  modes: { axis: string; order: number; hz: number; coupling: number }[]
  grid: { values: Float32Array; size: number; bounds: [number, number, number, number] }
  paths: Float32Array[]
  decay: Float32Array[]
  reflections: Float32Array
  hotspots: Float32Array
  corners: Float32Array
  rays: number
}

export const SPEED = 343
export const SAMPLE_RATE = 44100
export const TARGET = [0.2, 0.4] as const
export const presetNames = ['Bedroom Studio', 'Pro Control Room', 'L-Shaped Room', 'Concrete Garage'] as const
export type Preset = typeof presetNames[number]

export function preset(name: Preset): Room {
  const [w, d, height] = name === 'Bedroom Studio' ? [3.5, 4.2, 2.65]
    : name === 'Pro Control Room' ? [5, 6.5, 3]
      : name === 'Concrete Garage' ? [6, 8, 3.4] : [5.5, 6, 2.8]
  const points: Point[] = name === 'L-Shaped Room'
    ? [[0, 0], [w, 0], [w, d * .58], [w * .61, d * .58], [w * .61, d], [0, d]]
    : [[0, 0], [w, 0], [w, d], [0, d]]
  const garage = name === 'Concrete Garage'
  return {
    points, height,
    walls: points.map((_, i) => garage ? 'Concrete' : i === 2 ? 'Heavy Curtain' : i === 0 ? 'Wood' : 'Drywall'),
    floor: garage ? 'Concrete' : 'Wood', ceiling: garage ? 'Concrete' : 'Drywall',
    source: [w * .34, d * .25, 1.25], receiver: [w * .59, d * .63, 1.2],
    treatments: [],
  }
}
export const bounds = (points: Point[]): [number, number, number, number] => [
  Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
  Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1])),
]
export const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
export const signedArea = (points: Point[]) => points.reduce((area, a, i) => {
  const b = points[(i + 1) % points.length]
  return area + a[0] * b[1] - a[1] * b[0]
}, 0) / 2
export function inside(points: Point[], x: number, y: number) {
  let result = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j]
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) result = !result
  }
  return result
}
export function safePoint(points: Point[], x: number, y: number) {
  if (!inside(points, x, y)) return false
  return points.every(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length]
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) > .09
  })
}
export function validRoom(room: Room) {
  const { points } = room
  if (signedArea(points) < .6 || ![room.source, room.receiver].every(([x, y]) => safePoint(points, x, y))) return false
  return points.every((a, i) => {
    const b = points[(i + 1) % points.length]
    const c = points[(i + 2) % points.length]
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .35) return false
    if (Math.abs(cross(a, b, c)) < 1e-8 &&
      (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false
    return points.every((p, j) => {
      if (i === j || (i + 1) % points.length === j || (j + 1) % points.length === i) return true
      const q = points[(j + 1) % points.length]
      if (Math.max(a[0], b[0]) < Math.min(p[0], q[0]) || Math.max(p[0], q[0]) < Math.min(a[0], b[0])
        || Math.max(a[1], b[1]) < Math.min(p[1], q[1]) || Math.max(p[1], q[1]) < Math.min(a[1], b[1])) return true
      return cross(a, b, p) * cross(a, b, q) > 0 || cross(p, q, a) * cross(p, q, b) > 0
    })
  })
}
export function manualPanel(room: Room, wall: number, material: Treatment['material']): Treatment {
  const a = room.points[wall], b = room.points[(wall + 1) % room.points.length]
  const width = Math.min(.4, (material === 'Bass Trap' ? .48 : 1.5) / Math.hypot(a[0] - b[0], a[1] - b[1]))
  return material === 'Bass Trap'
    ? { wall, u0: 0, u1: width, z0: 0, z1: 1, material }
    : { wall, u0: .5 - width / 2, u1: .5 + width / 2, z0: .2, z1: .78, material }
}
