import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import pt from './locales/pt-PT.json'

export const resources = {
  'pt-PT': { translation: pt },
} as const

void i18n.use(initReactI18next).init({
  resources,
  lng: 'pt-PT',
  fallbackLng: 'pt-PT',
  interpolation: { escapeValue: false },
})

export default i18n
