import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, ChevronDown, Headphones, Pause, Play, Repeat2, RotateCcw, Upload } from 'lucide-react'
import { RoomAudio, type Clip } from '../audio/player'
import type { Simulation } from '../engine/model'
import { useLocale } from '../locale'

export function Auralization({ result, simple }: { result?: Simulation; simple: boolean }) {
  const { t } = useLocale()
  const [engine] = useState(() => new RoomAudio())
  const [clip, setClip] = useState<Clip | 'upload'>('snare')
  const [uploaded, setUploaded] = useState<{ name: string; buffer: AudioBuffer }>()
  const [playing, setPlaying] = useState(false), [wet, setWet] = useState(true), [mix, setMix] = useState(70)
  const [loop, setLoop] = useState(true)
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState<'response' | 'playback' | 'upload'>()
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { engine.onEnd = () => { setPlaying(false); setProgress(0) }; return () => engine.dispose() }, [engine])
  useEffect(() => {
    if (!result) return
    try { engine.setIR(result); setMessage(current => current === 'response' ? undefined : current) }
    catch { setMessage('response') }
  }, [result, engine])
  useEffect(() => { engine.setLoop(loop) }, [engine, loop])
  useEffect(() => { engine.settings(wet, simple ? 1 : mix / 100) }, [engine, wet, mix, simple])
  useEffect(() => {
    if (!playing) return
    const interval = window.setInterval(() => setProgress(engine.elapsed / (engine.duration || 1)), 40)
    return () => window.clearInterval(interval)
  }, [engine, playing])

  function reset() { engine.reset(); setPlaying(false); setProgress(0) }
  async function toggle() {
    if (playing) { engine.pause(); setPlaying(false); return }
    const sound = clip === 'upload' ? uploaded?.buffer : clip
    if (!sound) return
    try { await engine.play(sound); setPlaying(true); setMessage(undefined) }
    catch { setMessage('playback') }
  }
  async function upload(selected?: File) {
    if (!selected) return
    try {
      const buffer = await engine.decode(selected)
      reset()
      setUploaded({ name: selected.name, buffer })
      setClip('upload')
      setLoop(false)
      setMessage(undefined)
    } catch { setMessage('upload') }
  }

  const wave = result?.ir[0], other = result?.ir[1]
  const span = wave ? Math.min(wave.length, Math.ceil(result.sampleRate * Math.max(.55, Math.min(2.5, Math.max(...result.rt))))) : 1
  const duration = result ? span / result.sampleRate : 0
  const amplitude = useMemo(() => !simple && wave && other ? Array.from({ length: 94 }, (_, i) => {
    let peak = 0
    for (let n = Math.floor(i / 94 * span); n < (i + 1) / 94 * span; n++) peak = Math.max(peak, Math.abs(wave[n]), Math.abs(other[n]))
    return peak
  }) : [], [wave, other, span, simple])
  const peak = Math.max(.00001, ...amplitude)

  const playLabel = playing ? t('Pause audio', 'To‘xtatib turish') : t('Play audio', 'Ijro etish')
  const uploadLabel = t('Upload MP3 or WAV', 'MP3 yoki WAV faylini yuklash')
  return <section className={`panel audio-panel${simple ? " simple-audio" : ""}`} aria-label={simple ? t("Listen to the room", "Ovozni eshitish") : t("Auralization", "Ovozni eshitish")}>
    <div className="panel-top audio-top"><div className="section-title"><Headphones size={16} /><h2>{simple ? t("Hear the room", "Ovozni eshitib ko‘ring") : t("Auralization", "Ovozni eshitib ko‘ring")}</h2></div>{!simple && <span className="audio-meta"><AudioLines size={14} /> 44.1 kHz <span>·</span> {t("Stereo", "Stereo")}</span>}</div>
    <div className="audio-inner">
      <div className="audio-controls">
        <div className="transport">
          <button className="play-button" type="button" title={playLabel} aria-label={playLabel} onClick={toggle}>{playing ? <Pause size={17} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
          <div className="select-wrap clip-select"><select aria-label={t("Test audio", "Sinov ovozi")} value={clip} onChange={e => { reset(); setClip(e.target.value as typeof clip); setLoop(e.target.value !== 'upload') }}>
            <option value="snare">{simple ? t("Clap", "Qarsak ovozi") : t("Dry Snare / Clap", "Qarsak ovozi")}</option><option value="groove">{simple ? t("Short music clip", "Qisqa musiqa") : t("Dry Synth Groove", "Qisqa musiqa")}</option>
            {uploaded && <option value="upload">{uploaded.name}</option>}
          </select><ChevronDown size={14} /></div>
          <button className="icon-button" title={t("Restart audio", "Boshidan boshlash")} aria-label={t("Restart audio", "Boshidan boshlash")} onClick={reset}><RotateCcw size={15} /></button>
          <button className="icon-button loop-button" aria-pressed={loop} title={t("Loop audio", "Takrorlash")} aria-label={t("Loop audio", "Takrorlash")} onClick={() => setLoop(!loop)}><Repeat2 size={16} /></button>
          <button className="icon-button" title={uploadLabel} aria-label={uploadLabel} onClick={() => file.current?.click()}><Upload size={16} /></button>
          <input type="file" ref={file} className="hidden" accept=".mp3,.wav,audio/mpeg,audio/wav" onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        <div className="play-progress" aria-hidden="true"><i style={{ width: `${progress * 100}%` }} /></div>
        <div className="mix-row">
          <div className="segmented signal-mode" aria-label={simple ? t("What to listen to", "Qanday eshitilsin?") : t("Signal path", "Qanday eshitilsin?")}>
            <button aria-pressed={!wet} onClick={() => setWet(false)}>{simple ? t("Original sound", "Asl ovoz") : t("Dry", "Asl ovoz")}</button><button aria-pressed={wet} onClick={() => setWet(true)}>{simple ? t("In this room", "Xonadagi ovoz") : t("Wet", "Xonadagi ovoz")}</button>
          </div>
          {!simple && <label className="mix-control"><span>{t('Mix', 'Aralashma')}</span><input aria-label={t("Dry wet mix", "Asl ovoz va xona ovozi aralashmasi")} type="range" min="0" max="100" value={mix} onChange={e => setMix(+e.target.value)} style={{ '--range': `${mix}%` } as React.CSSProperties} /><strong>{mix}%</strong></label>}
        </div>
        {message && <p className="small-error" role="alert">{message === 'response' ? t('The room sound could not be updated. Dry playback is still available.', 'Xona ovozi yangilanmadi. Asl ovozni tinglashingiz mumkin.')
          : message === 'playback' ? t('Audio playback could not start in this browser.', 'Brauzer ovozni ijro eta olmadi.')
          : t('This file could not be decoded. Choose a valid MP3 or WAV.', 'Fayl ochilmadi. MP3 yoki WAV fayl tanlang.')}</p>}
      </div>
      {simple ? <div className="simple-listening-tip">
        <h3>{t('Hear the difference', 'Farqini eshiting')}</h3>
        <p>{t('Play a sample and switch between Original sound and In this room. You can move the speaker while the sample repeats.', 'Ijroni boshlang, keyin «Asl ovoz» va «Xonadagi ovoz» o‘rtasida almashing. Ovoz takrorlanayotganda karnayni siljitib, farqini eshiting.')}</p>
      </div> : <div className="wave-card">
        <div className="wave-header"><span>{t('IMPULSE RESPONSE', 'IMPULSGA JAVOB')}</span><span>{duration ? duration.toFixed(2) + ' s' : '—'}</span></div>
        <svg className="wave" viewBox="0 0 376 62" preserveAspectRatio="none" role="img" aria-label={t("Stereo impulse response amplitude", "Stereo impulsga javob amplitudasi")}>
          <defs><linearGradient id="waveGradient" gradientUnits="userSpaceOnUse" x1="0" x2="376" y1="0" y2="0"><stop stopColor="#e19eff" /><stop offset="1" stopColor="#8061dc" /></linearGradient></defs>
          {[1, 94, 188, 282, 375].map(x => <line key={x} x1={x} x2={x} y1="4" y2="57" className="wave-guide" />)}
          <line x1="0" x2="376" y1="31" y2="31" stroke="#4a3e60" />
          {amplitude.map((a, i) => { const h = 1 + Math.pow(a / peak, .38) * 26; return <line key={i} x1={i * 4 + 2} x2={i * 4 + 2} y1={31 - h} y2={31 + h} stroke="url(#waveGradient)" opacity={.5 + (a / peak) * .5} strokeWidth="2" strokeLinecap="round" /> })}
        </svg>
        <div className="wave-times">{[0, .25, .5, .75, 1].map(f => <span key={f}>{(duration * f).toFixed(2)}s</span>)}</div>
      </div>}
    </div>
  </section>
}
