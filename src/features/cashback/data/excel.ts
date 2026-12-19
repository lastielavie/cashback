import * as XLSX from 'xlsx'
import type { PurchaseRow } from './schema'

function normHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z]/g, '')
}

const ALIASES: Record<keyof PurchaseRow, string[]> = {
  cabang: ['cabang'],
  tanggal: ['tanggal'],
  faktur: ['nomorfaktur', 'nofaktur', 'faktur'],
  kategori: ['namakategoribarang', 'kategori', 'namakategori'],
  kodeBarang: ['kodebarang'],
  namaBarang: ['namabarang'],
  qty: ['kuantitas', 'qty', 'jumlah'],
  harga: ['harga', 'hargasatuan'],
  pemasok: ['pemasok', 'supplier'],
  statusPembayaran: ['statuspembayaran', 'status'],
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v
  return Number(String(v ?? '').replace(/[^0-9,-]/g, '').replace(',', '.')) || 0
}

function toISODate(v: unknown): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`
  }
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
  }
  const s = String(v ?? '').trim()
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return s.slice(0, 10)
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  return s
}

/** Parse file .xlsx/.csv dengan header seperti export purchase semua cabang. */
export async function parsePurchaseExcel(file: File): Promise<PurchaseRow[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })

  const headerIdx = matrix.findIndex((r) =>
    r.some((c) => normHeader(String(c)) === 'cabang')
  )
  if (headerIdx < 0) throw new Error('Header "Cabang" tidak ditemukan di baris mana pun.')

  const headers = matrix[headerIdx].map((c) => normHeader(String(c)))
  const colFor = (aliases: string[]) =>
    headers.findIndex((h) => aliases.includes(h))

  const cols = Object.fromEntries(
    Object.entries(ALIASES).map(([key, aliases]) => [key, colFor(aliases)])
  ) as Record<keyof PurchaseRow, number>

  const missing = Object.entries(cols).filter(([, i]) => i < 0).map(([k]) => k)
  if (missing.length) throw new Error(`Kolom tidak ditemukan: ${missing.join(', ')}`)

  const rows: PurchaseRow[] = []
  for (const r of matrix.slice(headerIdx + 1)) {
    if (!r || r.every((c) => String(c).trim() === '')) continue
    rows.push({
      cabang: String(r[cols.cabang] ?? '').trim(),
      tanggal: toISODate(r[cols.tanggal]),
      faktur: String(r[cols.faktur] ?? '').trim(),
      kategori: String(r[cols.kategori] ?? '').trim().toUpperCase(),
      kodeBarang: String(r[cols.kodeBarang] ?? '').trim(),
      namaBarang: String(r[cols.namaBarang] ?? '').trim(),
      qty: toNumber(r[cols.qty]),
      harga: toNumber(r[cols.harga]),
      pemasok: String(r[cols.pemasok] ?? '').trim(),
      statusPembayaran: String(r[cols.statusPembayaran] ?? '').trim(),
    })
  }
  return rows
}

const EXPORT_HEADERS = [
  'Cabang',
  'Tanggal',
  'Nomor Faktur',
  'Nama Kategori Barang',
  'Kode Barang',
  'Nama Barang',
  'Kuantitas',
  '@Harga',
  'Pemasok',
  'Status Pembayaran',
] as const

/**
 * Unduh seluruh transaksi tersimpan sebagai Excel dengan kolom yang sama seperti file sumber.
 * Memakai ExcelJS (bukan SheetJS): shared-strings + kompresi membuat file belasan ribu baris
 * tetap ratusan KB, bukan beberapa MB.
 */
export async function downloadTransactionsExcel(rows: PurchaseRow[]) {
  const sorted = [...rows].sort(
    (a, b) =>
      a.tanggal.localeCompare(b.tanggal) ||
      a.cabang.localeCompare(b.cabang) ||
      a.faktur.localeCompare(b.faktur) ||
      a.kodeBarang.localeCompare(b.kodeBarang)
  )
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Database')
  ws.columns = EXPORT_HEADERS.map((h) => ({ header: h, width: Math.max(12, h.length + 2) }))
  ws.addRows(
    sorted.map((r) => [
      r.cabang,
      r.tanggal,
      r.faktur,
      r.kategori,
      r.kodeBarang,
      r.namaBarang,
      r.qty,
      r.harga,
      r.pemasok,
      r.statusPembayaran,
    ])
  )
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `purchase-semua-cabang-${sorted[0]?.tanggal ?? 'semua'}_${sorted[sorted.length - 1]?.tanggal ?? 'semua'}.xlsx`
  a.click()
  // Jangan revoke seketika: sebagian browser membatalkan download yang URL-nya dicabut terlalu cepat.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCSV(filename: string, rows: Record<string, string | number>[]) {
  const headers = Object.keys(rows[0] ?? {})
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(',')),
  ].join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
