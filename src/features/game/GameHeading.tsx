import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { titleClass } from '@/components/bits'
import { textLinkClass } from '@/components/ui'
import { mapUrl, type GameVM } from '@/data/games'
import { everyWeekday, longDate, time } from '@/lib/format'

/** The top of a game's page: the day as its title, what it is, until when, where and how much. Without a place, only the day. */
export function GameHeading({ startsAt, endsAt, venue, about, repeats = false, cancelled, cost }: { startsAt: string; endsAt: string; venue?: GameVM['venue']; about?: ReactNode; repeats?: boolean; cancelled: boolean; cost?: string | false | null }) {
  const { t } = useTranslation()
  return (
    <div className="text-base text-muted">
      <h1 className={`${titleClass} ${cancelled ? 'text-muted line-through' : 'text-ink'}`}>
        {longDate(startsAt)} · {time(startsAt)}
      </h1>
      {about && <p className="m-0 mt-1 break-words font-semibold text-ink">{about}</p>}
      {venue && (
        <>
          <p className="m-0 mt-1">{[t('game.until', { time: time(endsAt) }), repeats && everyWeekday(startsAt)].filter(Boolean).join(' · ')}</p>
          <div className="flex items-center gap-3">
            <p className="m-0 min-w-0 flex-1 break-words">{[venue.name, venue.address].filter(Boolean).join(', ')}</p>
            <a href={mapUrl(venue)} target="_blank" rel="noreferrer" className={`${textLinkClass} -my-2.5 shrink-0`}>
              {t('game.map')}
            </a>
          </div>
          {cost && <p className="m-0">{cost}</p>}
        </>
      )}
    </div>
  )
}
