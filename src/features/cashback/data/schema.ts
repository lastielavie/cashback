import { z } from 'zod'

export const purchaseRowSchema = z.object({
  cabang: z.string(),
  tanggal: z.string(), // YYYY-MM-DD
  faktur: z.string(),
  kategori: z.string(),
  kodeBarang: z.string(),
  namaBarang: z.string(),
  qty: z.number(),
  harga: z.number(),
  pemasok: z.string(),
  statusPembayaran: z.string(),
})
export type PurchaseRow = z.infer<typeof purchaseRowSchema>

export type RuleTier = {
  /** Harga minimum item untuk tier ini (rupiah). Tier terendah diasumsikan mulai Rp0. */
  minHarga: number
  /** Reward per item pada tier ini (rupiah). */
  amount: number
}

/**
 * Jenis ketentuan cashback:
 * - percent_invoice: reward = amount% dari total nilai satu faktur (dijumlahkan per supplier per faktur)
 * - tiered_per_item: reward per item mengikuti tier harga item (tiers)
 * - fixed_per_unit: reward tetap amount rupiah per item
 * - percent: (legacy) amount% dari harga item per baris
 * Satu supplier boleh punya lebih dari satu aturan; reward-nya dijumlahkan (stacking).
 */
export type RuleType = 'percent_invoice' | 'tiered_per_item' | 'fixed_per_unit' | 'percent'

export type SupplierRule = {
  id: string
  pemasok: string
  type: RuleType
  /** fixed_per_unit: Rp/item. percent/percent_invoice: persen (%). tiered_per_item: tidak dipakai, pakai tiers. */
  amount: number
  /**
   * Khusus percent_invoice: bila diisi, persen hanya dibayar per tranche penuh sebesar ini
   * dari kumulatif nominal dalam satu bulan (mis. 100jt -> cashback amount% × 100jt per tranche).
   */
  trancheNominal?: number
  /** Harga minimum per item (rupiah). Jika diisi, item dengan harga < minHarga tidak dihitung. */
  minHarga?: number
  tiers?: RuleTier[]
  kategori?: string
  /** Catatan ketentuan (mis. "TBU karena pakai selisih harga") — tampil di daftar pemasok. */
  catatan?: string
  requiresLunas: boolean
  activeFrom?: string
  activeTo?: string
}

export const supplierRuleSchema = z.object({
  id: z.string(),
  pemasok: z.string(),
  type: z.enum(['percent_invoice', 'tiered_per_item', 'fixed_per_unit', 'percent']),
  amount: z.number(),
  trancheNominal: z.number().optional(),
  minHarga: z.number().optional(),
  tiers: z.array(z.object({ minHarga: z.number(), amount: z.number() })).optional(),
  kategori: z.string().optional(),
  catatan: z.string().optional(),
  requiresLunas: z.boolean(),
  activeFrom: z.string().optional(),
  activeTo: z.string().optional(),
})

/** Catatan outstanding manual yang ditambahkan sendiri (di luar transaksi impor). */
/** Metadata sinkronisasi Accurate per cabang (kode cabang dari nama env). */
export type AccurateSyncMeta = {
  /** Waktu mulai tarikan sukses terakhir (ISO). Delta berikutnya dihitung dari sini. */
  lastSyncAt: string | null
  /** Bulan-bulan yang datanya sudah ter-cover Excel baseline atau tarikan penuh. */
  coveredPeriods: string[]
  /** Terakhir sweep daftar ID dilakukan (ISO), untuk deteksi penghapusan. */
  lastSweepAt: string | null
}

export type ManualEntry = {
  id: string
  supplier: string
  tanggal: string // YYYY-MM-DD
  keterangan: string
  nominal: number
}

export type PayoutRecord = {
  id: string
  /** ID transaksi klaim (batch). Semua record dari satu kali klik Klaim berbagi claimId yang sama. */
  claimId?: string
  rowKey: string
  tanggalDicairkan: string
  metode: string
  catatan: string
  amount: number
  /** True bila record ini kelebihan dari hitungan sistem (bonus transfer supplier).
   *  Nominalnya tetap bagian dari total pencairan claimId yang sama. */
  bonus?: boolean
}

export type CashbackStatus = 'paid' | 'eligible' | 'pending' | 'ineligible'

export type EnrichedRow = PurchaseRow & {
  rowKey: string
  /** Total potensi semua aturan yang cocok (bisa diklaim sekarang + yang menunggu). */
  cashback: number
  /** Bagian yang sudah bisa diklaim sekarang (syarat lunas aturan terkait sudah terpenuhi). */
  amountClaimable: number
  /** Bagian yang masih menunggu (aturan mewajibkan lunas, faktur belum lunas). */
  amountPending: number
  /** Total yang sudah dicairkan untuk baris ini (bisa parsial / custom nominal). */
  paidAmount: number
  /** Sisa yang masih bisa diklaim sekarang: amountClaimable - paidAmount. */
  netClaimable: number
  isLunas: boolean
  isEligible: boolean // ada bagian yang bisa diklaim sekarang
  status: CashbackStatus
  payout?: PayoutRecord
}
