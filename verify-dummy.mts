// @ts-nocheck
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { enrichRows, DEFAULT_RULES } from './src/features/cashback/data/calculation.ts'
import { DUMMY_TRANSACTIONS } from './src/features/cashback/data/dummy-verification.ts'

const testKategoriRule = {
  id: 'test-kategori',
  pemasok: 'TEST KATEGORI SUPPLIER',
  type: 'fixed_per_unit',
  amount: 7000,
  kategori: 'LAPTOP',
  requiresLunas: false,
}

const rules = [...DEFAULT_RULES, testKategoriRule]
const enriched = enrichRows(DUMMY_TRANSACTIONS, rules, [])

let passed = 0
let failed = 0
function check(name, actual, expected) {
  const ok = actual === expected
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: actual=${actual} expected=${expected}`)
}

const byFaktur = (faktur, field) =>
  enriched
    .filter((r) => r.faktur === faktur)
    .reduce((a, r) => a + r[field], 0)

const bySupplierMonth = (supplier, ym, field) =>
  enriched
    .filter((r) => r.pemasok === supplier && r.tanggal.startsWith(ym))
    .reduce((a, r) => a + r[field], 0)

// --- BOSS: edge tier, seri kumulatif 100jt, reset bulan ---
check('Boss edge faktur claimable (tier 5+10+10+15rb, persen 0)', byFaktur('PI.2026.12.88000', 'netClaimable'), 40000)
check('Boss seri ke-33 claimable (tier saja, kumulatif 99,6jt)', byFaktur('PI.2026.12.88033', 'netClaimable'), 15000)
check('Boss seri ke-34 claimable (tier 15rb + persen tranche 1jt)', byFaktur('PI.2026.12.88034', 'netClaimable'), 1015000)
check('Boss Jan claimable (reset bulan, tier saja)', bySupplierMonth('BOSS SPAREPART', '2027-01', 'netClaimable'), 15000)
check('Boss Jan pending', bySupplierMonth('BOSS SPAREPART', '2027-01', 'amountPending'), 0)

// --- Total per supplier bulan Desember 2026 ---
const EXPECTED_DEC = {
  'BOSS SPAREPART': [1550000, 15000],
  'COMPONENT SHOP': [35000, 15000],
  'DGIP (PT. DISTRIBUTOR GADGET INDONESIA)': [100000, 10000],
  'DRAGON ASIA SPAREPART': [20000, 15000],
  'JURAGAN HANDPHONE PGC': [250000, 50000],
  'LAPTOP MURAH JAKARTA': [800000, 150000],
  'MEGATECH': [30000, 10000],
  'MULIA PONSEL': [100000, 40000],
  'NEXLINK': [300000, 150000],
  'PT INDIGITAL TRADING - MTECH, NYK': [770000, 192500],
  'PT OASE TEKNOLOGI ASIA BANDUNG (OLIKE)': [1540000, 192500],
  'PT. WOOK GLOBAL TECHNOLOGY (ROBOT-VIVAN-GAMEN)': [100000, 20000],
  'SPOTLITE': [20000, 10000],
  'TECHNOGROSIR': [100000, 100000],
  'VGEN INDONESIA': [40000, 10000],
  'WIJAYA COMPUTER': [300000, 150000],
  'DREAMER KOMPUTER (Laptop)': [0, 0],
}
for (const [supplier, [claimable, pending]] of Object.entries(EXPECTED_DEC)) {
  check(`${supplier} Des claimable`, bySupplierMonth(supplier, '2026-12', 'netClaimable'), claimable)
  check(`${supplier} Des pending`, bySupplierMonth(supplier, '2026-12', 'amountPending'), pending)
}

// --- Alokasi persen per faktur (pembulatan kumulatif) ---
const dgipRows = enriched.filter((r) => r.faktur === 'PI.2026.12.88061').map((r) => r.netClaimable)
check('DGIP alokasi baris-1 (1% x 4jt)', dgipRows[0], 40000)
check('DGIP alokasi baris-2 (1% x 6jt)', dgipRows[1], 60000)
const indigitalRows = enriched.filter((r) => r.faktur === 'PI.2026.12.88068').map((r) => r.netClaimable)
check('Indigital alokasi baris-1 (19,25% x 1jt)', indigitalRows[0], 192500)
check('Indigital alokasi baris-2 (19,25% x 3jt)', indigitalRows[1], 577500)

// --- Supplier tanpa aturan -> 0 / ineligible ---
const dreamer = enriched.find((r) => r.pemasok.startsWith('DREAMER'))
check('Dreamer tanpa aturan claimable', dreamer.netClaimable, 0)
check('Dreamer status ineligible', dreamer.status, 'ineligible')

// --- Uji kategori + tidak wajib lunas ---
const kat1 = enriched.find((r) => r.kodeBarang === 'TEST-KAT-1')
const kat2 = enriched.find((r) => r.kodeBarang === 'TEST-KAT-2')
const kat3 = enriched.find((r) => r.kodeBarang === 'TEST-KAT-3')
check('Kategori LAPTOP lunas claimable', kat1.netClaimable, 7000)
check('Kategori HP lunas claimable (tidak cocok)', kat2.netClaimable, 0)
check('Kategori LAPTOP belum lunas tapi tidak wajib lunas -> claimable', kat3.netClaimable, 7000)
check('Kategori LAPTOP belum lunas status eligible', kat3.status, 'eligible')

console.log(`\nTOTAL: ${passed} PASS, ${failed} FAIL dari ${passed + failed} pemeriksaan`)
console.log(`Dummy rows: ${DUMMY_TRANSACTIONS.length}`)

// --- Export dummy ke JSON untuk dibuatkan Excel (format import pembelian) ---
const outJson = fileURLToPath(new URL('./dummy-transactions.json', import.meta.url))
writeFileSync(outJson, JSON.stringify(DUMMY_TRANSACTIONS, null, 2))
console.log(`Wrote ${DUMMY_TRANSACTIONS.length} rows to ${outJson}`)

if (failed > 0) process.exit(1)
