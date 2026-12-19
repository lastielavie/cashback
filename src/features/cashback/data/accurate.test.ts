import { describe, expect, it } from 'vitest'
import {
  applyAccurateDiff,
  closedPeriods,
  diffPeriodTransactions,
  isClosedPeriod,
  lastClosedPeriod,
  mapInvoicesToRows,
  remapPayoutRowKeys,
  rowBelongsToBranch,
  rowMatchesBranchScope,
  syncKey,
  type AccurateInvoice,
} from './accurate'
import { rowKey } from './calculation'
import type { PayoutRecord, PurchaseRow } from './schema'

function makeRow(overrides: Partial<PurchaseRow> = {}): PurchaseRow {
  return {
    cabang: 'JATIMULYA',
    tanggal: '2026-10-05',
    faktur: 'PI.2026.10.00001',
    kategori: 'AKSESORIS',
    kodeBarang: 'AKMT011',
    namaBarang: 'Mouse Wireless',
    qty: 2,
    harga: 85000,
    pemasok: 'PT INDIGITAL TRADING - MTECH, NYK',
    statusPembayaran: 'LUNAS',
    ...overrides,
  }
}

describe('mapInvoicesToRows', () => {
  it('memetakan faktur Accurate ke PurchaseRow', () => {
    const invoice: AccurateInvoice = {
      id: 98854,
      number: 'PI.2026.10.00138',
      transDate: '2026-10-31',
      statusName: 'Lunas',
      approvalStatus: 'APPROVED',
      totalAmount: 1051850,
      vendorName: 'PT INDIGITAL TRADING - MTECH, NYK',
      branchId: 50,
      items: [
        { code: 'AKMT011', name: 'Mouse Wireless', categoryId: 100, qty: 1, unitPrice: 85000 },
        { code: 'KB002', name: 'Keyboard', categoryId: null, qty: 3, unitPrice: 150000 },
      ],
    }
    const rows = mapInvoicesToRows([invoice], { '100': 'Aksesoris' }, 'Jatimulya', new Map())
    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual({
      cabang: 'Jatimulya',
      tanggal: '2026-10-31',
      faktur: 'PI.2026.10.00138',
      kategori: 'AKSESORIS',
      kodeBarang: 'AKMT011',
      namaBarang: 'Mouse Wireless',
      qty: 1,
      harga: 85000,
      pemasok: 'PT INDIGITAL TRADING - MTECH, NYK',
      statusPembayaran: 'Lunas',
    })
    expect(rows[1].kategori).toBe('')
  })

  it('mempertahankan label cabang lama bila baris sudah ada', () => {
    const existing = makeRow({ cabang: '005 Jatimulya (WB)' })
    const invoice: AccurateInvoice = {
      id: 1,
      number: existing.faktur,
      transDate: existing.tanggal,
      statusName: 'Lunas',
      approvalStatus: 'APPROVED',
      totalAmount: 0,
      vendorName: existing.pemasok,
      branchId: 50,
      items: [
        {
          code: existing.kodeBarang,
          name: existing.namaBarang,
          categoryId: null,
          qty: existing.qty,
          unitPrice: existing.harga,
        },
      ],
    }
    const rows = mapInvoicesToRows(
      [invoice],
      {},
      'Jatimulya',
      new Map([[syncKey(existing), existing.cabang]])
    )
    expect(rows[0].cabang).toBe('005 Jatimulya (WB)')
  })
})

describe('diffPeriodTransactions + applyAccurateDiff', () => {
  const rowUnchanged = makeRow({ faktur: 'PI.A' })
  const rowWillChange = makeRow({ faktur: 'PI.B', statusPembayaran: 'BELUM LUNAS', qty: 1 })
  const rowRemoved = makeRow({ faktur: 'PI.C' })
  const rowRemovedKept = makeRow({ faktur: 'PI.D' })
  const rowOtherMonth = makeRow({ faktur: 'PI.NOV', tanggal: '2026-11-02' })
  const existing = [rowUnchanged, rowWillChange, rowRemoved, rowRemovedKept, rowOtherMonth]

  const incomingChanged = { ...rowWillChange, statusPembayaran: 'LUNAS', qty: 2 }
  const rowNew = makeRow({ faktur: 'PI.F', tanggal: '2026-10-20' })
  const incoming = [rowUnchanged, incomingChanged, rowNew]

  const payoutRowKeys = new Set([rowKey(rowWillChange), rowKey(rowRemovedKept)])
  const diff = diffPeriodTransactions(existing, incoming, '2026-10', payoutRowKeys)

  it('mendeteksi baru, berubah, hilang, dan yang dipertahankan', () => {
    expect(diff.added).toEqual([rowNew])
    expect(diff.changed).toHaveLength(1)
    expect(diff.changed[0].fields).toEqual(expect.arrayContaining(['qty', 'statusPembayaran']))
    expect(diff.changed[0].hasPayout).toBe(true)
    expect(diff.removed).toEqual([rowRemoved])
    expect(diff.removedKept).toEqual([rowRemovedKept])
    expect(diff.unchangedCount).toBe(1)
  })

  it('menerapkan diff hanya pada bulan terpilih', () => {
    const result = applyAccurateDiff(existing, diff)
    expect(result).toContainEqual(rowOtherMonth)
    expect(result).toContainEqual(rowUnchanged)
    expect(result).toContainEqual(incomingChanged)
    expect(result).toContainEqual(rowNew)
    expect(result).toContainEqual(rowRemovedKept)
    expect(result).not.toContainEqual(rowRemoved)
    expect(result).not.toContainEqual(rowWillChange)
  })

  it('memetakan ulang rowKey payout untuk baris yang berubah qty/harga', () => {
    const payouts: PayoutRecord[] = [
      {
        id: 'p1',
        rowKey: rowKey(rowWillChange),
        tanggalDicairkan: '2026-11-01',
        metode: 'Transfer',
        catatan: '',
        amount: 1000,
      },
      {
        id: 'p2',
        rowKey: rowKey(rowUnchanged),
        tanggalDicairkan: '2026-11-01',
        metode: 'Transfer',
        catatan: '',
        amount: 2000,
      },
    ]
    const remapped = remapPayoutRowKeys(payouts, diff.changed)
    expect(remapped[0].rowKey).toBe(rowKey(incomingChanged))
    expect(remapped[1]).toBe(payouts[1])
  })
})

describe('diffPeriodTransactions dengan scope cabang', () => {
  it('tidak menghapus baris cabang lain di periode yang sama', () => {
    const rowKlender = makeRow({ cabang: 'KLENDER', faktur: 'PI.SAME' })
    const rowJatimulya = makeRow({ cabang: 'JATIMULYA', faktur: 'PI.SAME' })
    const existing = [rowKlender, rowJatimulya]
    const incoming = [{ ...rowJatimulya, qty: 9 }]

    const diff = diffPeriodTransactions(existing, incoming, '2026-10', new Set(), ['JATIMULYA'])

    expect(diff.changed).toHaveLength(1)
    expect(diff.changed[0].before).toBe(rowJatimulya)
    expect(diff.removed).toEqual([])
    const applied = applyAccurateDiff(existing, diff)
    expect(applied).toContainEqual(rowKlender)
    expect(applied).toContainEqual({ ...rowJatimulya, qty: 9 })
  })

  it('membedakan baris identik dari dua cabang saat menarik semua cabang', () => {
    const rowKlender = makeRow({ cabang: 'KLENDER', faktur: 'PI.SAME', qty: 1 })
    const rowJatimulya = makeRow({ cabang: 'JATIMULYA', faktur: 'PI.SAME', qty: 2 })
    const existing = [rowKlender, rowJatimulya]
    const incoming = [
      { ...rowKlender, qty: 5 },
      { ...rowJatimulya, qty: 7 },
    ]

    const diff = diffPeriodTransactions(existing, incoming, '2026-10', new Set(), [
      'KLENDER',
      'JATIMULYA',
    ])

    expect(diff.changed).toHaveLength(2)
    expect(diff.added).toEqual([])
    expect(diff.removed).toEqual([])
  })
})

describe('mode delta (suppressRemovals)', () => {
  it('ketidakhadiran di incoming delta tidak dianggap terhapus', () => {
    const rowA = makeRow({ faktur: 'PI.A' })
    const rowB = makeRow({ faktur: 'PI.B' })
    const existing = [rowA, rowB]
    const incoming = [{ ...rowA, qty: 99 }]

    const diff = diffPeriodTransactions(existing, incoming, '2026-10', new Set(), ['JATIMULYA'], true)

    expect(diff.changed).toHaveLength(1)
    expect(diff.removed).toEqual([])
    expect(diff.removedKept).toEqual([])
  })

  it('rowBelongsToBranch hanya cocok untuk cabangnya sendiri', () => {
    expect(rowBelongsToBranch(makeRow({ cabang: 'MFlash Klender' }), 'KLENDER')).toBe(true)
    expect(rowBelongsToBranch(makeRow({ cabang: 'MFlash Klender' }), 'WARBONG')).toBe(false)
    expect(rowBelongsToBranch(makeRow({ cabang: 'MFlash Teluk Jambe Karawang' }), 'TELUKJAMBE')).toBe(true)
  })

  it('rowMatchesBranchScope mengenali label cabang panjang dan fallback satu cabang', () => {
    const row = makeRow({ cabang: '005 MFlash Jatimulya Bekasi (WB)' })
    expect(rowMatchesBranchScope(row, ['KLENDER', 'JATIMULYA'])).toBe(true)
    expect(rowMatchesBranchScope(row, ['KLENDER', 'CIMANGGIS'])).toBe(false)
    expect(rowMatchesBranchScope(makeRow({ cabang: 'WB' }), ['JATIMULYA'])).toBe(true)
  })
})

describe('periode tertutup', () => {
  const dec2026 = new Date(2026, 11, 15)

  it('hanya menawarkan Okt–Nov saat Desember berjalan', () => {
    expect(lastClosedPeriod(dec2026)).toBe('2026-11')
    expect(closedPeriods(dec2026)).toEqual(['2026-10', '2026-11'])
  })

  it('menolak bulan berjalan dan bulan sebelum Oktober 2026', () => {
    expect(isClosedPeriod('2026-12', dec2026)).toBe(false)
    expect(isClosedPeriod('2026-09', dec2026)).toBe(false)
    expect(isClosedPeriod('2026-10', dec2026)).toBe(true)
    expect(isClosedPeriod('2026-11', dec2026)).toBe(true)
  })
})
