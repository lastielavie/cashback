import type { PurchaseRow } from './schema'

function row(
  cabang: string,
  tanggal: string,
  faktur: string,
  kodeBarang: string,
  namaBarang: string,
  qty: number,
  harga: number,
  pemasok: string,
  statusPembayaran: string,
  kategori = 'LAPTOP'
): PurchaseRow {
  return {
    cabang,
    tanggal,
    faktur,
    kategori,
    kodeBarang,
    namaBarang,
    qty,
    harga,
    pemasok,
    statusPembayaran,
  }
}

const LUNAS = 'Lunas'
const BELUM = 'Belum Lunas'
const rows: PurchaseRow[] = []

// ---------- BOSS SPAREPART: edge tier + seri kumulatif 100jt (semua Desember) ----------
rows.push(
  row('MFlash Ceger', '2026-12-02', 'PI.2026.12.88000', 'BS-EDGE-A', 'BARANG EDGE A', 1, 99999, 'BOSS SPAREPART', LUNAS),
  row('MFlash Ceger', '2026-12-02', 'PI.2026.12.88000', 'BS-EDGE-B', 'BARANG EDGE B', 1, 100000, 'BOSS SPAREPART', LUNAS),
  row('MFlash Ceger', '2026-12-02', 'PI.2026.12.88000', 'BS-EDGE-C', 'BARANG EDGE C', 1, 200000, 'BOSS SPAREPART', LUNAS),
  row('MFlash Ceger', '2026-12-02', 'PI.2026.12.88000', 'BS-EDGE-D', 'BARANG EDGE D', 1, 200001, 'BOSS SPAREPART', LUNAS),
  row('MFlash Ceger', '2026-12-20', 'PI.2026.12.88050', 'BS-PENDING', 'BARANG BOSS BELUM LUNAS', 1, 2500000, 'BOSS SPAREPART', BELUM)
)
// Seri 34 faktur @Rp3jt , 15 Des: kumulatif lunas sebelum seri = Rp600rb (edge).
// Setelah 33 seri = Rp99,6jt (persen 0); seri ke-34 -> Rp102,6jt menembus 100jt (+Rp1.000.000).
for (let i = 1; i <= 34; i++) {
  rows.push(
    row(
      'MFlash Ceger',
      '2026-12-15',
      `PI.2026.12.${88000 + i}`,
      `BS-SERI-${i}`,
      'SPAREPART BOSS SERI',
      1,
      3000000,
      'BOSS SPAREPART',
      LUNAS
    )
  )
}
// Boss Januari: kumulatif mulai dari nol lagi -> persen 0, tier saja
rows.push(
  row('MFlash Ceger', '2027-01-05', 'PI.2027.01.88001', 'BS-JAN', 'BARANG BOSS JANUARI', 1, 3000000, 'BOSS SPAREPART', LUNAS)
)

// ---------- Supplier lain: 1 faktur lunas + 1 baris belum lunas @Rp1jt ----------
function supplierCase(
  pemasok: string,
  fakturLunas: string,
  items: { nama: string; qty: number; harga: number }[],
  cabang = 'MFlash Klender'
) {
  for (const [j, it] of items.entries()) {
    rows.push(
      row(cabang, '2026-12-10', fakturLunas, `DUMMY-${pemasok.slice(0, 4)}-${j}`, it.nama, it.qty, it.harga, pemasok, LUNAS)
    )
  }
  rows.push(
    row(cabang, '2026-12-18', fakturLunas.replace('880', '889'), `DUMMY-${pemasok.slice(0, 4)}-P`, 'BARANG BELUM LUNAS', 1, 1000000, pemasok, BELUM)
  )
}

supplierCase('COMPONENT SHOP', 'PI.2026.12.88060', [
  { nama: 'ITEM COMP A', qty: 2, harga: 50000 },
  { nama: 'ITEM COMP B', qty: 1, harga: 150000 },
  { nama: 'ITEM COMP C', qty: 1, harga: 250000 },
])
supplierCase('DGIP (PT. DISTRIBUTOR GADGET INDONESIA)', 'PI.2026.12.88061', [
  { nama: 'LAPTOP DGIP A', qty: 1, harga: 4000000 },
  { nama: 'LAPTOP DGIP B', qty: 1, harga: 6000000 },
])
supplierCase('DRAGON ASIA SPAREPART', 'PI.2026.12.88062', [
  { nama: 'ITEM DRAGON A', qty: 1, harga: 100000 },
  { nama: 'ITEM DRAGON B', qty: 1, harga: 200000 },
])
supplierCase('JURAGAN HANDPHONE PGC', 'PI.2026.12.88063', [
  { nama: 'HP JURAGAN A', qty: 1, harga: 4000000, },
  { nama: 'HP JURAGAN B', qty: 1, harga: 1000000 },
])
supplierCase('LAPTOP MURAH JAKARTA', 'PI.2026.12.88064', [
  { nama: 'LAPTOP MURAH A', qty: 1, harga: 2999999 },
  { nama: 'LAPTOP MURAH B', qty: 1, harga: 3000000 },
  { nama: 'LAPTOP MURAH C', qty: 1, harga: 6000000 },
  { nama: 'LAPTOP MURAH D', qty: 1, harga: 6000001 },
])
supplierCase('MEGATECH', 'PI.2026.12.88065', [{ nama: 'ITEM MEGATECH', qty: 3, harga: 2000000 }])
supplierCase('MULIA PONSEL', 'PI.2026.12.88066', [{ nama: 'HP MULIA', qty: 1, harga: 2500000 }])
supplierCase('NEXLINK', 'PI.2026.12.88067', [{ nama: 'ITEM NEXLINK', qty: 1, harga: 2000000 }])
supplierCase('PT INDIGITAL TRADING - MTECH, NYK', 'PI.2026.12.88068', [
  { nama: 'ITEM INDIGITAL A', qty: 1, harga: 1000000 },
  { nama: 'ITEM INDIGITAL B', qty: 1, harga: 3000000 },
])
supplierCase('PT OASE TEKNOLOGI ASIA BANDUNG (OLIKE)', 'PI.2026.12.88069', [
  { nama: 'ITEM OLIKE', qty: 1, harga: 8000000 },
])
supplierCase('PT. WOOK GLOBAL TECHNOLOGY (ROBOT-VIVAN-GAMEN)', 'PI.2026.12.88070', [
  { nama: 'ITEM WOOK', qty: 1, harga: 5000000 },
])
supplierCase('SPOTLITE', 'PI.2026.12.88071', [{ nama: 'ITEM SPOTLITE', qty: 2, harga: 1500000 }])
supplierCase('TECHNOGROSIR', 'PI.2026.12.88072', [{ nama: 'LAPTOP TECHNO', qty: 1, harga: 4500000 }])
supplierCase('VGEN INDONESIA', 'PI.2026.12.88073', [{ nama: 'STORAGE VGEN', qty: 4, harga: 1000000 }])
supplierCase('WIJAYA COMPUTER', 'PI.2026.12.88074', [{ nama: 'LAPTOP WIJAYA DUMMY', qty: 2, harga: 5000000 }])

// Supplier tanpa ketentuan sama sekali
rows.push(
  row('MFlash Klender', '2026-12-09', 'PI.2026.12.88080', 'DREAMER-1', 'LAPTOP DREAMER', 1, 5000000, 'DREAMER KOMPUTER (Laptop)', LUNAS)
)

// Supplier uji kategori + tidak wajib lunas (rule tambahan khusus verifikasi di script)
rows.push(
  row('MFlash Klender', '2026-12-08', 'PI.2026.12.88090', 'TEST-KAT-1', 'LAPTOP UJI KATEGORI', 1, 1000000, 'TEST KATEGORI SUPPLIER', LUNAS, 'LAPTOP'),
  row('MFlash Klender', '2026-12-08', 'PI.2026.12.88090', 'TEST-KAT-2', 'HP UJI KATEGORI', 1, 1000000, 'TEST KATEGORI SUPPLIER', LUNAS, 'HP'),
  row('MFlash Klender', '2026-12-08', 'PI.2026.12.88091', 'TEST-KAT-3', 'LAPTOP UJI BELUM LUNAS', 1, 1000000, 'TEST KATEGORI SUPPLIER', BELUM, 'LAPTOP')
)

export const DUMMY_TRANSACTIONS: PurchaseRow[] = rows
