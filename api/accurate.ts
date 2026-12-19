import { createHmac } from 'node:crypto'

export const config = { maxDuration: 60 }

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

async function accurateGet(
  branch: string,
  path: string,
  params: Record<string, string>
): Promise<AccurateResponse> {
  const token = branchToken(branch)
  const host = await resolveHost(branch, token)
  const qs = new URLSearchParams(params)
  const res = await fetch(`${host}${path}?${qs}`, {
    headers: signHeaders(token),
    redirect: 'follow',
  })
  const body = (await res.json().catch(() => null)) as AccurateResponse | null
  if (!body || body.s !== true) {
    const msg =
      typeof body?.d === 'string'
        ? body.d
        : typeof body?.message === 'string'
          ? body.message
          : `Accurate menolak permintaan (${res.status}).`
    throw new AccurateError(msg)
  }
  return body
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
  statusName?: string
  approvalStatus?: string
  totalAmount?: number
  outstanding?: boolean
  branchId?: number
  vendor?: { name?: string }
  detailItem?: Array<{
    quantity?: number
    unitPrice?: number
    item?: { id?: number; no?: string; name?: string; itemType?: string; itemCategoryId?: number | null }
  }>
}

function normalizeInvoice(raw: RawInvoice) {
  const items = (raw.detailItem ?? [])
    .filter((it) => it.item && (it.quantity ?? 0) !== 0)
    .map((it) => ({
      code: it.item?.no ?? '',
      name: it.item?.name ?? '',
      categoryId: it.item?.itemCategoryId ?? null,
      qty: it.quantity ?? 0,
      unitPrice: it.unitPrice ?? 0,
    }))
  return {
    id: raw.id ?? 0,
    number: raw.number ?? '',
    transDate: toISODate(raw.transDate ?? ''),
    statusName: raw.statusName ?? (raw.outstanding === false ? 'Lunas' : 'Belum Lunas'),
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

export default async function handler(req: Request): Promise<Response> {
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
        .slice(0, 25)
      if (!ids.length) throw new AccurateError('Parameter ids kosong.', 400)
      const details = await mapConcurrent(ids, 5, async (id) => {
        const body = await accurateGet(branch, '/accurate/api/purchase-invoice/detail.do', {
          id: String(id),
        })
        return normalizeInvoice((body.d ?? {}) as RawInvoice)
      })
      const invoices = details.filter((inv) => inv.approvalStatus === 'APPROVED')
      return json({ invoices })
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
