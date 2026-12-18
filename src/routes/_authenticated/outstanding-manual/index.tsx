import { createFileRoute } from '@tanstack/react-router'
import { OutstandingManualPage } from '@/features/cashback/components/outstanding-manual-page'

export const Route = createFileRoute('/_authenticated/outstanding-manual/')({
  component: OutstandingManualPage,
})
