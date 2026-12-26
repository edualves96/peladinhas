import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { IconPin, IconSearch } from '@/components/icons'
import { ErrorText, TextInput } from '@/components/ui'
import type { Point } from '@/data/players'
import { useOnline } from '@/lib/useOnline'
import { searchPlace, type Place } from './searchPlace'

/** Finds a place by name or address. Only when the button is pressed. */
export function PlaceSearch({ label, placeholder, initial = '', near, onChoose }: { label: string; placeholder: string; initial?: string; near: Point; onChoose: (place: Place) => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [text, setText] = useState(initial)
  const search = useMutation({ mutationFn: (query: string) => searchPlace(query, near) })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (text.trim().length > 1) search.mutate(text)
  }

  function choose(place: Place) {
    onChoose(place)
    search.reset()
  }

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={submit} className="flex items-end gap-2" noValidate>
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold text-soft">
          {label}
          <TextInput type="search" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={120} autoComplete="off" />
        </label>
        <button type="submit" disabled={!online || search.isPending} aria-label={t('map.search')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-surface hover:border-muted disabled:opacity-50">
          <IconSearch />
        </button>
      </form>
      <div role="status" className="contents">
        {search.isPending && <p className="m-0 text-[13px] text-muted">{t('map.searching')}</p>}
        {search.data?.length === 0 && <p className="m-0 text-[13px] text-warn-ink">{t('map.nothing')}</p>}
      </div>
      {search.isError && <ErrorText>{t(online ? 'map.searchFailed' : 'offline.needed')}</ErrorText>}
      {!!search.data?.length && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {search.data.map((place, i) => (
            <li key={i}>
              <button type="button" onClick={() => choose(place)} className="flex w-full items-start gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-left hover:border-muted">
                <IconPin className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold">{place.name}</span>
                  {place.detail && <span className="block break-words text-xs text-muted">{place.detail}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
