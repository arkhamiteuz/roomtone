import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Material, Preset } from './engine/model'

export type Language = 'en' | 'uz'
type Translate = (english: string, uzbek: string) => string
const Locale = createContext<{ language: Language; selectLanguage: (value: Language) => void; t: Translate }>({
  language: 'uz', selectLanguage: () => {}, t: (_english, uzbek) => uzbek,
})

function initialLanguage(): Language {
  const requested = new URLSearchParams(window.location.search).get('lang')
  if (requested === 'en' || requested === 'uz') return requested
  try { return localStorage.getItem('roomtone-language') === 'en' ? 'en' : 'uz' }
  catch { return 'uz' }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage)
  function selectLanguage(value: Language) {
    setLanguage(value)
    const url = new URL(window.location.href)
    url.searchParams.set('lang', value)
    window.history.replaceState(null, '', url)
  }
  const t: Translate = (english, uzbek) => language === 'en' ? english : uzbek
  useEffect(() => {
    document.documentElement.lang = language
    document.title = language === 'en' ? 'Roomtone — Acoustic Studio' : 'Roomtone — Akustika studiyasi'
    try { localStorage.setItem('roomtone-language', language) } catch { /* Storage may be disabled. */ }
  }, [language])
  return <Locale.Provider value={{ language, selectLanguage, t }}>{children}</Locale.Provider>
}

export const useLocale = () => useContext(Locale)

export const uzbekPresets: Record<Preset, string> = {
  'Bedroom Studio': 'Yotoqxona studiyasi',
  'Pro Control Room': 'Professional boshqaruv xonasi',
  'L-Shaped Room': 'L shaklidagi xona',
  'Concrete Garage': 'Beton garaj',
}

export const uzbekMaterials: Record<Material, string> = {
  Concrete: 'Beton', Glass: 'Shisha', Drywall: 'Gipsokarton', Wood: 'Yog‘och',
  'Heavy Curtain': 'Qalin parda', 'Acoustic Foam': 'Akustik ko‘pik', 'Bass Trap': 'Past tovush yutgichi',
}
