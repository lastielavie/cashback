import type {
  AccurateSyncMeta,
  ManualEntry,
  PayoutRecord,
  PurchaseRow,
  SupplierRule,
} from './schema'
import type { SupplierContact } from './store'

export type CloudCashbackPayload = {
  transactions: PurchaseRow[]
  rules: SupplierRule[]
  payouts: PayoutRecord[]
  suppliers: string[]
  manualEntries: ManualEntry[]
  supplierContacts: Record<string, SupplierContact>
  accurateSync?: Record<string, AccurateSyncMeta>
}

const ROW_ID = 'default'

function getConfig() {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '')
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
  if (!url || !key) return null
  return { url, key }
}

export function isSupabaseConfigured(): boolean {
  return getConfig() !== null
}

function authHeaders(key: string): Record<string, string> {
  // Legacy anon key berbentuk JWT (eyJ...) butuh header Authorization;
  // Publishable key baru (sb_publishable_...) cukup memakai header apikey.
  return key.startsWith('eyJ')
    ? { apikey: key, Authorization: `Bearer ${key}` }
    : { apikey: key }
}

export async function fetchCloudState(): Promise<CloudCashbackPayload | null> {
  const cfg = getConfig()
  if (!cfg) return null
  const res = await fetch(
    `${cfg.url}/rest/v1/cashback_state?id=eq.${ROW_ID}&select=payload`,
    {
      headers: {
        ...authHeaders(cfg.key),
        Accept: 'application/json',
      },
    }
  )
  if (!res.ok) {
    throw new Error(`Supabase load failed (${res.status})`)
  }
  const rows = (await res.json()) as { payload?: Partial<CloudCashbackPayload> }[]
  if (!rows.length || !rows[0]?.payload) return null
  const p = rows[0].payload
  if (!Array.isArray(p.transactions) && !Array.isArray(p.rules)) return null
  return {
    transactions: Array.isArray(p.transactions) ? p.transactions : [],
    rules: Array.isArray(p.rules) ? p.rules : [],
    payouts: Array.isArray(p.payouts) ? p.payouts : [],
    suppliers: Array.isArray(p.suppliers) ? p.suppliers : [],
    manualEntries: Array.isArray(p.manualEntries) ? p.manualEntries : [],
    supplierContacts:
      p.supplierContacts && typeof p.supplierContacts === 'object' ? p.supplierContacts : {},
    accurateSync:
      p.accurateSync && typeof p.accurateSync === 'object' ? p.accurateSync : {},
  }
}

export async function pushCloudState(payload: CloudCashbackPayload): Promise<void> {
  const cfg = getConfig()
  if (!cfg) return
  const res = await fetch(`${cfg.url}/rest/v1/cashback_state?on_conflict=id`, {
    method: 'POST',
    headers: {
      ...authHeaders(cfg.key),
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      id: ROW_ID,
      payload,
      updated_at: new Date().toISOString(),
    }),
  })
  if (!res.ok) {
    throw new Error(`Supabase save failed (${res.status})`)
  }
}
