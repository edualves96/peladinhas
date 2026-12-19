import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Panel, RsvpButtons, SectionLabel, SlotsBar, TabScreen } from '@/components/bits'
import { IconChevron, IconPlus, IconWallet } from '@/components/icons'
import { InstallButton } from '@/components/InstallButton'
import { Card, Logo, PrimaryButton, SecondaryButton } from '@/components/ui'
import { resetDemo, useAction, useHome } from '@/data/queries'
import type { EventCardVM } from '@/demo/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { euros, monthShort, relativeDay, shortDate, time, weekdayShort } from '@/lib/format'

/** Início with a team: next game and attendance, what's next, open polls, money. */
export function TeamHomePage() {
  const { t } = useTranslation()
  const home = useHome()
  const setRsvp = useAction((api, eventId: string, status: 'going' | 'maybe' | 'not_going' | null) => api.setRsvp(eventId, status))

  if (!home.data) return <LoadingScreen />
  const data = home.data
  if (!data.team) return <NoTeam full={data.teamFull} />

  const header = (
    <header className="flex items-center justify-between px-4 pb-2.5 pt-3.5">
      <span className="lg:hidden">
        <Logo />
      </span>
      <h1 className="m-0 hidden font-display text-[32px] font-bold leading-none lg:block">{t('nav.home')}</h1>
      <span className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-3 text-[13px] font-semibold">{data.team.name}</span>
    </header>
  )

  return (
    <TabScreen header={header}>
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-3">
          {data.nextGame ? (
            <NextGameCard card={data.nextGame} onRsvp={(s) => setRsvp.mutate([data.nextGame!.id, s])} />
          ) : (
            <Card>{t('teamHome.noGames')}</Card>
          )}
        </div>
        <div className="flex flex-col gap-3">
          {data.upcoming.length > 0 && (
            <section aria-labelledby="as" className="flex flex-col gap-2">
              <SectionLabel id="as" className="mt-1">
                {t('teamHome.upNext')}
              </SectionLabel>
              {data.upcoming.map((e) => (
                <Link
                  key={e.id}
                  to="/jogo/$eventId"
                  params={{ eventId: e.id }}
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-muted"
                >
                  <div className="w-10 shrink-0 text-center">
                    <div className="text-[11px] font-semibold text-muted">{weekdayShort(e.startsAt)}</div>
                    <div className="font-display text-2xl font-bold leading-none">{new Date(e.startsAt).getDate()}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold">
                      {t(e.kind === 'game' ? 'teamHome.game' : 'teamHome.training')} · {time(e.startsAt)}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted">
                      {t('teamHome.eventLine', { venue: e.venueName, going: e.going, mine: t(`teamHome.mine.${e.myStatus ?? 'none'}`) })}
                    </div>
                  </div>
                  <IconChevron className="text-muted" />
                </Link>
              ))}
            </section>
          )}

          <section aria-labelledby="so" className="flex flex-col gap-2">
            <div className="mt-1 flex items-center justify-between">
              <SectionLabel id="so">{t('teamHome.polls')}</SectionLabel>
              {data.role.isStaff && (
                <Link to="/sondagens/nova" className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
                  <IconPlus size={16} />
                  {t('teamHome.newPoll')}
                </Link>
              )}
            </div>
            {data.polls.length === 0 && <p className="text-sm text-muted">{t('teamHome.noPolls')}</p>}
            {data.polls.map((p) => (
              <Link
                key={p.id}
                to="/sondagem/$pollId"
                params={{ pollId: p.id }}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold">{p.question}</div>
                  <div className="mt-0.5 text-xs text-muted">
                    {t('teamHome.pollMeta', { author: p.author, count: p.votes, when: relativeDay(p.closesAt) })}
                    {p.iVoted && ` · ${t('teamHome.voted')}`}
                  </div>
                </div>
                {p.iVoted ? (
                  <IconChevron className="text-muted" />
                ) : (
                  <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('teamHome.vote')}</span>
                )}
              </Link>
            ))}
          </section>

          <Link to="/pagamentos" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
            <IconWallet className="text-muted" />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{t('nav.money')}</div>
              <div className="mt-0.5 text-xs text-muted">
                {data.money.kind === 'admin'
                  ? [
                      data.money.latestLabel && `${data.money.latestLabel}: ${data.money.owed ? t('teamHome.owedCount', { count: data.money.owed }) : t('teamHome.allPaid')}`,
                      data.money.planActive ? t('teamHome.planActive') : t('teamHome.trial', { count: data.money.trialDaysLeft }),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : data.money.owedCents > 0
                    ? t('teamHome.youOwe', { amount: euros(data.money.owedCents) })
                    : t('teamHome.nothingOwed')}
              </div>
            </div>
            <IconChevron className="text-muted" />
          </Link>
        </div>
      </div>
      <div className="lg:hidden">
        <InstallButton variant="card" />
      </div>
    </TabScreen>
  )
}

function NextGameCard({ card, onRsvp }: { card: EventCardVM; onRsvp: (s: 'going' | 'maybe' | 'not_going' | null) => void }) {
  const { t } = useTranslation()
  return (
    <Panel aria-labelledby="pj">
      <div className="flex items-center justify-between">
        <SectionLabel id="pj">{t('teamHome.nextGame')}</SectionLabel>
        <span className="text-xs font-semibold text-warn">{t('teamHome.deadline', { when: relativeDay(card.rsvpDeadline), time: time(card.rsvpDeadline) })}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="w-14 shrink-0 rounded-[10px] bg-surface-2 py-1.5 text-center">
          <div className="text-[11px] font-semibold text-muted">{weekdayShort(card.startsAt)}</div>
          <div className="font-display text-[30px] font-bold leading-none">{new Date(card.startsAt).getDate()}</div>
          <div className="text-[11px] font-semibold text-muted">{monthShort(card.startsAt)}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-semibold">
            {time(card.startsAt)} · {card.venueName}
          </div>
          <div className="mt-0.5 text-[13px] text-muted">
            {card.surface} · {card.venueArea}
            {card.costPerPlayerCents > 0 && ` · ${t('teamHome.costEach', { amount: euros(card.costPerPlayerCents) })}`}
          </div>
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <div>
            <span className="font-display text-[42px] font-bold leading-none">{card.going}</span>
            <span className="text-[15px] text-muted"> {t('teamHome.confirmedOf', { min: card.minPlayers })}</span>
          </div>
          {card.missing > 0 && <span className="text-[13px] font-bold text-warn">{t('teamHome.missing', { count: card.missing })}</span>}
        </div>
        <SlotsBar filled={card.going} total={card.minPlayers} className="mt-2" />
        <div className="mt-2 text-xs text-muted">
          {t('teamHome.breakdown', { maybe: card.maybe, no: card.notGoing, pending: card.noAnswer })}
        </div>
      </div>
      <RsvpButtons value={card.myStatus} onChange={onRsvp} />
      <Link
        to="/jogo/$eventId"
        params={{ eventId: card.id }}
        className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line"
      >
        {t('teamHome.seeGame')}
        <IconChevron />
      </Link>
      <span className="sr-only">{shortDate(card.startsAt)}</span>
    </Panel>
  )
}

function NoTeam({ full }: { full: boolean }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pb-8 pt-4">
      <Logo />
      <Card>
        <h2 className="text-base font-semibold">{t('home.noTeamTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{full ? t('teamHome.teamFull') : t('home.noTeamBody')}</p>
      </Card>
      <div className="mt-auto flex flex-col gap-2 pt-6">
        <PrimaryButton type="button" onClick={() => void resetDemo()}>
          {t('profilePage.reset')}
        </PrimaryButton>
        <SecondaryButton type="button" onClick={() => void signOut()}>
          {t('home.signOut')}
        </SecondaryButton>
      </div>
    </main>
  )
}
