import { inside, type Point, type Simulation } from '../engine/model'

export type Band = 0 | 1 | 2
export type HeatBand = Band | 'all'
export const palette = [
  [34, 28, 75], [63, 44, 127], [102, 55, 163], [165, 68, 164], [225, 99, 138], [255, 153, 111], [255, 217, 133],
]
export function heatCanvas(grid: Simulation['grid'], points: Point[], band: HeatBand) {
  const canvas = document.createElement('canvas')
  const { size, bounds: [x0, y0, x1, y1], values } = grid
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const distribution: number[] = []
  const smooth = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const idx = y * size + x
    let value = 0, weight = 0
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue
      const index = (yy * size + xx) * 3
      const v = band === 'all' ? values[index] + values[index + 1] + values[index + 2] : values[index + band]
      const w = 1 / (1 + dx * dx + dy * dy)
      if (v > 0) { value += v * w; weight += w }
    }
    smooth[idx] = value / (weight || 1)
    if (inside(points, x0 + (x1 - x0) * (x + .5) / size, y0 + (y1 - y0) * (y + .5) / size)) distribution.push(smooth[idx])
  }
  distribution.sort((a, b) => a - b)
  const base = distribution[Math.floor(distribution.length * .07)] || 1e-8
  const peak = Math.max(base * 1.08, distribution[Math.floor(distribution.length * .982)] || base)
  for (let i = 0; i < smooth.length; i++) {
    const f = Math.max(0, Math.min(.9999, Math.log(Math.max(base, smooth[i]) / base) / Math.log(peak / base)))
    const j = f * (palette.length - 1), index = Math.floor(j), k = j - index
    const color = palette[index].map((c, ch) => c * (1 - k) + palette[index + 1][ch] * k)
    image.data.set([...color, 255], i * 4)
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
