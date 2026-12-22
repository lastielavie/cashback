# Cashback Supplier halo

Aplikasi internal MFlash untuk menghitung dan memantau cashback supplier (data dari Accurate Online).

## Menjalankan

```bash
pnpm install
cp .env.example .env   # isi kredensial Supabase / Accurate
pnpm dev
```

## Perintah

- `pnpm build` : type-check dan build produksi
- `pnpm lint` : ESLint
- `pnpm test` : unit test (Vitest)

## Struktur

- `src/features/cashback` : halaman dan logika cashback (dashboard, aturan, supplier, outstanding manual)
- `api/accurate.ts` : serverless function proxy ke Accurate (Vercel)
- `supabase-schema.sql` : skema tabel Supabase

UI berbasis shadcn-admin (MIT).
