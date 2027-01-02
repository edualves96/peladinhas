import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Panel, SectionTitle, TabScreen, titleClass } from '@/components/bits'
import { secondaryClass } from '@/components/ui'
import { useMyTeams, useNewTeamPlan } from '@/data/queries'
import { WHATSAPP } from '@/lib/contact'
import { whatsappUrl } from '@/lib/phone'
import { BASE_PLACES, euros, MAX_PACKS, MAX_TEAMS, MIN_PLACES, MONTH_CENTS, PACK_CENTS, PLACES_PER_PACK, TEAM_SIZES, TOURNAMENT_SIZES, tournamentCents, TRIAL_DAYS } from '@/lib/prices'

/** A link inside a sentence. */
const textLink = 'font-semibold text-accent underline-offset-4 hover:underline'

/**
 * Preços: what 5aside costs. Every amount comes from where the app works out what to charge, so this can't say another one.
 * It says what's true today: while teams pay nothing, that comes first.
 */
export function PricesPage() {
  const { t } = useTranslation()
  const query = useNewTeamPlan()
  if (!query.data) return <LoadingScreen query={query} tab />
  return (
    <TabScreen
      header={
        <header className="px-4 pb-2 pt-4">
          <h1 className={titleClass}>{t('nav.prices')}</h1>
          <p className="m-0 mt-1 text-base text-muted">{t('prices.intro')}</p>
        </header>
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <TeamPrices start={query.data} />
        <TournamentPrices />
      </div>
      <Panel aria-labelledby="precos-pagar" className="text-sm text-soft">
        <SectionTitle id="precos-pagar" className="text-ink">
          {t('prices.howToPay')}
        </SectionTitle>
        <p className="m-0">{t(WHATSAPP ? 'prices.byWhatsapp' : 'prices.byEmail')}</p>
        <p className="m-0">{t('prices.noRenewal')}</p>
        <p className="m-0">{t('prices.noVat')}</p>
        <p className="m-0">
          {t('prices.refunds')}{' '}
          <a href="/contacto" className={textLink}>
            {t('prices.contact')}
          </a>
          {WHATSAPP && (
            <>
              {' · '}
              <a href={whatsappUrl(WHATSAPP)} target="_blank" rel="noopener" className={textLink}>
                WhatsApp
              </a>
            </>
          )}
        </p>
      </Panel>
    </TabScreen>
  )
}

/** start: what a new team would begin with. "off" is for everyone: teams don't pay yet. */
function TeamPrices({ start }: { start: 'off' | 'trial' | 'no_trial' }) {
  const { t } = useTranslation()
  const mine = useMyTeams().data?.filter((team) => team.role.isAdmin) ?? []
  const off = start === 'off'
  const month = euros(MONTH_CENTS)
  return (
    <Panel aria-labelledby="precos-equipa" className="gap-4!">
      <SectionTitle id="precos-equipa">{t('prices.team')}</SectionTitle>
      <Price title={t('prices.manage')} amount={off ? t('prices.free') : month} unit={t(off ? 'prices.forNow' : 'prices.aMonth')}>
        {t(`prices.start.${start}`, { amount: month, days: TRIAL_DAYS })} {t('prices.manageText', { count: BASE_PLACES })}
      </Price>
      <Price title={t('prices.morePeople')} amount={`+${euros(PACK_CENTS)}`} unit={t('prices.aMonth')}>
        {t('prices.morePeopleText', { count: PLACES_PER_PACK, max: BASE_PLACES + MAX_PACKS * PLACES_PER_PACK })}{' '}
        {off && (
          <>
            {t('prices.askPlaces')}{' '}
            <a href="/contacto" className={textLink}>
              {t('prices.contact')}
            </a>
          </>
        )}
      </Price>
      <Table caption={t(off ? 'prices.tableLater' : 'prices.tableMonth')} rows={TEAM_SIZES.map(({ people, cents }) => [t('prices.people', { count: people }), euros(cents)])} />
      <p className="m-0 text-sm text-muted">{t('plan.adminPays')}</p>
      {!off &&
        mine.map((team) => (
          <Link key={team.id} to="/plano/$teamId" params={{ teamId: team.id }} className={secondaryClass}>
            <span className="truncate">{t('prices.seePlan', { team: team.name })}</span>
          </Link>
        ))}
      <Link to="/equipa/nova" className={secondaryClass}>
        {t('prices.newTeam')}
      </Link>
    </Panel>
  )
}

function TournamentPrices() {
  const { t } = useTranslation()
  return (
    <Panel aria-labelledby="precos-torneio" className="gap-4!">
      <SectionTitle id="precos-torneio">{t('prices.tournament')}</SectionTitle>
      <Price title={t('prices.prepare')} amount={t('prices.free')}>
        {t('prices.prepareText')}
      </Price>
      <Price title={t('prices.publish')} amount={euros(tournamentCents(MIN_PLACES))} unit={t('prices.once')}>
        {t('prices.publishText', { count: MIN_PLACES })}
      </Price>
      <Price title={t('prices.moreTeams')} amount={`+${euros(tournamentCents(MIN_PLACES + 2) - tournamentCents(MIN_PLACES))}`} unit={t('prices.everyTwo')}>
        {t('prices.moreTeamsText', { count: MIN_PLACES, max: MAX_TEAMS })}
      </Price>
      <Table caption={t('prices.tableTournament')} rows={TOURNAMENT_SIZES.map(({ teams, cents }) => [t('tournament.upTo', { count: teams }), euros(cents)])} />
      <p className="m-0 text-sm text-muted">{t('prices.entering')}</p>
      <Link to="/torneios/novo" className={secondaryClass}>
        {t('prices.newTournament')}
      </Link>
    </Panel>
  )
}

function Price({ title, amount, unit, children }: { title: string; amount: string; unit?: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="m-0 min-w-0 text-base font-semibold leading-tight">{title}</h3>
        <p className="m-0 shrink-0 text-right">
          <span className="font-display text-xl font-bold leading-none">{amount}</span>
          {unit && <span className="text-sm text-muted"> {unit}</span>}
        </p>
      </div>
      <p className="m-0 mt-1 text-sm text-muted">{children}</p>
    </div>
  )
}

function Table({ caption, rows }: { caption: string; rows: [string, string][] }) {
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="pb-2 text-left text-sm font-semibold text-soft">{caption}</caption>
      <tbody>
        {rows.map(([what, amount]) => (
          <tr key={what} className="border-t border-line">
            <th scope="row" className="py-2 text-left font-normal text-soft">
              {what}
            </th>
            <td className="py-2 text-right font-semibold">{amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
