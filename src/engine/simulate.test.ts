import { describe, expect, it } from 'vitest'
import { preset, type Room } from './model'
import { simulate } from './simulate'
import { autoTreat } from './treat'

const garage = preset('Concrete Garage')
const foam: Room = { ...garage, walls: garage.walls.map(() => 'Acoustic Foam'), floor: 'Acoustic Foam', ceiling: 'Acoustic Foam' }
const hard = simulate(garage, 4000)
const soft = simulate(foam, 4000)
describe('geometric room acoustics', () => {
  it('concrete holds energy substantially longer than acoustic foam in each band', () => {
    hard.rt.forEach((t, band) => expect(t).toBeGreaterThan(soft.rt[band] * 2))
  })
  it('integrated band energy decreases wherever rays still contribute', () => {
    for (const curve of hard.decay) {
      expect(curve[0]).toBeGreaterThan(0)
      for (let i = 1; i < curve.length; i++) {
        if (curve[i] > 1e-6) expect(curve[i]).toBeLessThan(curve[i - 1])
        else expect(curve[i]).toBeLessThanOrEqual(curve[i - 1])
      }
    }
  })
  it('returns non-silent finite stereo impulse responses and spatial data', () => {
    for (const result of [hard, soft, simulate(preset('L-Shaped Room'), 2000)]) {
      expect(result.ir[0].length).toBe(result.ir[1].length)
      expect(result.ir.every(channel => channel.every(Number.isFinite) && channel.some(value => value !== 0))).toBe(true)
      expect(result.paths.length).toBeGreaterThan(130)
      expect(result.grid.values.every(Number.isFinite)).toBe(true)
    }
  })
  it('applies physical wall treatments and improves each garage decay band', () => {
    const treatments = autoTreat(garage, hard)
    expect(treatments.some(p => p.material === 'Bass Trap')).toBe(true)
    const treated = simulate({ ...garage, treatments }, 4000)
    treated.rt.forEach((t, b) => expect(t).toBeLessThan(hard.rt[b] * .65))
  })
})
