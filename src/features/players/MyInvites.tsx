import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { currentInvites, type MyInviteVM } from '@/data/players'
import { useMyInvites } from '@/data/queries'
import { dayOfMonth, euros, time, weekdayShort } from '@/lib/format'

/** On Início: games other teams invited me to. Nothing when there are none. */
export function MyInvites() {
  const { t } = useTranslation()
  const invites = currentInvites(useMyInvites().data ?? [])
  if (invites.length === 0) return null
  return (
    <section aria-labelledby="convites" className="flex flex-col gap-2">
      <SectionLabel id="convites" className="mt-1">
        {t('invited.section')}
      </SectionLabel>
      {invites.map((invite) => (
        <InviteLink key={invite.gameId} invite={invite} />
      ))}
    </section>
  )
}

function InviteLink({ invite: { gameId, team, startsAt, details, status, cancelled } }: { invite: MyInviteVM }) {
  const { t } = useTranslation()
  const waiting = status === 'pending'
  return (
    <Link to="/jogo/$eventId" params={{ eventId: gameId }} className={`flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 hover:border-muted ${waiting ? 'border-accent' : 'border-line'}`}>
      <div className="w-10 shrink-0 text-center">
        <div className="text-[11px] font-semibold text-muted">{weekdayShort(startsAt)}</div>
        <div className="font-display text-2xl font-bold leading-none">{dayOfMonth(startsAt)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className={`break-words text-[15px] font-semibold ${cancelled ? 'text-muted line-through' : ''}`}>
          {team} · {time(startsAt)}
        </div>
        <div className="mt-0.5 truncate text-xs text-muted">{details && [details.venue.name, details.eachCents > 0 && t('teamHome.costEach', { amount: euros(details.eachCents) })].filter(Boolean).join(' · ')}</div>
      </div>
      {cancelled ? (
        <span className="shrink-0 text-xs font-semibold text-danger">{t('game.cancelled')}</span>
      ) : waiting ? (
        <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('invited.answer')}</span>
      ) : (
        <span className="shrink-0 text-xs font-semibold text-accent">{t('teamHome.mine.going')}</span>
      )}
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}
