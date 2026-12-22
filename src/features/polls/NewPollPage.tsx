import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { useAction, useHome } from '@/data/queries'

const CLOSES = [1, 2, 3, 7] as const

/** Captain and admin: a single-choice poll for the team. */
export function NewPollPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const home = useHome()
  const create = useAction((api, input: { question: string; options: string[]; closesInDays: number }) => api.createPoll(input))
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [closesIn, setClosesIn] = useState<(typeof CLOSES)[number]>(2)
  const [error, setError] = useState<string | null>(null)

  const header = (
    <PageHeader
      title={t('newPoll.title')}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  if (!home.data) return <LoadingScreen />
  if (!home.data.team || !home.data.role.isStaff) {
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
    setError(null)
    create.mutate([{ question, options: filled, closesInDays: closesIn }], {
      onSuccess: (id) => void navigate({ to: '/sondagem/$pollId', params: { pollId: id }, replace: true }),
    })
  }

  return (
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
        {options.length < 5 && (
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
        <PrimaryButton type="submit" disabled={create.isPending}>
          {t('newPoll.publish')}
        </PrimaryButton>
        <p className="m-0 text-xs text-muted">{t('newPoll.demoNote')}</p>
      </form>
    </DetailScreen>
  )
}
