import type { ReactNode } from 'react'
import { Cloud, CloudOff, Loader2, RefreshCw } from 'lucide-react'
import { ConfigDrawer } from '@/components/config-drawer'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { useCashbackStore } from '../data/store'

export function CashbackPageShell({ children }: { children: ReactNode }) {
  const syncStatus = useCashbackStore((s) => s.syncStatus)
  const syncError = useCashbackStore((s) => s.syncError)
  const pullFromCloud = useCashbackStore((s) => s.pullFromCloud)

  return (
    <>
      <Header className='border-b border-border bg-background'>
        <div className='ms-auto flex items-center gap-2'>
          {syncStatus === 'local' ? (
            <span
              title='Data tersimpan lokal di browser. Isi VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY di .env untuk sinkron antar device.'
              className='hidden items-center gap-1.5 rounded-[18px] border border-border px-2.5 py-1 text-xs text-muted-foreground sm:inline-flex'
            >
              <CloudOff className='size-3.5' />
              Lokal
            </span>
          ) : (
            <button
              type='button'
              onClick={() => void pullFromCloud()}
              title={
                syncStatus === 'error'
                  ? syncError ?? 'Gagal sinkron — klik untuk coba lagi'
                  : 'Sinkron Supabase aktif — klik untuk muat ulang data terbaru'
              }
              className='inline-flex items-center gap-1.5 rounded-[18px] border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground'
            >
              {syncStatus === 'syncing' ? (
                <Loader2 className='size-3.5 animate-spin' />
              ) : syncStatus === 'error' ? (
                <RefreshCw className='size-3.5 text-live-red' />
              ) : (
                <Cloud className='size-3.5' />
              )}
              <span className='hidden sm:inline'>
                {syncStatus === 'syncing'
                  ? 'Sinkron…'
                  : syncStatus === 'error'
                    ? 'Gagal Sinkron'
                    : 'Cloud Sync'}
              </span>
            </button>
          )}
          <Search />
          <ThemeSwitch />
          <ConfigDrawer />
          <ProfileDropdown />
        </div>
      </Header>
      <Main>{children}</Main>
    </>
  )
}
