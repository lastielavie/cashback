import { useMemo, useState } from 'react'
import { Check, ChevronUp, ChevronsUpDown, HandCoins, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateID, formatIDR } from '../data/calculation'
import { knownSuppliers, useCashbackStore } from '../data/store'
import { CashbackPageShell } from './cashback-page-shell'
import { BigAddButton } from './big-add-button'
import { DateInput } from './date-input'
import { SectionEyebrow } from './section-eyebrow'

export function OutstandingManualPage() {
  const transactions = useCashbackStore((s) => s.transactions)
  const rules = useCashbackStore((s) => s.rules)
  const suppliers = useCashbackStore((s) => s.suppliers)
  const manualEntries = useCashbackStore((s) => s.manualEntries)
  const contacts = useCashbackStore((s) => s.supplierContacts)
  const addManualEntry = useCashbackStore((s) => s.addManualEntry)
  const removeManualEntry = useCashbackStore((s) => s.removeManualEntry)
  const addSupplier = useCashbackStore((s) => s.addSupplier)

  const supplierNames = useMemo(
    () => knownSuppliers(transactions, rules, suppliers, contacts),
    [transactions, rules, suppliers, contacts]
  )

  const totalLunas = manualEntries.reduce((a, e) => a + e.nominal, 0)
  const [supplierOpen, setSupplierOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

  const [form, setForm] = useState({
    supplier: '',
    tanggal: new Date().toISOString().slice(0, 10),
    keterangan: '',
    nominal: '',
  })

  function submit() {
    const supplier = form.supplier.trim().toUpperCase()
    const nominal = Math.round(Number(form.nominal.replace(/[^0-9]/g, '')) || 0)
    if (!supplier) {
      toast.error('Pilih supplier dulu.')
      return
    }
    if (!form.tanggal) {
      toast.error('Isi tanggal dulu.')
      return
    }
    if (!(nominal > 0)) {
      toast.error('Isi nominal lebih dari Rp0.')
      return
    }
    addSupplier(supplier)
    addManualEntry({
      supplier,
      tanggal: form.tanggal,
      keterangan: form.keterangan.trim(),
      nominal,
    })
    setForm({
      supplier: '',
      tanggal: new Date().toISOString().slice(0, 10),
      keterangan: '',
      nominal: '',
    })
    toast.success(`Outstanding manual ${supplier} ditambahkan: ${formatIDR(nominal)}`)
    setAddOpen(false)
  }

  return (
    <CashbackPageShell>
      <SectionEyebrow label='Catatan Manual' className='mb-4' />
      <div className='mb-5'>
        <h1 className='text-3xl font-bold tracking-tight'>Outstanding Manual</h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Catatan manual di luar data impor — dimulai kosong, ditambah lewat form di bawah.
          Klaim tercatat dikelola dari tombol pensil di samping tombol Klaim pada dashboard.
        </p>
      </div>

      <div className='mb-4 grid gap-4 sm:grid-cols-2'>
        <Card>
          <CardHeader className='pb-2'>
            <CardTitle className='text-sm font-medium'>Total Semua</CardTitle>
          </CardHeader>
          <CardContent>
            <div className='text-2xl font-bold'>{formatIDR(totalLunas)}</div>
            <p className='text-xs text-muted-foreground'>
              {manualEntries.length} catatan manual dari{' '}
              {new Set(manualEntries.map((e) => e.supplier)).size} supplier
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className='pb-2'>
            <CardTitle className='text-sm font-medium'>Total Lunas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className='text-2xl font-bold'>{formatIDR(totalLunas)}</div>
            <p className='text-xs text-muted-foreground'>
              Semua catatan manual tercatat sebagai lunas • masuk Outstanding di dashboard per
              supplier
            </p>
          </CardContent>
        </Card>
      </div>

      {!addOpen ? (
        <div className='mb-4'>
          <BigAddButton
            title='Tambah Outstanding Manual'
            description='Klik untuk membuka form tambah outstanding manual'
            onClick={() => setAddOpen(true)}
          />
        </div>
      ) : (
      <Card className='mb-4'>
        <CardHeader className='flex flex-row items-start justify-between gap-3'>
          <div>
          <CardTitle className='flex items-center gap-2'>
            <HandCoins className='size-5' /> Tambah Outstanding Manual
          </CardTitle>
          <CardDescription>
            Input supplier, tanggal, keterangan, dan nominal untuk mencatat outstanding manual
            baru.
          </CardDescription>
          </div>
          <Button type='button' variant='ghost' size='sm' onClick={() => setAddOpen(false)}>
            <ChevronUp /> Sembunyikan
          </Button>
        </CardHeader>
        <CardContent className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <div className='space-y-1'>
            <Label>Supplier</Label>
            <Popover open={supplierOpen} onOpenChange={setSupplierOpen}>
              <PopoverTrigger asChild>
                <Button
                  type='button'
                  variant='outline'
                  role='combobox'
                  aria-expanded={supplierOpen}
                  className='w-full justify-between font-normal'
                >
                  <span className='truncate'>{form.supplier || 'Pilih supplier…'}</span>
                  <ChevronsUpDown className='ms-auto size-4 shrink-0 opacity-50' />
                </Button>
              </PopoverTrigger>
              <PopoverContent className='p-0' align='start'>
                <Command>
                  <CommandInput placeholder='Cari supplier…' />
                  <CommandList>
                    <CommandEmpty>
                      Supplier tidak ditemukan. Tambahkan dulu di Data Supplier.
                    </CommandEmpty>
                    <CommandGroup>
                      {supplierNames.map((n) => (
                        <CommandItem
                          key={n}
                          value={n}
                          onSelect={() => {
                            setForm({ ...form, supplier: n })
                            setSupplierOpen(false)
                          }}
                        >
                          {n}
                          <Check
                            className={cn(
                              'ms-auto size-4',
                              form.supplier === n ? 'opacity-100' : 'opacity-0'
                            )}
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <div className='space-y-1'>
            <Label>Tanggal</Label>
            <DateInput
              value={form.tanggal}
              onChange={(v) => setForm({ ...form, tanggal: v })}
            />
          </div>
          <div className='space-y-1'>
            <Label>Keterangan</Label>
            <Input
              placeholder='cth. Cashback faktur manual Nov'
              value={form.keterangan}
              onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
            />
          </div>
          <div className='space-y-1'>
            <Label>Nominal (Rp)</Label>
            <Input
              type='number'
              placeholder='cth. 250000'
              value={form.nominal}
              onChange={(e) => setForm({ ...form, nominal: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
          </div>
          <div className='lg:col-span-4'>
            <Button onClick={submit}>
              <Plus /> Tambah
            </Button>
          </div>
        </CardContent>
      </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Daftar Outstanding Manual</CardTitle>
          <CardDescription>{manualEntries.length} catatan manual</CardDescription>
        </CardHeader>
        <CardContent>
          <div className='overflow-x-auto'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Keterangan</TableHead>
                  <TableHead className='text-right'>Nominal (Rp)</TableHead>
                  <TableHead className='text-right'>Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {manualEntries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className='whitespace-nowrap'>{formatDateID(e.tanggal)}</TableCell>
                    <TableCell className='font-medium'>{e.supplier}</TableCell>
                    <TableCell>{e.keterangan || <span className='text-muted-foreground'>-</span>}</TableCell>
                    <TableCell className='text-right font-medium whitespace-nowrap'>
                      {formatIDR(e.nominal)}
                    </TableCell>
                    <TableCell className='text-right'>
                      <Button
                        size='sm'
                        variant='ghost'
                        onClick={() => {
                          removeManualEntry(e.id)
                          toast.success('Catatan manual dihapus.')
                        }}
                      >
                        <Trash2 /> Hapus
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!manualEntries.length && (
                  <TableRow>
                    <TableCell colSpan={5} className='py-8 text-center text-muted-foreground'>
                      Belum ada outstanding manual. Tambahkan lewat form di atas.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </CashbackPageShell>
  )
}
