import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorText, Logo, PrimaryButton, TextInput } from '@/components/ui'
import { useOnline } from '@/lib/useOnline'
import { isValidDisplayName } from '@/lib/validation'
import { POSITIONS, useSaveProfile, type Position } from './useProfile'

export function ProfileSetupPage({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const save = useSaveProfile(userId)
  const [name, setName] = useState('')
  const [position, setPosition] = useState<Position | null>(null)
  const [nameError, setNameError] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isValidDisplayName(name)) {
      setNameError(true)
      return
    }
    setNameError(false)
    save.mutate({ displayName: name, position })
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-5 py-10">
      <Logo />
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-4xl font-bold leading-none">{t('profile.title')}</h1>
        <p className="text-muted">{t('profile.subtitle')}</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
          {t('profile.nameLabel')}
          <TextInput
            autoComplete="nickname"
            placeholder={t('profile.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            aria-invalid={nameError}
            required
          />
          {nameError && <ErrorText>{t('profile.nameError')}</ErrorText>}
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold text-soft">{t('profile.positionLabel')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {POSITIONS.map((p) => (
              <label key={p} className="relative">
                <input
                  type="radio"
                  name="position"
                  value={p}
                  checked={position === p}
                  onChange={() => setPosition(p)}
                  aria-label={t(`profile.positions.${p}`)}
                  className="peer sr-only"
                />
                <span className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink peer-checked:border-accent peer-checked:bg-accent peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                  {t(`profile.positions.${p}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {save.isError && <ErrorText>{t('login.genericError')}</ErrorText>}
        {!online && <p className="text-sm text-warn-ink">{t('offline.needed')}</p>}
        <PrimaryButton type="submit" disabled={save.isPending || !online}>
          {save.isPending ? t('profile.saving') : t('profile.save')}
        </PrimaryButton>
      </form>
    </main>
  )
}
