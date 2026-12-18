import { useState } from 'react'
import { CalendarDays, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { describeRule, formatIDR } from '../data/calculation'
import type { RuleTier, RuleType, SupplierRule } from '../data/schema'
import { useCashbackStore } from '../data/store'
import { CashbackPageShell } from './cashback-page-shell'
import { BigAddButton } from './big-add-button'
import { SectionEyebrow } from './section-eyebrow'

type Template = {
  type: RuleType
  label: string
  description: string
  demo: string[]
}

const TEMPLATES: Template[] = [
  {
    type: 'percent_invoice',
    label: 'Persentase total pembelian',
    description: 'Reward dihitung sebagai persentase dari nominal total faktur.',
    demo: ['cth. 1% dari total faktur'],
  },
  {
    type: 'tiered_per_item',
    label: 'Tiering harga item standar',
    description: 'Setiap item diberi reward sesuai harga item.',
    demo: ['Harga < Rp100.000 — Rp5.000', 'Rp100.000–200.000 — Rp10.000', 'Harga > Rp200.000 — Rp15.000'],
  },
  {
    type: 'tiered_per_item',
    label: 'Tiering harga item nominal besar',
    description: 'Setiap item diberi reward besar sesuai harga item.',
    demo: ['Harga < Rp3.000.000 — Rp150.000', 'Rp3.000.000–6.000.000 — Rp200.000', 'Harga > Rp6.000.000 — Rp250.000'],
  },
  {
    type: 'fixed_per_unit',
    label: 'Nominal per item',
    description: 'Setiap item pembelian mendapat nominal reward tetap yang Anda tentukan.',
    demo: ['cth. Rp150.000 per item'],
  },
]

const TIER_PRESETS: Record<string, RuleTier[]> = {
  'Tiering harga item standar': [
    { minHarga: 0, amount: 5000 },
    { minHarga: 100000, amount: 10000 },
    { minHarga: 200001, amount: 15000 },
  ],
  'Tiering harga item nominal besar': [
    { minHarga: 0, amount: 150000 },
    { minHarga: 3000000, amount: 200000 },
    { minHarga: 6000001, amount: 250000 },
  ],
}

function ruleBadge(rule: SupplierRule): string {
  if (rule.type === 'percent_invoice' || rule.type === 'percent') return 'PERSENTASE'
  if (rule.type === 'tiered_per_item') {
    const maxTier = Math.max(0, ...(rule.tiers ?? []).map((x) => x.amount))
    return maxTier <= 15000 ? 'TIERING STANDAR' : 'TIERING NOMINAL BESAR'
  }
  return 'NOMINAL PER ITEM'
}

function shortDescribe(rule: SupplierRule): string {
  if (rule.type === 'percent_invoice') return `${rule.amount}% dari total pembelian`
  if (rule.type === 'percent') return `${rule.amount}% dari harga item`
  if (rule.type === 'tiered_per_item') {
    const amounts = [...(rule.tiers ?? [])]
      .sort((a, b) => a.minHarga - b.minHarga)
      .map((x) => formatIDR(x.amount))
      .join(' / ')
    return `${amounts} per item`
  }
  return `${formatIDR(rule.amount)} per item`
}

function TierEditor({
  tiers,
  onChange,
}: {
  tiers: RuleTier[]
  onChange: (tiers: RuleTier[]) => void
}) {
  return (
    <div className='space-y-2'>
      <Label>Tier harga item</Label>
      <p className='text-xs text-muted-foreground'>
        Harga mulai dari (Rp) → reward per item (Rp). Tier terakhir berlaku untuk harga tertinggi.
      </p>
      {tiers.map((tier, i) => (
        <div key={i} className='flex items-center gap-2'>
          <Input
            type='number'
            className='flex-1'
            aria-label='Harga mulai dari'
            value={tier.minHarga}
            onChange={(e) =>
              onChange(tiers.map((x, j) => (j === i ? { ...x, minHarga: Number(e.target.value) } : x)))
            }
          />
          <span className='text-muted-foreground'>→</span>
          <Input
            type='number'
            className='flex-1'
            aria-label='Reward per item'
            value={tier.amount}
            onChange={(e) =>
              onChange(tiers.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)))
            }
          />
          <Button
            size='icon'
            variant='ghost'
            disabled={tiers.length <= 1}
            onClick={() => onChange(tiers.filter((_, j) => j !== i))}
          >
            <Trash2 className='size-4' />
          </Button>
        </div>
      ))}
      <Button
        variant='outline'
        size='sm'
        onClick={() => onChange([...tiers, { minHarga: 0, amount: 10000 }])}
      >
        <Plus /> Tambah Tier
      </Button>
    </div>
  )
}

export function CashbackRulesPage() {
  const rules = useCashbackStore((s) => s.rules)
  const setRules = useCashbackStore((s) => s.setRules)
  const addSupplier = useCashbackStore((s) => s.addSupplier)

  const [activeTemplate, setActiveTemplate] = useState('Nominal per item')
  const [pemasok, setPemasok] = useState('')
  const [type, setType] = useState<RuleType>('fixed_per_unit')
  const [amount, setAmount] = useState(150000)
  const [tiers, setTiers] = useState<RuleTier[]>([{ minHarga: 0, amount: 150000 }])
  const [kategori, setKategori] = useState('')
  const [catatan, setCatatan] = useState('')
  const [expandedSupplier, setExpandedSupplier] = useState<string | null>(null)
  const [requiresLunas, setRequiresLunas] = useState(true)
  const [typePickerFor, setTypePickerFor] = useState<'add' | 'edit' | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<SupplierRule | null>(null)
  const [editTemplateLabel, setEditTemplateLabel] = useState('')
  const [editPemasok, setEditPemasok] = useState('')
  const [editType, setEditType] = useState<RuleType>('fixed_per_unit')
  const [editAmount, setEditAmount] = useState(150000)
  const [editTiers, setEditTiers] = useState<RuleTier[]>([{ minHarga: 0, amount: 150000 }])
  const [editKategori, setEditKategori] = useState('')
  const [editCatatan, setEditCatatan] = useState('')
  const [editRequiresLunas, setEditRequiresLunas] = useState(true)

  function applyTemplate(t: Template) {
    setActiveTemplate(t.label)
    setType(t.type)
    if (t.type === 'percent_invoice') setAmount(1)
    if (t.type === 'fixed_per_unit') setAmount(150000)
    if (t.type === 'tiered_per_item') setTiers(TIER_PRESETS[t.label] ?? [{ minHarga: 0, amount: 10000 }])
  }

  function applyEditTemplate(tpl: Template) {
    setEditTemplateLabel(tpl.label)
    setEditType(tpl.type)
    if (tpl.type === 'percent_invoice') setEditAmount(1)
    if (tpl.type === 'fixed_per_unit') setEditAmount(150000)
    if (tpl.type === 'tiered_per_item')
      setEditTiers(TIER_PRESETS[tpl.label] ?? [{ minHarga: 0, amount: 10000 }])
  }

  function openEditRule(rule: SupplierRule) {
    setEditingRule(rule)
    setEditPemasok(rule.pemasok)
    setEditType(rule.type)
    setEditAmount(rule.amount || 150000)
    setEditTiers(
      rule.tiers?.length
        ? rule.tiers.map((x) => ({ ...x }))
        : [{ minHarga: 0, amount: rule.amount || 10000 }]
    )
    setEditKategori(rule.kategori ?? '')
    setEditCatatan(rule.catatan ?? '')
    setEditRequiresLunas(rule.requiresLunas)
    setEditTemplateLabel(
      rule.type === 'percent_invoice' || rule.type === 'percent'
        ? 'Persentase total pembelian'
        : rule.type === 'tiered_per_item'
          ? Math.max(0, ...(rule.tiers ?? []).map((x) => x.amount)) <= 15000
            ? 'Tiering harga item standar'
            : 'Tiering harga item nominal besar'
          : 'Nominal per item'
    )
  }

  function saveEditRule() {
    if (!editingRule) return
    const supplierName = editPemasok.trim().toUpperCase()
    if (!supplierName) {
      toast.error('Isi nama supplier dulu.')
      return
    }
    if (editType === 'tiered_per_item') {
      if (!editTiers.length || editTiers.some((x) => !(x.amount >= 0))) {
        toast.error('Isi tier harga dengan benar.')
        return
      }
    } else if (!(editAmount > 0)) {
      toast.error('Isi nominal dengan benar.')
      return
    }
    setRules((prev) =>
      prev.map((r) =>
        r.id === editingRule.id
          ? {
              ...r,
              pemasok: supplierName,
              type: editType,
              amount: editType === 'tiered_per_item' ? 0 : editAmount,
              tiers:
                editType === 'tiered_per_item'
                  ? [...editTiers].sort((a, b) => a.minHarga - b.minHarga)
                  : undefined,
              kategori: editKategori.trim().toUpperCase(),
              catatan: editCatatan.trim() || undefined,
              requiresLunas: editRequiresLunas,
            }
          : r
      )
    )
    addSupplier(supplierName)
    setExpandedSupplier(supplierName)
    setEditingRule(null)
    toast.success('Ketentuan diperbarui.')
  }

  function hapusEditingRule() {
    if (!editingRule) return
    setRules((prev) => prev.filter((r) => r.id !== editingRule.id))
    setEditingRule(null)
    toast.success('Ketentuan dihapus.')
  }

  const rulesBySupplier = [...new Map(rules.map((r) => [r.pemasok, r])).keys()]
    .sort()
    .map((supplier) => ({ supplier, rules: rules.filter((r) => r.pemasok === supplier) }))

  function addRule() {
    if (!pemasok.trim()) {
      toast.error('Isi nama supplier dulu.')
      return
    }
    if (type === 'tiered_per_item') {
      if (!tiers.length || tiers.some((t) => !(t.amount >= 0))) {
        toast.error('Isi tier harga dengan benar.')
        return
      }
    } else if (!(amount > 0)) {
      toast.error('Isi nominal dengan benar.')
      return
    }
    const supplierName = pemasok.trim().toUpperCase()
    setRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        pemasok: supplierName,
        type,
        amount: type === 'tiered_per_item' ? 0 : amount,
        tiers:
          type === 'tiered_per_item'
            ? [...tiers].sort((a, b) => a.minHarga - b.minHarga)
            : undefined,
        kategori: kategori.trim().toUpperCase(),
        catatan: catatan.trim() || undefined,
        requiresLunas,
      },
    ])
    addSupplier(supplierName)
    toast.success('Aturan cashback ditambahkan. Supplier boleh punya lebih dari satu aturan — rewardnya dijumlahkan.')
    setAddOpen(false)
  }

  return (
    <CashbackPageShell>
      <SectionEyebrow label='Aturan & Skema' className='mb-4' />
      <div className='mb-5'>
        <h1 className='text-3xl font-bold tracking-tight'>Ketentuan Reward Supplier</h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Isi manual pemasok yang punya kesepakatan reward. Setiap pemasok bisa punya lebih dari
          satu ketentuan, dan cashback fakturnya adalah jumlah dari semua ketentuan tersebut.
        </p>
      </div>

      <div className='space-y-4'>
        {!addOpen ? (
          <BigAddButton
            title='Tambah Aturan'
            description='Klik untuk membuka form tambah aturan cashback'
            onClick={() => setAddOpen(true)}
          />
        ) : (
        <Card>
          <CardHeader className='flex flex-row items-start justify-between gap-3'>
            <div>
            <CardTitle>Tambah Aturan</CardTitle>
            <CardDescription>Jenis terpilih: {activeTemplate}</CardDescription>
            </div>
            <Button type='button' variant='ghost' size='sm' onClick={() => setAddOpen(false)}>
              <ChevronUp /> Sembunyikan
            </Button>
          </CardHeader>
          <CardContent className='space-y-3'>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1'>
                <Label>Nama Supplier</Label>
                <Input
                  placeholder='cth. WIJAYA COMPUTER'
                  value={pemasok}
                  onChange={(e) => setPemasok(e.target.value)}
                />
              </div>
              <div className='space-y-1'>
                <Label>Kategori (opsional)</Label>
                <Input
                  placeholder='cth. LAPTOP, kosong = semua'
                  value={kategori}
                  onChange={(e) => setKategori(e.target.value)}
                />
              </div>
              <div className='space-y-1'>
                <Label>Catatan (opsional)</Label>
                <Input
                  placeholder='cth. TBU karena pakai selisih harga'
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                />
              </div>
              <div className='space-y-1 sm:col-span-2'>
                <Label>Jenis Ketentuan</Label>
                <Button
                  type='button'
                  variant='outline'
                  className='w-full justify-between font-normal'
                  onClick={() => setTypePickerFor('add')}
                >
                  <span className='truncate'>{activeTemplate}</span>
                  <ChevronDown className='size-4 shrink-0 opacity-50' />
                </Button>
                <p className='text-xs text-muted-foreground'>
                  Klik untuk memilih jenis ketentuan lain.
                </p>
              </div>
            </div>

            {type === 'percent_invoice' && (
              <div className='space-y-1'>
                <Label>Persentase dari total faktur (%)</Label>
                <Input type='number' step='0.01' value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
                <p className='text-xs text-muted-foreground'>
                  Contoh: 1 berarti 1% dari nilai total satu faktur.
                </p>
              </div>
            )}

            {type === 'fixed_per_unit' && (
              <div className='space-y-1'>
                <Label>Nominal per item (Rp)</Label>
                <Input type='number' value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
              </div>
            )}

            {type === 'tiered_per_item' && <TierEditor tiers={tiers} onChange={setTiers} />}

            <label className='flex items-center gap-2 text-sm'>
              <Checkbox
                checked={requiresLunas}
                onCheckedChange={(c) => setRequiresLunas(c === true)}
              />
              Wajib sudah Lunas agar bisa dicairkan
            </label>
            <Button className='w-full' onClick={addRule}>
              <Plus /> Tambah Aturan
            </Button>
          </CardContent>
        </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Daftar pemasok</CardTitle>
            <CardDescription>{rulesBySupplier.length} pemasok dikelola</CardDescription>
          </CardHeader>
          <CardContent className='divide-y'>
            {rulesBySupplier.length > 0 && (
              <div className='hidden pb-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase sm:grid sm:grid-cols-[minmax(220px,0.9fr)_1.4fr_80px] sm:gap-4'>
                <span>Supplier</span>
                <span>Aturan</span>
                <span className='text-right'>Aksi</span>
              </div>
            )}
            {rulesBySupplier.map(({ supplier, rules: srules }) => {
              const notes = srules.map((r) => r.catatan).filter(Boolean) as string[]
              const summary = srules.map(shortDescribe).join(' + ')
              const expanded = expandedSupplier === supplier
              return (
                <div key={supplier} className='py-3'>
                  <div className='grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(220px,0.9fr)_1.4fr_80px] sm:gap-4'>
                    <div className='min-w-0'>
                      <p className='flex flex-wrap items-center gap-2 font-semibold'>
                        <span>{supplier}</span>
                        <Badge variant='secondary' className='text-[10px]'>
                          {srules.length > 1
                            ? `${srules.length} KETENTUAN`
                            : ruleBadge(srules[0])}
                        </Badge>
                      </p>
                    </div>
                    <p className='text-sm text-muted-foreground'>
                      {summary}
                      {notes.length ? ` · ${notes.join(' · ')}` : ''}
                    </p>
                    <div className='flex shrink-0 justify-end gap-2'>
                      <Button
                        size='icon'
                        variant='outline'
                        className='rounded-full'
                        title='Lihat / kelola ketentuan supplier ini'
                        onClick={() => setExpandedSupplier(expanded ? null : supplier)}
                      >
                        <Pencil className='size-4' />
                      </Button>
                      <Button
                        size='icon'
                        variant='outline'
                        className='rounded-full'
                        title='Hapus semua ketentuan supplier ini'
                        onClick={() => {
                          setRules((prev) => prev.filter((r) => r.pemasok !== supplier))
                          if (expandedSupplier === supplier) setExpandedSupplier(null)
                          toast.success(`Ketentuan ${supplier} dihapus.`)
                        }}
                      >
                        <Trash2 className='size-4' />
                      </Button>
                    </div>
                  </div>
                  {expanded && (
                    <div className='mt-3 space-y-2 rounded-md bg-muted/40 p-3'>
                      {srules.map((rule) => (
                        <div
                          key={rule.id}
                          className='flex items-start gap-3 rounded-md border bg-background p-3'
                        >
                          <div className='flex-1'>
                            <p className='text-sm font-medium'>
                              {describeRule(rule)}
                              {rule.requiresLunas ? ' • wajib lunas' : ' • boleh belum lunas'}
                            </p>
                            {rule.catatan && (
                              <p className='text-xs text-muted-foreground'>{rule.catatan}</p>
                            )}
                            {rule.type === 'tiered_per_item' && (
                              <div className='mt-1 space-y-0.5 text-xs text-muted-foreground'>
                                {[...(rule.tiers ?? [])]
                                  .sort((a, b) => a.minHarga - b.minHarga)
                                  .map((tier, i, arr) => {
                                    const next = arr[i + 1]
                                    const range = next
                                      ? `${formatIDR(tier.minHarga)} – ${formatIDR(next.minHarga - 1)}`
                                      : `> ${formatIDR(tier.minHarga)}`
                                    return (
                                      <p key={i} className='flex justify-between gap-4'>
                                        <span>
                                          {tier.minHarga === 0
                                            ? `Harga < ${formatIDR(next?.minHarga ?? 0)}`
                                            : range}
                                        </span>
                                        <span className='font-medium text-foreground'>
                                          {formatIDR(tier.amount)}
                                        </span>
                                      </p>
                                    )
                                  })}
                              </div>
                            )}
                          </div>
                          <div className='flex shrink-0 gap-1'>
                            <Button
                              size='icon'
                              variant='outline'
                              className='rounded-full'
                              title='Edit ketentuan ini'
                              onClick={() => openEditRule(rule)}
                            >
                              <Pencil className='size-4' />
                            </Button>
                            <Button
                              size='icon'
                              variant='ghost'
                              title='Hapus ketentuan ini'
                              onClick={() => {
                                setRules((prev) => prev.filter((r) => r.id !== rule.id))
                                toast.success('Ketentuan dihapus.')
                              }}
                            >
                              <Trash2 className='size-4' />
                            </Button>
                          </div>
                        </div>
                      ))}
                      <Button
                        variant='outline'
                        size='sm'
                        onClick={() => {
                          setPemasok(supplier)
                          setAddOpen(true)
                        }}
                      >
                        <Plus /> Tambah ketentuan untuk {supplier}
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
            {!rulesBySupplier.length && (
              <p className='flex items-center gap-2 py-4 text-sm text-muted-foreground'>
                <CalendarDays className='size-4' /> Belum ada ketentuan — semua cashback Rp0.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Popup pilih jenis ketentuan */}
      <Dialog
        open={typePickerFor !== null}
        onOpenChange={(o) => {
          if (!o) setTypePickerFor(null)
        }}
      >
        <DialogContent className='sm:max-w-[720px]'>
          <DialogHeader>
            <DialogTitle>Pilih Jenis Ketentuan</DialogTitle>
            <DialogDescription>
              Klik satu jenis ketentuan untuk menerapkannya ke form yang sedang dibuka.
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-3 sm:grid-cols-2'>
            {TEMPLATES.map((t, i) => (
              <button
                key={t.label}
                type='button'
                onClick={() => {
                  if (typePickerFor === 'edit') applyEditTemplate(t)
                  else applyTemplate(t)
                  setTypePickerFor(null)
                }}
                className={
                  'rounded-lg border p-4 text-left transition-colors hover:border-primary/60 hover:bg-muted/50 ' +
                  ((typePickerFor === 'edit' ? editTemplateLabel : activeTemplate) === t.label
                    ? 'border-primary bg-primary/5'
                    : '')
                }
              >
                <p className='text-[11px] font-semibold tracking-widest text-muted-foreground uppercase'>
                  Jenis Ketentuan {i + 1}
                </p>
                <p className='mt-1 font-semibold'>{t.label}</p>
                <p className='mt-1 text-sm text-muted-foreground'>{t.description}</p>
                <div className='mt-2 space-y-0.5'>
                  {t.demo.map((d) => (
                    <p key={d} className='text-xs text-muted-foreground'>
                      {d}
                    </p>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog edit ketentuan existing (pensil per ketentuan) */}
      <Dialog
        open={!!editingRule}
        onOpenChange={(o) => {
          if (!o) setEditingRule(null)
        }}
      >
        <DialogContent className='sm:max-w-[640px]'>
          <DialogHeader>
            <DialogTitle>Edit Ketentuan — {editingRule?.pemasok}</DialogTitle>
            <DialogDescription>
              Ubah semua data ketentuan ini (supplier, jenis, nominal/tier, kategori, catatan,
              syarat lunas), atau hapus ketentuan ini saja.
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1'>
                <Label>Nama Supplier</Label>
                <Input
                  placeholder='cth. WIJAYA COMPUTER'
                  value={editPemasok}
                  onChange={(e) => setEditPemasok(e.target.value)}
                />
              </div>
              <div className='space-y-1'>
                <Label>Kategori (opsional)</Label>
                <Input
                  placeholder='cth. LAPTOP, kosong = semua'
                  value={editKategori}
                  onChange={(e) => setEditKategori(e.target.value)}
                />
              </div>
              <div className='space-y-1'>
                <Label>Catatan (opsional)</Label>
                <Input
                  placeholder='cth. TBU karena pakai selisih harga'
                  value={editCatatan}
                  onChange={(e) => setEditCatatan(e.target.value)}
                />
              </div>
              <div className='space-y-1'>
                <Label>Jenis Ketentuan</Label>
                <Button
                  type='button'
                  variant='outline'
                  className='w-full justify-between font-normal'
                  onClick={() => setTypePickerFor('edit')}
                >
                  <span className='truncate'>{editTemplateLabel}</span>
                  <ChevronDown className='size-4 shrink-0 opacity-50' />
                </Button>
              </div>
            </div>
            {editType === 'percent_invoice' && (
              <div className='space-y-1'>
                <Label>Persentase dari total faktur (%)</Label>
                <Input
                  type='number'
                  step='0.01'
                  value={editAmount}
                  onChange={(e) => setEditAmount(Number(e.target.value))}
                />
              </div>
            )}
            {editType === 'fixed_per_unit' && (
              <div className='space-y-1'>
                <Label>Nominal per item (Rp)</Label>
                <Input
                  type='number'
                  value={editAmount}
                  onChange={(e) => setEditAmount(Number(e.target.value))}
                />
              </div>
            )}
            {editType === 'tiered_per_item' && (
              <TierEditor tiers={editTiers} onChange={setEditTiers} />
            )}
            <label className='flex items-center gap-2 text-sm'>
              <Checkbox
                checked={editRequiresLunas}
                onCheckedChange={(c) => setEditRequiresLunas(c === true)}
              />
              Wajib sudah Lunas agar bisa dicairkan
            </label>
          </div>
          <DialogFooter>
            <Button variant='destructive' className='mr-auto' onClick={hapusEditingRule}>
              <Trash2 /> Hapus Ketentuan
            </Button>
            <Button variant='outline' onClick={() => setEditingRule(null)}>
              Batal
            </Button>
            <Button onClick={saveEditRule}>Simpan Perubahan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CashbackPageShell>
  )
}
