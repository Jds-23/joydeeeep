import { createRootRoute, Link, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { formatForDisplay } from '@tanstack/react-hotkeys'
import { Search } from 'lucide-react'
import { ZeroDevProvider } from '../lib/zerodev/provider'
import { PaletteProvider } from '../components/command/PaletteProvider'
import { CommandPalette } from '../components/command/CommandPalette'
import { KeyHint } from '../components/command/KeyHint'
import { useGlobalHotkeys } from '../lib/hooks/useGlobalHotkeys'
import { usePalette } from '../lib/hooks/usePalette'
import { RemixSlot } from '../components/remix/RemixSlot'
import { RemixLauncher } from '../components/remix/RemixLauncher'
import { AccountButton } from '../components/auth/AccountButton'
import { SharedBanner } from '../components/remix/SharedBanner'
import { shotMode } from '../lib/remix/shot'

const queryClient = new QueryClient()

function CommandCenter() {
  useGlobalHotkeys()
  return <CommandPalette />
}

function CommandCenterButton() {
  const { open } = usePalette()
  return (
    <button
      type="button"
      onClick={() => open()}
      className="ml-auto shrink-0 inline-flex items-center gap-2 px-2 py-0.5 text-sm border-2 border-neutral-900 rounded-md hover:bg-neutral-100"
      aria-label="Open command center"
    >
      <Search className="size-4" aria-hidden />
      <span className="hidden sm:inline">Command</span>
      <KeyHint keys={[formatForDisplay('Mod+K')]} />
    </button>
  )
}

export const Route = createRootRoute({
  component: () => (
    <QueryClientProvider client={queryClient}>
      <ZeroDevProvider>
        <PaletteProvider>
          <nav id="site-nav" data-section="nav" className="p-2 flex items-center gap-2">
            <Link to="/" className="[&.active]:font-bold">
              Home
            </Link>{' '}
            <Link to="/experiments" className="[&.active]:font-bold">
              Experiments
            </Link>{' '}
            <Link to="/bookshelf" className="[&.active]:font-bold">
              Bookshelf
            </Link>
            <CommandCenterButton />
            {!shotMode && <AccountButton />}
          </nav>
          <hr />
          <SharedBanner />
          <RemixSlot name="header" />
          <main id="site-main" data-section="main">
            <Outlet />
          </main>
          <footer id="site-footer" data-section="footer">
            <RemixSlot name="footer" />
          </footer>
          {!shotMode && <RemixLauncher />}
          <CommandCenter />
          {!shotMode && <ReactQueryDevtools initialIsOpen={false} />}
          {!shotMode && <TanStackRouterDevtools />}
        </PaletteProvider>
      </ZeroDevProvider>
    </QueryClientProvider>
  ),
})
