import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Panel } from '@/components/bits'
import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui'
import { getPushKey, turnOffPush, turnOnPush, usePushState } from '@/lib/push'

/**
 * The button that asks for permission. The key is fetched before the tap, because an iPhone only
 * shows its question if nothing is waited for in between. Never from the saved copy: a device that signs
 * up with an old key would say it's on and get nothing.
 */
function useTurnOn() {
  const key = useQuery({ queryKey: ['push-key'], queryFn: getPushKey, staleTime: 0, meta: { saved: false } })
  return useMutation({ mutationFn: () => turnOnPush(key.data), networkMode: 'always' })
}

function TurnOnButton({ turnOn }: { turnOn: ReturnType<typeof useTurnOn> }) {
  const { t } = useTranslation()
  return (
    <>
      <PrimaryButton type="button" disabled={turnOn.isPending} onClick={() => turnOn.mutate()}>
        {t(turnOn.isPending ? 'push.turningOn' : 'push.turnOn')}
      </PrimaryButton>
      {turnOn.isError && <ErrorText>{t(turnOn.error.message === 'push_not_supported' ? 'push.notSupported' : 'push.error')}</ErrorText>}
    </>
  )
}

const note = 'm-0 text-[13px] leading-snug text-muted'

/** Notifications on this device: on, off, or what's in the way. For Perfil and the bell. */
export function PushSettings({ hideWhenOn = false }: { hideWhenOn?: boolean }) {
  const state = usePushState()
  if (state === 'checking' || (hideWhenOn && state === 'on')) return null
  return state === 'on' ? <On /> : state === 'off' ? <Off /> : <Blocked state={state} />
}

function Off() {
  const { t } = useTranslation()
  const turnOn = useTurnOn()
  return (
    <Panel as="div">
      <div>
        <div className="text-[15px] font-bold">{t('push.offTitle')}</div>
        <p className={`${note} mt-1`}>{t('push.why')}</p>
      </div>
      <TurnOnButton turnOn={turnOn} />
    </Panel>
  )
}

function On() {
  const { t } = useTranslation()
  const turnOff = useMutation({ mutationFn: turnOffPush, networkMode: 'always' })
  return (
    <Panel as="div" className="!flex-row items-center">
      <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
      <span className="min-w-0 flex-1 text-sm">{t('push.on')}</span>
      <button type="button" disabled={turnOff.isPending} onClick={() => turnOff.mutate()} className="-my-2 h-11 text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50">
        {t('push.turnOff')}
      </button>
    </Panel>
  )
}

function Blocked({ state }: { state: 'install-first' | 'unsupported' | 'blocked' }) {
  const { t } = useTranslation()
  return (
    <Panel as="div">
      <div>
        <div className="text-[15px] font-bold">{t(`push.${state}.title`)}</div>
        <p className={`${note} mt-1`}>{t(`push.${state}.text`)}</p>
      </div>
    </Panel>
  )
}

const LATER = '5aside-push-later'
const A_MONTH = 30 * 24 * 60 * 60 * 1000

/** On Início, for who hasn't decided yet. "Agora não" puts it away for a month. */
export function PushPrompt() {
  const { t } = useTranslation()
  const state = usePushState()
  const [putAway, setPutAway] = useState(() => Date.now() - Number(localStorage.getItem(LATER) ?? 0) < A_MONTH)
  const turnOn = useTurnOn()
  if (state !== 'off' || putAway) return null

  function later() {
    localStorage.setItem(LATER, String(Date.now()))
    setPutAway(true)
  }

  return (
    <Panel aria-labelledby="push-prompt">
      <div>
        <h2 id="push-prompt" className="m-0 text-[15px] font-bold">
          {t('push.offTitle')}
        </h2>
        <p className={`${note} mt-1`}>{t('push.why')}</p>
      </div>
      <TurnOnButton turnOn={turnOn} />
      <SecondaryButton type="button" onClick={later} className="!h-10 border-0 !bg-transparent text-[13px] text-muted hover:text-ink">
        {t('push.later')}
      </SecondaryButton>
    </Panel>
  )
}
