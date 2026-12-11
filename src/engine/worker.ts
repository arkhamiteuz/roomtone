import { estimateDecay } from './geometry'
import { simulate } from './simulate'
import { autoTreat } from './treat'
import { TARGET, type Room, type Simulation } from './model'

export type Job = { id: number; room: Room; rays: number; optimize?: boolean }
export type Reply = { id: number; result: Simulation; treated?: Room } | { id: number; error: string }

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const { id, room, rays, optimize } = data
  try {
    let result = simulate(room, rays)
    let treated: Room | undefined
    if (optimize) {
      const loss = (r: Simulation) => r.rt.reduce((sum, t) => sum + Math.max(0, Math.log(t / TARGET[1])) ** 2 + 4 * Math.max(0, Math.log(TARGET[0] / t)) ** 2, 0)
      if (loss(result) > 0) {
        let reference = result
        let geometryRoom = room
        for (let i = 0; i < 5; i++) {
          const calibration = estimateDecay(geometryRoom).map((t, b) => Math.max(.55, Math.min(2.5, reference.rt[b] / t)))
          const treatments = autoTreat(room, result, calibration)
          if (JSON.stringify(treatments) === JSON.stringify(geometryRoom.treatments)) break
          geometryRoom = { ...room, treatments }
          reference = simulate(geometryRoom, rays)
          if (loss(reference) < loss(result)) { result = reference; treated = geometryRoom }
          if (loss(reference) === 0) break
        }
      }
      // A ceiling cloud can treat the vertical path left by wall-only treatment.
      if (loss(result) > 0 && result.rt.some(t => t > TARGET[1])) {
        const base = treated ?? room
        const useBass = result.rt[0] > TARGET[1]
        for (const inset of [.28, .18, .08, 0]) {
          const candidate: Room = { ...base, cloud: {
            x0: inset, x1: 1 - inset, y0: inset, y1: 1 - inset,
            material: useBass ? 'Bass Trap' : 'Acoustic Foam',
          } }
          const trial = simulate(candidate, rays)
          if (loss(trial) < loss(result)) { result = trial; treated = candidate }
          if (loss(trial) === 0) break
        }
      }
    }
    const transfer = [...result.ir, result.grid.values, ...result.paths, ...result.decay, result.reflections, result.hotspots, result.corners].map(a => a.buffer)
    self.postMessage({ id, result, treated } satisfies Reply, { transfer })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) } satisfies Reply)
  }
}
