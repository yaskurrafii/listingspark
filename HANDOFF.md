## [CODER] 2026-12-19

Selesai:
- Aplikasi ListingSpark v1 sudah dibuat. Penjual Etsy mengisi info produk, lalu AI (Gemini) membuat judul, 13 tag, dan deskripsi. Tampilan dalam bahasa Inggris dan enak dipakai di HP.
- Tampilan sudah memakai desain Fauzy (folder `design\listingspark`): warna, huruf, form "About your item", panel hasil dengan 6 keadaan (kosong, sedang menulis, berhasil, error layanan, kuota AI habis, limit harian), tombol salin judul/tag/deskripsi, dan halaman harga. Semua logika tetap buatan saya dan tersambung ke server sungguhan.
- Keputusan PM yang sudah diterapkan:
  1. Jatah gratis reset tiap jam 00:00 UTC.
  2. Pengunjung yang belum login tetap bisa melihat form dan contoh hasil (mug keramik). Baru saat menekan "Write my listing" diminta login lewat email. Catatan yang sudah diketik disimpan di browser, dan muncul lagi setelah login. Jatah hanya dihitung untuk user yang sudah login.
  3. Pro tetap ditulis "unlimited", tapi di server ada batas diam-diam 200 kali per hari per user Pro (bisa diubah lewat env `PRO_DAILY_CAP`). Kalau kena, user Pro melihat pesan ramah "try again tomorrow" tanpa angka. Ada tesnya.
  4. Halaman /terms dan /privacy sudah ada (bahasa Inggris sederhana, menyebut Lemon Squeezy sebagai merchant of record, Supabase, Gemini, dan Cloudflare sebagai pemroses data), dan ditautkan di footer. PENTING: ini hanya template, bukan nasihat hukum.
  5. Link checkout Lemon Squeezy diambil dari env `LEMONSQUEEZY_CHECKOUT_URL`.
- Batas gratis 3 kali per hari per user dijaga di database, jadi tidak bisa diakali dengan klik cepat berkali-kali. Percobaan ke-4 muncul "Daily limit reached (3/3). Upgrade to Pro for unlimited." dengan tombol upgrade.
- Kalau AI gagal atau sibuk, jatah hari itu tidak berkurang (dikembalikan otomatis).
- Pro ($9/bulan lewat Lemon Squeezy, mode TEST). Saat pembayaran masuk, server memeriksa tanda tangan rahasia (X-Signature). Kalau cocok, user jadi Pro. Kalau langganan berakhir (expired), user kembali ke Free.
- Hasil AI selalu dirapikan di server: judul paling panjang 140 huruf, tepat 13 tag, tiap tag paling panjang 20 huruf.
- Kalau Gemini sibuk (error 429 sementara), user melihat "Our AI is busy, try again in a few minutes." Kalau kuota harian Gemini habis untuk semua user, user melihat pesan terpisah "out of AI capacity for today, come back after 00:00 UTC" (sesuai desain).
- Kalau kredit/billing Gemini habis (HTTP 402, "prepayment credits are depleted", seperti key pemilik sekarang), user melihat "Our AI isn't set up yet. Please try again later." dan bukan "AI busy", karena menunggu tidak akan memperbaikinya. Pemilik perlu isi kredit di AI Studio.
- Field baru "Material" (opsional) sesuai desain, ikut dikirim ke AI.
- 44 tes otomatis lulus. `npm run build` lulus.
- Preview lokal sedang jalan di http://localhost:3000 (tanpa kunci API).

Belum:
- Belum dicoba dengan Supabase dan Lemon Squeezy yang asli, karena kuncinya belum ada. Key Gemini pemilik sudah ada di `.env.local`, tapi kreditnya habis (HTTP 402), jadi generate sungguhan juga belum bisa dicoba. Semua sudah dites dengan versi palsu (fake).
- Belum dites di Supabase lokal milik DevOps: saya cek port 54321 dan tidak ada yang jalan, jadi tidak bisa. Sebagai gantinya, file SQL (kedua migration) dijalankan di PGlite (Postgres ringan di dalam tes). PGlite menjalankan perintah satu per satu, jadi tes "banyak permintaan sekaligus" di sana bukan balapan sungguhan. Perlu dites ulang di Supabase asli.
- Tanpa kunci, tombol "Email me a sign-in link" hanya menampilkan pesan error yang ramah (login belum bisa jalan).
- Halaman Terms/Privacy masih memakai placeholder email kontak (menunggu pemilik).
- File wrangler (konfigurasi Cloudflare) tidak saya buat karena itu bagian Mercy. Build Cloudflare saat ini hanya jalan dengan tambahan `--skipWranglerConfigCheck`.

Cek SELESAI JIKA:
- [ ] generate menghasilkan judul, 13 tag, dan deskripsi. Cara cek: isi `.env`, jalankan `npm run dev`, buka http://localhost:3000, isi "What are you selling?", tekan "Write my listing", login lewat email, lalu tekan lagi. Harus keluar judul, 13 tag, dan deskripsi. (Lulus dengan AI palsu di tes; belum dengan Gemini asli. Butuh GEMINI_API_KEY dan project Supabase.)
- [ ] percobaan ke-4 dalam sehari muncul pesan "limit habis". Cara cek: dengan akun Free, generate 4 kali. Yang ke-4 harus muncul "Daily limit reached (3/3). Upgrade to Pro for unlimited." dan tombol upgrade. (Lulus di tes dengan data palsu dan SQL asli di PGlite; belum di Supabase asli.)
- [ ] pembayaran test Lemon Squeezy bikin user jadi Pro. Cara cek: login, buka /pricing, klik "Upgrade to Pro for $9/month", bayar dengan kartu test 4242 4242 4242 4242. Kembali ke situs: /pricing harus menulis akun sudah Pro, dan di halaman utama tertulis "Pro: no daily limit". (Tanda tangan webhook dan perubahan Free/Pro lulus di tes palsu; belum dengan akun test Lemon Squeezy asli. Butuh akun Lemon Squeezy dan URL situs yang bisa diakses dari internet.)

Sudah diputuskan (PM Max, 2026-12-19):
- Langganan yang dibatalkan ("cancelled") tetap Pro sampai masa bayarnya habis ("expired"), baru kembali ke Free. Sudah begitu di kode.
- Model AI bawaan sekarang `gemini-3.5-flash-lite` (lebih hemat kuota gratis). Bisa diganti lewat env GEMINI_MODEL.

Butuh keputusan:
1. Email kontak untuk halaman Terms/Privacy (dan untuk permintaan hapus data). Sekarang tertulis placeholder yang jelas "[CONTACT EMAIL PLACEHOLDER]" di `src/lib/contact.ts`; ganti dengan email asli sebelum launch.
2. Perbedaan kecil dengan desain (saya ikuti spec/PM): judul kotak limit memakai kalimat persis dari spec ("Daily limit reached (3/3)..."); tombol Upgrade di kotak limit langsung ke checkout Lemon Squeezy; tampilan sign-in muncul di panel hasil (desain tidak punya keadaan ini, karena desain belum mengenal aturan "login saat menekan tombol").
3. Next.js 16 memberi peringatan bahwa `middleware.ts` sudah usang (penggantinya `proxy.ts`). Saya tetap pakai `middleware.ts` karena `proxy.ts` di Cloudflare (OpenNext) masih eksperimental. Aman untuk sekarang.

Permintaan ke DEVOPS (Mercy):
- Env var (isi nilainya di `.env` lokal / `.dev.vars` / secret Cloudflare, jangan di-commit):
  - `NEXT_PUBLIC_SUPABASE_URL`: URL project Supabase.
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: publishable key Supabase (atau anon key lama), aman untuk browser.
  - `SUPABASE_SECRET_KEY`: secret key / service_role Supabase, HANYA di server. Dipakai untuk hitung kuota dan ubah plan.
  - `NEXT_PUBLIC_SITE_URL`: alamat publik situs, dipakai untuk link login di email.
  - `GEMINI_API_KEY`: API key Google AI Studio (free tier).
  - `GEMINI_MODEL`: opsional, nama model Gemini; kosong = `gemini-3.5-flash-lite`.
  - `LEMONSQUEEZY_CHECKOUT_URL`: link checkout varian Pro $9/bulan (mode test dulu).
  - `LEMONSQUEEZY_WEBHOOK_SECRET`: signing secret webhook Lemon Squeezy.
  - `PRO_DAILY_CAP`: opsional, batas diam-diam per hari untuk user Pro; kosong = 200.
  - Catatan: variabel `NEXT_PUBLIC_*` harus sudah ada saat build, bukan hanya saat runtime.
- Migration (jalankan urut):
  1. `supabase/migrations/20261219000000_listingspark_init.sql`: tabel profiles + daily_usage, RLS, fungsi consume_generation / refund_generation / usage_status, trigger buat profile saat user daftar.
  2. `supabase/migrations/20261219010000_pro_daily_cap.sql`: mengganti consume_generation agar punya batas harian Pro (parameter `p_pro_limit`, bawaan 200).
- Build Cloudflare: `npx opennextjs-cloudflare build` (lalu `npx opennextjs-cloudflare deploy`). Butuh wrangler.jsonc: `main: ".open-next/worker.js"`, `assets: { directory: ".open-next/assets", binding: "ASSETS" }`, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `compatibility_date` minimal `2024-09-23`. Saya sudah membuat `open-next.config.ts` versi minimum (`defineCloudflareConfig({})`) supaya build jalan; silakan ambil alih.
- Supabase Auth: tambahkan `<NEXT_PUBLIC_SITE_URL>/auth/callback` dan `http://localhost:3000/auth/callback` ke Redirect URLs; Site URL = alamat situs.
- Lemon Squeezy: webhook ke `<NEXT_PUBLIC_SITE_URL>/api/webhooks/lemonsqueezy`, event: subscription_created, subscription_updated, subscription_cancelled, subscription_expired (opsional: subscription_resumed, subscription_paused, subscription_unpaused).
- Supabase lokal: saat saya cek, port 54321 tidak menyala. Kalau sudah jalan, jalankan kedua migration lalu tolong tes kuota dengan banyak permintaan bersamaan di Postgres asli.

Permintaan ke GITHUB (Kathline):
- Push branch `dev` setelah repo dibuat (belum ada remote).
- Nama secret (nilai dari pemilik/Mercy): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL` (opsional), `LEMONSQUEEZY_CHECKOUT_URL`, `LEMONSQUEEZY_WEBHOOK_SECRET`, `PRO_DAILY_CAP` (opsional). CI tes (`npm test`) tidak butuh secret apa pun.

Teknis:
- Branch: `dev`. Commit: 75453f5 (scaffold), eb69d53 (validasi, Gemini, SQL kuota, webhook + tes), 0b886b7 (UI awal, login, API routes), 110327c (field material, pesan kuota harian Gemini), ddf21e8 (batas harian Pro), 501546b (port desain + alur tanpa login), 026d3fb (Terms/Privacy), lalu commit HANDOFF ini.
- Stack: Next.js 16 App Router + TypeScript, CSS biasa dari desain (Tailwind dihapus), @supabase/ssr, @google/genai, @opennextjs/cloudflare, Vitest, PGlite (tes SQL).
- File utama:
  - `src/lib/listing/validate.ts`, `produce.ts`: pembersihan judul/tag/deskripsi, retry, isi tag sampai 13.
  - `src/lib/ai/gemini.ts`, `prompt.ts`: adapter Gemini; error 429 sementara → `ai_busy`, kuota per hari → `ai_quota`.
  - `src/lib/usage/*`: kuota harian via RPC Postgres (Free 3, Pro cap `PRO_DAILY_CAP`/200 → kode `daily_cap`), refund saat AI gagal.
  - `src/lib/billing/*`: verifikasi HMAC webhook, mapping status → plan, URL checkout dengan `checkout[custom][user_id]`.
  - `src/components/Generator.tsx` (keadaan: example, signin, empty, loading, success, error-service, error-ai-quota, limit, daily-cap; catatan disimpan di localStorage `listingspark:notes` sebelum login), `src/components/SiteNav.tsx`, `src/app/globals.css` (dari styles.css desain).
  - Halaman: `src/app/page.tsx`, `pricing`, `login`, `terms`, `privacy`; API: `api/generate`, `api/checkout`, `api/webhooks/lemonsqueezy`, `auth/callback`, `auth/signout`; `src/middleware.ts`.
  - `supabase/migrations/*.sql`, `tests/*.test.ts` + `tests/fakes/*`.
- Cara jalan: `npm install`, buat `.env` berisi env var di atas, `npm run dev` → http://localhost:3000.
- Preview tanpa kunci (`npm run dev`): /, /pricing, /login, /terms, /privacy tampil (dicek: semua 200 dan dicek di browser). Bisa: lihat form, contoh hasil, salin contoh, lihat harga dan halaman legal; menekan "Write my listing" memunculkan kotak login dan catatan tetap tersimpan setelah reload. Tidak bisa: login, generate sungguhan, checkout (butuh kunci).
- Cara tes: `npm test` (44 tes, tanpa kunci asli), `npm run lint` (tsc), `npm run build`.
- Cek build Cloudflare tanpa wrangler: `npx opennextjs-cloudflare build --skipWranglerConfigCheck`.

Next: QA

## [KATHLINE] 2026-12-19
Selesai:
- Repo public dibuat: https://github.com/yaskurrafii/listingspark (default branch `main`).
- Branch `dev`, `staging`, `main` di-push dari commit 2611cd5 (seed awal repo baru).
- Proteksi: `main` dan `staging` wajib lewat PR, berlaku juga untuk admin, tanpa force push dan tanpa hapus branch. `dev` boleh push langsung, tapi force push dan hapus branch diblok. Sudah dites: push langsung ke `main` ditolak ("Changes must be made through a pull request").
- Secret scanning + push protection aktif. `.env` dan `.env.*` ada di `.gitignore`, dan riwayat `dev` sudah dicek bersih dari kunci.
- GitHub Environments `dev`, `staging`, `production` dibuat, secret belum diisi.

Belum:
- Secret per environment belum diisi. Kunci Gemini yang ditempel di chat sebaiknya diganti dulu sebelum dipasang ke staging/production.
- Catatan: `.env.*` di `.gitignore` juga mengabaikan `.env.example`. Kalau `.env.example` mau di-commit, tambahkan `!.env.example`.

Butuh keputusan: tidak ada.

Teknis: repo yaskurrafii/listingspark, alur PR dev → staging → main, Actions belum ada workflow.
Next: MERCY (branch infra di-push ke repo ini lewat PR ke `dev`, kirim nama secret staging ke Kathline)

## [MERCY] 2026-12-19
**Selesai**
- Dockerfile multi-stage (`deps` → `dev` / `builder` → `runner`), base `node:24.24.0-trixie-slim` (workerd butuh glibc + CA cert, alpine gagal). Runner: standalone Next, user `node` (uid 1000), read-only, cap_drop ALL, no-new-privileges, healthcheck. Image 388 MB (app 39.6 MB).
- Compose: `docker-compose.yml` + override `dev` / `staging` / `prod`. Project, network, volume, env file, port terpisah per env. Prod wajib `APP_VERSION` (tanpa `:latest`).
- `.env.example` (komentar, tanpa nilai); `.env.dev` lokal dibuat dari `supabase status` (gitignored, tidak di-commit).
- 3 DB: dev = Supabase lokal (CLI), staging dan prod = 2 project Supabase free terpisah. Dokumen: `docs/DEPLOYMENT.md`.
- `wrangler.jsonc`: top-level `listingspark-local` (deploy polos tidak bisa kena prod), `env.staging` = `listingspark-staging`, `env.production` = `listingspark`. Secret hanya lewat `wrangler secret put`.
- Migrasi di `supabase/migrations`, urutan dev → staging → prod, koneksi lewat `SUPABASE_DB_URL` project itu sendiri (`supabase db push --remote=<url>`, tanpa `supabase link`/token akun) (`npm run db:migrate:local` → `db:push:staging` → `db:push:production`, default `--dry-run`, prod butuh `CONFIRM_PRODUCTION_MIGRATION=yes`).
- Skrip deploy `scripts/deploy.mjs` (+ guard `_env-guard.mjs`): menolak URL Supabase lokal, ref yang tidak cocok, staging yang menyimpan `SUPABASE_PROD_PROJECT_REF`/`SUPABASE_ACCESS_TOKEN`, prod tanpa `SUPABASE_PROD_PROJECT_REF` yang cocok, file `.env`/`.env.local` yang bisa bocor ke build. `npm run deploy` polos dimatikan. Tidak ada GitHub Actions (untuk Kathline).
- Verifikasi lokal (lulus): `compose config` 3 env; build image runner + dev; cek non-root; GET semua halaman 200; Supabase lokal + 2 migrasi; tes kuota paralel di Postgres (Free 25 request → 3 lolos; Pro cap 10 → pas 10); login magic link lewat app Docker di 3001 (Mailpit → `/auth/callback` → masuk, "3 of 3 free listings left"); refund saat AI gagal (used tetap 0); batas harian lewat app (used=3 → "Daily limit reached (3/3)"); `opennextjs-cloudflare build --env staging` + `wrangler deploy --dry-run` dengan nilai palsu (exit 0, binding `WORKER_SELF_REFERENCE`, `ASSETS`, `APP_ENV=staging`). Tidak ada deploy sungguhan.
- Perbaikan: `next dev` di container dulu `--hostname 0.0.0.0` → callback redirect ke `http://0.0.0.0:3000` (login rusak). Sekarang listen di port yang sama dengan host (3001) tanpa `--hostname`.

**Belum**
- Generate sungguhan: kunci Gemini dari owner terbaca di container, tapi Google menjawab HTTP 402 "prepayment credits are depleted" (untuk `gemini-3.8-flash` dan `gemini-2.5-flash`). Project AI Studio kunci itu ada di billing prabayar yang saldonya habis, bukan free tier.
- Staging/prod Supabase + Cloudflare belum dibuat (tidak ada akun di sisi saya). CI belum ada (Kathline).

**Butuh keputusan (owner/PM)**
- Kunci Gemini: buat kunci dari project AI Studio yang masih free tier (tanpa billing prabayar), atau isi saldo. Tanpa itu semua generate gagal.
- Cloudflare staging: akun terpisah (gratis) supaya token staging tidak bisa deploy Worker prod, atau satu akun dengan token prod hanya di environment production + required reviewer.

**Permintaan ke CODER (Jannice), bukan diubah oleh DevOps**
- (Sudah dikerjakan di dev 3b5f853: HTTP 402 kredit habis → `ai_not_configured`.)
- Mode AI mock untuk dev (mis. `AI_PROVIDER=mock` pakai `tests/fakes/ai.ts`) supaya alur generate bisa dites tanpa kunci.
- `src/middleware.ts` → `proxy.ts` (peringatan deprecation Next 16); `favicon.ico` 404.
- Catatan "buat `.env`" di bagian CODER: untuk dev pakai `.env.development.local` (salin dari `.env.dev`). File `.env`/`.env.local` diblok oleh skrip deploy karena bisa ikut ter-build ke staging/prod.

**Teknis**
- Env: dev (lokal), staging, production. Tidak ada yang menyentuh staging/prod.
- Service + port: app Docker dev http://localhost:3001 (container `listingspark-dev-app-1`), native `npm run dev` 3000 (punya Jannice), Supabase API http://127.0.0.1:54321, DB 54322, Studio http://127.0.0.1:54323, Mailpit http://127.0.0.1:54324. Satu instance Supabase dipakai bersama. Staging compose 3002, prod compose 3003.
- Jalankan: `npm run db:start` → `npm run env:dev` → `npm run db:migrate:local` → `npm run docker:dev`. Login: isi email di `/login`, buka Mailpit, klik link.
- Stop: `docker compose -f docker-compose.yml -f docker-compose.dev.yml down` (tanpa `-v`) dan `npx supabase@3.7.0 stop`.
- npm 11 memblok install script (workerd, protobufjs) secara default; binary workerd tetap terpasang lewat optional dependency. Kalau CI gagal di workerd, izinkan script itu.

Next: KATHLINE — CI staging (tanpa deploy prod otomatis):
1. `npm ci` → `npm run lint` → `npm test`.
2. `npm run db:push:staging` (dry-run), lalu dengan `-- --apply` setelah review.
3. `npm run deploy:staging` (= `node scripts/deploy.mjs staging`).
- GitHub environment `staging` — secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (session pooler URL project staging); variables (tidak rahasia): `SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_ENV=staging`. JANGAN taruh `SUPABASE_PROD_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` atau `CONFIRM_PRODUCTION_*` di staging: skrip staging menolak jalan kalau ada.
- GitHub environment `production` (nanti, dengan required reviewer): secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (project prod); variables `SUPABASE_PROJECT_REF`, `SUPABASE_PROD_PROJECT_REF` (= ref prod, hanya di sini), opsional `SUPABASE_STAGING_PROJECT_REF`, plus `NEXT_PUBLIC_*`.
- Catatan isolasi: token Cloudflare berlaku untuk seluruh akun (tidak bisa dibatasi per Worker). Skrip deploy mengunci nama Worker per target; untuk isolasi penuh pakai akun Cloudflare gratis terpisah untuk staging (keputusan PM/owner).
- Cloudflare Worker `listingspark-staging` (`wrangler secret put <NAME> --env staging`): `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `LEMONSQUEEZY_CHECKOUT_URL`, `LEMONSQUEEZY_WEBHOOK_SECRET`; opsional `GEMINI_MODEL`, `PRO_DAILY_CAP`.
- Supabase staging: Auth Site URL = URL workers.dev staging, Redirect URLs `<site>/**`. Lemon Squeezy test webhook → `<site>/api/webhooks/lemonsqueezy`.

## [KATHLINE] 2026-12-19
Selesai:
- `.github/workflows/ci.yml`: jalan di PR ke `dev`/`staging`/`main` dan push ke `dev`. Node 22, `npm ci` (cache npm) → `npm run lint` → `npm test` → `npm run build`. Tanpa secret, `permissions: contents: read`, run PR lama dibatalkan kalau ada push baru. Bisa dipanggil ulang lewat `workflow_call`.
- `.github/workflows/deploy-staging.yml`: jalan saat push ke `staging` + manual (`workflow_dispatch`). Urutan: CI (`ci.yml`) → job `deploy` di environment `staging`: cek secret/variable → `npm ci` → `npm run db:push:staging` (dry run) → `npm run db:push:staging -- --apply` → `npm run deploy:staging`. Concurrency `deploy-staging`, tidak membatalkan deploy yang sedang jalan.
- Kalau ada secret/variable yang kosong, job gagal di langkah pertama dengan daftar nama yang kurang (tanpa nilai), sebelum menyentuh Supabase atau Cloudflare. Juga gagal kalau `NEXT_PUBLIC_APP_ENV` bukan `staging`.
- Secret hanya diberikan ke langkah yang memakainya (`SUPABASE_DB_URL` ke migrasi, token Cloudflare ke deploy). Nama khusus prod (lihat `assertNoProdAccess` di `scripts/_env-guard.mjs`) tidak dipakai sama sekali.
- Validasi: actionlint 1.7.12 lulus untuk kedua file; `npm ci && npm run lint && npm test && npm run build` lulus lokal (44 tes); skrip cek secret dites lokal (kosong → exit 1 dengan daftar nama, lengkap → exit 0).

Belum:
- Deploy staging belum pernah jalan sungguhan: akun Cloudflare/Supabase belum ada, nilai secret belum diisi.
- Tidak ada workflow deploy production (butuh persetujuan owner).

Butuh keputusan (PM/owner):
- Pasang required reviewer di environment `staging` kalau migrasi `--apply` harus direview manusia dulu (sekarang dry run lalu apply langsung di job yang sama).

Teknis: repo yaskurrafii/listingspark, branch `ci/github-actions` → PR ke `dev` (bergantung pada PR #1, merge #1 dulu). Environment `staging` di GitHub — secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL`; variables: `SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_ENV=staging`. Runtime secret (Gemini, `SUPABASE_SECRET_KEY`, Lemon Squeezy) tetap di Cloudflare lewat `wrangler secret put --env staging`, bukan di GitHub.
Next: MERCY (isi nilai secret/variable environment `staging` setelah akun dibuat, lalu jalankan "Deploy staging" manual) / PM (keputusan required reviewer staging).
