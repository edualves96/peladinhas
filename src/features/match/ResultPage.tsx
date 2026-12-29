import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, Notice, PageHeader, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconMinus, IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui'
import { answering, type GameDetailVM, type GameVM } from '@/data/games'
import type { MatchVM, ResultInput } from '@/data/matches'
import { isGamePaused } from '@/data/plan'
import { useGame, useMatchAction, useTeamPlan } from '@/data/queries'
import { longDate } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { against } from './against'

/** Until my team has its word on the result, writing it closes the match. After that it only corrects it. */
const isClosing = (score: MatchVM['score']) => !score?.mine && !score?.closed

/** "Fechar jogo": the score of a match, who played for my team and who scored. Captain and admin only. */
export function ResultPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  const { data: plan } = useTeamPlan(detail.data?.team.id ?? '')
  // Starts from what's written now, not from an older copy kept on this device. Once the form is open it
  // stays: the refresh after saving must not take it away before it goes back to the match.
  const [isOpen, setIsOpen] = useState(false)
  const isReady = !!detail.data && (!detail.isFetching || detail.isFetchedAfterMount)
  if (isReady && !isOpen) setIsOpen(true)
  if (!detail.data || !(isReady || isOpen)) return <LoadingScreen query={detail} />
  const { game, role } = detail.data
  const { match } = game
  // In a tournament, the organiser writes the results.
  if (game.tournament) return <Navigate to="/jogo/$eventId" params={{ eventId }} replace />
  const refusal = !match
    ? 'game_not_found'
    : game.cancelled
      ? 'game_cancelled'
      : !['started', 'over'].includes(answering(game))
        ? 'game_not_started'
        : !role.isStaff
          ? 'not_staff'
          : isGamePaused(plan, game.startsAt)
            ? 'team_paused'
            : null
  const header = (
    <PageHeader
      title={t(isClosing(match?.score) ? 'result.close' : 'result.title')}
      back={
        <Link to="/jogo/$eventId" params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  return <DetailScreen header={header}>{match && !refusal ? <Current detail={detail.data} match={match} /> : <Notice tone="warn">{t(`errors.${refusal ?? 'game_not_found'}`)}</Notice>}</DetailScreen>
}

/** Keeps the form as it was opened. If someone else writes the result meanwhile, it says so instead of changing under the person's fingers. */
function Current({ detail, match }: { detail: GameDetailVM; match: MatchVM }) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(match)
  const changed = match.score && opened.score?.version !== match.score.version && (
    <Notice tone="warn">
      <p className="m-0">{t('result.changedMeanwhile', { us: match.score.us, them: match.score.them })}</p>
      <button type="button" onClick={() => setOpened(match)} className="mt-1 h-9 font-bold underline underline-offset-4">
        {t('result.seeIt')}
      </button>
    </Notice>
  )
  return <ResultForm key={opened.score?.version ?? 'new'} game={detail.game} team={detail.team.name} match={opened} changed={changed} />
}

interface Person {
  id: string
  name: string
  went: boolean
}

/** Everyone who may have played: the team, the guests, and whoever is already written down but has left since. */
function peopleOf(game: GameVM, match: MatchVM, names: { you: string; formerMember: string }): Person[] {
  const lineup = match.score?.lineup ?? []
  const people: Person[] = [
    ...game.players.map((p) => ({ id: p.id, name: p.isMe ? names.you : p.name || lineup.find((l) => l.id === p.id)?.name || names.formerMember, went: p.status === 'going' })),
    ...game.guests.map((g) => ({ id: g.playerId ?? g.id, name: g.name, went: true })),
  ]
  const known = new Set(people.map((p) => p.id))
  return [...people, ...lineup.filter((l) => !known.has(l.id)).map((l) => ({ id: l.id, name: l.name, went: true }))].filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i)
}

/** changed: shown by the save button, instead of saving, when the result was written meanwhile. */
function ResultForm({ game, team, match, changed }: { game: GameVM; team: string; match: MatchVM; changed: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const save = useMatchAction((api, input: ResultInput) => api.saveResult(game.id, input))
  const { linked, score: result } = match
  const opponent = match.opponent ?? t('match.otherTeam')
  // My own save also changes what's written, and the screen may get that before the save is over.
  const stale = !save.isPending && !save.isSuccess && changed
  const closed = result?.closed ?? false
  const people = peopleOf(game, match, { you: t('common.you'), formerMember: t('game.formerMember') })
  const written = result?.lineup && new Map(result.lineup.map((p) => [p.id, p.goals]))
  const [typed, setTyped] = useState(result?.us ?? 0)
  const [them, setThem] = useState(result?.them ?? 0)
  // Goals of whoever played. Someone who isn't here didn't play.
  const [goals, setGoals] = useState<ReadonlyMap<string, number>>(() => written ?? new Map(people.filter((p) => p.went).map((p) => [p.id, 0])))
  const scored = [...goals.values()].reduce((sum, n) => sum + n, 0)
  // A goal given to someone is a goal of the team. Taking it back undoes that, unless the score was typed.
  const us = Math.max(typed, scored)
  const [stuck, setStuck] = useState(false)
  // Fixed when the form opens, so nobody jumps to another list while being ticked.
  const [first] = useState(() => new Set(people.filter((p) => p.went || goals.has(p.id)).map((p) => p.id)))

  function setPlayer(id: string, count: number | null) {
    const next = new Map(goals)
    if (count === null) next.delete(id)
    else next.set(id, count)
    setGoals(next)
    setStuck(false)
  }

  function type(value: number) {
    setTyped(value)
    setStuck(value < scored)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate([{ us, them, players: [...goals].map(([id, count]) => ({ id, goals: count })), version: result?.version }], {
      onSuccess: () => void navigate({ to: '/jogo/$eventId', params: { eventId: game.id }, replace: true }),
    })
  }

  const groups = [
    { label: t('result.played'), list: people.filter((p) => first.has(p.id)) },
    { label: t('result.others'), list: people.filter((p) => !first.has(p.id)) },
  ]
  const theirWord = result && !closed && result.state !== 'final' ? (result.theirs ?? (result.mine ? null : result)) : null

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <h1 className="m-0 break-words font-display text-[30px] font-bold leading-[1.05]">{against(t, match.opponent, true)}</h1>
        <div className="mt-1.5 text-[13px] text-muted">{longDate(game.startsAt)}</div>
      </div>

      {closed ? <p className="m-0 text-[13px] leading-snug text-soft">{t('result.closedNote')}</p> : theirWord && <Notice>{t('result.theirWord', { opponent, us: theirWord.us, them: theirWord.them })}</Notice>}

      <div className="grid grid-cols-2 gap-2">
        <Goals label={team} value={us} onChange={closed ? undefined : type} />
        <Goals label={opponent} value={them} onChange={closed ? undefined : setThem} />
      </div>
      {stuck && <ErrorText>{t('result.lowerFirst')}</ErrorText>}

      {groups.map(
        ({ label, list }) =>
          list.length > 0 && (
            <section key={label} className="flex flex-col gap-1.5">
              <SectionLabel>{label}</SectionLabel>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {list.map((p) => (
                  <PlayerGoals key={p.id} name={p.name} goals={goals.get(p.id) ?? null} full={closed && scored >= us} onChange={(count) => setPlayer(p.id, count)} />
                ))}
              </ul>
            </section>
          ),
      )}

      {us > scored && (
        <p role="status" className="m-0 text-[13px] leading-snug text-muted">
          {t('result.noScorer', { count: us - scored })}
        </p>
      )}
      {!closed && !theirWord && <p className="m-0 text-xs leading-snug text-muted">{t(linked ? 'result.linkedNote' : match.opponent ? 'result.aloneNote' : 'result.nobodyNote', { opponent })}</p>}
      {stale ? <div role="alert">{stale}</div> : <ErrorNotice error={save.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={!online || !!stale || save.isPending}>
        {t(isClosing(result) ? 'result.close' : 'result.save')}
      </PrimaryButton>
      <SecondaryButton type="button" onClick={() => void navigate({ to: '/jogo/$eventId', params: { eventId: game.id }, replace: true })}>
        {t('profilePage.cancel')}
      </SecondaryButton>
    </form>
  )
}

const step = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft hover:bg-line hover:text-ink disabled:opacity-40'

/** One team's goals, with the name above. Without onChange it's only shown. */
export function Goals({ label, value, onChange }: { label: string; value: number; onChange?: (value: number) => void }) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={t('result.goalsOf', { name: label })} className="flex min-w-0 flex-col items-center justify-between gap-1 rounded-[14px] border border-line bg-surface px-1.5 py-3">
      <span className="max-w-full break-words px-1 text-center text-sm font-bold leading-tight">{label}</span>
      <div className="flex items-center">
        {onChange && (
          <button type="button" aria-label={t('result.less')} disabled={value <= 0} onClick={() => onChange(value - 1)} className={step}>
            <IconMinus />
          </button>
        )}
        <span aria-live="polite" className="min-w-12 text-center font-display text-[44px] font-bold leading-none">
          {value}
        </span>
        {onChange && (
          <button type="button" aria-label={t('result.more')} disabled={value >= 99} onClick={() => onChange(value + 1)} className={step}>
            <IconPlus />
          </button>
        )}
      </div>
    </div>
  )
}

/** Played or not, and how many goals. Adding a goal to someone also means they played. */
function PlayerGoals({ name, goals, full, onChange }: { name: string; goals: number | null; full: boolean; onChange: (goals: number | null) => void }) {
  const { t } = useTranslation()
  const played = goals !== null
  return (
    <li className={`flex min-h-12 items-center gap-1 rounded-xl border bg-surface pl-3 pr-1 ${played ? 'border-muted' : 'border-line'}`}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5">
        <input type="checkbox" checked={played} onChange={(e) => onChange(e.target.checked ? 0 : null)} className="h-5 w-5 shrink-0 accent-[#C8F03C]" />
        <span className={`min-w-0 break-words text-[15px] font-semibold ${played ? '' : 'text-muted'}`}>{name}</span>
      </label>
      <div role="group" aria-label={t('result.goalsOf', { name })} className="flex shrink-0 items-center">
        {goals !== null && goals > 0 && (
          <>
            <button type="button" aria-label={t('result.less')} onClick={() => onChange(goals - 1)} className={step}>
              <IconMinus size={16} />
            </button>
            <span className="text-[13px] font-semibold">{t('result.goals', { count: goals })}</span>
          </>
        )}
        <button type="button" aria-label={t('result.more')} disabled={full || (goals ?? 0) >= 99} onClick={() => onChange((goals ?? 0) + 1)} className={goals ? step : `${step} w-auto! gap-0.5 px-2.5 text-xs font-semibold`}>
          <IconPlus size={16} />
          {!goals && t('result.goal')}
        </button>
      </div>
    </li>
  )
}
