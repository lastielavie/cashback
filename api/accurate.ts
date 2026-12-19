import { createHmac } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

// Tanpa config maxDuration: default Hobby 300s dipakai. Chunk dibuat kecil dan tiap
// request upstream punya timeout+retry sendiri agar tidak menabrak batas invocation.
const ACCOUNT_HOST = 'https://account.accurate.id'
const BRANCH_KEY_RE = /^ACCURATE_BRANCH_(.+)_API_TOKEN$/
const BRANCH_CODE_RE = /^[A-Z0-9_]+$/

type AccurateResponse = {
  s?: boolean
  d?: unknown
  data?: { d?: unknown }
  sp?: { pageCount?: number; rowCount?: number }
  [key: string]: unknown
}

class AccurateError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function configuredBranches(): string[] {
  return Object.keys(process.env)
    .map((k) => k.match(BRANCH_KEY_RE)?.[1])
    .filter((b): b is string => Boolean(b && process.env[`ACCURATE_BRANCH_${b}_API_TOKEN`]?.trim()))
    .sort()
}

function branchToken(branch: string): string {
  if (!BRANCH_CODE_RE.test(branch)) {
    throw new AccurateError('Kode cabang tidak valid.', 400)
  }
  const key = `ACCURATE_BRANCH_${branch}_API_TOKEN`
  const token = process.env[key]?.trim()
  if (!token) {
    throw new AccurateError(`Token Accurate cabang ${branch} belum dikonfigurasi di server.`, 503)
  }
  return token
}

function signHeaders(token: string): Record<string, string> {
  const secret = process.env.ACCURATE_SIGNATURE_SECRET?.trim()
  if (!secret) {
    throw new AccurateError('ACCURATE_SIGNATURE_SECRET belum dikonfigurasi di server.', 503)
  }
  const timestamp = String(Date.now())
  const signature = createHmac('sha256', secret).update(timestamp).digest('base64')
  return {
    Authorization: `Bearer ${token}`,
    'X-Api-Timestamp': timestamp,
    'X-Api-Signature': signature,
  }
}

const hostCache = new Map<string, string>()

async function resolveHost(branch: string, token: string): Promise<string> {
  const cached = hostCache.get(branch)
  if (cached) return cached
  const res = await fetch(`${ACCOUNT_HOST}/api/api-token.do`, {
    method: 'POST',
    headers: signHeaders(token),
    redirect: 'follow',
    signal: timeoutSignal(8000),
  })
  const body = (await res.json().catch(() => null)) as AccurateResponse | null
  const host =
    (body?.d as { database?: { host?: string } } | undefined)?.database?.host ??
    (body?.data?.d as { database?: { host?: string } } | undefined)?.database?.host
  if (!body?.s || !host) {
    throw new AccurateError(
      typeof body?.d === 'string' ? body.d : 'Gagal menghubungi Accurate (token/signature tidak valid?).'
    )
  }
  hostCache.set(branch, host)
  return host
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}

// Throttle per token cabang: batas aman Accurate ±8 request/detik/token.
// Setiap request HTTP (list/kategori/detail, termasuk retry) mengambil slot berinterval 125 ms.
const nextSlotByBranch = new Map<string, number>()
async function acquireSlot(branch: string): Promise<void> {
  const now = Date.now()
  const start = Math.max(now, nextSlotByBranch.get(branch) ?? 0)
  nextSlotByBranch.set(branch, start + 125)
  const wait = start - now
  if (wait > 0) await delay(wait)
}

async function accurateGet(
  branch: string,
  path: string,
  params: Record<string, string>
): Promise<AccurateResponse> {
  const token = branchToken(branch)
  const qs = new URLSearchParams(params)
  let lastError: unknown = null

  // Retry khusus kegagalan sesaat (timeout/jaringan/5xx dari Accurate). Signature ditandatangani
  // ulang tiap percobaan karena timestamp ikut berubah. Error logika (s:false, 4xx) tidak diulang.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const host = await resolveHost(branch, token)
      await acquireSlot(branch)
      const res = await fetch(`${host}${path}?${qs}`, {
        headers: signHeaders(token),
        redirect: 'follow',
        signal: timeoutSignal(8000),
      })
      const body = (await res.json().catch(() => null)) as AccurateResponse | null
      if (body?.s === true) return body

      const msg =
        typeof body?.d === 'string'
          ? body.d
          : typeof body?.message === 'string'
            ? body.message
            : `Accurate menolak permintaan (${res.status}).`
      if (res.status !== 429 && res.status < 500) {
        throw new AccurateError(msg)
      }
      lastError = new AccurateError(msg)
    } catch (e) {
      if (e instanceof AccurateError && e.status < 500) throw e
      lastError = e
    }
    if (attempt < 2) await delay(600 * (attempt + 1))
  }

  throw lastError instanceof AccurateError
    ? lastError
    : new AccurateError('Koneksi ke Accurate timeout atau terputus. Coba tarik lagi sebentar lagi.')
}

function toDDMMYYYY(isoDate: string): string {
  const [y, m, d] = isoDate.split('-')
  return `${d}/${m}/${y}`
}

/** ISO timestamp -> "dd/MM/yyyy HH:mm:ss" dalam zona Asia/Jakarta (format filter Accurate). */
function toJakartaDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`
}

function toISODate(ddmmyyyy: string): string {
  const m = ddmmyyyy?.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

type RawInvoice = {
  id?: number
  number?: string
  transDate?: string
  status?: string
  statusName?: string
  approvalStatus?: string
  totalAmount?: number
  outstanding?: boolean
  branchId?: number
  vendor?: { name?: string }
  detailItem?: Array<{
    quantity?: number
    unitPrice?: number
    detailName?: string
    item?: { id?: number; no?: string; name?: string; itemType?: string; itemCategoryId?: number | null }
  }>
}

function fallbackStatusName(raw: RawInvoice): string {
  if (raw.statusName) return raw.statusName
  if (raw.status === 'PAID') return 'Lunas'
  if (raw.status === 'PARTIAL') return 'Sebagian'
  return raw.outstanding === false ? 'Lunas' : 'Belum Lunas'
}

function normalizeInvoice(raw: RawInvoice) {
  const items = (raw.detailItem ?? [])
    .filter((it) => it.item && (it.quantity ?? 0) !== 0)
    .map((it) => ({
      code: it.item?.no ?? '',
      name: it.detailName?.trim() ? it.detailName : (it.item?.name ?? ''),
      categoryId: it.item?.itemCategoryId ?? null,
      qty: it.quantity ?? 0,
      unitPrice: it.unitPrice ?? 0,
    }))
  return {
    id: raw.id ?? 0,
    number: raw.number ?? '',
    transDate: toISODate(raw.transDate ?? ''),
    statusName: fallbackStatusName(raw),
    approvalStatus: raw.approvalStatus ?? '',
    totalAmount: raw.totalAmount ?? 0,
    vendorName: raw.vendor?.name ?? '',
    branchId: raw.branchId ?? null,
    items,
  }
}

async function mapConcurrent<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

function requireBranch(req: Request): string {
  const branch = new URL(req.url).searchParams.get('branch') ?? ''
  branchToken(branch)
  return branch
}

type SettledProblem = { id: number; number: string; message: string }

/** Seperti mapConcurrent, tapi kegagalan satu item menjadi problem — bukan membatalkan semua. */
async function mapConcurrentSettled<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R | null>,
  problemOf: (item: T, error: unknown) => SettledProblem
): Promise<{ results: R[]; problems: SettledProblem[] }> {
  const out: (R | null)[] = new Array(items.length)
  const problems: SettledProblem[] = []
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      try {
        out[i] = await fn(items[i])
      } catch (e) {
        problems.push(problemOf(items[i], e))
        out[i] = null
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return { results: out.filter((x): x is R => x !== null), problems }
}

/** Semua halaman list faktur dalam rentang (dengan filter param yang diberikan pemanggil). */
async function listAllSummaries(
  branch: string,
  baseParams: Record<string, string>
): Promise<RawInvoice[]> {
  const rows: RawInvoice[] = []
  let page = 1
  for (;;) {
    const body = await accurateGet(branch, '/accurate/api/purchase-invoice/list.do', {
      ...baseParams,
      'sp.page': String(page),
      'sp.pageSize': '100',
    })
    rows.push(...((body.d as RawInvoice[] | undefined) ?? []))
    page++
    if (page > (body.sp?.pageCount ?? 1)) break
  }
  return rows
}

/** Peta id->nama kategori dalam sekali jalan; gagal = peta kosong (kategori tampil kosong). */
async function fetchCategoryMap(branch: string): Promise<Record<string, string>> {
  const map: Record<string, string> = {}
  try {
    let page = 1
    for (;;) {
      const body = await accurateGet(branch, '/accurate/api/item-category/list.do', {
        'sp.page': String(page),
        'sp.pageSize': '200',
        fields: 'id,name',
      })
      for (const r of (body.d as { id?: number; name?: string }[] | undefined) ?? []) {
        if (r.id != null) map[String(r.id)] = r.name ?? ''
      }
      page++
      if (page > (body.sp?.pageCount ?? 1)) break
    }
  } catch {
    return {}
  }
  return map
}

async function handleRequest(req: Request): Promise<Response> {
  try {
    // Gerbang minimal: hanya sesi login aplikasi yang boleh memakai proxy ini.
    // Cookie auth bersifat client-side (sama seperti login app) — ini bukan pengaman setara Supabase Auth.
    const cookie = req.headers.get('cookie') ?? ''
    if (!/(?:^|;\s*)auth=/.test(cookie)) {
      return json({ error: 'Sesi login diperlukan.' }, 401)
    }

    const url = new URL(req.url)
    const action = url.searchParams.get('action') ?? ''

    if (action === 'branches') {
      return json({
        branches: configuredBranches().map((code) => ({
          code,
          label: code.toLowerCase().replace(/^\w|\s\w/g, (c) => c.toUpperCase()),
        })),
      })
    }

    const branch = requireBranch(req)

    if (action === 'invoices') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        throw new AccurateError('Parameter from/to harus format YYYY-MM-DD.', 400)
      }
      const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1)
      const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') ?? '100') || 100))
      const params: Record<string, string> = {
        'filter.transDate.op': 'BETWEEN',
        'filter.transDate.val[0]': toDDMMYYYY(from),
        'filter.transDate.val[1]': toDDMMYYYY(to),
        'sp.page': String(page),
        'sp.pageSize': String(pageSize),
        fields: 'id,number,transDate,statusName,approvalStatus,totalAmount,outstanding,branchId',
      }
      const updatedSince = url.searchParams.get('updatedSince') ?? ''
      if (updatedSince) {
        if (Number.isNaN(Date.parse(updatedSince))) {
          throw new AccurateError('Parameter updatedSince tidak valid.', 400)
        }
        params['filter.lastUpdate.op'] = 'GREATER_EQUAL_THAN'
        params['filter.lastUpdate.val[0]'] = toJakartaDateTime(updatedSince)
      }
      const body = await accurateGet(branch, '/accurate/api/purchase-invoice/list.do', params)
      const rows = (body.d as RawInvoice[] | undefined) ?? []
      return json({
        invoices: rows.map((r) => ({
          id: r.id ?? 0,
          number: r.number ?? '',
          transDate: toISODate(r.transDate ?? ''),
          statusName: r.statusName ?? '',
          approvalStatus: r.approvalStatus ?? '',
          totalAmount: r.totalAmount ?? 0,
        })),
        pageCount: body.sp?.pageCount ?? 1,
        rowCount: body.sp?.rowCount ?? rows.length,
      })
    }

    if (action === 'invoiceDetails') {
      const ids = (url.searchParams.get('ids') ?? '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 100)
      if (!ids.length) throw new AccurateError('Parameter ids kosong.', 400)
      const { results, problems } = await mapConcurrentSettled(
        ids.map((id) => ({ id })),
        6,
        async ({ id }) => {
          const body = await accurateGet(branch, '/accurate/api/purchase-invoice/detail.do', {
            id: String(id),
          })
          const inv = normalizeInvoice((body.d ?? {}) as RawInvoice)
          return inv.approvalStatus === 'APPROVED' ? inv : null
        },
        ({ id }, e) => ({
          id,
          number: '',
          message: e instanceof Error ? e.message : 'Gagal mengambil detail faktur.',
        })
      )
      return json({ invoices: results, problems })
    }

    if (action === 'pullPeriod') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        throw new AccurateError('Parameter from/to harus format YYYY-MM-DD.', 400)
      }
      const baseParams: Record<string, string> = {
        'filter.transDate.op': 'BETWEEN',
        'filter.transDate.val[0]': toDDMMYYYY(from),
        'filter.transDate.val[1]': toDDMMYYYY(to),
        fields: 'id,number,transDate,statusName,approvalStatus,totalAmount,outstanding,branchId',
      }
      const updatedSince = url.searchParams.get('updatedSince') ?? ''
      if (updatedSince) {
        if (Number.isNaN(Date.parse(updatedSince))) {
          throw new AccurateError('Parameter updatedSince tidak valid.', 400)
        }
        baseParams['filter.lastUpdate.op'] = 'GREATER_EQUAL_THAN'
        baseParams['filter.lastUpdate.val[0]'] = toJakartaDateTime(updatedSince)
      }

      const summaries = await listAllSummaries(branch, baseParams)
      const categories = await fetchCategoryMap(branch)
      const deadline = Date.now() + 50000
      const { results, problems } = await mapConcurrentSettled(
        summaries,
        6,
        async (s) => {
          if (Date.now() > deadline) {
            throw new Error(
              'Batas waktu penarikan tercapai — faktur ini belum diambil, muat ulang yang gagal untuk melanjutkan.'
            )
          }
          const body = await accurateGet(branch, '/accurate/api/purchase-invoice/detail.do', {
            id: String(s.id ?? 0),
          })
          const inv = normalizeInvoice((body.d ?? {}) as RawInvoice)
          return inv.approvalStatus === 'APPROVED' ? inv : null
        },
        (s, e) => ({
          id: s.id ?? 0,
          number: s.number ?? '',
          message: e instanceof Error ? e.message : 'Gagal mengambil detail faktur.',
        })
      )
      return json({ invoices: results, categories, problems, invoiceCount: summaries.length })
    }

    if (action === 'categories') {
      const ids = (url.searchParams.get('ids') ?? '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 50)
      const entries = await mapConcurrent(ids, 5, async (id) => {
        const body = await accurateGet(branch, '/accurate/api/item-category/detail.do', {
          id: String(id),
        })
        const d = body.d as { name?: string } | undefined
        return [id, d?.name ?? ''] as const
      })
      return json({ categories: Object.fromEntries(entries) })
    }

    throw new AccurateError('Action tidak dikenal.', 400)
  } catch (e) {
    if (e instanceof AccurateError) return json({ error: e.message }, e.status)
    return json(
      { error: e instanceof Error ? e.message : 'Terjadi kesalahan pada server Accurate proxy.' },
      500
    )
  }
}

// Adapter handler Node klasik (req, res) untuk Vercel Functions.
// Vercel mendeteksi runtime dari bentuk handler — gaya web Request/Response di file /api/*.ts
// dapat terdeteksi sebagai Edge dan menggantung; gaya Node ini yang kanonis dan teruji.
export default function handler(req: IncomingMessage, res: ServerResponse) {
  void (async () => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
      const headers = new Headers()
      for (const [k, v] of Object.entries(req.headers)) {
        if (v) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
      }
      const request = new Request(url, { headers })
      const response = await handleRequest(request)
      res.statusCode = response.status
      response.headers.forEach((value, key) => res.setHeader(key, value))
      res.end(await response.text())
    } catch {
      if (!res.writableEnded) {
        res.statusCode = 500
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ error: 'Terjadi kesalahan pada server Accurate proxy.' }))
      }
    }
  })()
}
