import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './styles.css'
import App from './App'
import { LocaleProvider } from './locale'

createRoot(document.getElementById('root')!).render(<LocaleProvider><App /></LocaleProvider>)
