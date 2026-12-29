import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice, SectionLabel } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconMinus, IconMore, IconPlus } from '@/components/icons'
import { SecondaryButton, TextInput } from '@/components/ui'
import { renameScorer, showScorers } from '@/data/liveTournaments'
import { goalsIn, sameName, topScorers, withGoal, type MyTournamentVM, type Scorer, type TopScorerVM, type TournamentVM } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { NeedsOnline, OwnerScreen } from './OwnerScreen'
import { namesOf, scorerText } from './text'

const step = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft hover:bg-line hover:text-ink disabled:opacity-40'

/**
 * Who scored for one team in a match. `known` are the names already written for that team, so that whoever writes only
 * types each one once. `text` is what's in the box and wasn't added yet.
 */
export function ScorersField({ team, goals, scorers, known, text, onText, onChange }: { team: string; goals: number; scorers: Scorer[]; known: string[]; text: string; onText: (text: string) => void; onChange: (scorers: Scorer[]) => void }) {
  const { t } = useTranslation()
  const written = goalsIn(scorers)
  const name = text.trim().replace(/\s+/g, ' ')
  const others = known.filter((k) => !scorers.some((s) => sameName(s.name, k))).slice(0, 12)
  const full = written >= 99
  function add() {
    if (!name || full) return
    onChange(withGoal(scorers, name))
    onText('')
  }
  return (
    <div role="group" aria-label={t('tournament.scorersOf', { team })} className="flex min-w-0 flex-col gap-2">
      <h3 className="m-0 break-words text-sm font-bold">{team}</h3>
      {scorers.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {scorers.map((s) => (
            <li key={s.name.toLowerCase()} className="flex min-h-12 items-center gap-1 rounded-xl border border-line bg-surface pl-3 pr-1">
              <span className="min-w-0 flex-1 break-words text-[15px] font-semibold">{scorerText(t, s.name)}</span>
              <div role="group" aria-label={t('result.goalsOf', { name: scorerText(t, s.name) })} className="flex shrink-0 items-center">
                <button type="button" aria-label={t('result.less')} onClick={() => onChange(s.goals > 1 ? scorers.map((x) => (x === s ? { ...s, goals: s.goals - 1 } : x)) : scorers.filter((x) => x !== s))} className={step}>
                  <IconMinus size={16} />
                </button>
                <span className="text-[13px] font-semibold">{t('result.goals', { count: s.goals })}</span>
                <button type="button" aria-label={t('result.more')} disabled={full} onClick={() => onChange(withGoal(scorers, s.name))} className={step}>
                  <IconPlus size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {others.map((other) => (
            <button key={other} type="button" disabled={full} aria-label={t('tournament.goalFor', { name: scorerText(t, other) })} onClick={() => onChange(withGoal(scorers, other))} className="flex min-h-11 max-w-full items-center gap-1 rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold hover:border-muted disabled:opacity-40">
              <IconPlus size={14} className="shrink-0 text-muted" />
              <span className="min-w-0 break-words text-left">{scorerText(t, other)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <TextInput
          value={text}
          onChange={(e) => onText(e.target.value)}
          // Enter adds the name. It would save the whole result.
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add()
          }}
          aria-label={t('tournament.scorerName', { team })}
          placeholder={t('tournament.scorerExample')}
          maxLength={40}
          autoComplete="off"
          enterKeyHint="done"
        />
        <SecondaryButton type="button" disabled={!name || full} onClick={add} className="px-4">
          {t('tournament.addScorer')}
        </SecondaryButton>
      </div>
      {scorers.length > 0 && goals > written && (
        <p role="status" className="m-0 text-xs leading-snug text-muted">
          {t('tournament.noScorer', { count: goals - written })}
        </p>
      )}
    </div>
  )
}

const FIRST = 20

/** Who scored the most. With a team chosen, only its players. */
export function TopScorers({ tournament, team }: { tournament: TournamentVM; team?: string }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const names = namesOf(tournament)
  const list = topScorers(tournament).filter((s) => !team || s.team === team)
  if (list.length === 0) return <p className="m-0 text-sm text-muted">{t('tournament.noScorers')}</p>
  return (
    <section aria-label={t('tournament.scorers')} className="flex flex-col gap-2">
      <ol className="m-0 list-none rounded-[14px] border border-line bg-surface p-0">
        {(all ? list : list.slice(0, FIRST)).map((s, i) => (
          <li key={`${s.team} ${s.name}`} className={`flex items-center gap-3 px-3 py-2.5 ${i > 0 ? 'border-t border-line' : ''}`}>
            <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted">{s.place}</span>
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block break-words text-[15px] font-semibold">{scorerText(t, s.name)}</span>
              <span className="block break-words text-xs text-muted">{names.get(s.team)}</span>
            </span>
            <span className="shrink-0 font-display text-2xl font-bold leading-none tabular-nums" aria-label={t('result.goals', { count: s.goals })}>
              {s.goals}
            </span>
          </li>
        ))}
      </ol>
      {!all && list.length > FIRST && (
        <SecondaryButton type="button" onClick={() => setAll(true)}>
          {t('tournament.allScorers', { count: list.length })}
        </SecondaryButton>
      )}
    </section>
  )
}

/** The organiser's: whether everyone sees the names, and correcting them. Also when it's over, because the page stays up. */
export function ScorersPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.scorers')}>
      {(tournament) => <Scorers tournament={tournament} />}
    </OwnerScreen>
  )
}

function Scorers({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const { id, scorersPublic = null } = tournament
  const show = useTournamentAction((on: boolean) => showScorers(id, on))
  const list = topScorers(tournament)
  // What was just tapped, until the answer is back.
  const shown = show.isPending ? show.variables : scorersPublic
  return (
    <>
      <section className="flex flex-col gap-2">
        <Choice
          label={t('tournament.whoSees')}
          value={shown === null ? null : shown ? 'all' : 'few'}
          onChange={(value) => online && !show.isPending && show.mutate(value === 'all')}
          options={[
            { value: 'all', label: t('tournament.seesAll') },
            { value: 'few', label: t('tournament.seesFew') },
          ]}
        />
        <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.minorsNote')}</p>
        {shown === null && <Notice tone="warn">{t('tournament.scorersUnsaid')}</Notice>}
        <ErrorNotice error={show.error} />
        <NeedsOnline />
      </section>
      <section className="flex flex-col gap-2">
        <SectionLabel className="mt-1">{t('tournament.names')}</SectionLabel>
        {list.length === 0 ? (
          <p className="m-0 text-sm leading-relaxed text-soft">{t('tournament.scorersEmpty')}</p>
        ) : (
          <>
            <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.namesText')}</p>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {list.map((s) => (
                <ScorerRow key={`${s.team} ${s.name}`} scorer={s} team={namesOf(tournament).get(s.team) ?? ''} />
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  )
}

/** One name: correcting it in every match, or taking it out. */
function ScorerRow({ scorer, team }: { scorer: TopScorerVM; team: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [name, setName] = useState<string | null>(null)
  const save = useTournamentAction((next: string) => renameScorer(scorer.team, scorer.name, next))
  function submit(event: FormEvent) {
    event.preventDefault()
    if (name?.trim()) save.mutate(name, { onSuccess: () => setName(null) })
  }
  const shown = scorerText(t, scorer.name)
  return (
    <li className={`flex flex-col gap-2.5 rounded-xl border bg-surface p-3 ${name === null ? 'border-line' : 'border-muted'}`}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block break-words text-[15px] font-semibold">{shown}</span>
          <span className="mt-0.5 block break-words text-xs text-muted">
            {team} · {t('result.goals', { count: scorer.goals })}
          </span>
        </span>
        <button type="button" aria-expanded={name !== null} aria-label={t('tournament.options', { name: shown })} onClick={() => setName(name === null ? scorer.name : null)} className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft hover:bg-surface-2 hover:text-ink">
          <IconMore />
        </button>
      </div>
      {name !== null && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-2">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} aria-label={t('tournament.names')} maxLength={40} autoComplete="off" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" disabled={!online || save.isPending} onClick={() => window.confirm(t('tournament.eraseConfirm', { name: shown })) && save.mutate('')} className="!text-danger">
              {t('tournament.erase')}
            </SecondaryButton>
            <SecondaryButton type="submit" disabled={!online || save.isPending || !name.trim() || name.trim() === scorer.name}>
              {t('tournament.save')}
            </SecondaryButton>
          </div>
        </form>
      )}
      <ErrorNotice error={save.error} />
    </li>
  )
}
