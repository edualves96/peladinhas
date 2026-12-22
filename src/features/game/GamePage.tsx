import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, RsvpButtons, SectionLabel, SlotsBar } from '@/components/bits'
import { IconChevron, IconClock, IconEuro, IconLink, IconPin, IconScale, IconSearch } from '@/components/icons'
import { useAction, useEventDetail } from '@/data/queries'
import type { PersonVM } from '@/demo/api'
import { euros, longDate, relativeDay, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

export function GamePage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const detail = useEventDetail(eventId)
  const setRsvp = useAction((api, status: 'going' | 'maybe' | 'not_going' | null) => api.setRsvp(eventId, status))
  const remind = useAction((api) => api.remind('event', eventId))
  const [copied, setCopied] = useState(false)

  if (!detail.data) return <LoadingScreen failed={detail.isError} />
  const { card, team, role, lineup } = detail.data
  const isGame = card.kind === 'game'

  async function copyLink() {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined)
    setCopied(true)
  }

  const header = (
    <PageHeader
      title={`${t(isGame ? 'teamHome.game' : 'teamHome.training')} · ${team.name}`}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
      right={
        <button type="button" onClick={() => void copyLink()} aria-label={t('game.copyLink')} className={backLinkClass}>
          <IconLink />
        </button>
      }
    />
  )

  const groups: { key: string; label: string; dot: string; people: PersonVM[] }[] = [
    { key: 'going', label: t('rsvp.going'), dot: 'bg-accent', people: detail.data.going },
    { key: 'maybe', label: t('rsvp.maybe'), dot: 'bg-warn', people: detail.data.maybe },
    { key: 'not_going', label: t('rsvp.not_going'), dot: 'bg-danger', people: detail.data.notGoing },
    { key: 'none', label: t('rsvp.none'), dot: 'bg-muted', people: detail.data.noAnswer },
  ]

  return (
    <DetailScreen header={header}>
      <PitchBanner />
      {copied && <Notice>{t('game.linkCopied')}</Notice>}

      <div>
        <div className="font-display text-[30px] font-bold leading-[1.05]">
          {longDate(card.startsAt)} · {time(card.startsAt)}
        </div>
        <div className="mt-2.5 flex flex-col gap-1.5 text-sm text-soft">
          <div className="flex items-center gap-2">
            <IconPin className="shrink-0 text-muted" />
            {[card.venueName, card.surface.toLowerCase(), card.venueArea].filter(Boolean).join(' · ')}
          </div>
          <div className="flex items-center gap-2">
            <IconClock className="shrink-0 text-muted" />
            {time(card.startsAt)}–{time(card.endsAt)} · {card.repeats}
          </div>
          <div className="flex items-center gap-2">
            <IconEuro className="shrink-0 text-muted" />
            {card.costCents > 0 ? t('game.cost', { total: euros(card.costCents), each: euros(card.costPerPlayerCents) }) : t('game.free')}
          </div>
        </div>
      </div>

      {detail.data.isPast && <Notice tone="warn">{t('game.past')}</Notice>}

      <Panel aria-labelledby="pres">
        <div className="flex items-center justify-between">
          <SectionLabel id="pres">{t('game.attendance')}</SectionLabel>
          <span className="text-xs font-semibold text-warn">{t('game.deadline', { when: relativeDay(card.rsvpDeadline), time: time(card.rsvpDeadline) })}</span>
        </div>
        <div className="flex items-baseline justify-between">
          <div>
            <span className="font-display text-[42px] font-bold leading-none">{card.going}</span>
            <span className="text-[15px] text-muted"> {t('game.minimum', { min: card.minPlayers })}</span>
          </div>
          {card.missing > 0 && <span className="text-[13px] font-bold text-warn">{t('teamHome.missing', { count: card.missing })}</span>}
        </div>
        <SlotsBar filled={card.going} total={card.minPlayers} />
        <RsvpButtons value={card.myStatus} onChange={(s) => setRsvp.mutate([s])} disabled={detail.data.isPast} />
        {isGame && <div className="text-xs text-muted">{t('game.extraNote', { min: card.minPlayers })}</div>}
      </Panel>

      {isGame && card.missing > 0 && !detail.data.isPast && (
        <section aria-labelledby="falta" className="flex flex-col gap-2.5 rounded-[14px] border border-[#4d4020] bg-[#1d1a10] p-3.5">
          <h2 id="falta" className="m-0 text-[15px] font-bold text-warn-ink">
            {t('game.missingTitle', { count: card.missing })}
          </h2>
          {online ? (
            <Link
              to="/jogo/$eventId/encontrar"
              params={{ eventId }}
              className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover"
            >
              <IconSearch />
              {t('game.findPlayer')}
            </Link>
          ) : (
            <div className="flex h-12 items-center justify-center rounded-[10px] bg-line text-sm font-semibold text-soft">{t('game.findNeedsOnline')}</div>
          )}
          <div className="text-xs leading-snug text-[#c9b98e]">{t('game.findHint', { venue: card.venueName })}</div>
          {detail.data.pendingInvites > 0 && <div className="text-xs font-semibold text-warn-ink">{t('game.invitesPending', { count: detail.data.pendingInvites })}</div>}
        </section>
      )}

      {isGame && role.isStaff && (
        <Link
          to="/jogo/$eventId/equilibrar"
          params={{ eventId }}
          className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 text-[15px] font-semibold hover:border-muted"
        >
          <IconScale className="text-muted" />
          <span className="flex-1">{t('balance.title')}</span>
          <IconChevron className="text-muted" />
        </Link>
      )}

      {lineup && (
        <Panel>
          <SectionLabel>{t('game.lineupTitle')}</SectionLabel>
          {lineup.mySide && <div className="text-sm font-semibold text-accent">{t(lineup.mySide === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</div>}
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            {(['bibs', 'noBibs'] as const).map((side) => (
              <div key={side}>
                <div className="mb-1 flex items-center gap-2 font-bold">
                  <span className={`h-3 w-3 rounded-[3px] ${side === 'bibs' ? 'bg-accent' : 'bg-[#e6eaf0]'}`} />
                  {t(side === 'bibs' ? 'game.bibs' : 'game.noBibs')}
                </div>
                <ul className="m-0 list-none p-0 text-soft">
                  {lineup[side].map((n, i) => (
                    <li key={i} className="py-0.5">
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2">
          <h3 className="m-0 flex items-center gap-2 text-[13px] font-semibold">
            <span className={`h-2 w-2 rounded-full ${g.dot}`} />
            {g.label} <span className="font-medium text-muted">{g.people.length}</span>
          </h3>
          {g.people.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {g.people.map((p) => (
                <span
                  key={p.id}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border bg-surface-2 pl-1 pr-2.5 text-[13px] font-medium ${p.isMe ? 'border-accent' : 'border-line'}`}
                >
                  <Avatar initials={p.initials} size={24} />
                  {p.isMe ? t('common.you') : p.name}
                  {p.isCaptain && (
                    <span title={t('common.captain')} className="rounded bg-warn px-1 text-[10px] font-extrabold text-bg">
                      C
                    </span>
                  )}
                  {p.isGuest && <span className="text-[11px] text-muted">{t('common.guest')}</span>}
                </span>
              ))}
            </div>
          )}
          {g.key === 'none' && g.people.length > 0 && !detail.data.isPast && (
            <button
              type="button"
              disabled={detail.data.reminded}
              onClick={() => remind.mutate([])}
              className="h-10 self-start rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold text-accent disabled:text-muted"
            >
              {detail.data.reminded ? t('game.reminded') : t('game.remind')}
            </button>
          )}
        </section>
      ))}
    </DetailScreen>
  )
}

/** A drawn pitch on a street map, like the mockup. Decoration only: there's no real map in the demo. */
function PitchBanner() {
  return (
    <div className="relative -mx-4 h-[120px] overflow-hidden bg-[#121820]" aria-hidden="true">
      <svg width="100%" height="120" viewBox="0 0 390 120" preserveAspectRatio="xMidYMid slice">
        <path d="M-10 30L400 58" stroke="#1E2631" strokeWidth="12" />
        <path d="M118 -10L150 130" stroke="#1E2631" strokeWidth="14" />
        <path d="M268 -10L236 130" stroke="#1E2631" strokeWidth="8" />
        <path d="M-10 104L400 84" stroke="#1E2631" strokeWidth="6" />
        <rect x="166" y="62" width="58" height="34" rx="3" fill="#17301E" stroke="#2D5C38" />
        <path d="M195 62v34" stroke="#2D5C38" />
        <circle cx="195" cy="79" r="6" fill="none" stroke="#2D5C38" />
        <path d="M195 30c-7 0-12 5-12 11 0 9 12 19 12 19s12-10 12-19c0-6-5-11-12-11z" fill="#C8F03C" />
        <circle cx="195" cy="41" r="4" fill="#0B0E13" />
      </svg>
    </div>
  )
}
