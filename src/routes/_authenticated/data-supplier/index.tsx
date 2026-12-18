import { createFileRoute } from '@tanstack/react-router'
import { SupplierPage } from '@/features/cashback/components/supplier-page'

export const Route = createFileRoute('/_authenticated/data-supplier/')({
  component: SupplierPage,
})
