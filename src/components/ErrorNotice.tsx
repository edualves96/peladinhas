import { useTranslation } from 'react-i18next'
import { RefusedError } from '@/data/teams'
import pt from '@/locales/pt-PT.json'
import { ErrorText } from './ui'

type Known = keyof typeof pt.errors
const isKnown = (code: string): code is Known => code in pt.errors

/** Says why a change didn't go through, in the player's words. Nothing when there's no error. */
export function ErrorNotice({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!error) return null
  return <ErrorText>{error instanceof RefusedError && isKnown(error.code) ? t(`errors.${error.code}`) : navigator.onLine ? t('login.genericError') : t('offline.needed')}</ErrorText>
}
