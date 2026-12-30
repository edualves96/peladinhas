import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice, Panel, SectionLabel } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconShuffle } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { planTournament, swapTeams } from '@/data/liveTournaments'
import { addDays } from '@/data/plan'
import { fits, GROUP_COUNTS, hasBegun, isOpenTournament, matchCount, THROUGH_COUNTS, type MyTournamentVM, type TournamentPlan } from '@/data/tournaments'
import { dateValue } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { FormatChoice } from './DetailsPages'
import { useTournamentAction } from './hooks'
import { fieldLabel, NeedsOnline, OwnerScreen, Tick } from './OwnerScreen'
import { Parts } from './parts'
import { shapeText } from './text'
import { LevelTeams } from './TournamentPage'

/** The matches. Before the draw, how to play and when; after it, everything that's scheduled, with each result a tap away. */
export function TournamentMatchesPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.step.matches')}>
      {(tournament) => <Matches tournament={tournament} />}
    </OwnerScreen>
  )
}

function Matches({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const [changing, setChanging] = useState(false)
  const canDraw = isOpenTournament(tournament.state) && !tournament.matches.some(hasBegun)
  if (tournament.teams.length < 2) return <Notice tone="warn">{t('errors.too_few_teams')}</Notice>
  if (canDraw && (changing || tournament.matches.length === 0)) return <Plan tournament={tournament} onDone={() => setChanging(false)} />
  return (
    <>
      <LevelTeams tournament={tournament} />
      {tournament.state === 'draft' || tournament.state === 'asked' ? <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.tapToMove')}</p> : null}
      {canDraw && (
        <SecondaryButton type="button" onClick={() => setChanging(true)}>
          <IconShuffle size={18} />
          {t('tournament.change')}
        </SecondaryButton>
      )}
      <Parts tournament={tournament} id={tournament.id} />
    </>
  )
}

const field = 'h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-ink outline-none focus:border-accent'
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** How to play it and when. Saving makes every match, with its day, time and pitch. */
function Plan({ tournament, onDone }: { tournament: MyTournamentVM; onDone: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const { id, drawn, teams } = tournament
  const [plan, setPlan] = useState<TournamentPlan>(tournament)
  const [minutes, setMinutes] = useState(String(tournament.matchMinutes))
  const [gap, setGap] = useState(String(tournament.gapMinutes))
  const parts = plan.parts ?? 1
  const [rest, setRest] = useState(String(tournament.parts === 2 ? (tournament.breakMinutes ?? 0) : 5))
  const [problem, setProblem] = useState<string | null>(null)
  const save = useTournamentAction(({ shuffle, ...next }: TournamentPlan & { shuffle: boolean }) => planTournament(id, next, shuffle))
  const set = (change: Partial<TournamentPlan>) => {
    setPlan({ ...plan, ...change })
    setProblem(null)
  }

  const count = teams.length
  const groupCounts = GROUP_COUNTS.filter((n) => fits('groups', count, n, 1))
  const groupCount = groupCounts.includes(plan.groupCount) ? plan.groupCount : (groupCounts[0] ?? 2)
  const throughCounts = THROUGH_COUNTS.filter((n) => fits('groups', count, groupCount, n))
  const through = throughCounts.includes(plan.through) ? plan.through : (throughCounts.at(-1) ?? 1)
  const chosen: TournamentPlan = { ...plan, groupCount, through, matchMinutes: Number(minutes), parts, breakMinutes: parts === 2 ? Number(rest) : 0, gapMinutes: Number(gap) }
  const possible = plan.format !== 'groups' || groupCounts.length > 0
  const today = dateValue(new Date())
  const validMinutes = Number.isInteger(chosen.matchMinutes) && chosen.matchMinutes >= 5 && chosen.matchMinutes <= 120
  const validBreak = parts === 1 || (rest.trim() !== '' && Number.isInteger(chosen.breakMinutes) && chosen.breakMinutes! >= 0 && chosen.breakMinutes! <= 30)

  function submit(shuffle: boolean) {
    const { gapMinutes, startsOn, firstTime, lastTime } = chosen
    if (!possible) return setProblem(t('tournament.fewForGroups'))
    if (!startsOn || !firstTime || !lastTime) return setProblem(t('tournament.errorWhen'))
    if (!validMinutes || !Number.isInteger(gapMinutes) || gapMinutes < 0 || gapMinutes > 60 || gap.trim() === '') return setProblem(t('tournament.errorMinutes'))
    if (!validBreak) return setProblem(t('tournament.errorBreak'))
    if (!plan.weekly && lastTime < firstTime) return setProblem(t('tournament.errorTimes'))
    setProblem(null)
    save.mutate({ ...chosen, shuffle }, { onSuccess: onDone })
  }

  return (
    <>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          submit(!drawn)
        }}
        noValidate
        className="flex flex-col gap-4"
      >
        <FormatChoice value={plan.format} onChange={(format) => set({ format })} />
        {plan.format === 'league' && (
          <Choice
            label={t('tournament.legs')}
            value={plan.legs}
            onChange={(legs) => set({ legs })}
            options={[
              { value: 1, label: t('tournament.once') },
              { value: 2, label: t('tournament.twice') },
            ]}
          />
        )}
        {plan.format === 'groups' &&
          (possible ? (
            <div className="grid grid-cols-2 gap-3">
              <Choice label={t('tournament.groupCount')} value={groupCount} onChange={(n) => set({ groupCount: n })} options={groupCounts.map((n) => ({ value: n, label: String(n) }))} />
              <Choice label={t('tournament.through')} value={through} onChange={(n) => set({ through: n })} options={throughCounts.map((n) => ({ value: n, label: String(n) }))} />
            </div>
          ) : (
            <Notice tone="warn">{t('tournament.fewForGroups')}</Notice>
          ))}
        {plan.format !== 'league' && (
          <Tick checked={plan.thirdPlace} onChange={(thirdPlace) => set({ thirdPlace })}>
            {t('tournament.thirdPlace')}
          </Tick>
        )}

        <Choice
          label={t('tournament.when')}
          value={plan.weekly ? 'weekly' : 'days'}
          onChange={(when) => set({ weekly: when === 'weekly' })}
          options={[
            { value: 'days', label: t('tournament.sameDay') },
            { value: 'weekly', label: t('tournament.weekly') },
          ]}
        />
        <label className={fieldLabel}>
          {t('tournament.firstDay')}
          <TextInput type="date" value={plan.startsOn} min={tournament.startsOn < today ? tournament.startsOn : today} max={addDays(today, 366)} onChange={(e) => set({ startsOn: e.target.value })} className="[color-scheme:dark]" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={fieldLabel}>
            {t(plan.weekly ? 'tournament.roundTime' : 'tournament.firstTime')}
            <TextInput type="time" value={plan.firstTime} onChange={(e) => set({ firstTime: e.target.value })} className="[color-scheme:dark]" />
          </label>
          {!plan.weekly && (
            <label className={fieldLabel}>
              {t('tournament.lastTime')}
              <TextInput type="time" value={plan.lastTime} onChange={(e) => set({ lastTime: e.target.value })} className="[color-scheme:dark]" />
            </label>
          )}
          <label className={fieldLabel}>
            {t('tournament.pitches')}
            <select value={plan.pitches} onChange={(e) => set({ pitches: Number(e.target.value) })} className={field}>
              {numbers(1, 10).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            {t('tournament.gap')}
            <TextInput inputMode="numeric" value={gap} onChange={(e) => setGap(e.target.value)} maxLength={2} autoComplete="off" />
          </label>
        </div>
        <Choice
          label={t('tournament.partCount')}
          value={parts}
          onChange={(n) => set({ parts: n })}
          options={[
            { value: 1, label: t('tournament.onePart') },
            { value: 2, label: t('tournament.twoParts') },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <label className={fieldLabel}>
            {t('tournament.minutes')}
            <TextInput inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} maxLength={3} autoComplete="off" />
          </label>
          {parts === 2 && (
            <label className={fieldLabel}>
              {t('tournament.break')}
              <TextInput inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} maxLength={2} autoComplete="off" />
            </label>
          )}
        </div>
        {validMinutes && validBreak && (
          <p role="status" className="m-0 text-[13px] leading-snug text-soft">
            {t('tournament.play.takes', { shape: shapeText(t, chosen), total: chosen.matchMinutes + chosen.breakMinutes! })}
          </p>
        )}
        <p className="m-0 text-xs leading-snug text-muted">{t(plan.weekly ? 'tournament.weeklyText' : 'tournament.sameDayText')}</p>

        {possible && (
          <p role="status" className="m-0 text-sm font-semibold">
            {t('tournament.willBe', { teams: t('tournament.teams', { count }), matches: t('tournament.matchCount', { count: matchCount(chosen, count) }) })}
          </p>
        )}
        {drawn && <p className="m-0 text-xs leading-snug text-warn-ink">{t('tournament.changeResets')}</p>}
        {problem ? <ErrorText>{problem}</ErrorText> : <ErrorNotice error={save.error} />}
        <NeedsOnline />
        <PrimaryButton type="submit" disabled={save.isPending || !online}>
          {!drawn && <IconShuffle size={18} />}
          {t(drawn ? 'tournament.save' : 'tournament.draw')}
        </PrimaryButton>
        {drawn && (
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" disabled={save.isPending || !online} onClick={() => submit(true)}>
              {t('tournament.redraw')}
            </SecondaryButton>
            <SecondaryButton type="button" onClick={onDone}>
              {t('profilePage.cancel')}
            </SecondaryButton>
          </div>
        )}
      </form>
      {drawn && <Swap tournament={tournament} onDone={onDone} />}
    </>
  )
}

/** Two teams change places in the draw. The matches keep their times. */
function Swap({ tournament: { id, teams }, onDone }: { tournament: MyTournamentVM; onDone: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const swap = useTournamentAction(() => swapTeams(id, first, second))
  const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  const choose = (label: string, value: string, onChange: (id: string) => void, other: string) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={field}>
      <option value="">{label}</option>
      {sorted
        .filter((team) => team.id !== other)
        .map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
    </select>
  )
  return (
    <Panel aria-labelledby="trocar">
      <SectionLabel id="trocar">{t('tournament.swap')}</SectionLabel>
      <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.swapText')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {choose(t('tournament.swapFirst'), first, setFirst, second)}
        {choose(t('tournament.swapSecond'), second, setSecond, first)}
      </div>
      <ErrorNotice error={swap.error} />
      <SecondaryButton type="button" disabled={!first || !second || !online || swap.isPending} onClick={() => swap.mutate(undefined, { onSuccess: onDone })}>
        {t('tournament.swapButton')}
      </SecondaryButton>
    </Panel>
  )
}
