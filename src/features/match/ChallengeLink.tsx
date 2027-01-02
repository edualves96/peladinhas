import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconLink, IconShare } from '@/components/icons'
import { primaryClass, secondaryClass } from '@/components/ui'
import { longDate, time } from '@/lib/format'
import { shareLink } from '@/lib/share'

/** Sends the challenge to the other team's captain, by the phone's share menu or WhatsApp. plain: when something else on the screen matters more. */
export function ChallengeLink({ code, team, startsAt, venue, plain = false }: { code: string; team: string; startsAt: string; venue: string; plain?: boolean }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const url = `${window.location.origin}${import.meta.env.BASE_URL}desafio/${code}`

  async function copy() {
    await navigator.clipboard?.writeText(url).catch(() => undefined)
    setCopied(true)
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => void shareLink(t('app.name'), t('match.shareText', { team, when: longDate(startsAt).toLowerCase(), time: time(startsAt), venue }), url)}
        className={plain ? secondaryClass : primaryClass}
      >
        <IconShare size={19} />
        {t('match.send')}
      </button>
      <button type="button" onClick={() => void copy()} className={secondaryClass}>
        <IconLink />
        {copied ? t('team.copied') : t('team.copy')}
      </button>
    </div>
  )
}
