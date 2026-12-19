import { createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { RootLayout } from '@/app/RootLayout'
import { HomePage } from '@/features/home/HomePage'

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: function Home() {
    return <HomePage profile={useCurrentProfile()} />
  },
})

const routeTree = rootRoute.addChildren([homeRoute])

// BASE_URL is '/' normally, '/peladinhas/' in the demo build on GitHub Pages.
export const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL.replace(/\/+$/, '') || '/',
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function NotFound() {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="font-display text-3xl font-bold">{t('notFound.title')}</h1>
      <Link to="/" className="font-semibold text-accent hover:text-accent-hover">
        {t('notFound.back')}
      </Link>
    </main>
  )
}
