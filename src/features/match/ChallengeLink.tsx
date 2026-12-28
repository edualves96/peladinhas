import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconLink, IconShare } from '@/components/icons'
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
    <div className="grid grid-cols-[1.15fr_1fr] gap-2">
      <button
        type="button"
        onClick={() => void shareLink(t('app.name'), t('match.shareText', { team, when: longDate(startsAt).toLowerCase(), time: time(startsAt), venue }), url)}
        className={`flex h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] text-sm ${plain ? 'border border-line bg-surface font-semibold hover:border-muted' : 'bg-accent font-bold text-bg hover:bg-accent-hover'}`}
      >
        <IconShare size={19} />
        {t('match.send')}
      </button>
      <button type="button" onClick={() => void copy()} className="flex h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line bg-surface text-sm font-semibold hover:border-muted">
        <IconLink />
        {copied ? t('team.copied') : t('team.copy')}
      </button>
    </div>
  )
}
