import { describe, expect, it } from 'vitest'
import { enrichRows } from './calculation'
import {
  allocateClaimAmount,
  buildPaidDetail,
  claimIdOfPayout,
  disbursementEvents,
} from './paid-detail'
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
    pemasok: 'SUPPLIER A',
    statusPembayaran: 'LUNAS',
    ...overrides,
  }
}

const rowA = makeRow()
const rowB = makeRow({ faktur: 'PI.2026.10.00002', kodeBarang: 'KB002', namaBarang: 'Keyboard', qty: 3, harga: 150000 })
const enriched = enrichRows([rowA, rowB], [], [])

function payout(overrides: Partial<PayoutRecord>): PayoutRecord {
  return {
    id: 'p1',
    rowKey: '',
    tanggalDicairkan: '2026-11-03',
    metode: 'Transfer',
    catatan: '',
    amount: 10000,
    ...overrides,
  }
}

describe('buildPaidDetail', () => {
  it('mengelompokkan per bulan tanggal dicairkan, bukan tanggal pembelian', () => {
    const payouts = [
      payout({ id: 'a1', rowKey: enriched[0].rowKey, tanggalDicairkan: '2026-11-03', amount: 10000 }),
      payout({ id: 'b1', rowKey: enriched[1].rowKey, tanggalDicairkan: '2026-12-01', amount: 5000 }),
    ]
    const months = buildPaidDetail(payouts, enriched, {})
    expect(months.map((m) => m.ym)).toEqual(['2026-12', '2026-11'])
    expect(months[1].total).toBe(10000)
    expect(months[1].suppliers).toHaveLength(1)
    expect(months[1].suppliers[0].supplier).toBe('SUPPLIER A')
    expect(months[1].suppliers[0].entries[0].row?.faktur).toBe('PI.2026.10.00001')
  })

  it('menghitung kali cair dari claimId unik dan unit dari baris unik (parsial tidak dobel)', () => {
    const rk = enriched[0].rowKey
    const payouts = [
      payout({ id: 'a1', rowKey: rk, claimId: 'claim-1', amount: 4000 }),
      payout({ id: 'a2', rowKey: rk, claimId: 'claim-1', amount: 6000 }),
      payout({ id: 'a3', rowKey: rk, claimId: 'claim-2', amount: 2000 }),
    ]
    const months = buildPaidDetail(payouts, enriched, {})
    const sup = months[0].suppliers[0]
    expect(sup.total).toBe(12000)
    expect(sup.claimCount).toBe(2)
    expect(sup.units).toBe(2)
    expect(sup.fakturCount).toBe(1)
    expect(sup.entries).toHaveLength(3)
    expect(months[0].claimCount).toBe(2)
    expect(months[0].total).toBe(12000)
  })

  it('memakai nominal asli tiap pencairan, bukan total terbayar baris', () => {
    const payouts = [payout({ rowKey: enriched[0].rowKey, amount: 7777 })]
    const months = buildPaidDetail(payouts, enriched, {})
    expect(months[0].suppliers[0].entries[0].amount).toBe(7777)
  })

  it('pencairan yatim (transaksi sudah tidak ada) tetap masuk dengan supplier dari rowKey', () => {
    const yatim = makeRow({ faktur: 'PI.HILANG', pemasok: 'SUPPLIER HILANG' })
    const payouts = [payout({ rowKey: `${yatim.faktur}|${yatim.kodeBarang}|${yatim.cabang}|${yatim.tanggal}|${yatim.qty}|${yatim.harga}|SUPPLIER HILANG`, amount: 999 })]
    const months = buildPaidDetail(payouts, enriched, {})
    const sup = months[0].suppliers[0]
    expect(sup.supplier).toBe('SUPPLIER HILANG')
    expect(sup.total).toBe(999)
    expect(sup.entries[0].row).toBeUndefined()
    expect(sup.units).toBe(0)
    expect(sup.fakturCount).toBe(1)
  })

  it('mengambil PIC supplier dari kontak (tidak sensitif huruf besar/kecil)', () => {
    const payouts = [payout({ rowKey: enriched[0].rowKey })]
    const months = buildPaidDetail(payouts, enriched, { 'supplier a': { pic: 'ANDI' } })
    expect(months[0].suppliers[0].pic).toBe('ANDI')
    expect(months[0].suppliers[0].entries[0].pic).toBe('ANDI')
  })

  it('tanggal dicairkan kosong masuk grup unknown terakhir, tidak hilang', () => {
    const payouts = [
      payout({ rowKey: enriched[0].rowKey, tanggalDicairkan: '' }),
      payout({ id: 'p2', rowKey: enriched[0].rowKey, tanggalDicairkan: '2026-11-03' }),
    ]
    const months = buildPaidDetail(payouts, enriched, {})
    expect(months).toHaveLength(2)
    expect(months[0].ym).toBe('2026-11')
    expect(months[1].ym).toBe('unknown')
    expect(months[1].total).toBe(10000)
  })

  it('daftar kosong menghasilkan array kosong', () => {
    expect(buildPaidDetail([], enriched, {})).toEqual([])
  })
})

describe('disbursementEvents', () => {
  it('mengurutkan pencairan per supplier dari paling awal, nominal per claimId digabung', () => {
    const rk = enriched[0].rowKey
    const payouts = [
      payout({ id: 'a2', rowKey: rk, claimId: 'claim-2', tanggalDicairkan: '2026-11-17', amount: 2000 }),
      payout({ id: 'a1a', rowKey: rk, claimId: 'claim-1', tanggalDicairkan: '2026-11-03', amount: 4000 }),
      payout({ id: 'a1b', rowKey: enriched[1].rowKey, claimId: 'claim-1', tanggalDicairkan: '2026-11-03', amount: 6000 }),
    ]
    const sup = buildPaidDetail(payouts, enriched, {})[0].suppliers[0]
    const events = disbursementEvents(sup)
    expect(events).toEqual([
      { claimId: 'claim-1', tanggal: '2026-11-03', total: 10000 },
      { claimId: 'claim-2', tanggal: '2026-11-17', total: 2000 },
    ])
  })

  it('claim dengan beberapa tanggal memakai tanggal paling awal', () => {
    const rk = enriched[0].rowKey
    const payouts = [
      payout({ id: 'a1', rowKey: rk, claimId: 'claim-1', tanggalDicairkan: '2026-11-10', amount: 1000 }),
      payout({ id: 'a2', rowKey: rk, claimId: 'claim-1', tanggalDicairkan: '2026-11-02', amount: 500 }),
    ]
    const sup = buildPaidDetail(payouts, enriched, {})[0].suppliers[0]
    expect(disbursementEvents(sup)).toEqual([
      { claimId: 'claim-1', tanggal: '2026-11-02', total: 1500 },
    ])
  })
})

describe('allocateClaimAmount', () => {
  const rows = [
    { rowKey: 'r1', available: 10000 },
    { rowKey: 'r2', available: 20000 },
  ]

  it('mengalokasikan nominal ke baris berurutan sampai penuh', () => {
    expect(allocateClaimAmount(rows, 15000)).toEqual([
      { rowKey: 'r1', amount: 10000 },
      { rowKey: 'r2', amount: 5000 },
    ])
  })

  it('kelebihan dari total tersedia menjadi satu record bonus di baris terakhir', () => {
    expect(allocateClaimAmount(rows, 45000)).toEqual([
      { rowKey: 'r1', amount: 10000 },
      { rowKey: 'r2', amount: 20000 },
      { rowKey: 'r2', amount: 15000, bonus: true },
    ])
  })

  it('baris dengan available nol dilewati', () => {
    expect(
      allocateClaimAmount(
        [
          { rowKey: 'r0', available: 0 },
          { rowKey: 'r1', available: 5000 },
        ],
        9000
      )
    ).toEqual([
      { rowKey: 'r1', amount: 5000 },
      { rowKey: 'r1', amount: 4000, bonus: true },
    ])
  })

  it('tidak ada baris tersedia menghasilkan array kosong', () => {
    expect(allocateClaimAmount([], 10000)).toEqual([])
    expect(allocateClaimAmount([{ rowKey: 'r1', available: 0 }], 10000)).toEqual([])
  })

  it('nominal nol atau negatif menghasilkan array kosong', () => {
    expect(allocateClaimAmount(rows, 0)).toEqual([])
    expect(allocateClaimAmount(rows, -5000)).toEqual([])
  })
})

describe('claimIdOfPayout', () => {
  it('memakai claimId bila ada', () => {
    expect(claimIdOfPayout(payout({ claimId: 'claim-x', id: 'r|123|0' }))).toBe('claim-x')
  })

  it('menurunkan claimId dari id lama', () => {
    expect(claimIdOfPayout(payout({ id: 'r|123|0' }))).toBe('claim-123')
    expect(claimIdOfPayout(payout({ id: 'r|global|0' }))).toBe('claim-global')
    expect(claimIdOfPayout(payout({ id: 'bebas' }))).toBe('bebas')
  })
})
