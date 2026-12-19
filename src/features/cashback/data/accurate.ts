import { rowKey } from './calculation'
import type { PayoutRecord, PurchaseRow } from './schema'

/*
 * Integrasi Accurate Online (API Token + Signature, via proxy server /api/accurate).
 * Alur: tarik satu bulan selesai -> petakan ke PurchaseRow -> diff terhadap data tersimpan
 * -> terapkan hanya selisihnya. Rewrite ke Accurate tidak pernah dilakukan dari sini.
 */

export type AccurateBranch = { code: string; label: string }

export type AccurateInvoiceItem = {
  code: string
  name: string
  categoryId: number | null
  qty: number
  unitPrice: number
}

/** Satu faktur yang detailnya gagal ditarik (bisa dimuat ulang parsial). */
type AccurateProblem = { id: number; number: string; message: string }

export type AccurateInvoice = {
  id: number
  number: string
  transDate: string
  statusName: string
  approvalStatus: string
  totalAmount: number
  vendorName: string
  branchId: number | null
  items: AccurateInvoiceItem[]
}

async function fetchJson<T>(params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params)
  // Semua action adalah pembacaan (idempoten) — aman diulang sekali saat 5xx/jaringan putus,
  // misalnya invocation pertama cold-start atau Accurate sesaat lambat.
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response
    try {
      res = await fetch(`/api/accurate?${qs}`, { signal: AbortSignal.timeout(90000) })
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800))
        continue
      }
      throw new Error('Tidak bisa menghubungi server. Periksa koneksi lalu coba lagi.')
    }
    if (res.status >= 500 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 800))
      continue
    }
    const body = (await res.json().catch(() => null)) as T & { error?: string } | null
    if (!res.ok) {
      throw new Error(body?.error ?? `Gagal menghubungi Accurate (${res.status}).`)
    }
    if (!body) throw new Error('Response Accurate tidak valid.')
    return body
  }
  throw new Error('Gagal menghubungi Accurate. Coba tarik lagi sebentar lagi.')
}

export async function fetchAccurateBranches(): Promise<AccurateBranch[]> {
  const body = await fetchJson<{ branches: AccurateBranch[] }>({ action: 'branches' })
  return body.branches ?? []
}

/** Kunci identitas stabil untuk pencocokan baris antar-sistem (tidak memuat qty/harga). */
export function syncKey(row: PurchaseRow): string {
  return [
    row.tanggal,
    row.faktur.trim(),
    row.kodeBarang.trim(),
    row.pemasok.trim().toUpperCase(),
  ].join('|')
}

function titleCaseBranch(code: string): string {
  return code.toLowerCase().replace(/^\w|\s\w/g, (c) => c.toUpperCase())
}

export function mapInvoicesToRows(
  invoices: AccurateInvoice[],
  categoryById: Record<string, string>,
  cabangLabel: string,
  existingCabangBySyncKey: Map<string, string>
): PurchaseRow[] {
  const rows: PurchaseRow[] = []
  for (const inv of invoices) {
    for (const item of inv.items) {
      const base: PurchaseRow = {
        cabang: cabangLabel,
        tanggal: inv.transDate,
        faktur: inv.number.trim(),
        kategori: (item.categoryId != null ? (categoryById[String(item.categoryId)] ?? '') : '')
          .trim()
          .toUpperCase(),
        kodeBarang: item.code.trim(),
        namaBarang: item.name.trim(),
        qty: item.qty,
        harga: item.unitPrice,
        pemasok: inv.vendorName.trim(),
        statusPembayaran: inv.statusName.trim() || 'BELUM LUNAS',
      }
      // Pertahankan label cabang lama (mis. dari import Excel) bila baris ini sudah ada.
      const existingCabang = existingCabangBySyncKey.get(syncKey(base))
      if (existingCabang) base.cabang = existingCabang
      rows.push(base)
    }
  }
  return rows
}

export type AccurateDiff = {
  period: string
  added: PurchaseRow[]
  changed: { before: PurchaseRow; after: PurchaseRow; fields: string[]; hasPayout: boolean }[]
  /** Baris tersimpan yang tidak ada lagi di Accurate dan belum pernah dicairkan. */
  removed: PurchaseRow[]
  /** Baris hilang yang sudah pernah dicairkan — tetap dipertahankan, hanya dilaporkan. */
  removedKept: PurchaseRow[]
  unchanged: PurchaseRow[]
  unchangedCount: number
}

const COMPARED_FIELDS: (keyof PurchaseRow)[] = [
  'kategori',
  'namaBarang',
  'qty',
  'harga',
  'statusPembayaran',
]

function normField(row: PurchaseRow, field: keyof PurchaseRow): string {
  return String(row[field]).trim().toUpperCase()
}

function normalizeCabang(cabang: string): string {
  return cabang.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** Kode cabang (dari env) yang cocok dengan label cabang sebuah baris, bila ada. */
function branchCodeOfRow(row: PurchaseRow, scopeBranchCodes?: string[]): string | undefined {
  if (!scopeBranchCodes?.length) return undefined
  const normalized = normalizeCabang(row.cabang)
  return scopeBranchCodes.find((code) => normalized.includes(code))
}

function groupKey(row: PurchaseRow, scopeBranchCodes?: string[]): string {
  // Tarikan satu cabang: semua baris dalam scope dianggap milik cabang itu,
  // apa pun format label cabang lamanya.
  if (scopeBranchCodes?.length === 1) return `${syncKey(row)}|${scopeBranchCodes[0]}`
  const branchPart = branchCodeOfRow(row, scopeBranchCodes) ?? normalizeCabang(row.cabang)
  return `${syncKey(row)}|${branchPart}`
}

function groupByGroupKey(
  rows: PurchaseRow[],
  scopeBranchCodes?: string[]
): Map<string, PurchaseRow[]> {
  const map = new Map<string, PurchaseRow[]>()
  for (const row of rows) {
    const key = groupKey(row, scopeBranchCodes)
    const arr = map.get(key) ?? []
    arr.push(row)
    map.set(key, arr)
  }
  return map
}

/**
 * Diff satu periode. Bila scopeBranchCodes diberikan, hanya baris existing milik
 * cabang-cabang itu yang dibandingkan/dihapus — baris cabang lain tidak disentuh.
 */
/**
 * Baris ini termasuk cabang-cabang dalam scope? Dipakai sweep penghapusan di UI.
 * Satu cabang: semua baris periode dianggap miliknya (fallback label lama).
 */
/** Label cabang baris ini secara eksplisit mengandung kode cabang tersebut. */
export function rowBelongsToBranch(row: PurchaseRow, branchCode: string): boolean {
  return normalizeCabang(row.cabang).includes(branchCode)
}

export function rowMatchesBranchScope(row: PurchaseRow, scopeBranchCodes: string[]): boolean {
  if (branchCodeOfRow(row, scopeBranchCodes)) return true
  return scopeBranchCodes.length === 1
}

export function diffPeriodTransactions(
  existing: PurchaseRow[],
  incoming: PurchaseRow[],
  period: string,
  payoutRowKeys: Set<string>,
  scopeBranchCodes?: string[],
  suppressRemovals = false
): AccurateDiff {
  const periodRows = existing.filter((r) => r.tanggal.startsWith(period))
  let existingPeriod = periodRows
  if (scopeBranchCodes?.length) {
    const matched = periodRows.filter((r) => branchCodeOfRow(r, scopeBranchCodes))
    // Fallback satu cabang: bila label cabang lama tidak mengandung kode cabang mana pun
    // (format lama tidak diketahui), perlakukan semua baris periode sebagai milik cabang itu.
    existingPeriod = matched.length ? matched : scopeBranchCodes.length === 1 ? periodRows : matched
  }
  const existingByKey = groupByGroupKey(existingPeriod, scopeBranchCodes)
  const incomingByKey = groupByGroupKey(incoming, scopeBranchCodes)

  const added: PurchaseRow[] = []
  const changed: AccurateDiff['changed'] = []
  const removed: PurchaseRow[] = []
  const removedKept: PurchaseRow[] = []
  const unchanged: PurchaseRow[] = []

  for (const [key, incomingRows] of incomingByKey) {
    const existingRows = existingByKey.get(key) ?? []
    incomingRows.forEach((after, i) => {
      const before = existingRows[i]
      if (!before) {
        added.push(after)
        return
      }
      const fields = COMPARED_FIELDS.filter((f) => normField(before, f) !== normField(after, f))
      if (!fields.length) {
        unchanged.push(before)
      } else {
        changed.push({ before, after, fields, hasPayout: payoutRowKeys.has(rowKey(before)) })
      }
    })
  }

  // Mode delta: incoming hanya berisi faktur yang berubah, jadi ketidakhadiran bukan berarti terhapus.
  if (!suppressRemovals) {
    for (const [key, existingRows] of existingByKey) {
      const incomingCount = incomingByKey.get(key)?.length ?? 0
      existingRows.slice(incomingCount).forEach((row) => {
        if (payoutRowKeys.has(rowKey(row))) removedKept.push(row)
        else removed.push(row)
      })
    }
  }

  return { period, added, changed, removed, removedKept, unchanged, unchangedCount: unchanged.length }
}

/**
 * Gabungkan hasil diff ke seluruh transaksi: bulan lain tidak disentuh, dan urutan
 * baris lama dalam bulan terpilih dipertahankan (baris berubah diganti versi barunya
 * di posisi yang sama, baris hilang dibuang, lalu baris baru ditambahkan di akhir).
 */
export function applyAccurateDiff(existing: PurchaseRow[], diff: AccurateDiff): PurchaseRow[] {
  const changedByBefore = new Map<PurchaseRow, PurchaseRow>(
    diff.changed.map((c) => [c.before, c.after])
  )
  const removedSet = new Set<PurchaseRow>(diff.removed)

  const periodRows: PurchaseRow[] = []
  for (const row of existing) {
    if (!row.tanggal.startsWith(diff.period)) continue
    if (changedByBefore.has(row)) {
      periodRows.push(changedByBefore.get(row)!)
    } else if (!removedSet.has(row)) {
      periodRows.push(row)
    }
  }

  const survivors = existing.filter((r) => !r.tanggal.startsWith(diff.period))
  return [...survivors, ...periodRows, ...diff.added]
}

/**
 * Bila qty/harga baris berubah, rowKey ikut berubah. Petakan ulang record payout
 * (yang menunjuk rowKey lama) ke rowKey baru agar riwayat klaim tidak yatim.
 */
export function remapPayoutRowKeys(
  payouts: PayoutRecord[],
  changed: AccurateDiff['changed']
): PayoutRecord[] {
  const remap = new Map<string, string>()
  for (const c of changed) {
    const beforeKey = rowKey(c.before)
    const afterKey = rowKey(c.after)
    if (beforeKey !== afterKey) remap.set(beforeKey, afterKey)
  }
  if (!remap.size) return payouts
  return payouts.map((p) =>
    remap.has(p.rowKey) ? { ...p, rowKey: remap.get(p.rowKey)! } : p
  )
}

const ACCURATE_START_PERIOD = '2026-10'

function currentPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/** Bulan terakhir yang sudah selesai (bulan berjalan dikurangi satu). */
export function lastClosedPeriod(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export function periodLabel(period: string): string {
  const [y, m] = period.split('-')
  return `${MONTH_NAMES_ID[Number(m) - 1] ?? m} ${y}`
}

/** Semua periode tertutup sejak mulai beroperasinya data sampai bulan selesai terakhir. */
export function closedPeriods(now: Date = new Date()): string[] {
  const last = lastClosedPeriod(now)
  if (ACCURATE_START_PERIOD > last) return []
  const out: string[] = []
  let [y, m] = ACCURATE_START_PERIOD.split('-').map(Number)
  for (;;) {
    const p = `${y}-${String(m).padStart(2, '0')}`
    out.push(p)
    if (p === last) break
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return out
}

export function isClosedPeriod(period: string, now: Date = new Date()): boolean {
  return period >= ACCURATE_START_PERIOD && period < currentPeriod(now)
}

function periodRange(period: string): { from: string; to: string } {
  const [y, m] = period.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return {
    from: `${period}-01`,
    to: `${period}-${String(lastDay).padStart(2, '0')}`,
  }
}

type AccurateFetchProgress = { stage: string; done: number; total: number }

function cabangLabelFor(existing: PurchaseRow[], branchCode: string): string {
  const found = existing.find((r) => branchCodeOfRow(r, [branchCode]))?.cabang
  return found ?? titleCaseBranch(branchCode)
}

function existingCabangMap(existing: PurchaseRow[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const row of existing) {
    const key = syncKey(row)
    if (!map.has(key)) map.set(key, row.cabang)
  }
  return map
}

/** Detail faktur tertentu (retry parsial): per 100 id, kegagalan per faktur menjadi problems. */
async function fetchRowsForSummaries(
  branchCode: string,
  summaries: { id: number }[],
  existing: PurchaseRow[],
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ rows: PurchaseRow[]; problems: AccurateProblem[] }> {
  const invoices: AccurateInvoice[] = []
  const problems: AccurateProblem[] = []
  for (let i = 0; i < summaries.length; i += 100) {
    const ids = summaries.slice(i, i + 100).map((s) => s.id)
    const body = await fetchJson<{ invoices: AccurateInvoice[]; problems?: AccurateProblem[] }>({
      action: 'invoiceDetails',
      branch: branchCode,
      ids: ids.join(','),
    })
    invoices.push(...body.invoices)
    problems.push(...(body.problems ?? []))
    onProgress?.({
      stage: 'Mengambil detail faktur',
      done: Math.min(i + 100, summaries.length),
      total: summaries.length,
    })
  }

  const categoryIds = [
    ...new Set(
      invoices.flatMap((inv) =>
        inv.items
          .map((it) => it.categoryId)
          .filter((id): id is number => id != null)
      )
    ),
  ]
  let categoryById: Record<string, string> = {}
  if (categoryIds.length) {
    onProgress?.({ stage: 'Mengambil kategori barang', done: 0, total: categoryIds.length })
    const body = await fetchJson<{ categories: Record<string, string> }>({
      action: 'categories',
      branch: branchCode,
      ids: categoryIds.join(','),
    })
    categoryById = body.categories ?? {}
  }

  const rows = mapInvoicesToRows(
    invoices,
    categoryById,
    cabangLabelFor(existing, branchCode),
    existingCabangMap(existing)
  )
  return { rows, problems }
}

async function pullViaServer(
  branchCode: string,
  params: Record<string, string>,
  existing: PurchaseRow[],
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ rows: PurchaseRow[]; invoiceCount: number; problems: AccurateProblem[] }> {
  onProgress?.({ stage: 'Menarik data Accurate', done: 0, total: 1 })
  const body = await fetchJson<{
    invoices: AccurateInvoice[]
    categories: Record<string, string>
    problems?: AccurateProblem[]
    invoiceCount: number
  }>({ action: 'pullPeriod', branch: branchCode, ...params })
  const rows = mapInvoicesToRows(
    body.invoices,
    body.categories ?? {},
    cabangLabelFor(existing, branchCode),
    existingCabangMap(existing)
  )
  onProgress?.({ stage: 'Menarik data Accurate', done: 1, total: 1 })
  return {
    rows,
    invoiceCount: body.invoiceCount ?? body.invoices.length,
    problems: body.problems ?? [],
  }
}

async function fetchInvoiceSummaries(
  branchCode: string,
  from: string,
  to: string,
  updatedSince?: string,
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ id: number; number: string; transDate: string }[]> {
  const summaries: { id: number; number: string; transDate: string }[] = []
  let page = 1
  for (;;) {
    const params: Record<string, string> = {
      action: 'invoices',
      branch: branchCode,
      from,
      to,
      page: String(page),
      pageSize: '100',
    }
    if (updatedSince) params.updatedSince = updatedSince
    const body = await fetchJson<{
      invoices: { id: number; number: string; transDate: string }[]
      pageCount: number
      rowCount: number
    }>(params)
    summaries.push(...body.invoices)
    onProgress?.({
      stage: 'Mengambil daftar faktur',
      done: Math.min(summaries.length, body.rowCount),
      total: body.rowCount,
    })
    page++
    if (page > (body.pageCount || 1)) break
  }
  return summaries
}

/** Tarik penuh satu bulan selesai untuk satu cabang (satu invocation server). */
export async function fetchAccuratePeriodRows(
  branchCode: string,
  period: string,
  existing: PurchaseRow[],
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ rows: PurchaseRow[]; invoiceCount: number; problems: AccurateProblem[] }> {
  const { from, to } = periodRange(period)
  return pullViaServer(branchCode, { from, to }, existing, onProgress)
}

/**
 * Tarik hanya faktur yang berubah sejak `sinceISO` (semua periode dari awal data).
 * Hasilnya masih perlu difilter ke periode tertutup oleh pemanggil.
 */
export async function fetchAccurateUpdatedRows(
  branchCode: string,
  sinceISO: string,
  existing: PurchaseRow[],
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ rows: PurchaseRow[]; invoiceCount: number; problems: AccurateProblem[] }> {
  const today = new Date().toISOString().slice(0, 10)
  return pullViaServer(
    branchCode,
    { from: `${ACCURATE_START_PERIOD}-01`, to: today, updatedSince: sinceISO },
    existing,
    onProgress
  )
}

/** Muat ulang faktur tertentu yang gagal pada tarikan sebelumnya. */
export async function fetchAccurateInvoicesByIds(
  branchCode: string,
  ids: number[],
  existing: PurchaseRow[],
  onProgress?: (p: AccurateFetchProgress) => void
): Promise<{ rows: PurchaseRow[]; problems: AccurateProblem[] }> {
  return fetchRowsForSummaries(
    branchCode,
    ids.map((id) => ({ id })),
    existing,
    onProgress
  )
}

/** Daftar ringan (id/nomor/tanggal) satu periode untuk sweep penghapusan. */
export async function fetchAccuratePeriodIndex(
  branchCode: string,
  period: string
): Promise<{ id: number; number: string; transDate: string }[]> {
  const { from, to } = periodRange(period)
  return fetchInvoiceSummaries(branchCode, from, to)
}
