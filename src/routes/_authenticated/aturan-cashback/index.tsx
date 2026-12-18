import { createFileRoute } from '@tanstack/react-router'
import { CashbackRulesPage } from '@/features/cashback/components/cashback-rules-page'

export const Route = createFileRoute('/_authenticated/aturan-cashback/')({
  component: CashbackRulesPage,
})
