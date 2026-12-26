import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { MAX_OPTIONS, type PollInput } from '@/data/polls'
import { usePollAction, usePolls } from '@/data/queries'
import { UnlessPaused } from '@/features/plan/PlanNotice'
import { IS_DEMO } from '@/lib/demoMode'
import { usePollsFrom } from '@/lib/pollsFrom'
import { useOnline } from '@/lib/useOnline'
import { PollsBackLink } from './PollsBackLink'

const CLOSES = [1, 2, 3, 7] as const

/** Captain and admin: a poll for the team, with one vote per person. */
export function NewPollPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const from = usePollsFrom()
  const online = useOnline() || IS_DEMO
  const polls = usePolls()
  const create = usePollAction((api, teamId: string, input: PollInput) => api.createPoll(teamId, input))
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [closesIn, setClosesIn] = useState<(typeof CLOSES)[number]>(2)
  const [error, setError] = useState<string | null>(null)

  const header = <PageHeader title={t('newPoll.title')} back={<PollsBackLink />} />
  if (!polls.data) return <LoadingScreen query={polls} />
  const { team, role } = polls.data
  if (!role.isStaff) {
    return (
      <DetailScreen header={header}>
        <Notice tone="warn">{t('newPoll.staffOnly')}</Notice>
      </DetailScreen>
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const filled = options.map((o) => o.trim()).filter(Boolean)
    if (question.trim().length < 3) return setError(t('newPoll.errorQuestion'))
    if (filled.length < 2) return setError(t('newPoll.errorOptions'))
    if (new Set(filled.map((o) => o.toLowerCase())).size < filled.length) return setError(t('newPoll.errorSame'))
    setError(null)
    create.mutate([team.id, { question: question.trim(), options: filled, closesInDays: closesIn }], {
      onSuccess: (id) => void navigate({ to: '/sondagem/$pollId', params: { pollId: id }, state: { from }, replace: true }),
    })
  }

  return (
    <UnlessPaused teamId={team.id} title={t('newPoll.title')} back={<PollsBackLink />}>
      <DetailScreen header={header}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
            {t('newPoll.question')}
            <TextInput value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('newPoll.questionPlaceholder')} maxLength={120} autoFocus />
          </label>
          {options.map((o, i) => (
            <label key={i} className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
              {t('newPoll.option', { n: i + 1 })}
              <TextInput
                value={o}
                onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={i === 0 ? t('newPoll.yes') : i === 1 ? t('newPoll.no') : ''}
                maxLength={60}
              />
            </label>
          ))}
          {options.length < MAX_OPTIONS && (
            <button type="button" onClick={() => setOptions((all) => [...all, ''])} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-accent">
              <IconPlus size={16} />
              {t('newPoll.addOption')}
            </button>
          )}
          <div>
            <div className="mb-1.5 text-sm font-semibold text-soft">{t('newPoll.closes')}</div>
            <div role="group" aria-label={t('newPoll.closes')} className="flex gap-1.5">
              {CLOSES.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={closesIn === d}
                  onClick={() => setClosesIn(d)}
                  className={`h-[38px] flex-1 rounded-full border text-[13px] font-semibold ${closesIn === d ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink'}`}
                >
                  {t('newPoll.days', { count: d })}
                </button>
              ))}
            </div>
          </div>
          {error && <ErrorText>{error}</ErrorText>}
          <ErrorNotice error={create.error} />
          <PrimaryButton type="submit" disabled={!online || create.isPending}>
            {t('newPoll.publish')}
          </PrimaryButton>
          {!online && <p className="m-0 text-xs text-muted">{t('offline.needed')}</p>}
          <p className="m-0 text-xs text-muted">{t(IS_DEMO ? 'newPoll.demoNote' : 'newPoll.note')}</p>
        </form>
      </DetailScreen>
    </UnlessPaused>
  )
}
