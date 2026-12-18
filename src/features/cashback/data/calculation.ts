import type {
  EnrichedRow,
  PayoutRecord,
  PurchaseRow,
  RuleTier,
  SupplierRule,
} from './schema'

const TIER_STANDAR: { minHarga: number; amount: number }[] = [
  { minHarga: 0, amount: 5000 },
  { minHarga: 100000, amount: 10000 },
  { minHarga: 200001, amount: 15000 },
]
const TIER_BESAR: { minHarga: number; amount: number }[] = [
  { minHarga: 0, amount: 150000 },
  { minHarga: 3000000, amount: 200000 },
  { minHarga: 6000001, amount: 250000 },
]

/** Ketentuan reward awal 16 pemasok (dari file Excel supplier). */
export const DEFAULT_RULES: SupplierRule[] = [
  {
    id: 'boss-tiering',
    pemasok: 'BOSS SPAREPART',
    type: 'tiered_per_item',
    amount: 0,
    tiers: TIER_STANDAR,
    requiresLunas: true,
  },
  {
    id: 'boss-persen',
    pemasok: 'BOSS SPAREPART',
    type: 'percent_invoice',
    amount: 1,
    trancheNominal: 100000000,
    catatan: 'Cashback 1% setiap pembelian 100jt',
    requiresLunas: true,
  },
  {
    id: 'component-shop-tiering',
    pemasok: 'COMPONENT SHOP',
    type: 'tiered_per_item',
    amount: 0,
    tiers: TIER_STANDAR,
    requiresLunas: true,
  },
  {
    id: 'dgip-persen',
    pemasok: 'DGIP (PT. DISTRIBUTOR GADGET INDONESIA)',
    type: 'percent_invoice',
    amount: 1,
    requiresLunas: true,
  },
  {
    id: 'dragon-tiering',
    pemasok: 'DRAGON ASIA SPAREPART',
    type: 'tiered_per_item',
    amount: 0,
    tiers: TIER_STANDAR,
    requiresLunas: true,
  },
  {
    id: 'juragan-persen',
    pemasok: 'JURAGAN HANDPHONE PGC',
    type: 'percent_invoice',
    amount: 5,
    requiresLunas: true,
  },
  {
    id: 'laptop-murah-tiering-besar',
    pemasok: 'LAPTOP MURAH JAKARTA',
    type: 'tiered_per_item',
    amount: 0,
    tiers: TIER_BESAR,
    requiresLunas: true,
  },
  {
    id: 'megatech-fixed',
    pemasok: 'MEGATECH',
    type: 'fixed_per_unit',
    amount: 10000,
    catatan: 'TBU karena pakai selisih harga',
    requiresLunas: true,
  },
  {
    id: 'mulia-persen',
    pemasok: 'MULIA PONSEL',
    type: 'percent_invoice',
    amount: 4,
    catatan: 'TBU karena pakai selisih harga',
    requiresLunas: true,
  },
  {
    id: 'nexlink-persen',
    pemasok: 'NEXLINK',
    type: 'percent_invoice',
    amount: 15,
    requiresLunas: true,
  },
  {
    id: 'indigital-persen',
    pemasok: 'PT INDIGITAL TRADING - MTECH, NYK',
    type: 'percent_invoice',
    amount: 19.25,
    catatan: 'Cashback 15% + 5%',
    requiresLunas: true,
  },
  {
    id: 'olike-persen',
    pemasok: 'PT OASE TEKNOLOGI ASIA BANDUNG (OLIKE)',
    type: 'percent_invoice',
    amount: 19.25,
    catatan: 'Cashback 15% + 5%',
    requiresLunas: true,
  },
  {
    id: 'wook-persen',
    pemasok: 'PT. WOOK GLOBAL TECHNOLOGY (ROBOT-VIVAN-GAMEN)',
    type: 'percent_invoice',
    amount: 2,
    catatan: 'TBU Pakai Poin Reward',
    requiresLunas: true,
  },
  {
    id: 'spotlite-fixed',
    pemasok: 'SPOTLITE',
    type: 'fixed_per_unit',
    amount: 10000,
    requiresLunas: true,
  },
  {
    id: 'technogrosir-fixed',
    pemasok: 'TECHNOGROSIR',
    type: 'fixed_per_unit',
    amount: 100000,
    minHarga: 1000000,
    catatan: 'Harga item minimal Rp1.000.000',
    requiresLunas: true,
  },
  {
    id: 'vgen-fixed',
    pemasok: 'VGEN INDONESIA',
    type: 'fixed_per_unit',
    amount: 10000,
    requiresLunas: true,
  },
  {
    id: 'wijaya-fixed-150k',
    pemasok: 'WIJAYA COMPUTER',
    type: 'fixed_per_unit',
    amount: 150000,
    requiresLunas: true,
  },
]

export function rowKey(row: PurchaseRow): string {
  return [
    row.faktur.trim(),
    row.kodeBarang.trim(),
    row.cabang.trim(),
    row.tanggal,
    row.qty,
    row.harga,
    row.pemasok.trim().toUpperCase(),
  ].join('|')
}

export function isLunas(row: PurchaseRow): boolean {
  return row.statusPembayaran.trim().toLowerCase() === 'lunas'
}

function ruleMatches(row: PurchaseRow, rule: SupplierRule): boolean {
  if (rule.pemasok.trim().toLowerCase() !== row.pemasok.trim().toLowerCase()) return false
  if (rule.minHarga !== undefined && row.harga < rule.minHarga) return false
  const catRule = (rule.kategori ?? '').trim().toUpperCase()
  if (catRule && catRule !== row.kategori.trim().toUpperCase()) return false
  if (rule.activeFrom && row.tanggal < rule.activeFrom) return false
  if (rule.activeTo && row.tanggal > rule.activeTo) return false
  return true
}

/** Semua aturan yang cocok untuk satu baris (supplier boleh punya banyak aturan). */
export function findRules(row: PurchaseRow, rules: SupplierRule[]): SupplierRule[] {
  return rules.filter((rule) => ruleMatches(row, rule))
}

/** Aturan pertama yang cocok (kompatibilitas lama). */
export function findRule(row: PurchaseRow, rules: SupplierRule[]): SupplierRule | undefined {
  return findRules(row, rules)[0]
}

/** Reward per item untuk aturan tiering berdasarkan harga item. */
export function tierAmountForPrice(price: number, tiers: RuleTier[] | undefined): number {
  if (!tiers?.length) return 0
  const sorted = [...tiers].sort((a, b) => a.minHarga - b.minHarga)
  let amount = sorted[0].amount
  for (const tier of sorted) {
    if (price >= tier.minHarga) amount = tier.amount
  }
  return amount
}

export function describeRule(rule: SupplierRule): string {
  const suffix = rule.kategori ? ` (${rule.kategori.trim().toUpperCase()})` : ''
  switch (rule.type) {
    case 'percent_invoice':
      return `Persentase · ${rule.amount}% dari total pembelian${suffix}`
    case 'tiered_per_item': {
      const tiers = [...(rule.tiers ?? [])].sort((a, b) => a.minHarga - b.minHarga)
      const amounts = tiers.map((t) => formatIDR(t.amount)).join(' / ')
      return `Tiering harga · ${amounts || 'Rp0'} per item${suffix}`
    }
    case 'percent':
      return `Persentase · ${rule.amount}% dari harga item${suffix}`
    case 'fixed_per_unit':
    default:
      return `Nominal per item · ${formatIDR(rule.amount)} per item${suffix}`
  }
}

/** Ringkasan aturan satu supplier: 1 aturan biasa, lebih dari itu "N ketentuan · A + B". */
export function describeRules(rules: SupplierRule[]): string {
  if (!rules.length) return 'Belum ada aturan'
  if (rules.length === 1) return describeRule(rules[0])
  return `${rules.length} ketentuan · ${rules.map(describeRule).join(' + ')}`
}

function invoiceKey(row: PurchaseRow): string {
  return `${row.pemasok.trim().toUpperCase()}|${row.faktur.trim().toUpperCase()}`
}

/**
 * Hitung reward per baris dengan stacking semua aturan yang cocok.
 * - fixed_per_unit / tiered_per_item / percent: per baris.
 * - percent_invoice: persen dari total faktur, dialokasikan ke baris sebanding
 *   nilai barisnya (pembulatan kumulatif agar jumlahnya pas dengan total faktur).
 * Bagian aturan yang mewajibkan lunas masuk amountPending sampai faktur lunas.
 */
export function enrichRows(
  rows: PurchaseRow[],
  rules: SupplierRule[],
  payouts: PayoutRecord[]
): EnrichedRow[] {
  const paidByKey = new Map<string, number>()
  const lastPayoutByKey = new Map<string, PayoutRecord>()
  for (const p of payouts) {
    paidByKey.set(p.rowKey, (paidByKey.get(p.rowKey) ?? 0) + p.amount)
    lastPayoutByKey.set(p.rowKey, p)
  }

  // Kontribusi per baris per aturan: key = `${rowIndex}|${ruleId}` -> nominal reward baris itu
  const contribution = new Map<string, number>()
  const add = (idx: number, ruleId: string, value: number) => {
    const k = `${idx}|${ruleId}`
    contribution.set(k, (contribution.get(k) ?? 0) + value)
  }

  rows.forEach((row, idx) => {
    for (const rule of findRules(row, rules)) {
      if (rule.type === 'fixed_per_unit') {
        add(idx, rule.id, row.qty * rule.amount)
      } else if (rule.type === 'tiered_per_item') {
        add(idx, rule.id, row.qty * tierAmountForPrice(row.harga, rule.tiers))
      } else if (rule.type === 'percent') {
        add(idx, rule.id, Math.round((row.qty * row.harga * rule.amount) / 100))
      }
      // percent_invoice dihitung per kelompok faktur di bawah
    }
  })

  // percent_invoice dengan trancheNominal (mis. Boss): reward persen hanya per tranche penuh
  // dari kumulatif nominal dalam satu bulan, dicatat di baris yang melewati ambangnya.
  // Baris yang belum lunas (bila aturan mewajibkan lunas) tidak ikut kumulatif.
  const trancheRules = rules.filter((r) => r.type === 'percent_invoice' && r.trancheNominal)
  for (const rule of trancheRules) {
    const tranche = rule.trancheNominal as number
    const perTrancheReward = Math.round((tranche * rule.amount) / 100)
    const byMonth = new Map<string, number[]>()
    rows.forEach((row, idx) => {
      if (!ruleMatches(row, rule)) return
      if (rule.requiresLunas && !isLunas(row)) return
      const ym = row.tanggal.slice(0, 7)
      const arr = byMonth.get(ym) ?? []
      arr.push(idx)
      byMonth.set(ym, arr)
    })
    for (const idxs of byMonth.values()) {
      const sorted = [...idxs].sort(
        (a, b) =>
          rows[a].tanggal.localeCompare(rows[b].tanggal) ||
          rows[a].faktur.localeCompare(rows[b].faktur) ||
          a - b
      )
      let cumulative = 0
      for (const idx of sorted) {
        const before = Math.floor(cumulative / tranche)
        cumulative += rows[idx].qty * rows[idx].harga
        const crossed = Math.floor(cumulative / tranche) - before
        if (crossed > 0) add(idx, rule.id, crossed * perTrancheReward)
      }
    }
  }

  // percent_invoice biasa: kelompokkan per faktur + supplier, per aturan
  const percentInvoiceRules = rules.filter(
    (r) => r.type === 'percent_invoice' && !r.trancheNominal
  )
  for (const rule of percentInvoiceRules) {
    const groups = new Map<string, number[]>()
    rows.forEach((row, idx) => {
      if (!ruleMatches(row, rule)) return
      const k = invoiceKey(row)
      const arr = groups.get(k) ?? []
      arr.push(idx)
      groups.set(k, arr)
    })
    for (const idxs of groups.values()) {
      const basis = idxs.reduce((sum, i) => sum + rows[i].qty * rows[i].harga, 0)
      if (!basis) continue
      let allocated = 0
      let cumulativeBasis = 0
      idxs.forEach((idx, pos) => {
        cumulativeBasis += rows[idx].qty * rows[idx].harga
        const cumulativeReward = Math.round((cumulativeBasis * rule.amount) / 100)
        const share =
          pos === idxs.length - 1
            ? Math.round((basis * rule.amount) / 100) - allocated
            : cumulativeReward - allocated
        allocated += share
        add(idx, rule.id, share)
      })
    }
  }

  return rows.map((row, idx) => {
    const key = rowKey(row)
    const lunas = isLunas(row)
    let amountClaimable = 0
    let amountPending = 0
    for (const rule of findRules(row, rules)) {
      const value = contribution.get(`${idx}|${rule.id}`) ?? 0
      if (!value) continue
      if (!rule.requiresLunas || lunas) amountClaimable += value
      else amountPending += value
    }
    const payout = lastPayoutByKey.get(key)
    const paidAmount = paidByKey.get(key) ?? 0
    const netClaimable = Math.max(0, amountClaimable - paidAmount)
    const fullyPaid = amountClaimable > 0 && paidAmount >= amountClaimable
    const status: EnrichedRow['status'] = fullyPaid
      ? 'paid'
      : netClaimable > 0
        ? 'eligible'
        : amountPending > 0
          ? 'pending'
          : 'ineligible'
    return {
      ...row,
      kategori: row.kategori.toUpperCase(),
      rowKey: key,
      cashback: amountClaimable + amountPending,
      amountClaimable,
      amountPending,
      paidAmount,
      netClaimable,
      isLunas: lunas,
      isEligible: netClaimable > 0,
      status,
      payout,
    }
  })
}

/** Total lama (satu aturan pertama) — dipertahankan untuk kompatibilitas pemanggil lama. */
export function cashbackForRow(row: PurchaseRow, rules: SupplierRule[]): number {
  return enrichRows([row], rules, [])[0]?.cashback ?? 0
}

const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

export function formatIDR(value: number): string {
  return idr.format(value)
}

export function formatShortIDR(value: number): string {
  if (value >= 1_000_000) {
    const jt = value / 1_000_000
    return `Rp${jt.toLocaleString('id-ID', { maximumFractionDigits: jt >= 10 ? 1 : 2 })} jt`
  }
  return formatIDR(value)
}

export function formatDateID(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Inisial avatar supplier: "PT OASE TEKNOLOGI" -> "OT", "WIJAYA COMPUTER" -> "WC". */
export function supplierInitials(name: string): string {
  const skip = new Set(['PT', 'CV', 'UD', 'PD', 'TOKO'])
  const words = name
    .trim()
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((w) => w && !skip.has(w))
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 2)
  return words[0][0] + words[1][0]
}
