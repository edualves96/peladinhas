import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconSend } from '@/components/icons'
import { SiteLinks } from '@/components/SiteLinks'
import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui'
import type { CoachStatus } from '@/data/coachStatus'
import { useCurrentTeamId } from '@/data/currentTeam'
import { acceptCoach } from '@/data/liveCoach'
import { useCoachStatus, useUserKey } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { useOnline } from '@/lib/useOnline'
import { MAX_MESSAGE } from '../../../supabase/functions/coach/cards'
import { forget, useChat } from './chat'
import { CoachCardView } from './CoachCards'
import { send } from './send'

const IDEAS = ['tournament', 'game', 'poll', 'cost', 'invite'] as const
/** How few messages have to be left for it to say so. */
const FEW = 5

/** What's inside The Coach's window: once, what it is, and then the conversation. */
export default function CoachPanel({ userId }: { userId: string }) {
  const status = useCoachStatus().data
  const client = useQueryClient()
  const key = [...useUserKey(), 'coach']
  const change = (more: Partial<CoachStatus>) => client.setQueryData<CoachStatus | null>(key, (old) => old && { ...old, ...more })
  if (!status) return null
  return status.accepted ? <Talk userId={userId} left={status.left} onLeft={(left) => change({ left })} /> : <Welcome onAccept={() => change({ accepted: true })} />
}

/** Before the first message: that it's an AI, where the words go, and that it's only for adults. */
function Welcome({ onAccept }: { onAccept: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [adult, setAdult] = useState(false)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!adult) return setMissing(true)
    setBusy(true)
    setError(null)
    try {
      await acceptCoach()
      onAccept()
    } catch (problem) {
      setError(problem)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-6 *:shrink-0">
      <p className="m-0 font-display text-[30px] font-bold leading-[1.05]">{t('coach.hello')}</p>
      <p className="m-0 text-[15px] leading-relaxed text-soft">{t('coach.what')}</p>
      <ul className="m-0 flex list-disc flex-col gap-2.5 pl-5 text-sm leading-relaxed text-soft marker:text-accent">
        <li>{t('coach.youDecide')}</li>
        <li>{t('coach.canBeWrong')}</li>
        <li>{t('coach.whereItGoes')}</li>
      </ul>
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-3.5 text-[15px] font-semibold">
        <input
          type="checkbox"
          checked={adult}
          onChange={(e) => {
            setAdult(e.target.checked)
            setMissing(false)
          }}
          className="h-5 w-5 shrink-0 accent-[#C8F03C]"
        />
        {t('coach.adult')}
      </label>
      {missing ? <ErrorText>{t('coach.adultMissing')}</ErrorText> : <ErrorNotice error={error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={busy || !online}>
        {t('coach.start')}
      </PrimaryButton>
      <SiteLinks pages={['/privacidade']} className="text-[13px] text-muted" />
    </form>
  )
}

function Talk({ userId, left, onLeft }: { userId: string; left: number; onLeft: (left: number) => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const key = [...useUserKey(), 'coach']
  const online = useOnline()
  const teamId = useCurrentTeamId(userId)
  const { items, waiting, error } = useChat(userId)
  const [draft, setDraft] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const last = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const canSend = online && !waiting && left > 0
  // Trying again at once is no use when the day or the month is over. Writing is still possible, because this may have been left open since.
  const over = error instanceof RefusedError && (error.code === 'coach_day_over' || error.code === 'coach_month_over' || error.code === 'coach_off')

  // Shows the newest: all of it, or from its start when it's taller than the window.
  const count = items.length
  useEffect(() => {
    const window = list.current
    if (!window) return
    let put = -1
    const show = () => {
      // They've scrolled since, to read something else.
      if (put >= 0 && Math.abs(window.scrollTop - put) > 2) return
      const end = window.scrollHeight - window.clientHeight
      window.scrollTop = last.current && !waiting && !error ? Math.min(end, last.current.offsetTop - 16) : end
      put = window.scrollTop
    }
    show()
    // A card that first has to get the game grows after it's shown.
    const grows = new ResizeObserver(show)
    if (last.current) grows.observe(last.current)
    return () => grows.disconnect()
  }, [count, waiting, error])

  // It grows with what's written, up to a few lines.
  useEffect(() => {
    const field = box.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${Math.min(field.scrollHeight + 2, 132)}px`
  }, [draft])

  const ask = (text?: string) => {
    void send({ userId, teamId, text, refused: t('coach.refused'), onLeft }).then(() => client.invalidateQueries({ queryKey: key }))
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || !canSend) return
    setDraft('')
    ask(text)
  }

  function onKeyDown(event: KeyboardEvent) {
    // Not while choosing a letter on keyboards that need it.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit()
  }

  return (
    <>
      <div ref={list} className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 *:shrink-0">
        <Bubble>{t('coach.first')}</Bubble>
        {count === 0 && (
          <div className="flex flex-wrap gap-2">
            {IDEAS.map((idea) => (
              <button key={idea} type="button" disabled={!canSend} onClick={() => ask(t(`coach.ideas.${idea}`))} className="min-h-11 rounded-full border border-line bg-surface px-4 text-left text-sm font-semibold text-ink hover:border-accent disabled:opacity-50">
                {t(`coach.ideas.${idea}`)}
              </button>
            ))}
          </div>
        )}
        <div role="log" aria-label={t('coach.conversation')} className="flex flex-col gap-3">
          {items.map((item, i) => (
            <div key={item.id} ref={i === count - 1 ? last : undefined} className="flex flex-col gap-2">
              {item.from === 'me' ? (
                <div className="max-w-[85%] self-end whitespace-pre-line break-words rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-[15px] leading-snug text-bg">{item.text}</div>
              ) : (
                <>
                  <Bubble>{item.text || t('coach.hereItIs')}</Bubble>
                  {item.card && <CoachCardView item={item} card={item.card} onChange={() => box.current?.focus()} />}
                </>
              )}
            </div>
          ))}
        </div>
        {waiting && (
          <div role="status" className="flex w-fit gap-1.5 rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3.5">
            <span className="sr-only">{t('coach.thinking')}</span>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${i * 200}ms` }} />
            ))}
          </div>
        )}
        {!!error && (
          <div className="flex flex-col gap-2">
            <ErrorNotice error={error} />
            {!over && (
              <SecondaryButton type="button" disabled={!canSend} onClick={() => ask()}>
                {t('profile.retry')}
              </SecondaryButton>
            )}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line bg-[#10141a] px-3 pb-3 pt-2.5">
        {!online ? <Note>{t('offline.needed')}</Note> : left === 0 && !error ? <Note>{t('errors.coach_day_over')}</Note> : left <= FEW && left > 0 && <Note>{t('coach.left', { count: left })}</Note>}
        <div className="flex items-end gap-2">
          <textarea
            ref={box}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={MAX_MESSAGE}
            placeholder={t('coach.write')}
            aria-label={t('coach.write')}
            enterKeyHint="send"
            className="min-h-12 flex-1 resize-none rounded-2xl border border-line bg-bg px-4 py-3 text-base leading-snug text-ink outline-none placeholder:text-muted focus:border-accent"
          />
          <button type="submit" disabled={!canSend || !draft.trim()} aria-label={t('coach.send')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-bg hover:bg-accent-hover disabled:opacity-40">
            <IconSend />
          </button>
        </div>
        {count > 0 && !waiting && (
          <button type="button" onClick={forget} className="mt-1 h-9 px-1 text-[13px] font-semibold text-muted hover:text-ink">
            {t('coach.startOver')}
          </button>
        )}
      </form>
    </>
  )
}

const Bubble = ({ children }: { children: ReactNode }) => <div className="w-fit max-w-[92%] whitespace-pre-line break-words rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5 text-[15px] leading-snug">{children}</div>

const Note = ({ children }: { children: ReactNode }) => <p className="m-0 px-1 pb-2 text-[13px] text-warn-ink">{children}</p>
