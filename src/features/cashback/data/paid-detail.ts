import type { EnrichedRow, PayoutRecord } from './schema'

/** ID batch klaim: claimId eksplisit, atau diturunkan dari id record lama. */
export function claimIdOfPayout(p: PayoutRecord): string {
  if (p.claimId) return p.claimId
  const stamp = p.id.split('|')[1]
  if (stamp && /^\d+$/.test(stamp)) return `claim-${stamp}`
  if (stamp === 'global') return 'claim-global'
  return p.id
}

export type PaidEntry = {
  payout: PayoutRecord
  claimId: string
  supplier: string
  /** PIC supplier dari Data Supplier (kosong bila belum diisi). */
  pic: string
  /** Baris transaksi asal; undefined bila transaksi sudah tidak ada (payout yatim). */
  row?: EnrichedRow
  tanggalDicairkan: string
  /** YYYY-MM dari tanggalDicairkan, atau 'unknown' bila tanggal kosong. */
  ym: string
  amount: number
}

export type PaidSupplierGroup = {
  supplier: string
  pic: string
  ym: string
  total: number
  /** Jumlah kali pencairan (claimId unik). */
  claimCount: number
  /** Jumlah faktur unik. */
  fakturCount: number
  /** Unit dari baris unik (pencairan parsial atas baris sama tidak dobel). */
  units: number
  entries: PaidEntry[]
}

export type PaidMonthGroup = {
  ym: string
  total: number
  claimCount: number
  fakturCount: number
  units: number
  suppliers: PaidSupplierGroup[]
}

type PicContact = { pic?: string }

/**
 * Rincian yang sudah dicairkan dikelompokkan per bulan TANGGAL DICAIRKAN ->
 * supplier -> entri pencairan. Nominal memakai amount asli tiap record
 * (aman untuk klaim parsial/custom). Bulan terbaru di atas.
 */
export function buildPaidDetail(
  payouts: PayoutRecord[],
  rows: EnrichedRow[],
  contacts: Record<string, PicContact>
): PaidMonthGroup[] {
  const rowByKey = new Map(rows.map((r) => [r.rowKey, r]))
  const picBySupplier = new Map<string, string>()
  for (const [name, contact] of Object.entries(contacts)) {
    if (contact?.pic) picBySupplier.set(name.trim().toUpperCase(), contact.pic)
  }

  const months = new Map<string, PaidMonthGroup>()
  const suppliersByMonth = new Map<string, Map<string, PaidSupplierGroup>>()

  for (const p of payouts) {
    const row = rowByKey.get(p.rowKey)
    const supplier = row?.pemasok ?? p.rowKey.split('|').pop() ?? ''
    const pic = picBySupplier.get(supplier.trim().toUpperCase()) ?? ''
    const ym = /^\d{4}-\d{2}/.test(p.tanggalDicairkan)
      ? p.tanggalDicairkan.slice(0, 7)
      : 'unknown'

    const entry: PaidEntry = {
      payout: p,
      claimId: claimIdOfPayout(p),
      supplier,
      pic,
      row,
      tanggalDicairkan: p.tanggalDicairkan,
      ym,
      amount: p.amount,
    }

    let month = months.get(ym)
    if (!month) {
      month = { ym, total: 0, claimCount: 0, fakturCount: 0, units: 0, suppliers: [] }
      months.set(ym, month)
      suppliersByMonth.set(ym, new Map())
    }
    const bySupplier = suppliersByMonth.get(ym)!
    let sup = bySupplier.get(supplier)
    if (!sup) {
      sup = {
        supplier,
        pic,
        ym,
        total: 0,
        claimCount: 0,
        fakturCount: 0,
        units: 0,
        entries: [],
      }
      bySupplier.set(supplier, sup)
      month.suppliers.push(sup)
    }
    sup.entries.push(entry)
    sup.total += p.amount
    month.total += p.amount
  }

  for (const month of months.values()) {
    const claimIds = new Set<string>()
    const fakturs = new Set<string>()
    const unitRows = new Map<string, number>()
    for (const sup of month.suppliers) {
      const supClaims = new Set<string>()
      const supFakturs = new Set<string>()
      const supUnitRows = new Map<string, number>()
      for (const e of sup.entries) {
        supClaims.add(e.claimId)
        claimIds.add(e.claimId)
        const fakturKey = e.row ? `${e.row.faktur}|${e.row.cabang}` : e.payout.rowKey
        supFakturs.add(fakturKey)
        fakturs.add(fakturKey)
        if (e.row) {
          supUnitRows.set(e.row.rowKey, e.row.qty)
          unitRows.set(e.row.rowKey, e.row.qty)
        }
      }
      sup.claimCount = supClaims.size
      sup.fakturCount = supFakturs.size
      sup.units = [...supUnitRows.values()].reduce((a, q) => a + q, 0)
      sup.entries.sort(
        (a, b) =>
          b.tanggalDicairkan.localeCompare(a.tanggalDicairkan) ||
          (b.row?.faktur ?? '').localeCompare(a.row?.faktur ?? '')
      )
    }
    month.claimCount = claimIds.size
    month.fakturCount = fakturs.size
    month.units = [...unitRows.values()].reduce((a, q) => a + q, 0)
    month.suppliers.sort((a, b) => b.total - a.total)
  }

  // Terbaru di atas; grup 'unknown' selalu terakhir.
  return [...months.values()].sort((a, b) => {
    if (a.ym === 'unknown') return 1
    if (b.ym === 'unknown') return -1
    return b.ym.localeCompare(a.ym)
  })
}

export type PaidDisbursementEvent = {
  claimId: string
  /** Tanggal pencairan paling awal dalam claim ini. */
  tanggal: string
  /** Total nominal claim ini. */
  total: number
}

export type ClaimAllocation = {
  rowKey: string
  amount: number
  /** True bila alokasi ini kelebihan dari hitungan sistem (bonus). */
  bonus?: boolean
}

/**
 * Alokasikan nominal klaim ke baris-baris berurutan sesuai sisa tersedia per baris.
 * Kelebihan dari total tersedia menjadi satu alokasi bonus pada baris terakhir
 * yang teralokasi, supaya nominal tercatat selalu sama dengan nominal transfer asli.
 * Tanpa baris tersedia sama sekali, kelebihan tidak bisa ditempel dan hasil kosong.
 */
export function allocateClaimAmount(
  rows: { rowKey: string; available: number }[],
  total: number
): ClaimAllocation[] {
  let remaining = Math.round(total)
  if (!(remaining > 0)) return []
  const out: ClaimAllocation[] = []
  for (const r of rows) {
    if (remaining <= 0) break
    const available = Math.max(0, Math.round(r.available))
    if (!(available > 0)) continue
    const pay = Math.min(available, remaining)
    out.push({ rowKey: r.rowKey, amount: pay })
    remaining -= pay
  }
  if (remaining > 0 && out.length) {
    out.push({ rowKey: out[out.length - 1].rowKey, amount: remaining, bonus: true })
  }
  return out
}

/** Urutan pencairan satu supplier: satu event per claimId, tanggal paling awal dulu.
 *  Dipakai untuk baris Tanggal + Nominal Cashback di Excel rincian dicairkan. */
export function disbursementEvents(group: PaidSupplierGroup): PaidDisbursementEvent[] {
  const byClaim = new Map<string, PaidDisbursementEvent>()
  for (const e of group.entries) {
    const cur = byClaim.get(e.claimId)
    if (!cur) {
      byClaim.set(e.claimId, { claimId: e.claimId, tanggal: e.tanggalDicairkan, total: e.amount })
    } else {
      cur.total += e.amount
      if (e.tanggalDicairkan && (!cur.tanggal || e.tanggalDicairkan < cur.tanggal)) {
        cur.tanggal = e.tanggalDicairkan
      }
    }
  }
  return [...byClaim.values()].sort(
    (a, b) => a.tanggal.localeCompare(b.tanggal) || a.claimId.localeCompare(b.claimId)
  )
}
