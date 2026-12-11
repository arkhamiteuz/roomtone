import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { bounds, materials, safePoint, validRoom, type Point, type Room, type Simulation } from '../engine/model'
import { heatCanvas, type HeatBand } from './heatmap'
import { useLocale } from '../locale'

export type Selection = number | 'floor' | 'ceiling' | 'source' | 'receiver'
type Props = {
  room: Room; result?: Simulation; selection: Selection; onSelect: (s: Selection) => void
  onChange: (r: Room) => void; placing?: 'source' | 'receiver'; onPlaced: () => void; heat: boolean; band: HeatBand; rays: boolean; zoom: number; simple: boolean
}
type Handle = number | 'source' | 'receiver'
type Frame = [centerX: number, centerY: number, scale: number]
type Drag = { target: Handle; view: Frame; pointer: number; offset: Point; room: Room; base: Room }

function position(room: Room, target: Handle): Point {
  const [x, y] = typeof target === 'number' ? room.points[target] : room[target]
  return [x, y]
}

function moveHandle(room: Room, target: Handle, x: number, y: number): Room {
  const [fromX, fromY] = position(room, target)
  if (Math.hypot(x - fromX, y - fromY) < .001) return room
  function candidate(px: number, py: number) {
    if (typeof target !== 'number') {
      return safePoint(room.points, px, py) ? { ...room, [target]: [px, py, room[target][2]] } : undefined
    }
    const points = room.points.map((point, i): Point => i === target ? [px, py] : point)
    const updated = { ...room, points }
    return validRoom(updated) ? updated : undefined
  }

  // Move up to the last reachable point when a pointer crosses a wall or
  // a corner would fold the polygon over a room device.
  const distance = Math.hypot(x - fromX, y - fromY)
  const steps = Math.min(120, Math.max(1, Math.ceil(distance / .14)))
  let accepted = room
  for (let i = 1; i <= steps; i++) {
    const fraction = i / steps
    const next = candidate(fromX + (x - fromX) * fraction, fromY + (y - fromY) * fraction)
    if (next) { accepted = next; continue }
    let valid = (i - 1) / steps, invalid = fraction
    for (let iteration = 0; iteration < 7; iteration++) {
      const mid = (valid + invalid) / 2
      const partial = candidate(fromX + (x - fromX) * mid, fromY + (y - fromY) * mid)
      if (partial) { accepted = partial; valid = mid } else invalid = mid
    }
    break
  }
  return accepted
}

const symbol = {
  source: <><rect x="-6" y="-8" width="12" height="16" rx="2" /><circle cx="0" cy="3" r="2.5" /><path d="M0 -4h.01" /></>,
  receiver: <><rect x="-2.75" y="-8" width="5.5" height="10" rx="2.75" /><path d="M-5 0a5 5 0 0 0 10 0M0 5v4m-3 0h6" /></>,
}

export function Floorplan({ room, result, selection, onSelect, onChange, placing, onPlaced, heat, band, rays, zoom, simple }: Props) {
  const { t } = useLocale()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [draft, setDraft] = useState<Room>()
  const displayedRoom = draft ?? room
  const id = useId()
  const [drawingWidth, setDrawingWidth] = useState(720)
  useEffect(() => {
    const element = svg.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setDrawingWidth(Math.min(720, Math.max(370, width * 396 / Math.max(1, height))))
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [])
  const xOrigin = (720 - drawingWidth) / 2
  const box = bounds(displayedRoom.points)
  const width = box[2] - box[0], depth = box[3] - box[1]
  const scale = Math.min(Math.min(420, drawingWidth - 104) / width, 306 / depth) * zoom
  const centerX = (box[0] + box[2]) / 2, centerY = (box[1] + box[3]) / 2
  const view: Frame = drag.current?.view ?? [centerX, centerY, scale]
  const p = (x: number, y: number): Point => [360 + (x - view[0]) * view[2], 198 + (y - view[1]) * view[2]]
  const points = displayedRoom.points.map(([x, y]) => p(x, y))
  const outline = points.map(a => a.join(',')).join(' ')
  const [left, top] = p(box[0], box[1]), [right, bottom] = p(box[2], box[3])
  const image = useMemo(() => result && heat ? heatCanvas(result.grid, room.points, band).toDataURL() : undefined, [result, heat, band, room.points])
  const gridBox = result?.grid.bounds ?? box
  const hmStart = p(gridBox[0], gridBox[1]), hmEnd = p(gridBox[2], gridBox[3])

  function move(target: Handle, x: number, y: number) {
    const next = moveHandle(room, target, x, y)
    if (next !== room) onChange(next)
  }

  function pointerPosition(e: { clientX: number; clientY: number }, [cx, cy, scale]: Frame): Point | undefined {
    const ctm = svg.current?.getScreenCTM()
    if (!ctm) return
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return [cx + (point.x - 360) / scale, cy + (point.y - 198) / scale]
  }

  function start(e: PointerEvent<SVGElement>, target: Handle) {
    if (e.button !== 0 || placing || drag.current || !svg.current) return
    const cursor = pointerPosition(e, view)
    if (!cursor) return
    e.stopPropagation()
    svg.current.setPointerCapture(e.pointerId)
    const [x, y] = position(room, target)
    drag.current = { target, view, pointer: e.pointerId, offset: [x - cursor[0], y - cursor[1]], room, base: room }
    if (typeof target !== 'number') onSelect(target)
  }

  function pointerMove(e: PointerEvent<SVGSVGElement>) {
    const active = drag.current
    if (!active || active.pointer !== e.pointerId) return
    const cursor = pointerPosition(e, active.view)
    if (!cursor) return
    const next = moveHandle(active.room, active.target, cursor[0] + active.offset[0], cursor[1] + active.offset[1])
    if (next === active.room) return
    active.room = next
    setDraft(next)
  }

  function finish(e: PointerEvent<SVGSVGElement>) {
    const active = drag.current
    if (!active || active.pointer !== e.pointerId) return
    if (e.type === 'pointerup') pointerMove(e)
    drag.current = null
    setDraft(undefined)
    if (active.room !== active.base) onChange(active.room)
  }

  const dragLabel = (target: 'source' | 'receiver') => target === 'source'
    ? t('Drag speaker', 'Karnayni siljiting')
    : simple ? t('Drag listening position', 'Tinglash joyini siljiting') : t('Drag microphone', 'Mikrofonni siljiting')
  return <svg ref={svg} className={`floorplan${placing ? " placing" : ""}`} onClick={e => {
    if (!placing) return
    const point = pointerPosition(e, view)
    if (!point || !safePoint(room.points, ...point)) return
    onChange({ ...room, [placing]: [...point, room[placing][2]] })
    onPlaced()
  }} viewBox={`${xOrigin} 0 ${drawingWidth} 396`} aria-label={t("Interactive room floor plan", "Xona rejasi")} onPointerMove={pointerMove} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    <defs>
      <clipPath id={id}><polygon points={outline} /></clipPath>
      <pattern id={id + 'grid'} width={view[2] / 4} height={view[2] / 4} patternUnits="userSpaceOnUse" x={left} y={top}>
        <path d={`M${view[2] / 4} 0H0V${view[2] / 4}`} fill="none" stroke="#a9a5e0" strokeOpacity=".21" strokeWidth=".55" />
      </pattern>
      <filter id={id + 'glow'} x="-70%" y="-70%" width="240%" height="240%"><feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#151021" floodOpacity="1" /></filter>
    </defs>
    <polygon points={outline} fill="#25213d" onClick={() => { if (!placing) onSelect('floor') }} />
    <g clipPath={`url(#${id})`} pointerEvents="none">
      {image && <image href={image} x={hmStart[0]} y={hmStart[1]} width={hmEnd[0] - hmStart[0]} height={hmEnd[1] - hmStart[1]} preserveAspectRatio="none" opacity=".88" />}
      <rect x="0" y="0" width="720" height="396" fill={`url(#${id}grid)`} />
      {rays && result?.paths.map((path, i) => {
        let d = ''
        for (let n = 0; n < path.length; n += 3) d += (n ? 'L' : 'M') + p(path[n], path[n + 1]).join(' ')
        return <path key={i} d={d} fill="none" stroke={i % 4 === 0 ? '#ffc799' : '#d0bbff'} strokeOpacity={i % 4 === 0 ? .24 : .11} strokeWidth=".75" />
      })}
    </g>
    <g className="dimension" pointerEvents="none">
      <path d={`M${left} ${top - 22}H${right}M${left} ${top - 26}v8M${right} ${top - 26}v8 M${right + 23} ${top}V${bottom}M${right + 19} ${top}h8M${right + 19} ${bottom}h8`} />
      <text x={(left + right) / 2} y={top - 28} textAnchor="middle">{width.toFixed(2)} m</text>
      <text x={right + 34} y={(top + bottom) / 2} dominantBaseline="middle" textAnchor="middle" transform={`rotate(-90 ${right + 34} ${(top + bottom) / 2})`}>{depth.toFixed(2)} m</text>
    </g>
    {points.map(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length]
      const length = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / length, ny = (x2 - x1) / length
      return <g key={i}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#201b30" strokeWidth="9" />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={selection === i ? '#c7b6ff' : materials[room.walls[i]].color} strokeOpacity={selection === i ? 1 : .84} strokeWidth={selection === i ? 3.5 : 2.4} />
        <line role="button" aria-label={t(`Select wall ${i + 1}`, `${i + 1}-devorni tanlash`)} tabIndex={0} x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="15" className="hit-line" onClick={() => onSelect(i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onSelect(i) }} />
        {!simple && <text className="wall-label" x={(x1 + x2) / 2 + nx * 15} y={(y1 + y2) / 2 + ny * 15} textAnchor="middle" dominantBaseline="central" pointerEvents="none">{t('W', 'D')}{i + 1}</text>}
      </g>
    })}
    {selection === 'ceiling' && room.cloud && <g clipPath={`url(#${id})`} pointerEvents="none">
      <rect x={left + room.cloud.x0 * (right - left)} width={(room.cloud.x1 - room.cloud.x0) * (right - left)}
        y={top + room.cloud.y0 * (bottom - top)} height={(room.cloud.y1 - room.cloud.y0) * (bottom - top)}
        stroke={materials[room.cloud.material].color} strokeDasharray="6 4" fill={materials[room.cloud.material].color} fillOpacity=".18" />
      <text className="wall-label" x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle">{t('CEILING CLOUD', 'SHIFT PANELI')}</text>
    </g>}
    {room.treatments.map((t, i) => {
      const [a, b] = [points[t.wall], points[(t.wall + 1) % points.length]]
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
      return <line key={i} x1={a[0] + dx * t.u0 - dy / length * 5} y1={a[1] + dy * t.u0 + dx / length * 5} x2={a[0] + dx * t.u1 - dy / length * 5} y2={a[1] + dy * t.u1 + dx / length * 5} stroke={materials[t.material].color} strokeWidth="4" strokeLinecap="round" pointerEvents="none" />
    })}
    {points.map(([x, y], i) => <g key={i} className="corner-target" role="button" aria-label={t(`Drag corner ${i + 1}`, `${i + 1}-burchakni siljiting`)} tabIndex={0} onPointerDown={e => start(e, i)} onKeyDown={e => {
      const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (offset) { e.preventDefault(); move(i, room.points[i][0] + offset[0] * .05, room.points[i][1] + offset[1] * .05) }
    }}>
      <rect x={x - 11} y={y - 11} width="22" height="22" fill="transparent" />
      <rect className="corner" x={x - 4} y={y - 4} width="8" height="8" rx="1.5" />
    </g>)}
    <path d={`M${p(displayedRoom.source[0], displayedRoom.source[1]).join(' ')}L${p(displayedRoom.receiver[0], displayedRoom.receiver[1]).join(' ')}`} stroke="#e7dbff" strokeWidth="1" strokeDasharray="4 4" opacity=".50" pointerEvents="none" />
    {(['source', 'receiver'] as const).map((target) => {
      const [x, y] = p(displayedRoom[target][0], displayedRoom[target][1])
      const color = target === 'source' ? '#f4b0f7' : '#75f4d2'
      return <g key={target} role="button" aria-label={dragLabel(target)} tabIndex={0} className="device-marker" transform={`translate(${x} ${y})`} onPointerDown={e => start(e, target)} onKeyDown={e => {
        if (e.key === 'Enter') onSelect(target)
        const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
        if (offset) { e.preventDefault(); move(target, room[target][0] + offset[0] * .05, room[target][1] + offset[1] * .05) }
      }}>
        <circle r="15.5" fill="#1d192c" stroke={color} strokeWidth={selection === target ? 2.8 : 1.4} filter={`url(#${id}glow)`} />
        <g fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round">{symbol[target]}</g>
        <text x="0" y="29" textAnchor="middle" className="device-label" fill={color}>{target === 'source' ? t('SPEAKER', 'KARNAY') : simple ? t('LISTENING SPOT', 'TINGLASH JOYI') : t('MIC', 'MIKROFON')}</text>
      </g>
    })}
    <g className="dimension scale-rule" transform={`translate(${xOrigin + 24} 363)`}>
      <path d={`M0 -3V3M0 0H${view[2]}m0 -3v6`} /><text x={view[2] / 2} y="-7" textAnchor="middle">1 m</text>
    </g>
  </svg>
}
