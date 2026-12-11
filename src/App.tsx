import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AudioWaveform, Box, ChevronDown, Crosshair, Globe2, Grid2X2, Headphones, Layers3, Maximize, Mic, Minus, Plus, Radio, Ruler, SlidersHorizontal, Speaker, Waves } from 'lucide-react'
import { bounds, manualPanel, materials, preset, presetNames, type Material, type Preset, type Room, type Simulation } from './engine/model'
import type { Job, Reply } from './engine/worker'
import { Floorplan, type Selection } from './ui/Floorplan'
import { Analysis } from './ui/Analysis'
import { Auralization } from './ui/Auralization'
import { MetreInput } from './ui/MetreInput'
import type { Band } from './ui/heatmap'
import { useLocale, uzbekMaterials, uzbekPresets, type Language } from './locale'

const Room3D = lazy(() => import('./ui/Room3D'))
const materialNames = Object.keys(materials) as Material[]
const basePreset: Preset = 'Bedroom Studio'
const solverLabels = {
  ready: ['Xona tayyor', 'Solver ready'],
  running: ['Hisoblanmoqda', 'Simulating'],
  optimizing: ['Yaxshilanmoqda', 'Optimizing'],
  error: ['Hisoblashda xato', 'Solver error'],
} as const
type Note = Record<Language, string>

export default function App() {
  const { language, selectLanguage, t } = useLocale()
  const [mode, setMode] = useState<'simple' | 'advanced'>('simple')
  const simple = mode === 'simple'
  const [name, setName] = useState<Preset>(basePreset)
  const [room, setRoom] = useState(() => preset(basePreset))
  const [result, setResult] = useState<Simulation>()
  const [selection, setSelection] = useState<Selection>(0)
  const [placing, setPlacing] = useState<'source' | 'receiver'>()
  const [view, setView] = useState<'2d' | '3d'>('2d')
  const [heat, setHeat] = useState(true), [rays, setRays] = useState(false), [band, setBand] = useState<Band>(0)
  const [zoom, setZoom] = useState(1), [raysCount, setRaysCount] = useState(15000)
  const [state, setState] = useState<'running' | 'ready' | 'optimizing' | 'error'>('running')
  const [note, setNote] = useState<Note>()
  const [previous, setPrevious] = useState<Room>()
  const [request, setRequest] = useState(0)
  const committed = useRef<Room | null>(null)
  const optimize = useRef(false)
  const jobID = useRef(0)
  const lastOptions = useRef(0)

  useEffect(() => {
    if (committed.current === room && lastOptions.current === raysCount && !optimize.current) return
    const id = ++jobID.current
    const shouldOptimize = optimize.current
    setState(shouldOptimize ? 'optimizing' : 'running')
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      worker = new Worker(new URL('./engine/worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== jobID.current) return
        optimize.current = false
        if ('error' in data) { setState('error'); setNote({ uz: 'Xonani hisoblab bo‘lmadi. Biror sozlamani o‘zgartirib, qayta urinib ko‘ring.', en: 'Could not calculate the room. Change a room setting and try again.' }); return }
        setResult(data.result)
        committed.current = data.treated ?? room
        lastOptions.current = raysCount
        setState('ready')
        if (data.treated) {
          setPrevious(room)
          setRoom(data.treated)
          const count = data.treated.treatments.length - room.treatments.length + Number(!!data.treated.cloud && !room.cloud)
          const change = count > 0 ? `${count} treatment${count === 1 ? '' : 's'} applied.` : 'Treatment updated.'
          const inRange = data.result.rt.every(t => t >= .2 && t <= .4)
          setNote({
            uz: inRange ? 'Panellar joylashtirildi. Aks-sado endi qisqaroq.' : 'Panellar joylashtirildi. Ovozdagi farqni eshitib ko‘ring.',
            en: change + (inRange ? ' All bands are in range.' : ' Some bands are still outside target.'),
          })
        } else if (shouldOptimize) {
          const inRange = data.result.rt.every(t => t >= .2 && t <= .4)
          setNote({
            uz: inRange ? 'Aks-sado allaqachon me’yorda.' : 'Mavjud panellar bilan xonani bundan yaxshiroq sozlab bo‘lmadi.',
            en: inRange ? 'All bands are already in range.' : 'The available treatments could not move this room closer to target.',
          })
        }
        worker?.terminate()
      }
      worker.onerror = () => {
        if (id === jobID.current) { optimize.current = false; setState('error'); setNote({ uz: 'Xonani hisoblab bo‘lmadi. Biror sozlamani o‘zgartirib, qayta urinib ko‘ring.', en: 'The solver could not complete this run. Change a room setting to retry.' }) }
      }
      worker.postMessage({ id, room, rays: raysCount, optimize: shouldOptimize } satisfies Job)
    }, shouldOptimize ? 0 : 115)
    return () => { clearTimeout(timer); worker?.terminate() }
  }, [room, request, raysCount])

  function update(newRoom: Room) {
    if (newRoom === room) return
    optimize.current = false
    setState('running')
    setPrevious(undefined)
    setNote(undefined)
    setRoom(newRoom)
  }
  function load(next: Preset) {
    setName(next); setSelection(0); setPlacing(undefined); setResult(undefined); setZoom(1)
    update(preset(next))
  }
  function setMaterial(m: Material) {
    if (typeof selection === 'number') update({ ...room, walls: room.walls.map((a, i) => i === selection ? m : a) })
    else if (selection === 'floor' || selection === 'ceiling') update({ ...room, [selection]: m })
  }
  function togglePanel(material: 'Acoustic Foam' | 'Bass Trap') {
    if (typeof selection !== 'number') return
    const installed = room.treatments.some(t => t.wall === selection && t.material === material)
    update({ ...room, treatments: installed ? room.treatments.filter(t => t.wall !== selection || t.material !== material) : [...room.treatments, manualPanel(room, selection, material)] })
  }

  const device = selection === 'source' || selection === 'receiver' ? selection : null
  const selectedMaterial = typeof selection === 'number' ? room.walls[selection] : selection === 'floor' || selection === 'ceiling' ? room[selection] : null
  const box = bounds(room.points)
  return <div className={`app-shell ${simple ? "simple-mode" : "advanced-mode"}`} lang={language}>
    <header className="app-header">
      <div className="brand"><div className="brand-icon"><AudioWaveform size={23} strokeWidth={2.1} /></div><div><div className="wordmark">roomtone<span>.</span></div><div className="brand-caption">{t('ACOUSTIC STUDIO', 'AKUSTIKA STUDIYASI')}</div></div></div>
      <div className="header-project">
        <span>{t('Room preset', 'Xona turi')}</span>
        <div className="select-wrap"><Box size={15} /><select aria-label={t('Room preset', 'Xona turi')} value={name} onChange={e => load(e.target.value as Preset)}>
          {presetNames.map(n => <option value={n} key={n}>{t(n, uzbekPresets[n])}</option>)}
        </select><ChevronDown size={14} /></div>
      </div>
      <div className="header-right">
        {!simple && <label className="select-wrap ray-budget"><Radio size={14} /><select aria-label={t("Ray count", "Nurlar soni")} value={raysCount} onChange={e => { optimize.current = false; setState('running'); setRaysCount(+e.target.value) }}>
          {[5000, 15000, 30000, 60000].map(n => <option value={n} key={n}>{n.toLocaleString(language)} {t('rays', 'nur')}</option>)}
        </select><ChevronDown size={13} /></label>}
        <div className="select-wrap language-switch"><Globe2 size={15} />
          <select aria-label={t('Language', 'Til')} value={language} onChange={e => selectLanguage(e.target.value as Language)}>
            <option value="en" lang="en">English</option><option value="uz" lang="uz">O‘zbekcha</option>
          </select><ChevronDown size={13} />
        </div>
        <div className="segmented mode-switch" aria-label={t('Workspace mode', 'Ish rejimi')}>
          <button aria-pressed={simple} onClick={() => setMode('simple')}>Simple</button>
          <button aria-pressed={!simple} onClick={() => { setPlacing(undefined); setMode('advanced') }}>Advanced</button>
        </div>
        <div className={`solver-status ${state}`} role="status"><i />{solverLabels[state][language === "uz" ? 0 : 1]}</div>
      </div>
    </header>
    <main className="workspace">
      <div className="main-column">
        <div className="workspace-intro">
          <div><h1>{simple ? t('Try your room', 'Xonangizni sinab ko‘ring') : t('Room workspace', 'Xona ish maydoni')}</h1>
            <p>{simple ? t('Hear what sound is like in your room.', 'Ovoz xonangizda qanday eshitilishini tekshiring.') : t('Design, measure, and listen to your space.', 'Xonani loyihalang, o‘lchang va uning ovozini tinglang.')}</p></div>
          <div className="segmented view-switch" aria-label={t('Room view', 'Xona ko‘rinishi')}>
            <button aria-pressed={view === '2d'} onClick={() => setView('2d')}><Grid2X2 size={14} /> {t('Floor plan', 'Xona rejasi')}</button>
            <button aria-pressed={view === '3d'} onClick={() => { setPlacing(undefined); setView('3d') }}><Box size={15} /> {t('3D view', '3D ko‘rinish')}</button>
          </div>
        </div>
        <section className="panel editor">
          <div className="panel-top editor-top">
            <div className="section-title"><Crosshair size={16} /><h2>{view === '2d' ? t('Floor Plan', 'Xona rejasi') : t('Room Model', '3D xona')}</h2><span className="dimensions">{(box[2] - box[0]).toFixed(2)} × {(box[3] - box[1]).toFixed(2)} m</span></div>
            <div className="layer-tools">
              <button className="tool-button" aria-pressed={heat} onClick={() => setHeat(!heat)}><Layers3 size={15} /> {simple ? t('Sound map', 'Ovoz xaritasi') : t('Heatmap', 'Ovoz energiyasi xaritasi')}</button>
              {!simple && <button className="tool-button" aria-pressed={rays} onClick={() => setRays(!rays)}><Waves size={15} /> {t('Ray paths', 'Nur yo‘llari')}</button>}
            </div>
          </div>
          <div className="viewport">
            {view === '2d' ? <Floorplan key={name} simple={simple} room={room} result={result} selection={selection} onSelect={setSelection} onChange={update} placing={placing} onPlaced={() => setPlacing(undefined)} heat={heat} band={simple ? 'all' : band} rays={!simple && rays} zoom={zoom} />
              : <Suspense fallback={<div className="webgl-error">{t('Loading 3D view…', '3D xona ochilmoqda…')}</div>}><Room3D room={room} result={result} heat={heat} rays={!simple && rays} band={simple ? 'all' : band} zoom={zoom} select={setSelection} /></Suspense>}
            <div className="view-caption"><span className="axis-mark"><i /> <b /></span>{view === '2d' ? t('TOP VIEW', 'TEPADAN') : t('CUTAWAY', 'ICHKI KO‘RINISH')}</div>
            <div className="zoom-controls"><button title={t("Zoom out", "Kichraytirish")} aria-label={t("Zoom out", "Kichraytirish")} onClick={() => setZoom(v => Math.max(.62, v - .13))}><Minus size={14} /></button><button title={t("Reset zoom", "Asl masshtab")} aria-label={t("Reset zoom", "Asl masshtab")} onClick={() => setZoom(1)}><Maximize size={13} /></button><button title={t("Zoom in", "Kattalashtirish")} aria-label={t("Zoom in", "Kattalashtirish")} onClick={() => setZoom(v => Math.min(1.85, v + .13))}><Plus size={14} /></button></div>
            {heat && <div className="map-legend">{!simple && <div className="segmented band-switch" aria-label={t("Heatmap frequency", "Xarita chastotasi")}>{([t('Low', 'Past'), t('Mid', 'O‘rta'), t('High', 'Yuqori')]).map((label, i) => <button key={label} aria-pressed={band === i} onClick={() => setBand(i as Band)}>{label}</button>)}</div>}<div className="legend-gradient" /><div className="legend-labels"><span>{t('Less energy', simple ? 'Kuchsiz' : 'Kam energiya')}</span><span>{t('More energy', simple ? 'Kuchli' : 'Ko‘p energiya')}</span></div></div>}
          </div>
          {simple ? <div className="simple-editor-help">
            <button className="mini-tool place-speaker" aria-pressed={placing === 'source'} onClick={() => {
              setView('2d'); setSelection('source'); setPlacing(placing === 'source' ? undefined : 'source')
            }}><Speaker size={15} /> {t('Move speaker', 'Karnayni ko‘chirish')}</button>
            <button className="mini-tool place-receiver" aria-pressed={placing === 'receiver'} onClick={() => {
              setView('2d'); setSelection('receiver'); setPlacing(placing === 'receiver' ? undefined : 'receiver')
            }}><Headphones size={15} /> {t('Place listening position', 'Tinglash joyini tanlash')}</button>
            <p aria-live="polite">{placing ? t('Click a new spot inside the room.', 'Xona ichidagi yangi joyni bosing.')
              : view === '2d' ? t('Drag a marker or click to choose a new spot.', 'Belgilarni sudrashingiz yoki yangi joyni bosib tanlashingiz mumkin.')
                : t('Orbit the room. Use the buttons to change placement.', 'Xonani aylantirib ko‘ring. Joylashuvni o‘zgartirish uchun tugmalardan foydalaning.')}</p>
          </div> : <div className="inspector">
            <div className="select-wrap surface-select"><SlidersHorizontal size={15} /><select aria-label={t("Edit surface or device", "Sirt yoki qurilmani tanlash")} value={selection} onChange={e => setSelection(/^[0-9]+$/.test(e.target.value) ? Number(e.target.value) : e.target.value as Selection)}>
              {room.points.map((_, i) => <option value={i} key={i}> {t(`Wall ${i + 1}`, `${i + 1}-devor`)}</option>)}<option value="floor">{t("Floor", "Pol")}</option><option value="ceiling">{t("Ceiling", "Shift")}</option><option value="source">{t("Speaker", "Karnay")}</option><option value="receiver">{t("Microphone", "Mikrofon")}</option>
            </select><ChevronDown size={13} /></div>
            {selectedMaterial && <div className="select-wrap material-select"><i style={{ background: materials[selectedMaterial].color }} /><select aria-label={t("Surface material", "Sirt materiali")} value={selectedMaterial} onChange={e => setMaterial(e.target.value as Material)}>{materialNames.map(m => <option key={m} value={m}>{t(m, uzbekMaterials[m])}</option>)}</select><ChevronDown size={13} /></div>}
            {typeof selection === 'number' && <div className="panel-toggles">{(['Acoustic Foam', 'Bass Trap'] as const).map(m => <button className="mini-tool" key={m} aria-pressed={room.treatments.some(t => t.wall === selection && t.material === m)} title={t(m, uzbekMaterials[m])} onClick={() => togglePanel(m)}>{m === 'Acoustic Foam' ? t('Foam panel', 'Ko‘pik paneli') : t(m, uzbekMaterials[m])}</button>)}</div>}
            {selection === 'ceiling' && room.cloud && <button className="mini-tool" aria-pressed="true" onClick={() => update({ ...room, cloud: undefined })}>{t('Remove ceiling cloud', 'Shift panelini olib tashlash')}</button>}
            {device && <label className="height-label device-height">{device === 'source' ? <Speaker size={15} /> : <Mic size={15} />} {t('Height', 'Balandlik')} <MetreInput label={t('Device height', 'Qurilma balandligi')} min={.1} max={room.height - .08} value={room[device][2]} onChange={z => update({ ...room, [device]: [room[device][0], room[device][1], z] })} /> m</label>}
            <label className="height-label ceiling-height"><Ruler size={16} /> {t('Ceiling', 'Shift')} <MetreInput label={t('Ceiling height', 'Shift balandligi')} min={1.6} max={8} value={room.height} onChange={height => {
              update({ ...room, height, source: [room.source[0], room.source[1], Math.min(room.source[2], height - .08)], receiver: [room.receiver[0], room.receiver[1], Math.min(room.receiver[2], height - .08)] })
            }} /> m</label>
          </div>}
        </section>
        <Auralization result={result} simple={simple} />
        {note && <div className={`notice ${state === 'error' ? 'small-error' : ''}`} role="status">{note[language]}</div>}
      </div>
      <Analysis room={room} result={result} simple={simple} optimizing={state === 'optimizing'} busy={state !== 'ready'} optimize={() => { optimize.current = true; setState('optimizing'); setNote(undefined); setRequest(v => v + 1) }} undo={previous && (() => update(previous))} />
    </main>
  </div>
}
