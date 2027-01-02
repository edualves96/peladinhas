import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Choice } from '@/components/Choice'
import { DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, useFormError } from '@/components/fields'
import { IconPlus } from '@/components/icons'
import { PrimaryButton, TextInput, textLinkClass } from '@/components/ui'
import { MAX_OPTIONS, type PollInput } from '@/data/polls'
import { usePollAction, usePolls } from '@/data/queries'
import { UnlessPaused } from '@/features/plan/PlanNotice'
import { atNight } from '@/lib/format'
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
  const wrong = useFormError<'question' | number>()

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

  function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget
    event.preventDefault()
    const typed = options.map((o) => o.trim())
    const filled = typed.filter(Boolean)
    if (question.trim().length < 3) return wrong.refuse(form, 'question', t('newPoll.errorQuestion'))
    if (filled.length < 2) return wrong.refuse(form, typed.findIndex((o) => !o), t('newPoll.errorOptions'))
    const same = typed.findIndex((o, i) => o && typed.slice(0, i).some((x) => x.toLowerCase() === o.toLowerCase()))
    if (same >= 0) return wrong.refuse(form, same, t('newPoll.errorSame'))
    wrong.clear()
    create.mutate([team.id, { question: question.trim(), options: filled, closesInDays: closesIn }], {
      onSuccess: (id) => void navigate({ to: '/sondagem/$pollId', params: { pollId: id }, state: { from }, replace: true }),
    })
  }

  return (
    <UnlessPaused teamId={team.id} title={t('newPoll.title')} back={<PollsBackLink />}>
      <DetailScreen header={header}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label={t('newPoll.question')} error={wrong.of('question')}>
            {(input) => <TextInput value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('newPoll.questionPlaceholder')} maxLength={120} autoFocus {...input} />}
          </Field>
          {options.map((o, i) => (
            <Field key={i} label={t('newPoll.option', { n: i + 1 })} error={wrong.of(i)}>
              {(input) => (
                <TextInput
                  value={o}
                  onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={i === 0 ? t('newPoll.yes') : i === 1 ? t('newPoll.no') : ''}
                  maxLength={60}
                  {...input}
                />
              )}
            </Field>
          ))}
          {options.length < MAX_OPTIONS && (
            <button type="button" onClick={() => setOptions((all) => [...all, ''])} className={`${textLinkClass} -my-2 self-start`}>
              <IconPlus size={16} />
              {t('newPoll.addOption')}
            </button>
          )}
          <Choice label={t('newPoll.closes')} value={closesIn} onChange={setClosesIn} options={CLOSES.map((d) => ({ value: d, label: t('newPoll.days', { count: d }) }))} />
          <ErrorNotice error={create.error} />
          <PrimaryButton type="submit" disabled={!online || create.isPending}>
            {t('newPoll.publish')}
          </PrimaryButton>
          {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
          {(IS_DEMO || atNight()) && <p className="m-0 text-sm text-muted">{t(IS_DEMO ? 'newPoll.demoNote' : 'newPoll.note')}</p>}
        </form>
      </DetailScreen>
    </UnlessPaused>
  )
}
