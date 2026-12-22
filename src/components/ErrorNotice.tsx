import { useTranslation } from 'react-i18next'
import { RefusedError } from '@/data/teams'
import { ErrorText } from './ui'

const KNOWN = ['team_full', 'invite_not_found', 'admin_must_hand_over', 'too_many_teams', 'not_admin', 'not_captain', 'not_member'] as const

/** Says why a change didn't go through, in the player's words. Nothing when there's no error. */
export function ErrorNotice({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!error) return null
  const known = error instanceof RefusedError ? KNOWN.find((code) => code === error.code) : undefined
  return <ErrorText>{known ? t(`errors.${known}`) : navigator.onLine ? t('login.genericError') : t('offline.needed')}</ErrorText>
}
