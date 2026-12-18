import { useMemo, useState } from 'react'
import { Building2, ChevronUp, Pencil, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCashbackStore, type SupplierContact } from '../data/store'
import { CashbackPageShell } from './cashback-page-shell'
import { BigAddButton } from './big-add-button'
import { SectionEyebrow } from './section-eyebrow'

type SupplierForm = {
  nama: string
  pic: string
  phone: string
  email: string
  category: string
  address: string
  upping: string
  murni: string
  lainnya: string
  rewardForm: string
}

const EMPTY_FORM: SupplierForm = {
  nama: '',
  pic: '',
  phone: '',
  email: '',
  category: '',
  address: '',
  upping: '',
  murni: '',
  lainnya: '',
  rewardForm: '',
}

export function SupplierPage() {
  const transactions = useCashbackStore((s) => s.transactions)
  const rules = useCashbackStore((s) => s.rules)
  const suppliers = useCashbackStore((s) => s.suppliers)
  const contacts = useCashbackStore((s) => s.supplierContacts)
  const addSupplier = useCashbackStore((s) => s.addSupplier)
  const removeSupplier = useCashbackStore((s) => s.removeSupplier)
  const setSupplierContact = useCashbackStore((s) => s.setSupplierContact)

  const [form, setForm] = useState<SupplierForm>(EMPTY_FORM)
  const [addOpen, setAddOpen] = useState(false)
  const [editingName, setEditingName] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  // Daftar Data Supplier: hanya dari profil bawaan + tambahan manual di Data Master
  const supplierNames = useMemo(
    () => [...new Set([...suppliers, ...Object.keys(contacts)])].sort(),
    [suppliers, contacts]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return supplierNames
    return supplierNames.filter((nama) => {
      const c = contacts[nama]
      const hay = `${nama} ${c?.pic ?? ''} ${c?.address ?? ''} ${c?.category ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [supplierNames, contacts, query])

  function saveContact() {
    const nama = form.nama.trim().toUpperCase()
    if (!nama) {
      toast.error('Isi nama supplier dulu.')
      return
    }
    const contact: SupplierContact = {
      pic: form.pic.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      category: form.category.trim(),
      address: form.address.trim(),
      upping: form.upping.trim(),
      murni: form.murni,
      lainnya: form.lainnya.trim(),
      rewardForm: form.rewardForm,
    }
    addSupplier(nama)
    setSupplierContact(nama, contact)
    setForm(EMPTY_FORM)
    setEditingName(null)
    toast.success(`Kontak ${nama} disimpan.`)
    setAddOpen(false)
  }

  function editSupplier(nama: string) {
    setAddOpen(true)
    const c = contacts[nama]
    setEditingName(nama)
    setForm({
      nama,
      pic: c?.pic ?? '',
      phone: c?.phone ?? '',
      email: c?.email ?? '',
      category: c?.category ?? '',
      address: c?.address ?? '',
      upping: c?.upping ?? '',
      murni: c?.murni ?? '',
      lainnya: c?.lainnya ?? '',
      rewardForm: c?.rewardForm ?? '',
    })
  }

  function removeSupplierRow(nama: string) {
    const onlyManual =
      !transactions.some((t) => t.pemasok === nama) && !rules.some((r) => r.pemasok === nama)
    if (onlyManual) {
      removeSupplier(nama)
      toast.success(`Supplier ${nama} dihapus.`)
    } else {
      setSupplierContact(nama, null)
      toast.success(`Kontak ${nama} dihapus.`)
    }
    if (editingName === nama) {
      setEditingName(null)
      setForm(EMPTY_FORM)
    }
  }

  const field = (
    label: string,
    key: keyof SupplierForm,
    placeholder: string,
    span?: boolean
  ) => (
    <div className={span ? 'space-y-1 sm:col-span-2 lg:col-span-4' : 'space-y-1'}>
      <Label>{label}</Label>
      <Input
        placeholder={placeholder}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  )

  return (
    <CashbackPageShell>
      <SectionEyebrow label='Data Master' className='mb-4' />
      <div className='mb-5'>
        <h1 className='text-3xl font-bold tracking-tight'>Data Supplier</h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Daftar supplier aktif beserta kontak owner dan ketentuan cashback dari file Excel
          supplier.
        </p>
      </div>

      {!addOpen ? (
        <div className='mb-4'>
          <BigAddButton
            title='Tambah Supplier'
            description='Klik untuk membuka form tambah supplier dan kontak'
            onClick={() => setAddOpen(true)}
          />
        </div>
      ) : (
        <Card className='mb-4'>
          <CardHeader className='flex flex-row items-start justify-between gap-3'>
            <div>
              <CardTitle className='flex items-center gap-2'>
                <Building2 className='size-5' />
                {editingName ? `Edit Kontak — ${editingName}` : 'Tambah / Simpan Kontak Supplier'}
              </CardTitle>
              <CardDescription>
                Ketik nama supplier (yang sudah terdaftar dari transaksi/aturan juga bisa diisi
                kontaknya), lalu simpan. Nama baru akan otomatis ditambahkan sebagai supplier.
              </CardDescription>
            </div>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => {
                setAddOpen(false)
                setEditingName(null)
                setForm(EMPTY_FORM)
              }}
            >
              <ChevronUp /> Sembunyikan
            </Button>
          </CardHeader>
          <CardContent className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
            <div className='space-y-1'>
              <Label>Nama Supplier</Label>
              <Input
                placeholder='cth. WIJAYA COMPUTER'
                list='supplier-names'
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
              />
              <datalist id='supplier-names'>
                {supplierNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            {field('Owner / PIC', 'pic', 'cth. KOH MICHAEL')}
            {field('WA / Telepon', 'phone', 'cth. 6282177724875')}
            {field('Email', 'email', 'cth. sales@supplier.co.id')}
            {field('Kategori / Jenis Supplier', 'category', 'cth. Laptop Second + Sparepart Laptop')}
            {field('Alamat', 'address', 'cth. HARCO MANGGA DUA', true)}
            {field('Upping', 'upping', 'cth. CB 1% per bulan / <3jt CB 150rb')}
            <div className='space-y-1'>
              <Label>Murni</Label>
              <Select value={form.murni} onValueChange={(v) => setForm({ ...form, murni: v })}>
                <SelectTrigger className='w-full'>
                  <SelectValue placeholder='Pilih' />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='ADA'>ADA</SelectItem>
                  <SelectItem value='TIDAK ADA'>TIDAK ADA</SelectItem>
                  <SelectItem value='-'>-</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {field('Lainnya', 'lainnya', 'cth. REBATE / PROGRAM / TIDAK ADA')}
            <div className='space-y-1'>
              <Label>Bentuk Reward</Label>
              <Select
                value={form.rewardForm}
                onValueChange={(v) => setForm({ ...form, rewardForm: v })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue placeholder='Pilih' />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='CASH'>CASH</SelectItem>
                  <SelectItem value='BARANG'>BARANG</SelectItem>
                  <SelectItem value='CASH / BARANG'>CASH / BARANG</SelectItem>
                  <SelectItem value='CN'>CN</SelectItem>
                  <SelectItem value='CN / POIN'>CN / POIN</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className='flex gap-2 lg:col-span-4'>
              <Button onClick={saveContact}>Simpan Kontak</Button>
              {editingName && (
                <Button
                  variant='ghost'
                  onClick={() => {
                    setEditingName(null)
                    setForm(EMPTY_FORM)
                    setAddOpen(false)
                  }}
                >
                  Batal Edit
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className='flex flex-row flex-wrap items-start justify-between gap-3'>
          <div>
            <CardTitle>Daftar supplier</CardTitle>
            <CardDescription>
              {filtered.length} supplier tercatat
              {query && filtered.length !== supplierNames.length
                ? ` dari ${supplierNames.length} (hasil pencarian)`
                : ''}
            </CardDescription>
          </div>
          <div className='relative w-full sm:w-[280px]'>
            <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
            <Input
              className='ps-9'
              placeholder='Cari supplier, owner, atau alamat'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent>
          <div>
            <Table className='table-fixed text-xs [&_td]:px-2 [&_td]:py-2.5 [&_th]:px-2'>
              <TableHeader>
                <TableRow>
                  <TableHead className='w-[34%]'>Supplier</TableHead>
                  <TableHead className='w-[27%]'>Upping</TableHead>
                  <TableHead className='w-[10%]'>Murni</TableHead>
                  <TableHead className='w-[11%]'>Lainnya</TableHead>
                  <TableHead className='w-[8%]'>Bentuk</TableHead>
                  <TableHead className='w-[10%] text-right'>
                    <span className='sr-only'>Aksi</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((nama, idx) => {
                  const c = contacts[nama]
                  const onlyManual =
                    !transactions.some((x) => x.pemasok === nama) &&
                    !rules.some((r) => r.pemasok === nama)
                  return (
                    <TableRow key={nama}>
                      <TableCell className='align-top whitespace-normal'>
                        <div className='flex gap-3'>
                          <div className='mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold'>
                            {idx + 1}
                          </div>
                          <div className='min-w-0'>
                            <p className='text-sm font-semibold break-words'>{nama}</p>
                            {c?.category && (
                              <p className='text-xs text-muted-foreground'>{c.category}</p>
                            )}
                            <p className='mt-0.5 text-xs break-words'>
                              {c?.pic || '-'}
                              {c?.phone ? ` - ${c.phone}` : ''}
                            </p>
                            {c?.address && (
                              <p className='truncate text-xs text-muted-foreground' title={c.address}>
                              {c.address}
                            </p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className='align-top text-xs whitespace-normal break-words'>
                        {c?.upping || '-'}
                      </TableCell>
                      <TableCell className='align-top text-xs whitespace-normal break-words'>{c?.murni || '-'}</TableCell>
                      <TableCell className='align-top text-xs whitespace-normal break-words'>{c?.lainnya || '-'}</TableCell>
                      <TableCell className='align-top whitespace-normal'>
                        {c?.rewardForm ? (
                          <Badge variant='outline' className='rounded-full text-center text-[10px] leading-tight whitespace-normal'>
                            {c.rewardForm}
                          </Badge>
                        ) : (
                          <span className='text-xs text-muted-foreground'>-</span>
                        )}
                      </TableCell>
                      <TableCell className='align-top'>
                        <div className='flex justify-end gap-1'>
                          <Button
                            size='icon'
                            variant='ghost'
                            className='size-7'
                            title='Edit kontak'
                            onClick={() => editSupplier(nama)}
                          >
                            <Pencil className='size-4' />
                          </Button>
                          <Button
                            size='icon'
                            variant='ghost'
                            className='size-7'
                            title={onlyManual ? 'Hapus supplier' : 'Hapus kontak'}
                            onClick={() => removeSupplierRow(nama)}
                          >
                            <Trash2 className='size-4' />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {!filtered.length && (
                  <TableRow>
                    <TableCell colSpan={6} className='py-8 text-center text-muted-foreground'>
                      {query
                        ? `Tidak ada supplier yang cocok dengan "${query}".`
                        : 'Belum ada supplier.'}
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
