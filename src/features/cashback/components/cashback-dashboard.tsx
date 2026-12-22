import { useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  HandCoins,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Upload,
  Wallet,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  describeRules,
  enrichRows,
  formatDateID,
  formatIDR,
  rowKey,
  supplierInitials,
} from '../data/calculation'
import {
  applyAccurateDiff,
  closedPeriods,
  diffPeriodTransactions,
  fetchAccurateBranches,
  fetchAccurateInvoicesByIds,
  fetchAccuratePeriodIndex,
  fetchAccuratePeriodRows,
  fetchAccurateUpdatedRows,
  periodLabel,
  remapPayoutRowKeys,
  rowBelongsToBranch,
  type AccurateBranch,
  type AccurateDiff,
} from '../data/accurate'
import { downloadTransactionsExcel, parsePurchaseExcel } from '../data/excel'
import {
  allocateClaimAmount,
  buildPaidDetail,
  claimIdOfPayout,
  disbursementEvents,
  type PaidMonthGroup,
  type PaidSupplierGroup,
} from '../data/paid-detail'
import type { AccurateSyncMeta, PayoutRecord, PurchaseRow } from '../data/schema'
import { knownSuppliers, useCashbackStore } from '../data/store'
import { CashbackPageShell } from './cashback-page-shell'
import { DateInput } from './date-input'
import { SectionEyebrow } from './section-eyebrow'

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
  className = 'w-full bg-background',
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  options: string[]
  className?: string
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value='all'>Semua {placeholder}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

const SHORT_MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

type SupplierSummaryRow = {
  key: string
  nama: string
  ym?: string
  ruleText: string
  ruleCount: number
  manual: number
  outstanding: number
  bisaKlaim: number
  clear: number
  downloadRows: number
}

type BranchPullStatusKind = 'waiting' | 'pulling' | 'applying' | 'done' | 'failed' | 'anomaly'

type AccurateProblemGroup = {
  branchCode: string
  branchLabel: string
  period: string
  ids: number[]
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-')
  return `${MONTH_NAMES_ID[Number(m) - 1] ?? m} ${y}`
}

function shortMonthLabel(ym: string): string {
  const [y, m] = ym.split('-')
  return `${SHORT_MONTH_NAMES_ID[Number(m) - 1] ?? m} ${y}`
}

/** Label bulan tanggal dicairkan; ym 'unknown' = record tanpa tanggal cair. */
function paidMonthLabel(ym: string): string {
  return ym === 'unknown' ? 'Tanpa Tanggal Cair' : monthLabel(ym)
}

function paidShortMonthLabel(ym: string): string {
  return ym === 'unknown' ? 'Tanpa-Tanggal' : shortMonthLabel(ym)
}

type CairFilter = 'all' | 'belum' | 'sudah'

/** Supplier cair sebagian (clear > 0 dan outstanding > 0) masuk kedua tab. */
function matchesCairFilter(
  s: { outstanding: number; clear: number },
  filter: CairFilter
): boolean {
  if (filter === 'belum') return s.outstanding > 0
  if (filter === 'sudah') return s.clear > 0
  return true
}

export function CashbackDashboard() {
  const transactions = useCashbackStore((s) => s.transactions)
  const rules = useCashbackStore((s) => s.rules)
  const payouts = useCashbackStore((s) => s.payouts)
  const suppliersManual = useCashbackStore((s) => s.suppliers)
  const manualEntries = useCashbackStore((s) => s.manualEntries)
  const contacts = useCashbackStore((s) => s.supplierContacts)
  const setTransactions = useCashbackStore((s) => s.setTransactions)
  const setPayouts = useCashbackStore((s) => s.setPayouts)
  const accurateSync = useCashbackStore((s) => s.accurateSync)
  const setAccurateSyncMeta = useCashbackStore((s) => s.setAccurateSyncMeta)

  const [query, setQuery] = useState('')
  const [cabang, setCabang] = useState('all')
  const [pemasok, setPemasok] = useState('all')
  const [statusBayar, setStatusBayar] = useState('all')
  const [statusCb, setStatusCb] = useState('all')
  const [periode, setPeriode] = useState('all')
  const [showNoRule, setShowNoRule] = useState(false)
  // Tab status pencairan di bawah tab bulan: supplier cair sebagian masuk keduanya
  // (sudah pernah cair > Rp0 dan masih ada outstanding > Rp0).
  const [cairFilter, setCairFilter] = useState<'all' | 'belum' | 'sudah'>('all')

  const [payoutDate, setPayoutDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [payoutMethod, setPayoutMethod] = useState('Transfer')
  const [payoutNote, setPayoutNote] = useState('')

  const [importPreview, setImportPreview] = useState<PurchaseRow[] | null>(null)
  const [importing, setImporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [accurateBranches, setAccurateBranches] = useState<AccurateBranch[]>([])
  const [accurateBusy, setAccurateBusy] = useState('')
  const [accuratePreview, setAccuratePreview] = useState<{
    diffs: AccurateDiff[]
    mergedTransactions: PurchaseRow[]
    mergedPayouts: PayoutRecord[]
    branchCode?: string
    branchLabel?: string
    metaToApply?: AccurateSyncMeta
  } | null>(null)
  const [branchStatuses, setBranchStatuses] = useState<
    Record<string, { status: BranchPullStatusKind; detail?: string }>
  >({})
  const [accurateProblems, setAccurateProblems] = useState<AccurateProblemGroup[]>([])
  const [accurateFailedBranches, setAccurateFailedBranches] = useState<AccurateBranch[]>([])
  const [showBaseline, setShowBaseline] = useState(false)
  const [baselineAtLocal, setBaselineAtLocal] = useState(() => {
    const d = new Date()
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
    return d.toISOString().slice(0, 16)
  })
  const [baselinePeriods, setBaselinePeriods] = useState<string[]>(() => closedPeriods())

  const enriched = useMemo(
    () => enrichRows(transactions, rules, payouts),
    [transactions, rules, payouts]
  )

  const cabangOptions = useMemo(
    () => [...new Set(transactions.map((x) => x.cabang))].sort(),
    [transactions]
  )
  const pemasokOptions = useMemo(
    () => [...new Set(transactions.map((x) => x.pemasok))].sort(),
    [transactions]
  )
  const periodeOptions = useMemo(
    () => [...new Set(transactions.map((x) => x.tanggal.slice(0, 7)))].sort().reverse(),
    [transactions]
  )

  // Semua filter di atas berlaku untuk kartu statistik dan rincian supplier.
  const base = useMemo(() => {
    const q = query.trim().toLowerCase()
    return enriched.filter((r) => {
      if (periode !== 'all' && !r.tanggal.startsWith(periode)) return false
      if (cabang !== 'all' && r.cabang !== cabang) return false
      if (pemasok !== 'all' && r.pemasok !== pemasok) return false
      if (statusBayar === 'Lunas' && !r.isLunas) return false
      if (statusBayar === 'Belum Lunas' && r.isLunas) return false
      if (statusCb !== 'all' && r.status !== statusCb) return false
      if (
        q &&
        !`${r.pemasok} ${r.faktur} ${r.kodeBarang} ${r.namaBarang} ${r.cabang}`.toLowerCase().includes(q)
      )
        return false
      return true
    })
  }, [enriched, periode, cabang, pemasok, statusBayar, statusCb, query])

  const stats = useMemo(() => {
    const eligibleRows = base.filter((r) => r.status === 'eligible')
    const paidRows = base.filter((r) => r.status === 'paid')
    const pendingRows = base.filter((r) => r.status === 'pending')
    const eligible = eligibleRows.reduce((a, r) => a + r.netClaimable, 0)
    const paid = paidRows.reduce((a, r) => a + r.paidAmount, 0)
    const pending = base.reduce((a, r) => a + r.amountPending, 0)
    return {
      eligible,
      eligibleQty: eligibleRows.reduce((a, r) => a + r.qty, 0),
      paid,
      paidQty: paidRows.reduce((a, r) => a + r.qty, 0),
      pending,
      pendingQty: pendingRows.reduce((a, r) => a + r.qty, 0),
      total: eligible + paid + pending,
    }
  }, [base])

  // Ringkasan per supplier PER BULAN: Outstanding / Bisa Klaim / Clear
  const supplierSummaries = useMemo(() => {
    const names = knownSuppliers(transactions, rules, suppliersManual, contacts)
    const months = [
      ...new Set([
        ...transactions.map((x) => x.tanggal.slice(0, 7)),
        ...manualEntries.map((e) => e.tanggal.slice(0, 7)),
      ]),
    ].sort()
    const out: {
      key: string
      nama: string
      ym: string
      ruleText: string
      ruleCount: number
      manual: number
      outstanding: number
      bisaKlaim: number
      eligibleCount: number
      eligibleQty: number
      clear: number
      downloadRows: number
      hasData: boolean
    }[] = []
    for (const nama of names) {
      const myRules = rules.filter((r) => r.pemasok === nama)
      for (const ym of months) {
        const mine = base.filter(
          (r) => r.pemasok === nama && r.tanggal.startsWith(ym)
        )
        const eligibleRows = mine.filter((r) => r.status === 'eligible')
        const bisaKlaim = eligibleRows.reduce((a, r) => a + r.netClaimable, 0)
        const pendingAmt = mine.reduce((a, r) => a + r.amountPending, 0)
        const clear = mine.reduce((a, r) => a + r.paidAmount, 0)
        const downloadRows = enriched.filter(
          (r) =>
            r.pemasok === nama &&
            r.tanggal.startsWith(ym) &&
            r.isLunas &&
            r.netClaimable > 0 &&
            (cabang === 'all' || r.cabang === cabang)
        ).length
        const manual = manualEntries
          .filter((e) => e.supplier === nama && e.tanggal.startsWith(ym))
          .reduce((a, e) => a + e.nominal, 0)
        if (!mine.length && !manual) continue
        out.push({
          key: `${nama}|${ym}`,
          nama,
          ym,
          ruleText: describeRules(myRules),
          ruleCount: myRules.length,
          manual,
          outstanding: bisaKlaim + pendingAmt + manual,
          bisaKlaim,
          eligibleCount: eligibleRows.length,
          eligibleQty: eligibleRows.reduce((a, r) => a + r.qty, 0),
          clear,
          downloadRows,
          hasData: mine.length > 0,
        })
      }
    }
    return out.sort(
      (a, b) => b.ym.localeCompare(a.ym) || b.outstanding - a.outstanding
    )
  }, [base, enriched, cabang, transactions, rules, suppliersManual, manualEntries, contacts])

  // Kelompokkan ringkasan supplier per bulan (bulan terbaru di atas)
  const supplierGroups = useMemo(() => {
    const byYm = new Map<string, typeof supplierSummaries>()
    for (const s of supplierSummaries) {
      const arr = byYm.get(s.ym) ?? []
      arr.push(s)
      byYm.set(s.ym, arr)
    }
    return [...byYm.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([ym, rows]) => ({
        ym,
        rows,
        outstanding: rows.reduce((a, r) => a + r.outstanding, 0),
        bisaKlaim: rows.reduce((a, r) => a + r.bisaKlaim, 0),
        clear: rows.reduce((a, r) => a + r.clear, 0),
      }))
  }, [supplierSummaries])

  // Tab "Semua": gabungan semua bulan per supplier (hanya lihat, tanpa aksi)
  const supplierAllRows = useMemo<SupplierSummaryRow[]>(() => {
    const byName = new Map<string, SupplierSummaryRow>()
    for (const s of supplierSummaries) {
      const cur =
        byName.get(s.nama) ??
        {
          key: s.nama,
          nama: s.nama,
          ruleText: s.ruleText,
          ruleCount: s.ruleCount,
          manual: 0,
          outstanding: 0,
          bisaKlaim: 0,
          clear: 0,
          downloadRows: 0,
        }
      cur.manual += s.manual
      cur.outstanding += s.outstanding
      cur.bisaKlaim += s.bisaKlaim
      cur.clear += s.clear
      cur.downloadRows += s.downloadRows
      byName.set(s.nama, cur)
    }
    return [...byName.values()].sort((a, b) => b.outstanding - a.outstanding)
  }, [supplierSummaries])

  const allTotals = useMemo(
    () => ({
      outstanding: supplierAllRows.reduce((a, r) => a + r.outstanding, 0),
      bisaKlaim: supplierAllRows.reduce((a, r) => a + r.bisaKlaim, 0),
      clear: supplierAllRows.reduce((a, r) => a + r.clear, 0),
    }),
    [supplierAllRows]
  )

  const visibleAllRows = showNoRule
    ? supplierAllRows
    : supplierAllRows.filter((s) => s.ruleCount > 0 || s.manual > 0)
  const hiddenAllNoRuleCount = supplierAllRows.filter(
    (s) => s.ruleCount === 0 && s.manual === 0
  ).length
  const filteredAllRows = visibleAllRows.filter((s) => matchesCairFilter(s, cairFilter))

  const [pendingOpen, setPendingOpen] = useState(false)
  const [pendingSelection, setPendingSelection] = useState<{
    supplier: string
    ym: string
  } | null>(null)

  // Rincian pending per bulan -> supplier -> faktur (nominal faktur + cashback pending faktur)
  const pendingDetail = useMemo(() => {
    type FakturGroup = {
      key: string
      faktur: string
      cabang: string
      tanggal: string
      nominal: number
      cashbackPending: number
      units: number
    }
    const byMonth = new Map<
      string,
      {
        ym: string
        suppliers: { supplier: string; ym: string; total: number; fakturs: FakturGroup[] }[]
      }
    >()
    for (const r of base.filter((x) => x.amountPending > 0)) {
      const ym = r.tanggal.slice(0, 7)
      const month = byMonth.get(ym) ?? { ym, suppliers: [] }
      let sup = month.suppliers.find((s) => s.supplier === r.pemasok)
      if (!sup) {
        sup = { supplier: r.pemasok, ym, total: 0, fakturs: [] }
        month.suppliers.push(sup)
      }
      const fkey = `${r.faktur}|${r.cabang}|${r.tanggal}`
      let f = sup.fakturs.find((x) => x.key === fkey)
      if (!f) {
        f = {
          key: fkey,
          faktur: r.faktur,
          cabang: r.cabang,
          tanggal: r.tanggal,
          nominal: 0,
          cashbackPending: 0,
          units: 0,
        }
        sup.fakturs.push(f)
      }
      f.nominal += r.qty * r.harga
      f.cashbackPending += r.amountPending
      f.units += r.qty
      sup.total += r.amountPending
      byMonth.set(ym, month)
    }
    return [...byMonth.values()]
      .map((m) => ({
        ...m,
        suppliers: [...m.suppliers]
          .map((s) => ({
            ...s,
            fakturs: [...s.fakturs].sort(
              (a, b) => b.tanggal.localeCompare(a.tanggal) || a.faktur.localeCompare(b.faktur)
            ),
          }))
          .sort((a, b) => b.total - a.total),
      }))
      .sort((a, b) => a.ym.localeCompare(b.ym))
  }, [base])

  const pendingSelectedGroup =
    pendingDetail
      .flatMap((m) => m.suppliers)
      .find(
        (s) =>
          pendingSelection &&
          s.supplier === pendingSelection.supplier &&
          s.ym === pendingSelection.ym
      ) ?? null

  // Rincian sudah dicairkan per bulan TANGGAL DICAIRKAN (untuk cek pencapaian PIC per bulan cair).
  // Sengaja tidak ikut filter dashboard: filter Periode berbasis tanggal pembelian.
  const [paidOpen, setPaidOpen] = useState(false)
  const [paidSelection, setPaidSelection] = useState<{ supplier: string; ym: string } | null>(null)
  const [paidTabYm, setPaidTabYm] = useState<string | null>(null)
  const paidDetail = useMemo(
    () => buildPaidDetail(payouts, enriched, contacts),
    [payouts, enriched, contacts]
  )
  const paidSelectedGroup: PaidSupplierGroup | null =
    paidDetail
      .flatMap((m) => m.suppliers)
      .find(
        (s) => paidSelection && s.supplier === paidSelection.supplier && s.ym === paidSelection.ym
      ) ?? null
  const paidActiveMonth: PaidMonthGroup | null =
    paidDetail.find((m) => m.ym === (paidTabYm ?? paidDetail[0]?.ym)) ?? paidDetail[0] ?? null

  const [klaimSupplier, setKlaimSupplier] = useState<string | null>(null)
  const [claimAmount, setClaimAmount] = useState(0)
  const klaimTarget = supplierSummaries.find((s) => s.key === klaimSupplier) ?? null

  // Kelola klaim per transaksi (tombol pensil): list klaim -> klik 1 klaim -> edit semua
  // datanya (nominal, tanggal, metode, catatan) atau hapus klaim itu saja.
  const [kelolaSupplier, setKelolaSupplier] = useState<string | null>(null)
  const [kelolaClaimId, setKelolaClaimId] = useState<string | null>(null)
  const [editAmount, setEditAmount] = useState(0)
  const [editDate, setEditDate] = useState('')
  const [editMethod, setEditMethod] = useState('Transfer')
  const [editNote, setEditNote] = useState('')

  function supplierOfPayout(p: PayoutRecord): string {
    return (
      enriched.find((r) => r.rowKey === p.rowKey)?.pemasok ?? p.rowKey.split('|').pop() ?? ''
    )
  }

  function claimIdOf(p: PayoutRecord): string {
    return claimIdOfPayout(p)
  }

  type ClaimGroup = {
    claimId: string
    total: number
    tanggal: string
    metode: string
    catatan: string
    count: number
  }

  const kelolaClaims: ClaimGroup[] = useMemo(() => {
    if (!kelolaSupplier) return []
    const groups = new Map<string, ClaimGroup>()
    for (const p of payouts) {
      if (supplierOfPayout(p) !== kelolaSupplier) continue
      const cid = claimIdOf(p)
      const cur = groups.get(cid) ?? {
        claimId: cid,
        total: 0,
        tanggal: p.tanggalDicairkan,
        metode: p.metode,
        catatan: p.catatan,
        count: 0,
      }
      cur.total += p.amount
      cur.count += 1
      groups.set(cid, cur)
    }
    return [...groups.values()].sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kelolaSupplier, payouts, enriched])

  const editingClaim = kelolaClaims.find((c) => c.claimId === kelolaClaimId) ?? null

  // Bulan-bulan asal klaim yang sedang diedit (alokasi edit tidak boleh lintas bulan klaim lain)
  const editingClaimMonths = useMemo(() => {
    if (!kelolaClaimId) return new Set<string>()
    const months = new Set<string>()
    for (const p of payouts) {
      if (claimIdOf(p) !== kelolaClaimId) continue
      const row = enriched.find((r) => r.rowKey === p.rowKey)
      if (row) months.add(row.tanggal.slice(0, 7))
    }
    return months
  }, [kelolaClaimId, payouts, enriched])

  // Maksimal nominal untuk klaim yang sedang diedit: sisa setelah klaim lain, dalam bulan klaim tsb.
  const editMax = useMemo(() => {
    if (!kelolaSupplier || !kelolaClaimId) return 0
    const paidByOthers = new Map<string, number>()
    for (const p of payouts) {
      if (claimIdOf(p) === kelolaClaimId) continue
      paidByOthers.set(p.rowKey, (paidByOthers.get(p.rowKey) ?? 0) + p.amount)
    }
    return enriched
      .filter(
        (r) =>
          r.pemasok === kelolaSupplier &&
          editingClaimMonths.has(r.tanggal.slice(0, 7))
      )
      .reduce((a, r) => a + Math.max(0, r.amountClaimable - (paidByOthers.get(r.rowKey) ?? 0)), 0)
  }, [kelolaSupplier, kelolaClaimId, payouts, enriched, editingClaimMonths])

  // Daftar klaim dikelompokkan per bulan tanggal cair
  const kelolaClaimGroups = useMemo(() => {
    const byYm = new Map<string, ClaimGroup[]>()
    for (const c of kelolaClaims) {
      const ym = c.tanggal.slice(0, 7)
      const arr = byYm.get(ym) ?? []
      arr.push(c)
      byYm.set(ym, arr)
    }
    return [...byYm.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([ym, claims]) => ({ ym, claims }))
  }, [kelolaClaims])

  function openEditClaim(claim: ClaimGroup) {
    setKelolaClaimId(claim.claimId)
    setEditAmount(claim.total)
    setEditDate(claim.tanggal)
    setEditMethod(claim.metode)
    setEditNote(claim.catatan)
  }

  function saveClaimEdit() {
    if (!kelolaSupplier || !kelolaClaimId) return
    const total = Math.round(editAmount)
    if (!(total > 0)) {
      toast.error('Nominal klaim harus lebih dari Rp0. Untuk menghapus, pakai Hapus Klaim.')
      return
    }
    // Nominal boleh melebihi hitungan sistem (bonus transfer); kelebihannya wajib dijelaskan di catatan.
    if (total > editMax && !editNote.trim()) {
      toast.error(
        `Nominal melebihi sisa hitungan sistem sebesar ${formatIDR(total - editMax)}. Catatan wajib diisi.`
      )
      return
    }
    const kept = payouts.filter((p) => claimIdOf(p) !== kelolaClaimId)
    const paidByOthers = new Map<string, number>()
    for (const p of kept) {
      paidByOthers.set(p.rowKey, (paidByOthers.get(p.rowKey) ?? 0) + p.amount)
    }
    const rows = enriched
      .filter(
        (r) =>
          r.pemasok === kelolaSupplier &&
          editingClaimMonths.has(r.tanggal.slice(0, 7)) &&
          r.amountClaimable - (paidByOthers.get(r.rowKey) ?? 0) > 0
      )
      .map((r) => ({
        rowKey: r.rowKey,
        available: r.amountClaimable - (paidByOthers.get(r.rowKey) ?? 0),
      }))
    const allocation = allocateClaimAmount(rows, total)
    const records: PayoutRecord[] = allocation.map((a, i) => ({
      id: `${a.rowKey}|${kelolaClaimId}|${i}`,
      claimId: kelolaClaimId,
      rowKey: a.rowKey,
      tanggalDicairkan: editDate || payoutDate,
      metode: editMethod,
      catatan: editNote,
      amount: a.amount,
      ...(a.bonus ? { bonus: true } : {}),
    }))
    if (!records.length) {
      // Tidak ada sisa hitungan yang bisa ditempeli bonus: tempelkan ke baris asal klaim ini.
      const original = payouts.find((p) => claimIdOf(p) === kelolaClaimId)
      if (!original) return
      records.push({
        id: `${original.rowKey}|${kelolaClaimId}|bonus`,
        claimId: kelolaClaimId,
        rowKey: original.rowKey,
        tanggalDicairkan: editDate || payoutDate,
        metode: editMethod,
        catatan: editNote,
        amount: total,
        bonus: true,
      })
    }
    setPayouts([...records, ...kept])
    setKelolaClaimId(null)
    toast.success(`Klaim diperbarui: ${formatIDR(total)}`)
  }

  function hapusKlaim() {
    if (!kelolaClaimId) return
    setPayouts((prev) => prev.filter((p) => claimIdOf(p) !== kelolaClaimId))
    setKelolaClaimId(null)
    toast.success('Klaim dihapus — nominalnya kembali bisa diklaim.')
  }

  function cairkanCustom(supplierName: string, ym: string, totalAmount: number) {
    const targets = base.filter(
      (r) =>
        r.pemasok === supplierName &&
        r.tanggal.startsWith(ym) &&
        r.status === 'eligible' &&
        r.netClaimable > 0
    )
    const claimId = `claim-${Date.now()}`
    const allocation = allocateClaimAmount(
      targets.map((r) => ({ rowKey: r.rowKey, available: r.netClaimable })),
      totalAmount
    )
    const records: PayoutRecord[] = allocation.map((a, i) => ({
      id: `${a.rowKey}|${claimId}|${i}`,
      claimId,
      rowKey: a.rowKey,
      tanggalDicairkan: payoutDate,
      metode: payoutMethod,
      catatan: payoutNote,
      amount: a.amount,
      ...(a.bonus ? { bonus: true } : {}),
    }))
    if (!records.length) return
    setPayouts((prev) => [...records, ...prev])
    toast.success(
      `${records.length} item dicairkan — ${formatIDR(records.reduce((a, r) => a + r.amount, 0))}`
    )
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setImporting(true)
    try {
      const rows = await parsePurchaseExcel(file)
      if (!rows.length) throw new Error('Tidak ada baris data terbaca.')
      setImportPreview(rows)
      toast.success(`${rows.length} baris terbaca dari ${file.name}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal membaca file.')
    } finally {
      setImporting(false)
    }
  }

  function applyImport() {
    if (!importPreview) return
    // Upload menggantikan semua data transaksi; riwayat klaim (payouts) sengaja tidak disentuh.
    const deduped = new Map<string, PurchaseRow>()
    for (const row of importPreview) {
      deduped.set(rowKey(row), row)
    }
    setTransactions([...deduped.values()])
    setImportPreview(null)
    if (fileRef.current) fileRef.current.value = ''
    toast.success(
      `Import selesai: ${deduped.size} transaksi menggantikan data sebelumnya. Riwayat klaim tetap tersimpan.`
    )
  }

  function setBranchStatus(code: string, status: BranchPullStatusKind, detail?: string) {
    setBranchStatuses((prev) => ({ ...prev, [code]: { status, detail } }))
  }

  function branchStatusMeta(kind: BranchPullStatusKind): {
    icon: React.ReactNode
    className: string
  } {
    switch (kind) {
      case 'pulling':
      case 'applying':
        return {
          icon: <Loader2 className='size-3.5 animate-spin' />,
          className:
            'border-orange-600/30 bg-orange-600/10 text-orange-700 dark:text-orange-400',
        }
      case 'done':
        return {
          icon: <CheckCircle2 className='size-3.5' />,
          className:
            'border-green-600/30 bg-green-600/10 text-green-700 dark:text-green-400',
        }
      case 'failed':
        return {
          icon: <X className='size-3.5' />,
          className: 'border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-400',
        }
      case 'anomaly':
        return {
          icon: <TriangleAlert className='size-3.5' />,
          className: 'border-amber-600/30 bg-amber-600/10 text-amber-700 dark:text-amber-400',
        }
      default:
        return {
          icon: <Clock3 className='size-3.5' />,
          className: 'border-border text-muted-foreground',
        }
    }
  }

  // Tarik Accurate: cabang ditarik paralel (maks. 6), diterapkan per cabang berurutan.
  // Periode ter-cover baseline Excel -> delta lastUpdate; belum ter-cover -> tarik penuh;
  // sweep ID mingguan untuk penghapusan. Cabang/faktur yang gagal diisolasi (retry parsial),
  // dan cabang beranomali berhenti untuk konfirmasi.
  async function pullAccurateAll() {
    const periods = closedPeriods()
    if (!periods.length) {
      toast.error('Belum ada bulan selesai yang bisa ditarik.')
      return
    }
    setAccurateBusy('Menghubungi Accurate…')
    setAccuratePreview(null)
    let stageContext = ''
    try {
      let branches = accurateBranches
      if (!branches.length) {
        branches = await fetchAccurateBranches()
        setAccurateBranches(branches)
      }
      if (!branches.length) {
        throw new Error(
          'Belum ada cabang Accurate terkonfigurasi di server. Set ACCURATE_SIGNATURE_SECRET dan ACCURATE_BRANCH_<CABANG>_API_TOKEN di Vercel (Secret), lalu redeploy.'
        )
      }

      const missingBaseline = branches.filter((b) => !accurateSync[b.code]?.lastSyncAt)
      if (missingBaseline.length) {
        setShowBaseline(true)
        toast.info(
          `Atur baseline Excel dulu untuk: ${missingBaseline.map((b) => b.label).join(', ')}.`
        )
        return
      }

      setBranchStatuses(
        Object.fromEntries(branches.map((b) => [b.code, { status: 'waiting' as const }]))
      )

      type PreparedBranch = {
        branch: AccurateBranch
        pullStartedAt: string
        sweepDue: boolean
        fullPeriods: Set<string>
        fullRowsByPeriod: Map<string, PurchaseRow[]>
        deltaByPeriod: Map<string, PurchaseRow[]>
        sweepRemovedByPeriod: Map<string, PurchaseRow[]>
        problems: AccurateProblemGroup[]
      }

      async function prepareBranch(branch: AccurateBranch): Promise<PreparedBranch> {
        setBranchStatus(branch.code, 'pulling', 'Sweep daftar faktur…')
        const meta = accurateSync[branch.code]
        const pullStartedAt = new Date().toISOString()
        const sweepDue =
          !meta.lastSweepAt ||
          Date.now() - new Date(meta.lastSweepAt).getTime() > 7 * 86400000
        const fullPeriods = new Set(periods.filter((p) => !meta.coveredPeriods.includes(p)))
        const sweepRemovedByPeriod = new Map<string, PurchaseRow[]>()
        const problems: AccurateProblemGroup[] = []

        if (sweepDue) {
          for (const period of periods) {
            stageContext = `${branch.label} · ${periodLabel(period)} (sweep)`
            setBranchStatus(branch.code, 'pulling', `Sweep ${periodLabel(period)}…`)
            setAccurateBusy(`${branch.label} · ${periodLabel(period)}: sweep daftar faktur…`)
            const index = await fetchAccuratePeriodIndex(branch.code, period)
            const accurateKeys = new Set(index.map((i) => `${i.transDate}|${i.number.trim()}`))
            const storedScoped = transactions.filter(
              (r) => r.tanggal.startsWith(period) && rowBelongsToBranch(r, branch.code)
            )
            const missing = storedScoped.filter(
              (r) => !accurateKeys.has(`${r.tanggal}|${r.faktur.trim()}`)
            )
            // Pengaman: sweep yang menandai >50% baris cabang sebagai hilang hampir pasti
            // karena format kunci tidak cocok — jangan hapus massal, tarik penuh periode itu.
            if (storedScoped.length && missing.length > storedScoped.length * 0.5) {
              fullPeriods.add(period)
            } else if (missing.length) {
              sweepRemovedByPeriod.set(period, missing)
            }
            const storedKeys = new Set(
              storedScoped.map((r) => `${r.tanggal}|${r.faktur.trim()}`)
            )
            if (
              meta.coveredPeriods.includes(period) &&
              index.some((i) => !storedKeys.has(`${i.transDate}|${i.number.trim()}`))
            ) {
              fullPeriods.add(period)
            }
          }
        }

        stageContext = `${branch.label} (delta)`
        const since = new Date(
          new Date(meta.lastSyncAt as string).getTime() - 86400000
        ).toISOString()
        const delta = await fetchAccurateUpdatedRows(branch.code, since, transactions, (p) => {
          setBranchStatus(branch.code, 'pulling', `${p.stage} ${p.done}/${p.total}`)
          setAccurateBusy(`${branch.label}: ${p.stage} ${p.done}/${p.total}`)
        })
        if (delta.problems.length) {
          problems.push({
            branchCode: branch.code,
            branchLabel: branch.label,
            period: '',
            ids: delta.problems.map((p) => p.id),
          })
        }
        const deltaByPeriod = new Map<string, PurchaseRow[]>()
        for (const row of delta.rows) {
          const p = row.tanggal.slice(0, 7)
          if (!periods.includes(p) || fullPeriods.has(p)) continue
          deltaByPeriod.set(p, [...(deltaByPeriod.get(p) ?? []), row])
        }

        const fullRowsByPeriod = new Map<string, PurchaseRow[]>()
        for (const period of [...fullPeriods].sort()) {
          stageContext = `${branch.label} · ${periodLabel(period)} (tarik penuh)`
          const full = await fetchAccuratePeriodRows(branch.code, period, transactions, (p) => {
            setBranchStatus(
              branch.code,
              'pulling',
              `${periodLabel(period)}: ${p.stage} ${p.done}/${p.total}`
            )
            setAccurateBusy(
              `${branch.label} · ${periodLabel(period)}: ${p.stage} ${p.done}/${p.total}`
            )
          })
          fullRowsByPeriod.set(period, full.rows)
          if (full.problems.length) {
            problems.push({
              branchCode: branch.code,
              branchLabel: branch.label,
              period,
              ids: full.problems.map((p) => p.id),
            })
          }
        }

        return {
          branch,
          pullStartedAt,
          sweepDue,
          fullPeriods,
          fullRowsByPeriod,
          deltaByPeriod,
          sweepRemovedByPeriod,
          problems,
        }
      }

      // Tarik cabang paralel maks. 6; kegagalan satu cabang tidak menggagalkan yang lain.
      const preparedList: (PreparedBranch | null)[] = new Array(branches.length).fill(null)
      const failedBranches: AccurateBranch[] = []
      let nextBranchIdx = 0
      async function branchWorker() {
        while (nextBranchIdx < branches.length) {
          const i = nextBranchIdx++
          const branch = branches[i]
          try {
            preparedList[i] = await prepareBranch(branch)
          } catch (e) {
            failedBranches.push(branch)
            preparedList[i] = null
            setBranchStatus(
              branch.code,
              'failed',
              e instanceof Error ? e.message : 'Gagal menarik'
            )
            stageContext = `${branch.label} gagal`
            setAccurateBusy(
              `${branch.label} gagal: ${e instanceof Error ? e.message : 'tidak diketahui'}`
            )
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(6, branches.length) }, branchWorker)
      )
      setAccurateFailedBranches(failedBranches)
      setAccurateProblems(preparedList.flatMap((p) => p?.problems ?? []))

      // Terapkan per cabang berurutan; anomali menghentikan proses untuk konfirmasi.
      let working = transactions
      let workingPayouts = payouts
      let totalAdded = 0
      let totalChanged = 0
      let totalRemoved = 0

      for (const prepared of preparedList) {
        if (!prepared) continue
        const { branch } = prepared
        setBranchStatus(branch.code, 'applying', 'Menerapkan…')
        const meta = accurateSync[branch.code]
        const affectedPeriods = [
          ...new Set([
            ...prepared.fullPeriods,
            ...prepared.deltaByPeriod.keys(),
            ...prepared.sweepRemovedByPeriod.keys(),
          ]),
        ].sort()

        let branchWorking = working
        let branchPayouts = workingPayouts
        const branchDiffs: AccurateDiff[] = []
        for (const period of affectedPeriods) {
          const isFull = prepared.fullPeriods.has(period)
          const incoming = isFull
            ? (prepared.fullRowsByPeriod.get(period) ?? [])
            : (prepared.deltaByPeriod.get(period) ?? [])
          const diff = diffPeriodTransactions(
            branchWorking,
            incoming,
            period,
            new Set(branchPayouts.map((p) => p.rowKey)),
            [branch.code],
            !isFull
          )
          for (const r of prepared.sweepRemovedByPeriod.get(period) ?? []) {
            if (diff.removed.includes(r) || diff.removedKept.includes(r)) continue
            if (branchPayouts.some((p) => p.rowKey === rowKey(r))) diff.removedKept.push(r)
            else diff.removed.push(r)
          }
          branchDiffs.push(diff)
          branchWorking = applyAccurateDiff(branchWorking, diff)
          branchPayouts = remapPayoutRowKeys(branchPayouts, diff.changed)
        }

        const branchProblems = prepared.problems
        const problemPeriods = new Set(
          branchProblems.map((g) => g.period).filter(Boolean)
        )
        const newMeta: AccurateSyncMeta = {
          // lastSyncAt tidak dimajukan bila masih ada faktur gagal: tarikan berikutnya
          // dengan filter lastUpdate akan menangkapnya lagi.
          lastSyncAt: branchProblems.length ? meta.lastSyncAt : prepared.pullStartedAt,
          coveredPeriods: [
            ...new Set([
              ...meta.coveredPeriods,
              ...[...prepared.fullPeriods].filter((p) => !problemPeriods.has(p)),
            ]),
          ].sort(),
          lastSweepAt: prepared.sweepDue ? prepared.pullStartedAt : meta.lastSweepAt,
        }

        const hasAnomaly = branchDiffs.some(
          (d) => d.removedKept.length > 0 || d.changed.some((c) => c.hasPayout)
        )
        if (hasAnomaly) {
          setBranchStatus(branch.code, 'anomaly', 'perlu konfirmasi')
          setAccuratePreview({
            diffs: branchDiffs,
            mergedTransactions: branchWorking,
            mergedPayouts: branchPayouts,
            branchCode: branch.code,
            branchLabel: branch.label,
            metaToApply: newMeta,
          })
          toast.warning(
            `${branch.label}: ada anomali — tinjau preview lalu terapkan untuk melanjutkan.`
          )
          return
        }

        working = branchWorking
        workingPayouts = branchPayouts
        setTransactions(working)
        setPayouts(workingPayouts)
        setAccurateSyncMeta(branch.code, newMeta)
        setBranchStatus(branch.code, 'done', branchDiffs.length
          ? `+${branchDiffs.reduce((a, d) => a + d.added.length, 0)} baru · ${branchDiffs.reduce((a, d) => a + d.changed.length, 0)} berubah · ${branchDiffs.reduce((a, d) => a + d.removed.length, 0)} hilang${prepared.problems.length ? ` · ${prepared.problems.reduce((a, g) => a + g.ids.length, 0)} gagal` : ''}`
          : 'tidak ada perubahan')
        for (const d of branchDiffs) {
          totalAdded += d.added.length
          totalChanged += d.changed.length
          totalRemoved += d.removed.length
        }
      }

      if (failedBranches.length || preparedList.some((p) => p?.problems.length)) {
        toast.warning(
          `Selesai sebagian: +${totalAdded} baru, ${totalChanged} berubah, ${totalRemoved} dihapus. Ada yang gagal — pakai tombol Muat Ulang.`
        )
      } else {
        toast.success(
          `Accurate diperbarui: +${totalAdded} baru, ${totalChanged} berubah, ${totalRemoved} dihapus.`
        )
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menarik data Accurate.'
      toast.error(stageContext ? `${stageContext} — ${msg}` : msg)
    } finally {
      setAccurateBusy('')
    }
  }

  function applyAccurateAll() {
    if (!accuratePreview) return
    setTransactions(accuratePreview.mergedTransactions)
    setPayouts(accuratePreview.mergedPayouts)
    if (accuratePreview.branchCode && accuratePreview.metaToApply) {
      setAccurateSyncMeta(accuratePreview.branchCode, accuratePreview.metaToApply)
    }
    const totals = accuratePreview.diffs.reduce(
      (acc, d) => ({
        added: acc.added + d.added.length,
        changed: acc.changed + d.changed.length,
        removed: acc.removed + d.removed.length,
      }),
      { added: 0, changed: 0, removed: 0 }
    )
    toast.success(
      `${accuratePreview.branchLabel ?? 'Accurate'} diterapkan: +${totals.added} baru, ${totals.changed} berubah, ${totals.removed} dihapus. Klik Tarik Accurate lagi untuk cabang berikutnya.`
    )
    setAccuratePreview(null)
  }

  async function retryAccurateFailed() {
    if (accurateBusy) return
    setAccurateBusy('Memuat ulang yang gagal…')
    const retryStartedAt = new Date().toISOString()
    try {
      let working = transactions
      let workingPayouts = payouts
      const remaining: AccurateProblemGroup[] = []

      const byBranch = new Map<
        string,
        { label: string; ids: number[]; periods: Set<string> }
      >()
      for (const g of accurateProblems) {
        const cur = byBranch.get(g.branchCode) ?? {
          label: g.branchLabel,
          ids: [],
          periods: new Set<string>(),
        }
        cur.ids.push(...g.ids)
        if (g.period) cur.periods.add(g.period)
        byBranch.set(g.branchCode, cur)
      }

      for (const [code, grp] of byBranch) {
        setBranchStatus(code, 'pulling', 'Muat ulang faktur gagal…')
        const { rows, problems } = await fetchAccurateInvoicesByIds(code, grp.ids, working, (p) => {
          setBranchStatus(code, 'pulling', `${p.stage} ${p.done}/${p.total}`)
          setAccurateBusy(`${grp.label}: ${p.stage} ${p.done}/${p.total}`)
        })
        setBranchStatus(
          code,
          problems.length ? 'failed' : 'done',
          problems.length ? `${problems.length} masih gagal` : 'dimuat ulang'
        )
        const periodsInRows = [...new Set(rows.map((r) => r.tanggal.slice(0, 7)))].sort()
        for (const period of periodsInRows) {
          const diff = diffPeriodTransactions(
            working,
            rows.filter((r) => r.tanggal.startsWith(period)),
            period,
            new Set(workingPayouts.map((p) => p.rowKey)),
            [code],
            true
          )
          working = applyAccurateDiff(working, diff)
          workingPayouts = remapPayoutRowKeys(workingPayouts, diff.changed)
        }
        if (problems.length) {
          remaining.push({
            branchCode: code,
            branchLabel: grp.label,
            period: [...grp.periods][0] ?? '',
            ids: problems.map((p) => p.id),
          })
        } else {
          const meta = accurateSync[code]
          if (meta) {
            setAccurateSyncMeta(code, {
              ...meta,
              lastSyncAt: retryStartedAt,
              coveredPeriods: [...new Set([...meta.coveredPeriods, ...grp.periods])].sort(),
            })
          }
        }
      }

      setTransactions(working)
      setPayouts(workingPayouts)
      setAccurateProblems(remaining)

      if (accurateFailedBranches.length) {
        setAccurateFailedBranches([])
        setAccurateBusy('')
        await pullAccurateAll()
        return
      }
      toast.success(
        remaining.length
          ? 'Sebagian masih gagal — tombol Muat Ulang tetap tersedia.'
          : 'Muat ulang selesai, semua faktur gagal berhasil ditarik.'
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal memuat ulang.')
    } finally {
      setAccurateBusy('')
    }
  }

  async function openBaseline() {
    setShowBaseline(true)
    if (!accurateBranches.length) {
      try {
        setAccurateBranches(await fetchAccurateBranches())
      } catch {
        // Daftar cabang gagal dimuat; kartu tetap tampil dengan pesan konfigurasi.
      }
    }
  }

  function saveBaseline() {
    const at = new Date(baselineAtLocal)
    if (Number.isNaN(at.getTime())) {
      toast.error('Waktu baseline tidak valid.')
      return
    }
    // Simpan eksplisit selalu menimpa metadata cabang terkonfigurasi (reset baseline disengaja,
    // misalnya setelah import ulang Excel) — delta berikutnya dihitung dari waktu ini lagi.
    const targets = accurateBranches
    if (!targets.length) {
      setShowBaseline(false)
      return
    }
    for (const b of targets) {
      setAccurateSyncMeta(b.code, {
        lastSyncAt: at.toISOString(),
        coveredPeriods: [...baselinePeriods].sort(),
        lastSweepAt: null,
      })
    }
    setShowBaseline(false)
    toast.success(
      `Baseline Excel tersimpan untuk ${targets.map((b) => b.label).join(', ')}. Klik Tarik Accurate untuk verifikasi & delta pertama.`
    )
  }

  const [downloading, setDownloading] = useState(false)

  /** Download Excel cashback lunas satu supplier (file per supplier, sheet per periode),
   *  format "Cashback bisa diklaim · SUPPLIER · Periode". Mengikuti filter periode/cabang. */
  async function downloadLunas(supplierName: string, ym: string) {
    const rows = enriched.filter(
      (r) =>
        r.pemasok === supplierName &&
        r.tanggal.startsWith(ym) &&
        r.isLunas &&
        r.netClaimable > 0 &&
        (cabang === 'all' || r.cabang === cabang)
    )
    if (!rows.length) {
      toast.error(`Tidak ada cashback lunas ${supplierName} yang bisa diklaim untuk filter saat ini.`)
      return
    }
    setDownloading(true)
    try {
      const { Workbook } = await import('exceljs')
      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const periodLabel = (ym: string) => {
        const [y, m] = ym.split('-')
        return `${MONTHS[Number(m) - 1]} ${y}`
      }
      const slug = (s: string) =>
        s.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')

      // Satu supplier per file — kelompokkan per periode saja
      const groups = new Map<string, { supplier: string; ym: string; rows: typeof rows }>()
      for (const r of rows) {
        const ym = r.tanggal.slice(0, 7)
        const cur = groups.get(ym) ?? { supplier: supplierName, ym, rows: [] }
        cur.rows.push(r)
        groups.set(ym, cur)
      }
      const groupList = [...groups.values()].sort((a, b) => a.ym.localeCompare(b.ym))

      const wb = new Workbook()
      for (const g of groupList) {
        const label = periodLabel(g.ym)
        const ws = wb.addWorksheet(label)
        ws.columns = [
          { width: 28 },
          { width: 18 },
          { width: 52 },
          { width: 12 },
          { width: 15 },
          { width: 18 },
          { width: 18 },
        ]
        ws.mergeCells('A1:G1')
        const titleCell = ws.getCell('A1')
        titleCell.value = `Cashback bisa diklaim · ${g.supplier} · ${label}`
        titleCell.font = { size: 14, bold: true, color: { argb: 'FF1F2937' } }
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
        ws.getRow(1).height = 26

        ws.getRow(2).values = [
          'Cabang',
          'Tanggal Pembelian',
          'Daftar Item',
          'Jumlah Item',
          'Harga Satuan',
          'Besaran Cashback',
          'Total Cashback',
        ]

        const sorted = [...g.rows].sort(
          (a, b) =>
            a.cabang.localeCompare(b.cabang) ||
            b.tanggal.localeCompare(a.tanggal) ||
            a.namaBarang.localeCompare(b.namaBarang)
        )
        let total = 0
        const fakturs = new Set<string>()
        for (const r of sorted) {
          total += r.netClaimable
          fakturs.add(r.faktur)
          const perItem = r.qty > 0 ? Math.round(r.netClaimable / r.qty) : 0
          const row = ws.addRow([
            r.cabang,
            r.tanggal,
            r.namaBarang,
            r.qty,
            r.harga,
            perItem,
            r.netClaimable,
          ])
          for (const col of [5, 6, 7]) row.getCell(col).numFmt = '#,##0'
        }

        const totalRow = ws.addRow([
          `Total sisa bisa diklaim · ${fakturs.size} faktur`,
          '',
          '',
          '',
          '',
          '',
          total,
        ])
        totalRow.getCell(7).numFmt = '#,##0'
        for (let c = 1; c <= 7; c++) {
          const cell = totalRow.getCell(c)
          cell.font = { bold: true, color: { argb: 'FF1F2937' } }
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } }
          cell.border = { top: { style: 'medium' } }
        }
        ws.views = [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3' }]
      }

      const buffer = await wb.xlsx.writeBuffer()
      const first = groupList[0]
      const filename =
        groupList.length === 1
          ? `Cashback-${slug(supplierName)}-${periodLabel(first.ym).replace(' ', '-')}.xlsx`
          : `Cashback-${slug(supplierName)}.xlsx`
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`Downloaded ${filename} — ${rows.length} item lunas ${supplierName} bisa diklaim.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal membuat file Excel.')
    } finally {
      setDownloading(false)
    }
  }


  async function downloadPendingExcel(target?: { supplier: string; ym: string } | null) {
    if (!pendingDetail.length) return
    setDownloading(true)
    try {
      const { Workbook } = await import('exceljs')
      const wb = new Workbook()
      const slug = (s: string) =>
        s.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

      if (target && pendingSelectedGroup) {
        const label = shortMonthLabel(target.ym)
        const ws = wb.addWorksheet(label)
        ws.columns = [
          { width: 22 },
          { width: 24 },
          { width: 14 },
          { width: 12 },
          { width: 18 },
          { width: 20 },
        ]
        ws.mergeCells('A1:F1')
        const titleCell = ws.getCell('A1')
        titleCell.value = `Pending Belum Lunas · ${target.supplier} · ${monthLabel(target.ym)}`
        titleCell.font = { size: 14, bold: true, color: { argb: 'FF1F2937' } }
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
        ws.getRow(1).height = 26

        ws.getRow(2).values = [
          'No. Faktur',
          'Cabang',
          'Tanggal',
          'Jumlah Unit',
          'Nominal Faktur',
          'Cashback Pending',
        ]
        ws.getRow(2).font = { bold: true }

        let totalNominal = 0
        let totalCb = 0
        for (const f of pendingSelectedGroup.fakturs) {
          totalNominal += f.nominal
          totalCb += f.cashbackPending
          const row = ws.addRow([
            f.faktur,
            f.cabang,
            f.tanggal,
            f.units,
            f.nominal,
            f.cashbackPending,
          ])
          row.getCell(5).numFmt = '#,##0'
          row.getCell(6).numFmt = '#,##0'
        }
        const totalRow = ws.addRow([
          `Total (${pendingSelectedGroup.fakturs.length} faktur)`,
          '',
          '',
          pendingSelectedGroup.fakturs.reduce((a, f) => a + f.units, 0),
          totalNominal,
          totalCb,
        ])
        totalRow.font = { bold: true }
        totalRow.getCell(5).numFmt = '#,##0'
        totalRow.getCell(6).numFmt = '#,##0'
        ws.views = [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3' }]

        const buffer = await wb.xlsx.writeBuffer()
        const filename = `Pending-${slug(target.supplier)}-${label.replace(' ', '-')}.xlsx`
        const blob = new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.click()
        URL.revokeObjectURL(url)
        toast.success(`Downloaded ${filename}`)
      } else {
        for (const m of pendingDetail) {
          const ws = wb.addWorksheet(shortMonthLabel(m.ym))
          ws.columns = [
            { width: 34 },
            { width: 22 },
            { width: 22 },
            { width: 14 },
            { width: 12 },
            { width: 18 },
            { width: 20 },
          ]
          ws.mergeCells('A1:G1')
          const titleCell = ws.getCell('A1')
          titleCell.value = `Rincian Pending Belum Lunas · ${monthLabel(m.ym)}`
          titleCell.font = { size: 14, bold: true, color: { argb: 'FF1F2937' } }
          titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
          ws.getRow(1).height = 26

          ws.getRow(2).values = [
            'Supplier',
            'No. Faktur',
            'Cabang',
            'Tanggal',
            'Jumlah Unit',
            'Nominal Faktur',
            'Cashback Pending',
          ]
          ws.getRow(2).font = { bold: true }

          let totalNominal = 0
          let totalCb = 0
          let totalUnits = 0
          let fakturCount = 0
          for (const g of m.suppliers) {
            for (const f of g.fakturs) {
              fakturCount += 1
              totalUnits += f.units
              totalNominal += f.nominal
              totalCb += f.cashbackPending
              const row = ws.addRow([
                g.supplier,
                f.faktur,
                f.cabang,
                f.tanggal,
                f.units,
                f.nominal,
                f.cashbackPending,
              ])
              row.getCell(6).numFmt = '#,##0'
              row.getCell(7).numFmt = '#,##0'
            }
          }
          const totalRow = ws.addRow([
            `Total (${fakturCount} faktur)`,
            '',
            '',
            '',
            totalUnits,
            totalNominal,
            totalCb,
          ])
          totalRow.font = { bold: true }
          totalRow.getCell(6).numFmt = '#,##0'
          totalRow.getCell(7).numFmt = '#,##0'
          ws.views = [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3' }]
        }

        const buffer = await wb.xlsx.writeBuffer()
        const filename = `Pending-Belum-Lunas.xlsx`
        const blob = new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.click()
        URL.revokeObjectURL(url)
        toast.success(`Downloaded ${filename}`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal membuat file Excel.')
    } finally {
      setDownloading(false)
    }
  }

  /** Download Excel pencairan berdasarkan tanggal dicairkan, format ringkas:
   *  kolom Supplier | Tanggal | Nominal Cashback, satu baris per pencairan (claim).
   *  Supplier yang cair berkali-kali mendapat baris baru di bawah baris sebelumnya,
   *  urut tanggal paling awal dulu. Tanpa target: semua supplier pada bulan cair. */
  async function downloadPaidExcel(
    month: PaidMonthGroup | null,
    supplierGroup?: PaidSupplierGroup | null
  ) {
    const groups = supplierGroup ? [supplierGroup] : month ? month.suppliers : []
    if (!groups.length) return
    setDownloading(true)
    try {
      const { Workbook } = await import('exceljs')
      const wb = new Workbook()
      const slug = (s: string) =>
        s.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      const ym = supplierGroup?.ym ?? month?.ym ?? 'unknown'
      const label = paidMonthLabel(ym)
      const shortLabel = paidShortMonthLabel(ym)
      const titleSuffix = supplierGroup ? ` · ${supplierGroup.supplier}` : ''

      const ws = wb.addWorksheet('Pencairan per Supplier')
      ws.columns = [{ width: 38 }, { width: 16 }, { width: 20 }]
      ws.mergeCells('A1:C1')
      const titleCell = ws.getCell('A1')
      titleCell.value = `Pencairan per Supplier${titleSuffix} · ${label}`
      titleCell.font = { size: 14, bold: true, color: { argb: 'FF1F2937' } }
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
      ws.getRow(1).height = 26
      ws.getRow(2).values = ['Supplier', 'Tanggal', 'Nominal Cashback']
      ws.getRow(2).font = { bold: true }

      let grandTotal = 0
      for (const g of groups) {
        grandTotal += g.total
        for (const ev of disbursementEvents(g)) {
          const row = ws.addRow([g.supplier, ev.tanggal, ev.total])
          row.getCell(3).numFmt = '#,##0'
        }
      }
      const totalRow = ws.addRow(['Total', '', grandTotal])
      totalRow.font = { bold: true }
      totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } }
      totalRow.getCell(3).numFmt = '#,##0'
      ws.views = [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3' }]

      const buffer = await wb.xlsx.writeBuffer()
      const filename = supplierGroup
        ? `Dicairkan-${slug(supplierGroup.supplier)}-${shortLabel.replace(' ', '-')}.xlsx`
        : `Dicairkan-${shortLabel.replace(' ', '-')}.xlsx`
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`Downloaded ${filename} — ${groups.length} supplier.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal membuat file Excel.')
    } finally {
      setDownloading(false)
    }
  }

  const hasActiveFilter =
    query.trim() !== '' ||
    periode !== 'all' ||
    cabang !== 'all' ||
    pemasok !== 'all' ||
    statusBayar !== 'all' ||
    statusCb !== 'all'

  function resetFilters() {
    setQuery('')
    setPeriode('all')
    setCabang('all')
    setPemasok('all')
    setStatusBayar('all')
    setStatusCb('all')
  }

  // Sub-tab status pencairan di bawah tab bulan/tab Semua.
  function renderCairTabs(rows: SupplierSummaryRow[]) {
    const belumCount = rows.filter((s) => matchesCairFilter(s, 'belum')).length
    const sudahCount = rows.filter((s) => matchesCairFilter(s, 'sudah')).length
    return (
      <Tabs value={cairFilter} onValueChange={(v) => setCairFilter(v as CairFilter)}>
        <TabsList>
          <TabsTrigger value='all'>Semua</TabsTrigger>
          <TabsTrigger value='belum'>Belum Dicairkan ({belumCount})</TabsTrigger>
          <TabsTrigger value='sudah'>Sudah Dicairkan ({sudahCount})</TabsTrigger>
        </TabsList>
      </Tabs>
    )
  }

  // Baris supplier bersama untuk tab per bulan (dengan aksi) dan tab Semua (tanpa aksi)
  function renderSupplierRow(s: SupplierSummaryRow, showActions: boolean) {
    return (
      <div key={s.key} className='flex flex-wrap items-center gap-x-5 gap-y-3 py-4'>
        <div className='flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold'>
          {supplierInitials(s.nama)}
        </div>
        <div className='min-w-[220px] flex-1'>
          <p className='font-semibold'>{s.nama}</p>
          <p className='text-sm text-muted-foreground'>{s.ruleText}</p>
          {s.manual > 0 && (
            <p className='text-xs text-amber-600 dark:text-amber-500'>
              Termasuk {formatIDR(s.manual)} outstanding manual
            </p>
          )}
        </div>
        <div
          className={`grid w-full grid-cols-3 gap-4 text-right sm:w-[410px] sm:shrink-0 sm:grid-cols-[140px_140px_110px] sm:gap-x-2.5 ${showActions ? '' : 'sm:ml-auto'}`}
        >
          <div>
            <p className='text-[11px] font-medium tracking-widest text-muted-foreground uppercase'>
              Outstanding
            </p>
            <p className='font-bold whitespace-nowrap tabular-nums'>
              {formatIDR(s.outstanding)}
            </p>
          </div>
          <div>
            <p className='text-[11px] font-medium tracking-widest text-muted-foreground uppercase'>
              Bisa Klaim
            </p>
            <p
              className={
                'font-bold whitespace-nowrap tabular-nums ' +
                (s.bisaKlaim > 0
                  ? 'text-foreground'
                  : 'text-muted-foreground')
              }
            >
              {formatIDR(s.bisaKlaim)}
            </p>
          </div>
          <div>
            <p className='text-[11px] font-medium tracking-widest text-muted-foreground uppercase'>
              Clear
            </p>
            <p className='font-medium whitespace-nowrap text-muted-foreground tabular-nums'>
              {formatIDR(s.clear)}
            </p>
          </div>
        </div>
        {showActions && (
          <div className='flex items-center gap-2'>
            <Button
              size='icon'
              variant='outline'
              className='rounded-full'
              title='Edit / hapus klaim supplier ini'
              disabled={s.clear <= 0}
              onClick={() => {
                setKelolaClaimId(null)
                setKelolaSupplier(s.nama)
              }}
            >
              <Pencil className='size-4' />
            </Button>
            <Button
              size='icon'
              variant='outline'
              className='rounded-full'
              title={`Download Excel cashback lunas ${s.nama} ${s.ym ? monthLabel(s.ym) : ''}`}
              disabled={downloading || s.downloadRows <= 0}
              onClick={() => {
                if (s.ym) void downloadLunas(s.nama, s.ym)
              }}
            >
              {downloading ? (
                <Loader2 className='animate-spin' />
              ) : (
                <Download className='size-4' />
              )}
            </Button>
            <Button
              className='px-5'
              disabled={s.bisaKlaim <= 0}
              onClick={() => {
                setClaimAmount(s.bisaKlaim)
                setKlaimSupplier(s.key)
              }}
            >
              Klaim
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <CashbackPageShell>
      <SectionEyebrow
        label='Ringkasan Cashback'
        meta={`${transactions.length} transaksi tercatat`}
        className='mb-4'
      />
      <div className='mb-5 flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h1 className='text-3xl font-bold tracking-tight sm:text-[32px]'>
            Dashboard Cashback Supplier
          </h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            Pantau cashback per supplier — yang bisa diklaim hanya yang sudah lunas. Import Excel
            untuk memperbarui data pembelian.
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <input
            ref={fileRef}
            type='file'
            accept='.xlsx,.xls,.csv'
            className='hidden'
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button
            variant='outline'
            onClick={() => void pullAccurateAll()}
            disabled={Boolean(accurateBusy)}
          >
            {accurateBusy ? <Loader2 className='animate-spin' /> : <RefreshCw />}
            Tarik Accurate
          </Button>
          <Button variant='ghost' onClick={() => void openBaseline()}>
            Baseline Excel
          </Button>
          <Button onClick={() => fileRef.current?.click()}>
            {importing ? <Loader2 className='animate-spin' /> : <Upload />}
            Import Excel
          </Button>
          <Button
            variant='outline'
            disabled={!transactions.length}
            onClick={() => {
              void downloadTransactionsExcel(transactions)
                .then(() =>
                  toast.success(`${transactions.length} baris diunduh sebagai Excel.`)
                )
                .catch(() => toast.error('Gagal membuat file Excel.'))
            }}
          >
            <Download />
            Download Excel
          </Button>
        </div>
      </div>

      {importPreview && (
        <Card className='mb-5 border-brand-orange'>
          <CardHeader>
            <CardTitle className='flex items-center gap-2 text-base'>
              <TriangleAlert className='size-5 text-brand-orange' /> Pratinjau Import —{' '}
              {importPreview.length} baris
            </CardTitle>
            <CardDescription>
              Import akan menggantikan semua data transaksi saat ini dengan isi file ini.
              Riwayat klaim tidak ikut terganti dan tetap tersimpan.
            </CardDescription>
          </CardHeader>
          <CardContent className='flex gap-2'>
            <Button onClick={applyImport}>Ganti Semua Data & Import</Button>
            <Button variant='ghost' onClick={() => setImportPreview(null)}>
              Batal
            </Button>
          </CardContent>
        </Card>
      )}

      {showBaseline && (
        <Card className='mb-5 border-brand-orange'>
          <CardHeader>
            <CardTitle className='text-base'>Baseline Excel — Landasan Data</CardTitle>
            <CardDescription>
              Import Excel 19 cabang (Oktober–November) dulu lewat tombol Import Excel, lalu isi
              waktu export file tersebut dibuat. Periode ter-cover akan dipelihara lewat delta
              Accurate; periode baru di luar daftar ini akan ditarik penuh saat menutup bulan.
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='flex flex-wrap items-end gap-4'>
              <div className='space-y-1.5'>
                <Label>Waktu export Excel dibuat</Label>
                <Input
                  type='datetime-local'
                  value={baselineAtLocal}
                  onChange={(e) => setBaselineAtLocal(e.target.value)}
                  className='w-56'
                />
              </div>
              <div className='space-y-1.5'>
                <Label>Periode ter-cover Excel</Label>
                <div className='flex flex-wrap gap-3'>
                  {closedPeriods().map((p) => (
                    <label key={p} className='flex items-center gap-1.5 text-sm'>
                      <input
                        type='checkbox'
                        className='size-4'
                        checked={baselinePeriods.includes(p)}
                        onChange={(e) =>
                          setBaselinePeriods((prev) =>
                            e.target.checked
                              ? [...prev, p]
                              : prev.filter((x) => x !== p)
                          )
                        }
                      />
                      {periodLabel(p)}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className='flex gap-2'>
              <Button onClick={saveBaseline}>Simpan Baseline</Button>
              <Button variant='ghost' onClick={() => setShowBaseline(false)}>
                Batal
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {(accurateBusy || Object.keys(branchStatuses).length > 0) && (
        <Card className='mb-5'>
          <CardHeader className='pb-3'>
            <div className='flex items-center justify-between gap-2'>
              <CardTitle className='flex items-center gap-2 text-base'>
                {accurateBusy ? (
                  <Loader2 className='size-4 animate-spin' />
                ) : (
                  <CheckCircle2 className='size-4 text-green-600 dark:text-green-400' />
                )}
                {accurateBusy ? 'Menarik data Accurate…' : 'Proses Tarik Accurate'}
              </CardTitle>
              {!accurateBusy && (
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label='Tutup progres cabang'
                  onClick={() => setBranchStatuses({})}
                >
                  <X className='size-4' />
                </Button>
              )}
            </div>
            {accurateBusy && (
              <CardDescription className='tabular-nums'>{accurateBusy}</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <div className='flex flex-wrap gap-2'>
              {accurateBranches.map((b) => {
                const st = branchStatuses[b.code] ?? { status: 'waiting' as const }
                const meta = branchStatusMeta(st.status)
                return (
                  <span
                    key={b.code}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${meta.className}`}
                  >
                    {meta.icon}
                    {b.label}
                    {st.detail && (
                      <span className='max-w-56 truncate font-normal opacity-80'>
                        · {st.detail}
                      </span>
                    )}
                  </span>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {(accurateProblems.length > 0 || accurateFailedBranches.length > 0) && (
        <Card className='mb-5 border-brand-orange'>
          <CardHeader>
            <CardTitle className='text-base'>Sebagian Gagal Ditarik</CardTitle>
            <CardDescription>
              {accurateFailedBranches.length > 0 &&
                `Cabang gagal total: ${accurateFailedBranches.map((b) => b.label).join(', ')}. `}
              {accurateProblems.map((g) => (
                <span key={`${g.branchCode}-${g.period}`} className='block'>
                  {g.branchLabel}
                  {g.period ? ` · ${periodLabel(g.period)}` : ''}: {g.ids.length} faktur gagal
                  detail.
                </span>
              ))}
              Muat ulang hanya menargetkan yang gagal — data yang berhasil tidak ditarik ulang.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant='outline'
              onClick={() => void retryAccurateFailed()}
              disabled={Boolean(accurateBusy)}
            >
              {accurateBusy ? (
                <Loader2 className='animate-spin' />
              ) : (
                <RefreshCw />
              )}
              Muat ulang yang gagal (
              {accurateProblems.reduce((a, g) => a + g.ids.length, 0) +
                accurateFailedBranches.length}
              )
            </Button>
          </CardContent>
        </Card>
      )}

      {accuratePreview && (
        <Card className='mb-5 border-brand-orange'>
          <CardHeader>
            <CardTitle className='flex items-center gap-2 text-base'>
              <TriangleAlert className='size-5 text-brand-orange' /> Pratinjau Tarik Accurate
              {accuratePreview.branchLabel ? ` — ${accuratePreview.branchLabel}` : ''} —{' '}
              {periodLabel(accuratePreview.diffs[0]?.period ?? '')} s/d{' '}
              {periodLabel(
                accuratePreview.diffs[accuratePreview.diffs.length - 1]?.period ?? ''
              )}
            </CardTitle>
            <CardDescription>
              Cabang ini berhenti karena ada anomali. Terapkan untuk cabang ini saja, lalu klik
              Tarik Accurate lagi untuk cabang berikutnya. Riwayat klaim tidak ikut berubah.
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-3 text-sm'>
            <ul className='space-y-1'>
              {accuratePreview.diffs.map((d) => (
                <li key={d.period} className='tabular-nums'>
                  <span className='font-medium'>{periodLabel(d.period)}:</span> {d.added.length}{' '}
                  baru, {d.changed.length} berubah, {d.removed.length} hilang
                  {d.removedKept.length > 0 &&
                    `, ${d.removedKept.length} hilang tapi sudah dicairkan (dipertahankan)`}
                  , {d.unchangedCount} tidak berubah
                </li>
              ))}
            </ul>
            {accuratePreview.diffs.some((d) => d.changed.some((c) => c.hasPayout)) && (
              <p className='flex gap-2 text-amber-600 dark:text-amber-500'>
                <TriangleAlert className='mt-0.5 size-4 shrink-0' />
                Ada baris berubah yang sudah pernah dicairkan — nominal bisa diklaimnya bisa
                berubah. Record klaim tetap tersimpan.
              </p>
            )}
            <div className='flex gap-2'>
              <Button onClick={applyAccurateAll}>Terapkan Perubahan</Button>
              <Button variant='ghost' onClick={() => setAccuratePreview(null)}>
                Batal
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Editorial KPI strip: flat hairline-divided grid */}
      <div className='mb-6 grid grid-cols-1 divide-y divide-border rounded-[4px] border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4'>
        <div className='p-5'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
              Total Potensi
            </span>
            <HandCoins className='size-4 text-muted-foreground' />
          </div>
          <div className='mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]'>
            {formatIDR(stats.total)}
          </div>
          <p className='mt-1 text-xs text-muted-foreground'>Semua item yang ada aturannya</p>
        </div>

        <button
          type='button'
          className='p-5 text-start transition-colors hover:bg-secondary/60'
          title='Klik untuk melihat rincian pending per supplier dan faktur'
          onClick={() => {
            setPendingSelection(null)
            setPendingOpen(true)
          }}
        >
          <div className='flex items-center justify-between gap-2'>
            <span className='inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase'>
              Pending
              {stats.pending > 0 && (
                <span className='inline-flex items-center gap-1 rounded-[2px] bg-live-red px-1.5 py-0.5 text-[10px] font-black tracking-wider text-white'>
                  BELUM LUNAS
                </span>
              )}
            </span>
            <Clock3 className='size-4 text-muted-foreground' />
          </div>
          <div className='mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]'>
            {formatIDR(stats.pending)}
          </div>
          <p className='mt-1 text-xs text-muted-foreground'>
            {stats.pendingQty} unit menunggu pelunasan • klik rincian
          </p>
        </button>

        <div className='p-5'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
              Bisa Dicairkan
            </span>
            <Wallet className='size-4 text-muted-foreground' />
          </div>
          <div className='mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]'>
            {formatIDR(stats.eligible)}
          </div>
          <p className='mt-1 text-xs text-muted-foreground'>
            {stats.eligibleQty} unit lunas, belum dicairkan
          </p>
        </div>

        <button
          type='button'
          className='p-5 text-start transition-colors hover:bg-secondary/60'
          title='Klik untuk melihat rincian sudah dicairkan per tanggal cair dan download Excel'
          onClick={() => {
            setPaidSelection(null)
            setPaidOpen(true)
          }}
        >
          <div className='flex items-center justify-between gap-2'>
            <span className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
              Sudah Dicairkan
            </span>
            <BadgeCheck className='size-4 text-muted-foreground' />
          </div>
          <div className='mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]'>
            {formatIDR(stats.paid)}
          </div>
          <p className='mt-1 text-xs text-muted-foreground'>
            {stats.paidQty} unit sudah cair
            {payouts.length > 0 ? ' • klik rincian' : ''}
          </p>
        </button>
      </div>

      {/* Filter strip: compact 1-row on desktop */}
      <div className='mb-6 rounded-[4px] border border-border bg-secondary/50 px-3.5 py-3'>
        <div className='grid grid-cols-1 items-end gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(150px,1.25fr)_repeat(4,minmax(115px,1fr))_minmax(155px,1.15fr)_auto]'>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Cari
            </Label>
            <Input
              className='h-8 w-full rounded-[22px] bg-background text-xs'
              placeholder='Faktur, kode, nama barang…'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Periode
            </Label>
            <FilterSelect
              value={periode}
              onChange={setPeriode}
              placeholder='Periode'
              options={periodeOptions}
              className='h-8 w-full bg-background text-xs'
            />
          </div>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Cabang
            </Label>
            <FilterSelect
              value={cabang}
              onChange={setCabang}
              placeholder='Cabang'
              options={cabangOptions}
              className='h-8 w-full bg-background text-xs'
            />
          </div>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Supplier
            </Label>
            <FilterSelect
              value={pemasok}
              onChange={setPemasok}
              placeholder='Supplier'
              options={pemasokOptions}
              className='h-8 w-full bg-background text-xs'
            />
          </div>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Status Bayar
            </Label>
            <FilterSelect
              value={statusBayar}
              onChange={setStatusBayar}
              placeholder='Status Bayar'
              options={['Lunas', 'Belum Lunas']}
              className='h-8 w-full bg-background text-xs'
            />
          </div>
          <div className='min-w-0 space-y-1'>
            <Label className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Status Cashback
            </Label>
            <Select value={statusCb} onValueChange={setStatusCb}>
              <SelectTrigger className='h-8 w-full bg-background text-xs'>
                <SelectValue placeholder='Status Cashback' />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='all'>Semua Status Cashback</SelectItem>
                <SelectItem value='eligible'>Bisa Dicairkan</SelectItem>
                <SelectItem value='paid'>Sudah Dicairkan</SelectItem>
                <SelectItem value='pending'>Pending — Belum Lunas</SelectItem>
                <SelectItem value='ineligible'>Tidak Ada Aturan</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='flex h-8 items-center justify-end gap-2 whitespace-nowrap'>
            {hasActiveFilter && (
              <Button variant='ghost' size='sm' className='h-7 px-2.5 text-xs' onClick={resetFilters}>
                Reset
              </Button>
            )}
            <p className='text-xs font-medium text-muted-foreground tabular-nums'>
              {base.length} / {enriched.length}
            </p>
          </div>
        </div>
      </div>

      {/* Per supplier: Outstanding / Bisa Klaim / Clear */}
      <SectionEyebrow
        label='Cashback per Supplier'
        meta='Tab Semua = gabungan semua bulan'
        className='mb-3'
      />
      <Card className='mb-4'>
        <CardContent>
          <Tabs defaultValue='semua'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
            <TabsList className='h-auto flex-wrap justify-start'>
              <TabsTrigger value='semua'>Semua</TabsTrigger>
              {[...supplierGroups].reverse().map((g) => (
                <TabsTrigger key={g.ym} value={g.ym}>
                  {monthLabel(g.ym)}
                </TabsTrigger>
              ))}
            </TabsList>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type='button'
                  variant='outline'
                  size='icon'
                  className='size-7 shrink-0 rounded-full'
                  aria-label='Info Outstanding, Bisa Klaim, dan Clear'
                  title='Info Outstanding, Bisa Klaim, dan Clear'
                >
                  <Info className='size-4' />
                </Button>
              </PopoverTrigger>
              <PopoverContent align='end' className='w-[min(28rem,90vw)] text-sm leading-relaxed'>
                <p>
                  Outstanding = total yang belum clear (bisa diklaim + menunggu lunas + outstanding
                  manual). Bisa Klaim = sudah lunas dan siap dicairkan. Clear = sudah dicairkan.
                  Klik Klaim untuk mencairkan bulan itu, ikon pensil untuk mengelola klaim supplier,
                  atau ikon download untuk mengunduh cashback lunas bulan itu. Tab Semua hanya
                  tampilan gabungan semua bulan — klaim, edit, dan download hanya tersedia di tab
                  per bulan. Sub-tab Belum Dicairkan menampilkan supplier yang masih ada sisa
                  outstanding, Sudah Dicairkan menampilkan supplier yang sudah pernah dicairkan —
                  supplier yang cair sebagian masuk keduanya.
                </p>
              </PopoverContent>
            </Popover>
            </div>
            <TabsContent value='semua' className='pt-2'>
              <div className='mb-2'>{renderCairTabs(visibleAllRows)}</div>
              <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                <p className='text-xs text-muted-foreground tabular-nums'>
                  Outstanding {formatIDR(allTotals.outstanding)} • Bisa Klaim{' '}
                  {formatIDR(allTotals.bisaKlaim)} • Clear {formatIDR(allTotals.clear)}
                </p>
                {(hiddenAllNoRuleCount > 0 || showNoRule) && (
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-7 px-3 text-xs'
                    onClick={() => setShowNoRule((v) => !v)}
                  >
                    {showNoRule
                      ? 'Sembunyikan tanpa aturan'
                      : `Tampilkan tanpa aturan (${hiddenAllNoRuleCount})`}
                  </Button>
                )}
              </div>
              <div className='divide-y'>
                {filteredAllRows.map((s) => renderSupplierRow(s, false))}
                {filteredAllRows.length === 0 && cairFilter === 'belum' && (
                  <p className='py-6 text-center text-sm text-muted-foreground'>
                    Tidak ada supplier dengan sisa yang belum dicairkan.
                  </p>
                )}
                {filteredAllRows.length === 0 && cairFilter === 'sudah' && (
                  <p className='py-6 text-center text-sm text-muted-foreground'>
                    Belum ada supplier yang sudah dicairkan.
                  </p>
                )}
                {filteredAllRows.length === 0 &&
                  cairFilter === 'all' &&
                  hiddenAllNoRuleCount > 0 && (
                    <p className='py-6 text-center text-sm text-muted-foreground'>
                      Semua supplier belum memiliki aturan ({hiddenAllNoRuleCount} disembunyikan).
                    </p>
                  )}
              </div>
            </TabsContent>
            {[...supplierGroups].reverse().map((g) => {
              const visibleRows = showNoRule
                ? g.rows
                : g.rows.filter((s) => s.ruleCount > 0 || s.manual > 0)
              const hiddenNoRuleCount = g.rows.filter(
                (s) => s.ruleCount === 0 && s.manual === 0
              ).length
              const filteredRows = visibleRows.filter((s) => matchesCairFilter(s, cairFilter))
              return (
              <TabsContent key={g.ym} value={g.ym} className='pt-2'>
                <div className='mb-2'>{renderCairTabs(visibleRows)}</div>
                <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                  <p className='text-xs text-muted-foreground tabular-nums'>
                    Outstanding {formatIDR(g.outstanding)} • Bisa Klaim {formatIDR(g.bisaKlaim)} •
                    Clear {formatIDR(g.clear)}
                  </p>
                  {(hiddenNoRuleCount > 0 || showNoRule) && (
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='h-7 px-3 text-xs'
                      onClick={() => setShowNoRule((v) => !v)}
                    >
                      {showNoRule
                        ? 'Sembunyikan tanpa aturan'
                        : `Tampilkan tanpa aturan (${hiddenNoRuleCount})`}
                    </Button>
                  )}
                </div>
                <div className='divide-y'>
          {filteredRows.map((s) => renderSupplierRow(s, true))}
          {filteredRows.length === 0 && cairFilter === 'belum' && (
                    <p className='py-6 text-center text-sm text-muted-foreground'>
                      Tidak ada supplier dengan sisa yang belum dicairkan bulan ini.
                    </p>
                  )}
          {filteredRows.length === 0 && cairFilter === 'sudah' && (
                    <p className='py-6 text-center text-sm text-muted-foreground'>
                      Belum ada supplier yang sudah dicairkan bulan ini.
                    </p>
                  )}
          {filteredRows.length === 0 && cairFilter === 'all' && hiddenNoRuleCount > 0 && (
                    <p className='py-6 text-center text-sm text-muted-foreground'>
                      Semua supplier bulan ini belum memiliki aturan ({hiddenNoRuleCount} disembunyikan).
                    </p>
                  )}
                </div>
              </TabsContent>
              )
            })}
          </Tabs>
          {!supplierSummaries.length && (
            <p className='py-6 text-center text-sm text-muted-foreground'>
              Belum ada supplier dengan data atau aturan.
            </p>
          )}
        </CardContent>
      </Card>


      {/* Dialog klaim per supplier */}
      <Dialog
        open={!!klaimTarget}
        onOpenChange={(o) => {
          if (!o) setKlaimSupplier(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Klaim Cashback — {klaimTarget?.nama} · {klaimTarget ? monthLabel(klaimTarget.ym) : ''}</DialogTitle>
            <DialogDescription>
              {klaimTarget?.eligibleCount ?? 0} baris transaksi ({klaimTarget?.eligibleQty ?? 0}{' '}
              unit) yang sudah lunas siap dicairkan (total bisa klaim{' '}
              {formatIDR(klaimTarget?.bisaKlaim ?? 0)}). Nominal di bawah bisa diubah — isi lebih
              kecil untuk klaim sebagian/custom. Bagian yang masih menunggu lunas tidak ikut
              diklaim.
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            <div className='space-y-1'>
              <Label>Nominal Klaim (Rp) — bisa diubah</Label>
              <Input
                type='number'
                value={claimAmount || ''}
                onChange={(e) => setClaimAmount(Number(e.target.value) || 0)}
              />
              <p className='text-xs text-muted-foreground'>
                Hitungan sistem bisa klaim {formatIDR(klaimTarget?.bisaKlaim ?? 0)}. Nominal akan
                dialokasikan per item lunas berurutan sampai penuh.
              </p>
              {claimAmount > (klaimTarget?.bisaKlaim ?? 0) && (
                <p className='text-xs font-medium text-amber-600 dark:text-amber-500'>
                  Melebihi hitungan sistem sebesar{' '}
                  {formatIDR(claimAmount - (klaimTarget?.bisaKlaim ?? 0))}. Kelebihan dicatat
                  sebagai bonus dan catatan wajib diisi.
                </p>
              )}
            </div>
            <div className='space-y-1'>
              <Label>Tanggal Cair</Label>
              <DateInput value={payoutDate} onChange={setPayoutDate} />
            </div>
            <div className='space-y-1'>
              <Label>Metode</Label>
              <Select value={payoutMethod} onValueChange={setPayoutMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='Transfer'>Transfer Supplier</SelectItem>
                  <SelectItem value='Potong Tagihan'>Potong Tagihan Supplier</SelectItem>
                  <SelectItem value='Tunai'>Tunai</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-1'>
              <Label>
                Catatan{' '}
                {claimAmount > (klaimTarget?.bisaKlaim ?? 0) ? '(wajib bila melebihi hitungan)' : '(opsional)'}
              </Label>
              <Input
                placeholder='cth. bonus dari supplier'
                value={payoutNote}
                onChange={(e) => setPayoutNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setKlaimSupplier(null)}>
              Batal
            </Button>
            <Button
              disabled={
                !klaimTarget?.bisaKlaim ||
                !(claimAmount > 0) ||
                (claimAmount > klaimTarget.bisaKlaim && !payoutNote.trim())
              }
              onClick={() => {
                if (!klaimTarget) return
                if (claimAmount > klaimTarget.bisaKlaim && !payoutNote.trim()) {
                  toast.error('Catatan wajib diisi bila nominal melebihi hitungan sistem.')
                  return
                }
                cairkanCustom(klaimTarget.nama, klaimTarget.ym, claimAmount)
                setKlaimSupplier(null)
              }}
            >
              Klaim {claimAmount > 0 ? formatIDR(claimAmount) : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog kelola klaim (tombol pensil) */}
      <Dialog
        open={!!kelolaSupplier}
        onOpenChange={(o) => {
          if (!o) setKelolaSupplier(null)
        }}
      >
        <DialogContent>
          {!editingClaim ? (
            <>
              <DialogHeader>
                <DialogTitle>Kelola Klaim — {kelolaSupplier}</DialogTitle>
                <DialogDescription>
                  Daftar klaim supplier ini. Klik satu klaim untuk mengedit rinciannya atau
                  menghapusnya.
                </DialogDescription>
              </DialogHeader>
              <div className='max-h-[50vh] space-y-4 overflow-y-auto'>
                {kelolaClaimGroups.map((g) => (
                  <div key={g.ym}>
                    <p className='mb-2 font-semibold'>{monthLabel(g.ym)}</p>
                    <div className='space-y-2'>
                {g.claims.map((c) => (
                  <button
                    key={c.claimId}
                    type='button'
                    onClick={() => openEditClaim(c)}
                    className='flex w-full flex-wrap items-center gap-3 rounded-md border p-3 text-left transition-colors hover:bg-muted/60'
                  >
                    <div className='min-w-[200px] flex-1'>
                      <p className='text-sm font-medium'>
                        {formatDateID(c.tanggal)} • {c.metode}
                      </p>
                      <p className='text-xs text-muted-foreground'>
                        {c.count} item{c.catatan ? ` • ${c.catatan}` : ''}
                      </p>
                    </div>
                    <span className='font-bold whitespace-nowrap'>{formatIDR(c.total)}</span>
                  </button>
                ))}
                    </div>
                  </div>
                ))}
                {!kelolaClaims.length && (
                  <p className='py-6 text-center text-sm text-muted-foreground'>
                    Belum ada klaim tercatat untuk supplier ini.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className='flex items-center gap-2'>
                  <Button
                    size='icon'
                    variant='ghost'
                    className='size-7'
                    title='Kembali ke daftar klaim'
                    onClick={() => setKelolaClaimId(null)}
                  >
                    <ArrowLeft className='size-4' />
                  </Button>
                  Edit Klaim — {kelolaSupplier}
                </DialogTitle>
                <DialogDescription>
                  Ubah semua data klaim ini (nominal, tanggal, metode, catatan), atau hapus klaim
                  ini saja.
                </DialogDescription>
              </DialogHeader>
              <div className='space-y-3'>
                <div className='space-y-1'>
                  <Label>Nominal Klaim (Rp) — bisa diubah</Label>
                  <Input
                    type='number'
                    value={editAmount || ''}
                    onChange={(e) => setEditAmount(Number(e.target.value) || 0)}
                  />
                  <p className='text-xs text-muted-foreground'>
                    Sisa hitungan sistem {formatIDR(editMax)} (di luar klaim lain). Nominal di atas
                    itu dicatat sebagai bonus.
                  </p>
                  {editAmount > editMax && (
                    <p className='text-xs font-medium text-amber-600 dark:text-amber-500'>
                      Melebihi sisa hitungan sistem sebesar {formatIDR(editAmount - editMax)}.
                      Catatan wajib diisi.
                    </p>
                  )}
                </div>
                <div className='space-y-1'>
                  <Label>Tanggal Cair</Label>
                  <DateInput value={editDate} onChange={setEditDate} />
                </div>
                <div className='space-y-1'>
                  <Label>Metode</Label>
                  <Select value={editMethod} onValueChange={setEditMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='Transfer'>Transfer Supplier</SelectItem>
                      <SelectItem value='Potong Tagihan'>Potong Tagihan Supplier</SelectItem>
                      <SelectItem value='Tunai'>Tunai</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className='space-y-1'>
                  <Label>
                    Catatan {editAmount > editMax ? '(wajib bila melebihi hitungan)' : '(opsional)'}
                  </Label>
                  <Input
                    placeholder='cth. bonus dari supplier'
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant='destructive' className='mr-auto' onClick={hapusKlaim}>
                  <Trash2 /> Hapus Klaim
                </Button>
                <Button variant='outline' onClick={() => setKelolaClaimId(null)}>
                  Batal
                </Button>
                <Button
                  disabled={editAmount > editMax && !editNote.trim()}
                  onClick={saveClaimEdit}
                >
                  Simpan Perubahan
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog rincian pending: bulan -> supplier -> faktur */}
      <Dialog
        open={pendingOpen}
        onOpenChange={(o) => {
          setPendingOpen(o)
          if (!o) setPendingSelection(null)
        }}
      >
        <DialogContent className='sm:max-w-[760px]'>
          <DialogHeader>
            <DialogTitle>
              {pendingSelection
                ? `Pending — ${pendingSelection.supplier} · ${monthLabel(pendingSelection.ym)}`
                : 'Rincian Pending — Belum Lunas'}
            </DialogTitle>
            <DialogDescription>
              {!pendingSelection ? (
                <>
                  Total pending {formatIDR(stats.pending)} dari{' '}
                  {pendingDetail.reduce(
                    (a, m) => a + m.suppliers.reduce((x, s) => x + s.fakturs.length, 0),
                    0
                  )}{' '}
                  faktur • klik supplier untuk melihat rincian per faktur bulan itu.
                </>
              ) : (
                <>
                  Total pending bulan ini {formatIDR(pendingSelectedGroup?.total ?? 0)} •
                  mengikuti filter di dashboard.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {!pendingSelection ? (
            pendingDetail.length > 0 ? (
              <Tabs defaultValue={pendingDetail[0]?.ym} className='w-full'>
                <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                  <TabsList className='flex h-auto flex-wrap justify-start gap-1 p-1'>
                    {pendingDetail.map((m) => (
                      <TabsTrigger
                        key={m.ym}
                        value={m.ym}
                        className='h-7 flex-none px-2.5 py-1 text-xs'
                      >
                        {shortMonthLabel(m.ym)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-8 px-3 text-xs'
                    disabled={downloading}
                    onClick={() => downloadPendingExcel(null)}
                  >
                    {downloading ? <Loader2 className='size-3.5 animate-spin' /> : <Download className='size-3.5' />}
                    Download Excel
                  </Button>
                </div>
                {pendingDetail.map((m) => (
                  <TabsContent key={m.ym} value={m.ym} className='mt-0'>
                    <div className='max-h-[50vh] space-y-2 overflow-y-auto pr-1'>
                      {m.suppliers.map((g) => (
                        <button
                          key={g.supplier}
                          type='button'
                          onClick={() => setPendingSelection({ supplier: g.supplier, ym: g.ym })}
                          className='flex w-full flex-wrap items-center gap-3 rounded-[4px] border border-border p-3 text-left transition-colors hover:bg-secondary/60'
                        >
                          <div className='min-w-[200px] flex-1'>
                            <p className='font-semibold'>{g.supplier}</p>
                            <p className='text-xs text-muted-foreground'>
                              {g.fakturs.length} faktur •{' '}
                              {g.fakturs.reduce((a, f) => a + f.units, 0)} unit menunggu lunas
                            </p>
                          </div>
                          <span className='font-bold whitespace-nowrap text-brand-orange tabular-nums dark:text-amber'>
                            {formatIDR(g.total)}
                          </span>
                          <ChevronRight className='size-4 text-muted-foreground' />
                        </button>
                      ))}
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            ) : (
              <p className='py-6 text-center text-sm text-muted-foreground'>
                Belum ada pending untuk filter saat ini.
              </p>
            )
          ) : (
            <div className='space-y-3'>
              <div className='flex items-center justify-between gap-2'>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  className='-ml-2 px-2'
                  onClick={() => setPendingSelection(null)}
                >
                  <ArrowLeft className='size-4' /> Semua Supplier
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-8 px-3 text-xs'
                  disabled={downloading || !(pendingSelectedGroup?.fakturs.length)}
                  onClick={() => downloadPendingExcel(pendingSelection)}
                >
                  {downloading ? <Loader2 className='size-3.5 animate-spin' /> : <Download className='size-3.5' />}
                  Download Excel
                </Button>
              </div>
              <div className='max-h-[50vh] space-y-2 overflow-y-auto'>
                {(pendingSelectedGroup?.fakturs ?? []).map((f) => (
                  <div
                    key={f.key}
                    className='flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border p-3'
                  >
                    <div className='min-w-[190px] flex-1'>
                      <p className='text-sm font-medium'>{f.faktur}</p>
                      <p className='text-xs text-muted-foreground'>
                        {f.cabang} • {formatDateID(f.tanggal)} • {f.units} unit
                      </p>
                    </div>
                    <div className='text-right'>
                      <p className='text-[11px] tracking-wide text-muted-foreground uppercase'>
                        Nominal Faktur
                      </p>
                      <p className='font-medium whitespace-nowrap'>{formatIDR(f.nominal)}</p>
                    </div>
                    <div className='text-right'>
                      <p className='text-[11px] tracking-wide text-muted-foreground uppercase'>
                        Cashback Faktur (Pending)
                      </p>
                      <p className='font-bold whitespace-nowrap text-amber-600 dark:text-amber-500'>
                        {formatIDR(f.cashbackPending)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Dialog rincian dicairkan: bulan cair -> supplier -> pencairan */}
      <Dialog
        open={paidOpen}
        onOpenChange={(o) => {
          setPaidOpen(o)
          if (!o) {
            setPaidSelection(null)
            setPaidTabYm(null)
          }
        }}
      >
        <DialogContent className='sm:max-w-[760px]'>
          <DialogHeader>
            <DialogTitle>
              {paidSelection
                ? `Dicairkan — ${paidSelection.supplier} · ${paidMonthLabel(paidSelection.ym)}`
                : 'Rincian Dicairkan — per Tanggal Cair'}
            </DialogTitle>
            <DialogDescription>
              {!paidSelection ? (
                <>
                  Total dicairkan {formatIDR(paidDetail.reduce((a, m) => a + m.total, 0))} dari{' '}
                  {paidDetail.reduce((a, m) => a + m.claimCount, 0)} kali pencairan • dihitung dari
                  tanggal dicairkan, bukan tanggal pembelian. Klik supplier untuk rinciannya.
                </>
              ) : (
                <>
                  Total cair bulan ini {formatIDR(paidSelectedGroup?.total ?? 0)} •{' '}
                  {paidSelectedGroup?.claimCount ?? 0} kali pencairan • mengikuti tanggal
                  dicairkan.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {!paidSelection ? (
            paidDetail.length > 0 ? (
              <Tabs
                defaultValue={paidDetail[0]?.ym}
                className='w-full'
                onValueChange={setPaidTabYm}
              >
                <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                  <TabsList className='flex h-auto flex-wrap justify-start gap-1 p-1'>
                    {paidDetail.map((m) => (
                      <TabsTrigger
                        key={m.ym}
                        value={m.ym}
                        className='h-7 flex-none px-2.5 py-1 text-xs'
                      >
                        {paidShortMonthLabel(m.ym)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-8 px-3 text-xs'
                    disabled={downloading || !paidActiveMonth}
                    onClick={() => void downloadPaidExcel(paidActiveMonth)}
                  >
                    {downloading ? <Loader2 className='size-3.5 animate-spin' /> : <Download className='size-3.5' />}
                    Download Excel
                  </Button>
                </div>
                {paidDetail.map((m) => (
                  <TabsContent key={m.ym} value={m.ym} className='mt-0'>
                    <div className='mb-2 text-xs text-muted-foreground tabular-nums'>
                      Cair {paidMonthLabel(m.ym)}: {formatIDR(m.total)} • {m.claimCount} kali
                      pencairan • {m.fakturCount} faktur • {m.units} unit
                    </div>
                    <div className='max-h-[50vh] space-y-2 overflow-y-auto pr-1'>
                      {m.suppliers.map((g) => (
                        <button
                          key={g.supplier}
                          type='button'
                          onClick={() => setPaidSelection({ supplier: g.supplier, ym: g.ym })}
                          className='flex w-full flex-wrap items-center gap-3 rounded-[4px] border border-border p-3 text-left transition-colors hover:bg-secondary/60'
                        >
                          <div className='min-w-[200px] flex-1'>
                            <p className='font-semibold'>{g.supplier}</p>
                            <p className='text-xs text-muted-foreground'>
                              {g.claimCount}× cair • {g.fakturCount} faktur • {g.units} unit
                              {g.pic ? ` • PIC ${g.pic}` : ''}
                            </p>
                          </div>
                          <span className='font-bold whitespace-nowrap text-emerald-600 tabular-nums dark:text-emerald-500'>
                            {formatIDR(g.total)}
                          </span>
                          <ChevronRight className='size-4 text-muted-foreground' />
                        </button>
                      ))}
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            ) : (
              <p className='py-6 text-center text-sm text-muted-foreground'>
                Belum ada pencairan tercatat.
              </p>
            )
          ) : (
            <div className='space-y-3'>
              <div className='flex items-center justify-between gap-2'>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  className='-ml-2 px-2'
                  onClick={() => setPaidSelection(null)}
                >
                  <ArrowLeft className='size-4' /> Semua Supplier
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-8 px-3 text-xs'
                  disabled={downloading || !paidSelectedGroup?.entries.length}
                  onClick={() => void downloadPaidExcel(paidActiveMonth, paidSelectedGroup)}
                >
                  {downloading ? <Loader2 className='size-3.5 animate-spin' /> : <Download className='size-3.5' />}
                  Download Excel
                </Button>
              </div>
              <div className='max-h-[50vh] space-y-2 overflow-y-auto'>
                {(paidSelectedGroup?.entries ?? []).map((e, i) => (
                  <div
                    key={`${e.payout.id}|${i}`}
                    className='flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border p-3'
                  >
                    <div className='min-w-[190px] flex-1'>
                      <p className='text-sm font-medium'>
                        {e.row ? e.row.faktur : '(transaksi sudah tidak ada)'}
                      </p>
                      <p className='text-xs text-muted-foreground'>
                        {e.row
                          ? `${e.row.cabang} • beli ${formatDateID(e.row.tanggal)} • ${e.row.qty} unit • ${e.row.namaBarang}`
                          : e.supplier}
                      </p>
                      <p className='text-xs text-muted-foreground'>
                        Cair {e.tanggalDicairkan ? formatDateID(e.tanggalDicairkan) : '-'} •{' '}
                        {e.payout.metode}
                        {e.payout.bonus ? ' • Bonus (melebihi hitungan)' : ''}
                        {e.payout.catatan ? ` • ${e.payout.catatan}` : ''}
                      </p>
                    </div>
                    <div className='text-right'>
                      <p className='text-[11px] tracking-wide text-muted-foreground uppercase'>
                        Dicairkan
                      </p>
                      <p className='font-bold whitespace-nowrap text-emerald-600 tabular-nums dark:text-emerald-500'>
                        {formatIDR(e.amount)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </CashbackPageShell>
  )
}
