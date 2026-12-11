import { estimateDecay, geometry } from './geometry'
import { TARGET, type Room, type Simulation, type Treatment } from './model'

export function autoTreat(room: Room, result: Simulation, calibration: number[] = [1, 1, 1]): Treatment[] {
  const geometryRoom = geometry(room)
  const candidateGroups: { patches: Treatment[]; priority: number }[] = []
  const maxCorner = Math.max(1e-9, ...result.corners)
  const maxReflection = Math.max(1e-9, ...result.reflections)
  for (let wall = 0; wall < room.points.length; wall++) {
    const length = geometryRoom.lengths[wall]
    const next = (wall + 1) % room.points.length
    const reflection = result.reflections[wall] / maxReflection
    const left = result.corners[wall] / maxCorner, right = result.corners[next] / maxCorner
    const width = Math.min(.4, .9 / length)
    const center = Math.max(width / 2, Math.min(1 - width / 2, result.hotspots[wall] || .5))
    candidateGroups.push({ priority: 1 + reflection, patches: [
      { wall, u0: center - width / 2, u1: center + width / 2, z0: .16, z1: .83, material: 'Acoustic Foam' },
    ] })
    // Additional wall modules permit treating larger and more reflective rooms.
    const columns = Math.max(2, Math.ceil(length / .8))
    for (let column = 0; column < columns; column++) {
      const u0 = column / columns, u1 = (column + 1) / columns, u = (u0 + u1) / 2
      candidateGroups.push({ priority: .4 + reflection * (1 - Math.abs(u - center)), patches: [
        { wall, u0, u1, z0: .10, z1: .90, material: 'Acoustic Foam' },
      ] })
      candidateGroups.push({ priority: .8 + left * (1 - u) + right * u, patches: [
        { wall, u0, u1, z0: 0, z1: 1, material: 'Bass Trap' },
      ] })
    }
  }
  const penalty = (times: number[]) => times.reduce((sum, time, b) => {
    const t = time * calibration[b]
    return sum + Math.max(0, Math.log(t / .37)) ** 2 * (b === 0 ? 1.15 : 1)
      + Math.max(0, Math.log(TARGET[0] / t)) ** 2 * 4
  }, 0)
  let selected = room.treatments.slice()
  let current = penalty(estimateDecay({ ...room, treatments: selected }))
  const score = (patches: Treatment[]) => penalty(estimateDecay({ ...room, treatments: patches }))
  while (current > .0006 && candidateGroups.length) {
    let best = -1, benefit = 0, next = current
    for (let i = 0; i < candidateGroups.length; i++) {
      const candidate = candidateGroups[i]
      const p = score([...selected, ...candidate.patches])
      const improvement = (current - p) * (1 + candidate.priority * .12)
      if (improvement > benefit + .0001) { best = i; benefit = improvement; next = p }
    }
    if (best < 0) break
    selected = [...selected, ...candidateGroups.splice(best, 1)[0].patches]
    current = next
  }
  return selected
}
