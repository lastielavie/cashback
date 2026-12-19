import { create } from 'zustand'
import { DEFAULT_RULES } from './calculation'
import { SEED_SUPPLIER_PROFILES } from './supplier-profiles'
import type {
  AccurateSyncMeta,
  ManualEntry,
  PayoutRecord,
  PurchaseRow,
  SupplierRule,
} from './schema'
import {
  fetchCloudState,
  isSupabaseConfigured,
  pushCloudState,
  type CloudCashbackPayload,
} from './supabase-sync'

export const LS_TX = 'cashback.transactions.v3'
export const LS_RULES = 'cashback.rules.v2'
export const LS_PAYOUTS = 'cashback.payouts.v1'
export const LS_SUPPLIERS = 'cashback.suppliers.v1'
export const LS_MANUAL_ENTRIES = 'cashback.manual-entries.v1'
export const LS_SUPPLIER_CONTACTS = 'cashback.supplier-contacts.v1'
const LS_ACCURATE_SYNC = 'cashback.accurate-sync.v1'

/** Nama lama di Data Supplier -> nama format Aturan/Ketentuan (irisan kedua daftar). */
export const SUPPLIER_RENAMES: Record<string, string> = {
  'PT. DGIP': 'DGIP (PT. DISTRIBUTOR GADGET INDONESIA)',
  'MEGATECH PART (Sparepart)': 'MEGATECH',
  'MULYA PONSEL KARAWANG (MP KARAWANG)': 'MULIA PONSEL',
  'NEXLINK BERSAMA NUSANTARA': 'NEXLINK',
  'PT Indigital Trading (Mtech & NYK)': 'PT INDIGITAL TRADING - MTECH, NYK',
  'PT OASE TEKNOLOGI ASIA BANDUNG': 'PT OASE TEKNOLOGI ASIA BANDUNG (OLIKE)',
  'PT WOOK GLOBAL TECHNOLOGY': 'PT. WOOK GLOBAL TECHNOLOGY (ROBOT-VIVAN-GAMEN)',
  'TECHNOGROSIR (Laptop Windows)': 'TECHNOGROSIR',
  'VGEN (Storage & Aksesoris)': 'VGEN INDONESIA',
  'WIJAYA (Laptop Windows)': 'WIJAYA COMPUTER',
}

function renamedSupplier(name: string): string {
  return SUPPLIER_RENAMES[name] ?? name
}

export type SupplierContact = {
  /** Owner / PIC */
  pic: string
  phone: string
  email: string
  /** Kategori / jenis supplier dari file Excel */
  category?: string
  address?: string
  upping?: string
  murni?: string
  lainnya?: string
  rewardForm?: string
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage penuh / tidak tersedia: abaikan, state tetap jalan di memori
  }
}

type Updater<T> = T | ((prev: T) => T)
const resolve = <T,>(u: Updater<T>, prev: T): T =>
  typeof u === 'function' ? (u as (p: T) => T)(prev) : u

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error'

function migrateRules(rules: SupplierRule[]): SupplierRule[] {
  return rules.map((r) => {
    if (r.id === 'boss-persen' && !r.trancheNominal) {
      return { ...r, trancheNominal: 100000000 }
    }
    if (r.id === 'technogrosir-fixed' && r.minHarga === undefined) {
      return {
        ...r,
        minHarga: 1000000,
        catatan: r.catatan ?? 'Harga item minimal Rp1.000.000',
      }
    }
    return r
  })
}

type CashbackState = {
  transactions: PurchaseRow[]
  rules: SupplierRule[]
  payouts: PayoutRecord[]
  suppliers: string[]
  /** Catatan outstanding manual (dimulai kosong, ditambah lewat form di halaman Outstanding Manual). */
  manualEntries: ManualEntry[]
  /** Kontak per supplier: PIC, WA/telepon, email. */
  supplierContacts: Record<string, SupplierContact>
  /** Metadata sinkronisasi Accurate per kode cabang. */
  accurateSync: Record<string, AccurateSyncMeta>
  syncStatus: SyncStatus
  syncError: string | null
  pullFromCloud: () => Promise<void>
  pushToCloud: () => Promise<void>
  setTransactions: (u: Updater<PurchaseRow[]>) => void
  setRules: (u: Updater<SupplierRule[]>) => void
  setPayouts: (u: Updater<PayoutRecord[]>) => void
  addSupplier: (name: string) => void
  removeSupplier: (name: string) => void
  addManualEntry: (entry: Omit<ManualEntry, 'id'>) => void
  removeManualEntry: (id: string) => void
  setSupplierContact: (name: string, contact: SupplierContact | null) => void
  setAccurateSyncMeta: (branchCode: string, meta: AccurateSyncMeta) => void
}

let pushTimer: ReturnType<typeof setTimeout> | null = null

export const useCashbackStore = create<CashbackState>()((set, get) => {
  const snapshot = (): CloudCashbackPayload => ({
    transactions: get().transactions,
    rules: get().rules,
    payouts: get().payouts,
    suppliers: get().suppliers,
    manualEntries: get().manualEntries,
    supplierContacts: get().supplierContacts,
    accurateSync: get().accurateSync,
  })

  const schedulePush = () => {
    if (!isSupabaseConfigured()) return
    if (pushTimer) clearTimeout(pushTimer)
    set({ syncStatus: 'syncing', syncError: null })
    pushTimer = setTimeout(async () => {
      try {
        await pushCloudState(snapshot())
        set({ syncStatus: 'synced', syncError: null })
      } catch (e) {
        set({
          syncStatus: 'error',
          syncError: e instanceof Error ? e.message : 'Gagal sinkron ke Supabase',
        })
      }
    }, 500)
  }

  return {
    // Kosong di awal — data transaksi hanya dari Import Excel (tanpa data contoh bawaan)
    transactions: load(LS_TX, [] as PurchaseRow[]),
    rules: migrateRules(load(LS_RULES, DEFAULT_RULES)),
    payouts: load(LS_PAYOUTS, [] as PayoutRecord[]),
    suppliers: [
      ...new Set(load(LS_SUPPLIERS, [] as string[]).map(renamedSupplier)),
    ],
    manualEntries: load(LS_MANUAL_ENTRIES, [] as ManualEntry[]).map((e) => ({
      ...e,
      supplier: renamedSupplier(e.supplier),
    })),
    // Profil supplier awal digabungkan dengan yang tersimpan (data user yang sudah diedit menang).
    // Key lama (format Data Supplier) dimigrasi ke nama format Aturan; nama lama dibuang (tidak dobel).
    supplierContacts: (() => {
      const loaded = load(LS_SUPPLIER_CONTACTS, {} as Record<string, SupplierContact>)
      const migrated: Record<string, SupplierContact> = {}
      // Nama yang sudah format baru (atau tidak ikut rename) dipertahankan apa adanya:
      for (const [name, contact] of Object.entries(loaded)) {
        if (renamedSupplier(name) === name) migrated[name] = contact
      }
      // Nama lama dipindah ke nama baru hanya bila nama baru belum ada (editan user menang):
      for (const [name, contact] of Object.entries(loaded)) {
        const bar = renamedSupplier(name)
        if (bar !== name && !(bar in migrated)) migrated[bar] = contact
      }
      try {
        localStorage.setItem(LS_SUPPLIER_CONTACTS, JSON.stringify(migrated))
      } catch {
        // abaikan bila storage tidak tersedia
      }
      return { ...SEED_SUPPLIER_PROFILES, ...migrated }
    })(),
    accurateSync: load(LS_ACCURATE_SYNC, {} as Record<string, AccurateSyncMeta>),
    syncStatus: isSupabaseConfigured() ? 'syncing' : 'local',
    syncError: null,
    pullFromCloud: async () => {
      if (!isSupabaseConfigured()) return
      set({ syncStatus: 'syncing', syncError: null })
      try {
        const cloud = await fetchCloudState()
        if (cloud) {
          const nextRules = migrateRules(cloud.rules.length ? cloud.rules : DEFAULT_RULES)
          const nextContacts = { ...SEED_SUPPLIER_PROFILES, ...cloud.supplierContacts }
          save(LS_TX, cloud.transactions)
          save(LS_RULES, nextRules)
          save(LS_PAYOUTS, cloud.payouts)
          save(LS_SUPPLIERS, cloud.suppliers)
          save(LS_MANUAL_ENTRIES, cloud.manualEntries)
          save(LS_SUPPLIER_CONTACTS, nextContacts)
          if (cloud.accurateSync) save(LS_ACCURATE_SYNC, cloud.accurateSync)
          set({
            transactions: cloud.transactions,
            rules: nextRules,
            payouts: cloud.payouts,
            suppliers: cloud.suppliers,
            manualEntries: cloud.manualEntries,
            supplierContacts: nextContacts,
            accurateSync: cloud.accurateSync ?? get().accurateSync,
            syncStatus: 'synced',
            syncError: null,
          })
        } else {
          // Cloud masih kosong: unggah data lokal saat ini agar device lain langsung dapat
          await pushCloudState(snapshot())
          set({ syncStatus: 'synced', syncError: null })
        }
      } catch (e) {
        set({
          syncStatus: 'error',
          syncError: e instanceof Error ? e.message : 'Gagal memuat dari Supabase',
        })
      }
    },
    pushToCloud: async () => {
      if (!isSupabaseConfigured()) return
      set({ syncStatus: 'syncing', syncError: null })
      try {
        await pushCloudState(snapshot())
        set({ syncStatus: 'synced', syncError: null })
      } catch (e) {
        set({
          syncStatus: 'error',
          syncError: e instanceof Error ? e.message : 'Gagal menyimpan ke Supabase',
        })
      }
    },
    setTransactions: (u) => {
      const next = resolve(u, get().transactions)
      save(LS_TX, next)
      set({ transactions: next })
      schedulePush()
    },
    setRules: (u) => {
      const next = resolve(u, get().rules)
      save(LS_RULES, next)
      set({ rules: next })
      schedulePush()
    },
    setPayouts: (u) => {
      const next = resolve(u, get().payouts)
      save(LS_PAYOUTS, next)
      set({ payouts: next })
      schedulePush()
    },
    addSupplier: (name) => {
      const clean = name.trim().toUpperCase()
      if (!clean) return
      const prev = get().suppliers
      if (prev.some((s) => s.toUpperCase() === clean)) return
      const next = [...prev, clean]
      save(LS_SUPPLIERS, next)
      set({ suppliers: next })
      schedulePush()
    },
    addManualEntry: (entry) => {
      const next = [
        { ...entry, nominal: Math.max(0, Math.round(entry.nominal) || 0), id: `manual-${Date.now()}` },
        ...get().manualEntries,
      ]
      save(LS_MANUAL_ENTRIES, next)
      set({ manualEntries: next })
      schedulePush()
    },
    removeManualEntry: (id) => {
      const next = get().manualEntries.filter((e) => e.id !== id)
      save(LS_MANUAL_ENTRIES, next)
      set({ manualEntries: next })
      schedulePush()
    },
    setSupplierContact: (name, contact) => {
      const next = { ...get().supplierContacts }
      if (contact) next[name] = contact
      else delete next[name]
      save(LS_SUPPLIER_CONTACTS, next)
      set({ supplierContacts: next })
      schedulePush()
    },
    removeSupplier: (name) => {
      const suppliers = get().suppliers.filter((s) => s !== name)
      save(LS_SUPPLIERS, suppliers)
      const contacts = { ...get().supplierContacts }
      delete contacts[name]
      save(LS_SUPPLIER_CONTACTS, contacts)
      const manualEntries = get().manualEntries.filter((e) => e.supplier !== name)
      save(LS_MANUAL_ENTRIES, manualEntries)
      set({ suppliers, supplierContacts: contacts, manualEntries })
      schedulePush()
    },
    setAccurateSyncMeta: (branchCode, meta) => {
      const next = { ...get().accurateSync, [branchCode]: meta }
      save(LS_ACCURATE_SYNC, next)
      set({ accurateSync: next })
      schedulePush()
    },
  }
})

// Tarik data terbaru dari Supabase saat aplikasi pertama kali dibuka
if (typeof window !== 'undefined' && isSupabaseConfigured()) {
  void useCashbackStore.getState().pullFromCloud()
}

/** Semua nama supplier dikenal: dari transaksi, aturan, kontak/profil, dan yang ditambah manual. */
export function knownSuppliers(
  transactions: PurchaseRow[],
  rules: SupplierRule[],
  suppliers: string[],
  contacts?: Record<string, unknown>
): string[] {
  return [
    ...new Set([
      ...suppliers,
      ...Object.keys(contacts ?? {}),
      ...transactions.map((t) => t.pemasok),
      ...rules.map((r) => r.pemasok),
    ]),
  ].sort()
}
