import { Building2, HandCoins, LayoutDashboard, ScrollText } from 'lucide-react'
import { type SidebarData } from '../types'

export const sidebarData: SidebarData = {
  user: {
    name: 'Admin Cashback',
    email: 'admin@mflash.local',
    avatar: '/avatars/shadcn.jpg',
  },
  navGroups: [
    {
      title: 'Cashback Supplier',
      items: [
        {
          title: 'Dashboard',
          url: '/',
          icon: LayoutDashboard,
        },
        {
          title: 'Aturan Cashback',
          url: '/aturan-cashback',
          icon: ScrollText,
        },
        {
          title: 'Data Supplier',
          url: '/data-supplier',
          icon: Building2,
        },
        {
          title: 'Outstanding Manual',
          url: '/outstanding-manual',
          icon: HandCoins,
        },
      ],
    },
  ],
}
