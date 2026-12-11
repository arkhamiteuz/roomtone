import { Activity, AudioLines, CircleHelp, Gauge, Sparkles, Waves } from 'lucide-react'
import type { Room, Simulation } from '../engine/model'
import { useLocale } from '../locale'

export function Analysis({ result, room, optimize, optimizing, undo, simple, busy }: {
  result?: Simulation; room: Room; optimize: () => void; optimizing: boolean; undo?: () => void; simple: boolean; busy: boolean
}) {
  const { t } = useLocale()
  const rt = result?.rt
  const score = rt ? Math.max(0, Math.round(100 - rt.reduce((sum, t) => sum + (t > .4 ? Math.log(t / .4) * 30 : t < .2 ? Math.log(.2 / t) * 14 : 0), 0) / 3 - Math.max(0, -6 - (result?.clarity ?? 0)))) : 0
  const max = rt ? Math.max(.8, Math.ceil(Math.max(...rt) * 2) / 2) : .8
  const notice = !rt ? t("Measuring the room response…", "Xonaning ovoz ta’siri hisoblanmoqda…")
    : rt.every(t => t >= .2 && t <= .4) ? t("Decay is inside the studio target across all three bands.", "Uchala chastota diapazonida ham aks-sado studiya me’yorida.")
      : rt[0] > Math.max(.4, rt[1] * 1.45) ? t("Bass lingers longer than the upper bands. Corner traps can tighten the low end.", "Past tovushlar uzoqroq eshitiladi. Burchaklardagi yutgichlar ularning aks-sadosini qisqartirishi mumkin.")
        : rt.some(t => t > .4) ? t("Reflections linger in the room. Treatment at the strongest reflection points can shorten the decay.", "Qaytgan tovush xonada uzoq qoladi. Eng kuchli qaytish nuqtalaridagi panellar aks-sadoni qisqartirishi mumkin.")
          : t("Some bands decay very quickly. Reducing treatment can bring the room back into range.", "Ayrim diapazonlarda tovush juda tez so‘nadi. Panellarni kamaytirish yordam berishi mumkin.")
  if (simple) {
    const longest = rt && Math.max(...rt)
    const title = !rt || longest === undefined ? t("Preparing your result", "Natija tayyorlanmoqda")
      : longest > .7 ? t("Strong echo", "Aks-sado kuchli") : longest > .4 ? t("Echo lingers a little", "Aks-sado biroz uzoq") : t("Echo fades quickly", "Aks-sado tez so‘nadi")
    const detail = !rt || longest === undefined ? t("We’re calculating how sound travels in this room.", "Xonada tovush qanday tarqalishi hisoblanmoqda.")
      : longest > .7 ? t("Sound bounces off the walls and lingers. Improve Room places panels that absorb sound.", "Tovush devorlardan qaytib, xonada ancha vaqt eshitiladi. Yaxshilash tugmasi tovush yutuvchi panellarni joylashtiradi.")
        : longest > .4 ? t("Sound lingers in parts of the room. Try adding panels to reduce the echo.", "Tovush ayrim joylarda uzoqroq eshitiladi. Panellar yordamida aks-sadoni kamaytirib ko‘ring.")
          : rt.some(t => t < .2) ? t("Sound fades very quickly. Play a sample to hear the difference.", "Tovush juda tez so‘nadi. Farqni ovoz ijro etib eshitishingiz mumkin.")
            : t("The echo fades soon after the sound stops.", "Bu xonada tovush to‘xtaganidan keyin aks-sado qisqa vaqt eshitiladi.")
    return <aside className="analysis simple-analysis" aria-label={t("Room sound analysis", "Xonadagi ovoz tahlili")}>
      <div className="analysis-heading"><div className="section-title"><Activity size={17} /><h2>{t("How does this room sound?", "Xona qanday eshitiladi?")}</h2></div></div>
      <section className="panel metric-card simple-result">
        <div className="simple-result-icon"><Waves size={23} /></div>
        <h3>{title}</h3>
        <p>{detail}</p>
        <button className="treat-button" onClick={optimize} disabled={!result || busy}><Sparkles size={16} />{optimizing ? t("Improving…", "Yaxshilanmoqda…") : t("Improve Room", "Xonani yaxshilash")}</button>
        {undo && <button className="text-button" onClick={undo}>{t("Undo changes", "Avvalgi holatga qaytarish")}</button>}
      </section>
    </aside>
  }
  return <aside className="analysis" aria-label={t("Acoustic analysis", "Akustik tahlil")}>
    <div className="analysis-heading"><div className="section-title"><Activity size={17} /><h2>{t("Acoustic Analysis", "Akustik tahlil")}</h2></div><span title={t("Simulation estimates calculated from the current room", "Joriy xona asosida hisoblangan taxminiy qiymatlar")}><CircleHelp size={16} /></span></div>
    <section className="panel metric-card">
      <div className="card-heading"><h3><Waves size={15} /> {t("Reverberation", "Aks-sado")}</h3><span>RT60</span></div>
      <div className="target-key"><i /> {t("Studio target", "Studiya me’yori")} <b>0.20–0.40 s</b></div>
      <div className="meters">
        {[t("Low", "Past"), t("Mid", "O‘rta"), t("High", "Yuqori")].map((label, i) => <div className="meter-row" key={label}>
          <div className="meter-title"><strong>{label}</strong> <span>{['125 Hz', '1 kHz', '4 kHz'][i]}</span><b>{rt ? rt[i].toFixed(2) + ' s' : '—'}</b></div>
          <div className="meter-track"><i style={{ width: `${(rt?.[i] ?? 0) / max * 100}%`, background: ['#c38afb', '#a292ff', '#6fd6d6'][i] }} /><em style={{ left: `${.2 / max * 100}%`, width: `${.2 / max * 100}%` }} /></div>
        </div>)}
      </div>
      <div className="stats">
        <div><span>EDT</span><strong>{result ? (result.edt ? `${result.edt.toFixed(2)} s` : '—') : '—'}</strong></div>
        <div><span>{t("Clarity C80", "Aniqlik C80")}</span><strong>{result ? `${result.clarity.toFixed(1)} dB` : '—'}</strong></div>
        <div><span>{t("Volume", "Hajm")}</span><strong>{result ? `${result.volume.toFixed(1)} m³` : '—'}</strong></div>
      </div>
    </section>
    <section className="panel metric-card modes-card">
      <div className="card-heading"><h3><AudioLines size={15} /> {t("Axial Room Modes", "Xona o‘qlari bo‘yicha rezonanslar")}</h3><span title={t("Bounding dimensions give approximate frequencies for irregular rooms", "Nostandart xonalar uchun chastotalar umumiy o‘lchamlar asosida taxmin qilinadi")}>{room.points.length === 4 ? t("Primary", "Asosiy") : t("Approx.", "Taxminiy")}</span></div>
      <div className="mode-list">{result ? result.modes.slice(0, 5).map(mode => <div key={mode.axis + mode.order}>
        <i style={{ background: ['#ae8bf9', '#72d9ca', '#efa3d2'][(mode.axis === 'X axis' ? 0 : mode.axis === 'Y axis' ? 1 : 2)] }} />
        <span>{mode.axis === 'X axis' ? t('X axis', 'X o‘qi') : mode.axis === 'Y axis' ? t('Y axis', 'Y o‘qi') : t('Height', 'Balandlik')} {mode.order > 1 ? `· ${mode.order}×` : ''}</span><strong>{mode.hz.toFixed(1)} <small>Hz</small></strong><div className="mode-track" title={t("Relative speaker-to-mic modal coupling", "Xona rezonansining karnay va mikrofon orasidagi nisbiy ta’siri")}><b style={{ width: `${mode.coupling * 100}%` }} /></div>
      </div>) : <p className="muted">{t("Calculating modes…", "Rezonanslar hisoblanmoqda…")}</p>}</div>
    </section>
    <section className="panel metric-card score-card">
      <div className="card-heading"><h3><Gauge size={15} /> {t("Studio Score", "Studiya bahosi")}</h3>{undo && <button className="text-button" onClick={undo}>{t("Undo treatment", "Panel sozlamalarini bekor qilish")}</button>}</div>
      <div className="score-main">
        <div className="score-ring" style={{ '--score': `${score}%` } as React.CSSProperties}><span>{result ? score : '—'}<small>/100</small></span></div>
        <div><strong>{result ? rt?.every(t => t >= .2 && t <= .4) ? t("Studio ready", "Studiya uchun tayyor") : score >= 85 ? t("Fine-tune your room", "Xonani aniqroq sozlang") : score >= 62 ? t("Room for improvement", "Xonani yaxshilash mumkin") : t("Treatment recommended", "Panellar tavsiya etiladi") : t("Analyzing room", "Xona tahlil qilinmoqda")}</strong><p>{notice}</p></div>
      </div>
      <button className="treat-button" onClick={optimize} disabled={!result || busy}><Sparkles size={16} />{optimizing ? t("Optimizing…", "Sozlanmoqda…") : t("Auto-Treat Room", "Xonani avtomatik sozlash")}</button>
    </section>
  </aside>
}
