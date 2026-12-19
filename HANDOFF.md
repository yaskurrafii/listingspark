## [CODER] 2026-12-19

Selesai:
- Perbaikan 5 bug dari QA (apa yang dirasakan user):
  1. Internet putus saat menekan "Email me a sign-in link": halaman tidak lagi kosong. Muncul pesan di bawah form ("We could not reach ListingSpark. Check your internet connection and try again."), email yang sudah diketik tetap ada, dan tinggal tekan lagi setelah internet kembali.
  2. Refresh saat atau sesudah generate: hasil terakhir disimpan di server. Setelah reload, user yang login langsung melihat "Your last result" berisi judul, tag, dan deskripsi terakhirnya. Jatah tetap terpakai (tidak dikembalikan) dan aturan kuota tidak diubah. Butuh migration baru (lihat Permintaan ke DEVOPS). Sebelum migration dijalankan, fitur ini diam saja dan halaman tetap normal.
  3. Login error tidak lagi menghapus email. Email tetap ada untuk semua pesan error, termasuk "Sign-in is not set up yet" dan "Too many sign-in emails".
  4. Halaman 404 sekarang memakai desain aplikasi: menu atas, footer, judul "We could not find that page", pesan singkat, dan tombol "Back to ListingSpark". Judul tab: "Page not found | ListingSpark".
  5. Error dari server (5xx, halaman HTML, jawaban aneh) sekarang menampilkan "Something went wrong on our side. Please try again." Pesan "check your internet" hanya muncul kalau koneksi memang putus.
- Webhook pembayaran (`/api/webhooks/billing`) sekarang menjawab dengan status yang benar:
  - 401: header `Paddle-Signature` tidak ada, salah, atau sudah kedaluwarsa (lebih dari 5 menit).
  - 400: isi kabar rusak (bukan JSON, kosong, atau tanpa `event_type`).
  - 500: hanya kalau `PADDLE_WEBHOOK_SECRET` belum diisi (atau database belum tersambung). Server menulis log jelas, misalnya "Paddle webhook: PADDLE_WEBHOOK_SECRET is not set, so the event cannot be verified.", tanpa menulis nilai rahasianya.
  - Sebelumnya POST kosong tanpa tanda tangan mendapat 500.
- Aplikasi ListingSpark v1 sudah dibuat. Penjual Etsy mengisi info produk, lalu AI (Gemini) membuat judul, 13 tag, dan deskripsi. Tampilan dalam bahasa Inggris dan enak dipakai di HP.
- Tampilan sudah memakai desain Fauzy (folder `design\listingspark`): warna, huruf, form "About your item", panel hasil dengan 6 keadaan (kosong, sedang menulis, berhasil, error layanan, kuota AI habis, limit harian), tombol salin judul/tag/deskripsi, dan halaman harga. Semua logika tetap buatan saya dan tersambung ke server sungguhan.
- Keputusan PM yang sudah diterapkan:
  1. Jatah gratis reset tiap jam 00:00 UTC.
  2. Pengunjung yang belum login tetap bisa melihat form dan contoh hasil (mug keramik). Baru saat menekan "Write my listing" diminta login lewat email. Catatan yang sudah diketik disimpan di browser, dan muncul lagi setelah login. Jatah hanya dihitung untuk user yang sudah login.
  3. Pro tetap ditulis "unlimited", tapi di server ada batas diam-diam 200 kali per hari per user Pro (bisa diubah lewat env `PRO_DAILY_CAP`). Kalau kena, user Pro melihat pesan ramah "try again tomorrow" tanpa angka. Ada tesnya.
  4. Halaman /terms dan /privacy sudah ada (bahasa Inggris sederhana, menyebut Paddle sebagai reseller / merchant of record, Supabase, Gemini, dan Cloudflare sebagai pemroses data), dan ditautkan di footer. PENTING: ini hanya template, bukan nasihat hukum.
  5. Pembayaran pindah dari Lemon Squeezy ke Paddle Billing (Lemon Squeezy tidak menerima toko baru). Semua kode Lemon Squeezy sudah dihapus.
- Batas gratis 3 kali per hari per user dijaga di database, jadi tidak bisa diakali dengan klik cepat berkali-kali. Percobaan ke-4 muncul "Daily limit reached (3/3). Upgrade to Pro for unlimited." dengan tombol upgrade.
- Kalau AI gagal atau sibuk, jatah hari itu tidak berkurang (dikembalikan otomatis).
- Pro ($9/bulan lewat Paddle, mulai di sandbox). Cara kerjanya:
  - Tombol "Upgrade to Pro" membuka jendela pembayaran Paddle (overlay) di atas halaman. User harus login dulu; kalau belum, tombol membawa ke halaman login. Email user sudah terisi, dan id user ikut dikirim ke Paddle (`custom_data.user_id`).
  - Setelah bayar, Paddle mengirim kabar ke server kita (webhook). Server memeriksa tanda tangan rahasia di header `Paddle-Signature`. Kabar yang tanda tangannya salah, tidak ada, atau lebih tua dari 5 menit ditolak.
  - Status `active` atau `trialing` → Pro.
  - User membatalkan langganan → tetap Pro sampai akhir masa yang sudah dibayar (tanggalnya disimpan di kolom `pro_until`). Saat masa itu habis, Paddle mengirim `subscription.canceled` → Free.
  - `past_due` (pembayaran bulanan gagal) → tetap Pro dulu, karena Paddle akan mencoba menagih lagi beberapa kali. Kalau semua percobaan gagal, Paddle membatalkan langganan → Free. Artinya user bisa memakai Pro beberapa hari tanpa bayar; ini disengaja.
  - Kabar lama yang datang terlambat tidak menimpa kabar yang lebih baru.
  - Kabar untuk user yang tidak dikenal, atau tanpa user id, dijawab dengan aman (200) dan tidak mengubah apa pun.
- Kalau nanti ganti penyedia pembayaran (misalnya Dodo Payments atau Creem), yang perlu diganti hanya:
  - `src/lib/billing/paddle.ts` (cek tanda tangan + baca kabar, di server)
  - `src/lib/billing/paddle-checkout.ts` (buka jendela bayar, di browser)
  - satu baris di `src/lib/billing/provider.ts` dan satu baris di `src/lib/billing/checkout.ts` yang menunjuk ke file itu
  - tes dan nama env-nya
  Route webhook (`/api/webhooks/billing`), `/api/checkout`, tombol upgrade, dan penyimpanan plan di database tidak perlu diubah.
- Hasil AI selalu dirapikan di server: judul paling panjang 140 huruf, tepat 13 tag, tiap tag paling panjang 20 huruf.
- Kalau Gemini sibuk (error 429 sementara), user melihat "Our AI is busy, try again in a few minutes." Kalau kuota harian Gemini habis untuk semua user, user melihat pesan terpisah "out of AI capacity for today, come back after 00:00 UTC" (sesuai desain).
- Kalau kredit/billing Gemini habis (HTTP 402, "prepayment credits are depleted", seperti key pemilik sekarang), user melihat "Our AI isn't set up yet. Please try again later." dan bukan "AI busy", karena menunggu tidak akan memperbaikinya. Pemilik perlu isi kredit di AI Studio.
- Field baru "Material" (opsional) sesuai desain, ikut dikirim ke AI.
- 66 tes otomatis lulus. `npm run build` lulus.
- Bug 1, 2, 3, 5 dan webhook 401/500 sudah dicoba di dev server port 3000 (browser + curl). Bug 4 baru lulus di tes (tes kode + tes SQL di PGlite), belum di port 3000: tabel `last_results` belum ada di Supabase lokal, dan server port 3000 tampaknya tidak punya `SUPABASE_SECRET_KEY`, jadi generate tidak bisa jalan di sana.
- Preview lokal sedang jalan di http://localhost:3000 (tanpa kunci API).

Belum:
- Belum dicoba dengan Supabase dan Paddle yang asli, karena kuncinya belum ada. Jendela pembayaran Paddle belum pernah terbuka sungguhan (butuh client token sandbox). Yang sudah dicek di browser: tombol Upgrade saat belum login membawa ke /login. Key Gemini pemilik sudah ada di `.env.local`, tapi kreditnya habis (HTTP 402), jadi generate sungguhan juga belum bisa dicoba. Semua sudah dites dengan versi palsu (fake).
- Belum dites di Supabase lokal milik DevOps: saya cek port 54321 dan tidak ada yang jalan, jadi tidak bisa. Sebagai gantinya, file SQL (kedua migration) dijalankan di PGlite (Postgres ringan di dalam tes). PGlite menjalankan perintah satu per satu, jadi tes "banyak permintaan sekaligus" di sana bukan balapan sungguhan. Perlu dites ulang di Supabase asli.
- Tanpa kunci, tombol "Email me a sign-in link" hanya menampilkan pesan error yang ramah (login belum bisa jalan).
- Halaman Terms/Privacy masih memakai placeholder email kontak (menunggu pemilik).
- File wrangler (konfigurasi Cloudflare) tidak saya buat karena itu bagian Mercy. Build Cloudflare saat ini hanya jalan dengan tambahan `--skipWranglerConfigCheck`.

Cek SELESAI JIKA:
- [ ] generate menghasilkan judul, 13 tag, dan deskripsi. Cara cek: isi `.env`, jalankan `npm run dev`, buka http://localhost:3000, isi "What are you selling?", tekan "Write my listing", login lewat email, lalu tekan lagi. Harus keluar judul, 13 tag, dan deskripsi. (Lulus dengan AI palsu di tes; belum dengan Gemini asli. Butuh GEMINI_API_KEY dan project Supabase.)
- [ ] percobaan ke-4 dalam sehari muncul pesan "limit habis". Cara cek: dengan akun Free, generate 4 kali. Yang ke-4 harus muncul "Daily limit reached (3/3). Upgrade to Pro for unlimited." dan tombol upgrade. (Lulus di tes dengan data palsu dan SQL asli di PGlite; belum di Supabase asli.)
- [ ] pembayaran test Paddle (sandbox) bikin user jadi Pro. Lihat "Cara tes dengan akun sandbox Paddle" di bawah. (Tanda tangan webhook dan perubahan Free/Pro lulus di tes palsu; belum dengan akun sandbox Paddle asli.)

Cara tes dengan akun sandbox Paddle (uang tidak sungguhan):
1. Pemilik membuat akun sandbox Paddle. Akun sandbox terpisah dari akun asli. Daftarnya lewat halaman sandbox di developer.paddle.com.
2. Di dashboard sandbox:
   - Buat produk "ListingSpark Pro" dengan harga $9 per bulan. Salin id harganya (`pri_...`) → `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`.
   - Developer tools → Authentication: buat client-side token (diawali `test_`) → `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`.
   - Checkout settings: isi "default payment link" (alamat situs, misalnya halaman /pricing). Untuk production, Paddle juga harus menyetujui domain situs.
   - Developer tools → Notifications: buat tujuan webhook ke `<alamat situs>/api/webhooks/billing`, pilih event `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `subscription.past_due`, `subscription.paused`, `subscription.resumed`, `subscription.trialing`. Salin secret-nya (diawali `pdl_ntfset_`) → `PADDLE_WEBHOOK_SECRET`.
3. Isi `NEXT_PUBLIC_PADDLE_ENV=sandbox` dan tiga nilai di atas, lalu restart/build ulang (`NEXT_PUBLIC_*` dibaca saat build).
4. Situs harus bisa diakses dari internet supaya webhook Paddle sampai (localhost tidak bisa; pakai staging atau tunnel).
5. Login, buka /pricing, klik "Upgrade to Pro for $9/month". Di jendela Paddle bayar dengan kartu test `4242 4242 4242 4242`, nama bebas, tanggal kedaluwarsa kapan saja di masa depan, CVC 3 angka apa saja (docs Paddle tidak menyebut CVC khusus). Kartu test lain (ditolak, 3DS) ada di halaman "Test payment method" di docs Paddle.
6. Setelah bayar, situs kembali ke /pricing. Dalam ±1 menit, muat ulang: harus tertulis "You are on Pro", dan di halaman utama "Pro: no daily limit".
7. Tes batal: di dashboard sandbox batalkan langganan "at end of billing period" → user tetap Pro. Batalkan "immediately" → user kembali Free.

Sudah diputuskan (PM Max, 2026-12-19):
- Langganan yang dibatalkan tetap Pro sampai masa bayarnya habis, baru kembali ke Free. Sudah begitu di kode (versi Paddle).
- Pembayaran memakai Paddle Billing, bukan Lemon Squeezy. Kode dibuat mudah diganti ke penyedia lain (lihat di atas).
- Model AI bawaan sekarang `gemini-3.5-flash-lite` (lebih hemat kuota gratis). Bisa diganti lewat env GEMINI_MODEL.

Butuh keputusan:
1. Email kontak untuk halaman Terms/Privacy (dan untuk permintaan hapus data). Sekarang tertulis placeholder yang jelas "[CONTACT EMAIL PLACEHOLDER]" di `src/lib/contact.ts`; ganti dengan email asli sebelum launch.
2. Perbedaan kecil dengan desain (saya ikuti spec/PM): judul kotak limit memakai kalimat persis dari spec ("Daily limit reached (3/3)..."); tombol Upgrade di kotak limit langsung membuka checkout Paddle; tampilan sign-in muncul di panel hasil (desain tidak punya keadaan ini, karena desain belum mengenal aturan "login saat menekan tombol").
3. Next.js 16 memberi peringatan bahwa `middleware.ts` sudah usang (penggantinya `proxy.ts`). Saya tetap pakai `middleware.ts` karena `proxy.ts` di Cloudflare (OpenNext) masih eksperimental. Aman untuk sekarang.

Permintaan ke DEVOPS (Mercy):
- Env var (isi nilainya di `.env` lokal / `.dev.vars` / secret Cloudflare, jangan di-commit):
  - `NEXT_PUBLIC_SUPABASE_URL`: URL project Supabase.
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: publishable key Supabase (atau anon key lama), aman untuk browser.
  - `SUPABASE_SECRET_KEY`: secret key / service_role Supabase, HANYA di server. Dipakai untuk hitung kuota dan ubah plan.
  - `NEXT_PUBLIC_SITE_URL`: alamat publik situs, dipakai untuk link login di email.
  - `GEMINI_API_KEY`: API key Google AI Studio (free tier).
  - `GEMINI_MODEL`: opsional, nama model Gemini; kosong = `gemini-3.5-flash-lite`.
  - `NEXT_PUBLIC_PADDLE_ENV`: `sandbox` atau `production`. Selain `production` dianggap sandbox.
  - `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`: client-side token Paddle (`test_...` di sandbox, `live_...` di production). Aman untuk browser.
  - `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`: id harga Pro $9/bulan (`pri_...`).
  - `PADDLE_WEBHOOK_SECRET`: secret tujuan webhook Paddle (`pdl_ntfset_...`), HANYA di server.
  - Hapus semua `LEMONSQUEEZY_*` dari `.env.example` dan secret; kode tidak membacanya lagi. Tidak perlu `PADDLE_API_KEY`.
  - `PRO_DAILY_CAP`: opsional, batas diam-diam per hari untuk user Pro; kosong = 200.
  - Catatan: variabel `NEXT_PUBLIC_*` harus sudah ada saat build, bukan hanya saat runtime.
- Migration (jalankan urut):
  1. `supabase/migrations/20261219000000_listingspark_init.sql`: tabel profiles + daily_usage, RLS, fungsi consume_generation / refund_generation / usage_status, trigger buat profile saat user daftar.
  2. `supabase/migrations/20261219010000_pro_daily_cap.sql`: mengganti consume_generation agar punya batas harian Pro (parameter `p_pro_limit`, bawaan 200).
  3. `supabase/migrations/20261219020000_billing_provider_neutral.sql` (BARU): kolom `ls_customer_id`/`ls_subscription_id` diganti nama jadi `billing_customer_id`/`billing_subscription_id`, ditambah `pro_until` dan `billing_event_at`. Tolong jalankan di Supabase lokal juga.
  4. `supabase/migrations/20261219030000_last_result.sql` (BARU, untuk bug 4): tabel `last_results` (satu baris per user, hasil terakhir). RLS menyala, user hanya bisa membaca miliknya; tulis lewat service role. Tolong jalankan di Supabase lokal (dan nanti di staging/production).
- Dev server port 3000 butuh `SUPABASE_SECRET_KEY` supaya generate dan "Your last result" bisa dicoba di sana.
- Build Cloudflare: `npx opennextjs-cloudflare build` (lalu `npx opennextjs-cloudflare deploy`). Butuh wrangler.jsonc: `main: ".open-next/worker.js"`, `assets: { directory: ".open-next/assets", binding: "ASSETS" }`, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `compatibility_date` minimal `2024-09-23`. Saya sudah membuat `open-next.config.ts` versi minimum (`defineCloudflareConfig({})`) supaya build jalan; silakan ambil alih.
- Supabase Auth: tambahkan `<NEXT_PUBLIC_SITE_URL>/auth/callback` dan `http://localhost:3000/auth/callback` ke Redirect URLs; Site URL = alamat situs.
- Paddle: webhook ke `<NEXT_PUBLIC_SITE_URL>/api/webhooks/billing`. Event: lihat "Cara tes dengan akun sandbox Paddle" di atas. Untuk production, domain situs harus disetujui Paddle dulu.
- Supabase lokal: saat saya cek, port 54321 tidak menyala. Kalau sudah jalan, jalankan kedua migration lalu tolong tes kuota dengan banyak permintaan bersamaan di Postgres asli.

Permintaan ke GITHUB (Kathline):
- Push branch `dev` setelah repo dibuat (belum ada remote).
- Nama secret (nilai dari pemilik/Mercy): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL` (opsional), `NEXT_PUBLIC_PADDLE_ENV`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`, `PADDLE_WEBHOOK_SECRET`, `PRO_DAILY_CAP` (opsional). CI tes (`npm test`) tidak butuh secret apa pun.

Teknis:
- Branch: `dev`. Commit: 75453f5 (scaffold), eb69d53 (validasi, Gemini, SQL kuota, webhook + tes), 0b886b7 (UI awal, login, API routes), 110327c (field material, pesan kuota harian Gemini), ddf21e8 (batas harian Pro), 501546b (port desain + alur tanpa login), 026d3fb (Terms/Privacy), lalu commit HANDOFF ini.
- Stack: Next.js 16 App Router + TypeScript, CSS biasa dari desain (Tailwind dihapus), @supabase/ssr, @google/genai, @opennextjs/cloudflare, Vitest, PGlite (tes SQL).
- File utama:
  - `src/lib/listing/validate.ts`, `produce.ts`: pembersihan judul/tag/deskripsi, retry, isi tag sampai 13.
  - `src/lib/ai/gemini.ts`, `prompt.ts`: adapter Gemini; error 429 sementara → `ai_busy`, kuota per hari → `ai_quota`.
  - `src/lib/usage/*`: kuota harian via RPC Postgres (Free 3, Pro cap `PRO_DAILY_CAP`/200 → kode `daily_cap`), refund saat AI gagal.
  - `src/lib/billing/*`: `types.ts` + `webhook.ts` + `supabase-plan-store.ts` netral (tidak tahu soal Paddle); `paddle.ts` (cek `Paddle-Signature`, baca event subscription) dan `paddle-checkout.ts` (Paddle.js overlay, `@paddle/paddle-js`); `provider.ts` / `checkout.ts` = titik ganti penyedia. Tombol: `src/components/UpgradeButton.tsx`.
  - `src/components/Generator.tsx` (keadaan: example, signin, empty, loading, success, error-service, error-ai-quota, limit, daily-cap; catatan disimpan di localStorage `listingspark:notes` sebelum login), `src/components/SiteNav.tsx`, `src/app/globals.css` (dari styles.css desain).
  - Halaman: `src/app/page.tsx`, `pricing`, `login`, `terms`, `privacy`; API: `api/generate`, `api/checkout` (memberi id + email user untuk checkout), `api/webhooks/billing`, `auth/callback`, `auth/signout`; `src/middleware.ts`.
  - `supabase/migrations/*.sql`, `tests/*.test.ts` + `tests/fakes/*`.
- Cara jalan: `npm install`, buat `.env` berisi env var di atas, `npm run dev` → http://localhost:3000.
- Preview tanpa kunci (`npm run dev`): /, /pricing, /login, /terms, /privacy tampil (dicek: semua 200 dan dicek di browser). Bisa: lihat form, contoh hasil, salin contoh, lihat harga dan halaman legal; menekan "Write my listing" memunculkan kotak login dan catatan tetap tersimpan setelah reload. Tidak bisa: login, generate sungguhan, checkout (butuh kunci).
- Perbaikan QA: `src/lib/fetch-result.ts` (bedakan internet putus vs error server), `src/app/login/LoginForm.tsx`, `src/app/not-found.tsx`, `src/lib/listing/last-result.ts` + `generate-for-user.ts` (simpan hasil terakhir, best-effort), `src/lib/billing/webhook.ts` (urutan status 401/500/400). Tes: `tests/qa-fixes.test.ts`, `tests/billing.test.ts`, `tests/sql-limit.test.ts`.
- Cara tes: `npm test` (66 tes, tanpa kunci asli), `npm run lint` (tsc), `npm run build`.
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
- GitHub environment `staging` — secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (session pooler URL project staging); variables (tidak rahasia): `SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_ENV=staging`, `NEXT_PUBLIC_PADDLE_ENV=sandbox`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` (token sandbox `test_...`), `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`, opsional `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. `NEXT_PUBLIC_SITE_URL` WAJIB dan harus `https://listingspark-staging.<acct>.workers.dev` (guard deploy menolak kosong, http, localhost, atau URL worker lain). JANGAN taruh `SUPABASE_PROD_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` atau `CONFIRM_PRODUCTION_*` di staging: skrip staging menolak jalan kalau ada.
- GitHub environment `production` (nanti, dengan required reviewer): secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (project prod); variables `SUPABASE_PROJECT_REF`, `SUPABASE_PROD_PROJECT_REF` (= ref prod, hanya di sini), opsional `SUPABASE_STAGING_PROJECT_REF`, plus `NEXT_PUBLIC_*` (termasuk `NEXT_PUBLIC_PADDLE_ENV=production`, token/price live, opsional `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). `NEXT_PUBLIC_SITE_URL` WAJIB, https, bukan localhost/127.0.0.1, bukan `*.trycloudflare.com`, bukan URL staging; guard menolak build/deploy kalau salah. Worker `listingspark`: secret sama seperti staging, plus opsional `TURNSTILE_SECRET_KEY`.
- Catatan isolasi: token Cloudflare berlaku untuk seluruh akun (tidak bisa dibatasi per Worker). Skrip deploy mengunci nama Worker per target; untuk isolasi penuh pakai akun Cloudflare gratis terpisah untuk staging (keputusan PM/owner).
- Cloudflare Worker `listingspark-staging` (`wrangler secret put <NAME> --env staging`): `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `PADDLE_WEBHOOK_SECRET`; opsional `GEMINI_MODEL`, `PRO_DAILY_CAP`, `TURNSTILE_SECRET_KEY` (hanya berguna bersama `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; jangan pernah sebagai `NEXT_PUBLIC_*`).
- Supabase staging: Auth Site URL = URL workers.dev staging, Redirect URLs `<site>/**`. Paddle sandbox: notification destination → `POST <site>/api/webhooks/billing` (event `subscription.*`), secret-nya jadi `PADDLE_WEBHOOK_SECRET`. Guard staging menolak `NEXT_PUBLIC_PADDLE_ENV` selain `sandbox` dan token `live_`.
