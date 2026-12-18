import { useNavigate } from '@tanstack/react-router'
import { LogOut } from 'lucide-react'
import { logout } from '@/lib/auth'
import { useLayout } from '@/context/layout-provider'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'
import { AppTitle } from './app-title'
import { sidebarData } from './data/sidebar-data'
import { NavGroup } from './nav-group'

export function AppSidebar() {
  const { collapsible, variant } = useLayout()
  const router = useNavigate()

  function handleLogout() {
    logout()
    router({ to: '/login', replace: true })
  }

  return (
    <Sidebar collapsible={collapsible} variant={variant}>
      <SidebarHeader>
        <AppTitle />
      </SidebarHeader>
      <SidebarContent>
        {sidebarData.navGroups.map((props) => (
          <NavGroup key={props.title} {...props} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <Button variant='outline' className='w-full' onClick={handleLogout}>
          <LogOut />
          Keluar
        </Button>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
