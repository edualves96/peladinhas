import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { titleClass } from '@/components/bits'
import { Field, focusWrong } from '@/components/fields'
import { ErrorText, Logo, PrimaryButton, TextInput } from '@/components/ui'
import { useOnline } from '@/lib/useOnline'
import { isValidDisplayName } from '@/lib/validation'
import type { Position } from '@/lib/positions'
import { PositionPicker } from './PositionPicker'
import { useSaveProfile } from './useProfile'

export function ProfileSetupPage({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const save = useSaveProfile(userId)
  const [name, setName] = useState('')
  const [position, setPosition] = useState<Position | null>(null)
  const [nameError, setNameError] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isValidDisplayName(name)) {
      setNameError(true)
      focusWrong(event.currentTarget)
      return
    }
    setNameError(false)
    save.mutate({ displayName: name, position })
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-5 py-10">
      <Logo />
      <div className="flex flex-col gap-1">
        <h1 className={titleClass}>{t('profile.title')}</h1>
        <p className="m-0 text-base text-muted">{t('profile.subtitle')}</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <Field label={t('profile.nameLabel')} error={nameError && t('profile.nameError')}>
          {(input) => <TextInput autoComplete="nickname" placeholder={t('profile.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required {...input} />}
        </Field>

        <PositionPicker value={position} onChange={setPosition} />

        {save.isError && <ErrorText>{t('login.genericError')}</ErrorText>}
        {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
        <PrimaryButton type="submit" disabled={save.isPending || !online}>
          {save.isPending ? t('profile.saving') : t('profile.save')}
        </PrimaryButton>
      </form>
    </main>
  )
}
