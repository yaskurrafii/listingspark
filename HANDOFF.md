## [CODER] 2026-12-19 security fix v3 (C1)

Selesai (audit v3 dari Lambang, `security/REPORT-v3.md` di commit 1e45928, yang mengecek 654e35e):

| # | Temuan v3 | Status | Apa yang berubah untuk user / sistem |
|---|---|---|---|
| C1 | Satu orang bisa mengunci login semua orang lewat ember IP bersama (hanya di luar Cloudflare) | Fixed | Kalau IP klien tidak diketahui dan ember bersama (60/jam) sudah penuh, permintaan tidak lagi ditolak. Yang berlaku tinggal batas per email (3 per 15 menit). Jadi penyerang yang mengirim ke 60+ alamat berbeda tidak memblokir orang lain. Kalau kunci Turnstile diisi, Turnstile tetap dicek untuk setiap permintaan sebelum pembatas. Server menulis peringatan sekali per proses saat berjalan dalam mode ember bersama. Di Cloudflare (`cf-connecting-ip`) tidak ada yang berubah. |
| C2 | Satu IP bisa ditulis dalam beberapa bentuk | Fixed | IP dirapikan sebelum dijadikan kunci: huruf kecil, awalan `::ffff:` dibuang untuk IPv4, nol di depan dibuang. `::FFFF:7.7.7.1` dan `07.7.7.1` jadi `7.7.7.1`. |
| C3 | Halaman konfirmasi tidak menampilkan email | Belum diubah | Sama seperti sebelumnya. |

Tes: 214 lulus, termasuk skenario lockout dengan SQL asli (PGlite): 61 email berbeda tanpa IP, lalu korban tetap bisa login, dan batas per email korban tetap berlaku.

**Untuk DEVOPS (Mercy):** tolong tambahkan `TRUSTED_PROXY_IP_HEADER` ke checklist deploy sebagai cadangan. Di Cloudflare tidak perlu (atau `cf-connecting-ip`). Di belakang nginx: `x-real-ip`, dengan `proxy_set_header X-Real-IP $remote_addr;`. Tanpa env ini, login tetap jalan tapi hanya dengan batas per email.

**Untuk owner:** kunci Paddle `pdl_sdbx_…` di `.env.local` masih perlu dirotasi.

## [CODER] 2026-12-19 security fixes v2

Selesai (cek ulang audit v2 dari Lambang, `security/REPORT-v2.md` di commit 338cb68, yang mengecek 0e907bb):

| # | Temuan v2 | Status | Apa yang berubah untuk user / sistem |
|---|---|---|---|
| #1 | Kunci Paddle `pdl_sdbx_…` di `.env.local` | Butuh owner | Belum berubah. Semua `dev`/`build` tetap saya jalankan dengan `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` dikosongkan. |
| B1 | Open redirect lewat `/..//evil.example` | Fixed | `safeNext` sekarang mengecek hasil akhir setelah alamat dirapikan oleh `new URL()`, bukan hanya teks awal. Teks asli dan sampai 3 versi hasil decode semuanya harus tetap di situs ini, dan path hasilnya tidak boleh diawali `//` atau `/\`. Hasil yang dikembalikan disusun ulang dari URL hasil parse. `/..//evil`, `/%2e%2e//evil`, `/foo/..//evil`, versi ter-encode 2-3 kali, `%5C`, `%09`, `%00` → user dibawa ke `/`. `/a/../pricing` tetap jadi `/pricing`. |
| B2 | Login CSRF lewat `/auth/callback?token_hash=…` | Fixed | Membuka link `token_hash` tidak lagi langsung login. User dibawa ke halaman baru `/auth/confirm` ("Continue signing in?" dengan tombol "Yes, sign me in"). Tombol itu mengirim POST ke `/auth/callback`, dan OTP baru diverifikasi kalau `Sec-Fetch-Site: same-origin` (atau, kalau header itu tidak ada, `Origin` sama persis dengan origin kita). POST dari situs lain atau tanpa kedua header → 403. Alur `?code=` (PKCE, link bawaan Supabase) tidak berubah. |
| B3 | Batas email diakali dengan `+` | Fixed | Untuk kunci batas saja, alamat dirapikan: huruf kecil, spasi dibuang, bagian `+…` dibuang, titik di akhir domain dibuang, dan untuk Gmail/Googlemail titik di nama dibuang. Email tetap dikirim ke alamat persis seperti yang diketik. |
| B4 | Batas IP diakali dengan header IP palsu | Fixed | Di Cloudflare Workers hanya `cf-connecting-ip` yang dibaca. Di tempat lain (Docker, lokal) tidak ada header yang dipercaya, kecuali env baru `TRUSTED_PROXY_IP_HEADER` diisi nama header dari proxy terpercaya (untuk `x-forwarded-for` dipakai entri paling kanan). Kalau IP tidak diketahui, semua permintaan masuk satu "ember" bersama: maksimal 60 email per jam untuk semua orang. |
| B5 | User yang belum bayar bisa "dikunci" ke customer orang lain | Belum | Butuh panggilan API Paddle untuk membaca email customer; perubahan lebih besar dan tidak diminta di tugas ini. Penyerang harus membayar sungguhan dan perlu UUID korban. |
| B6 | Fail open dan Turnstile mati kalau kunci kosong | Tetap (disengaja) | Tidak diubah. Migration harus jalan di semua lingkungan sebelum rilis. |
| B7 | CSP tanpa `script-src` | Dilewati | Next memakai script inline (data RSC), jadi `script-src` yang berguna butuh nonce per permintaan di middleware. Itu membuat semua halaman dinamis dan harus dicoba dengan overlay Paddle sungguhan. Overlay tidak bisa saya coba karena token Paddle harus tetap kosong sampai owner menggantinya. Lebih aman dikerjakan setelah #1 beres. |

- Sudah dicek di http://localhost:3000 (token Paddle dikosongkan):
  - `GET /auth/callback?token_hash=…&next=/..//evil.example/phish` → 303 ke `/auth/confirm?…&next=%2F`, tanpa cookie.
  - Halaman konfirmasi tampil. Di browser (Playwright), tombol "Yes, sign me in" lolos cek same-origin. Dengan token palsu hasilnya `/login?error=link`, sesuai harapan.
  - POST dari `Origin: https://evil.example` / `Sec-Fetch-Site: cross-site` → 403. POST tanpa header → 403.
  - `?code=…&next=/..//evil.example` tidak pernah mengarah ke luar situs.
  - /, /pricing, /login, /privacy = 200.

Belum:
- Login sungguhan lewat link `token_hash` tidak saya coba, karena `.env.local` menunjuk ke Supabase online. Link bawaan Supabase (`{{ .ConfirmationURL }}`) memakai alur `?code=`, yang tidak berubah.
- Halaman konfirmasi tidak menampilkan email ("lanjut sebagai a***@…"). Email pemilik token baru bisa diketahui setelah token dipakai, dan email yang ditaruh di link bisa dipalsukan penyerang. Teksnya: "Only continue if you asked for this sign-in link yourself, on this device."
- B5 dan B7, lihat tabel.

Butuh keputusan / owner:
- #1 dan #12 masih sama: ganti kunci Paddle dan Gemini.
- B5: mau dicocokkan email customer Paddle dengan email user? Itu butuh panggilan API Paddle di webhook.

Permintaan ke DEVOPS (Mercy):
- Template email Supabase: kalau template magic link diubah ke bentuk `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=magiclink`, itu sekarang aman (lewat halaman konfirmasi). Kalau tetap memakai `{{ .ConfirmationURL }}` bawaan, tidak ada yang perlu diubah. `/auth/callback` harus tetap ada di daftar Redirect URLs Supabase (sudah begitu sejak awal).
- Env baru (opsional) untuk `.env.example`: `TRUSTED_PROXY_IP_HEADER=`.
  - Di Cloudflare Workers biarkan kosong (otomatis pakai `cf-connecting-ip`).
  - Di Docker/self-host di belakang reverse proxy yang menimpa header, isi nama headernya, misalnya `x-real-ip`.
  - Kalau tidak ada proxy, biarkan kosong (semua login berbagi batas 60 per jam).
  - Kalau suatu saat deteksi Workers tidak jalan, `TRUSTED_PROXY_IP_HEADER=cf-connecting-ip` juga benar di Cloudflare.
- Migration `20261219040000_login_rate_limit.sql` tetap harus dijalankan di Supabase lokal, dan nanti di cloud. Lambang sudah menjalankannya manual di DB lokal tanpa mencatatnya; lihat catatannya di REPORT-v2 kalau `migration up` bilang "already exists".

Teknis:
- Commit di `dev`: 8a14ecb (B1), 4a70a5c (B2), 83d0635 (B3, B4), lalu commit HANDOFF ini. Di-push ke `origin/dev` setelah scan secret bersih.
- File baru: `src/lib/auth/otp-confirm.ts` (`isSameOriginPost`, `parseOtpType`, `parseTokenHash`), `src/app/auth/confirm/page.tsx`, `tests/security-login-csrf.test.ts`.
- File diubah: `src/lib/site-url.ts`, `src/app/auth/callback/route.ts` (GET + POST baru, redirect 303), `src/lib/auth/magic-link.ts` (`limitEmailKey`, `clientIp(headers, source)`, `isCloudflareWorkers`, `SHARED_IP_LIMIT`), `src/app/login/actions.ts` (ember bersama → `p_ip_limit: 60`), `src/lib/env.ts` (`serverEnv.trustedProxyIpHeader`).
- Tes: tambahan di `security-redirect.test.ts` (bypass dot-segment dan ter-encode ganda), `security-login.test.ts` (B3, B4), dan `sql-login-limit.test.ts` (ember bersama 60 di SQL asli).
- Hasil: `npx vitest run` = 207 tes lulus (16 file), `npx tsc --noEmit` bersih, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN= npm run build` sukses (route baru `/auth/confirm`). Port 3000 sudah dinyalakan ulang dengan override.
- Saya tidak mengubah `.env.local`, Dockerfile, docker-compose, `.env.example`, wrangler, atau `supabase/config.toml`, dan tidak menyentuh branch `security/audit-v2`.

Next: MERCY (env + migration), owner (#1, #12, keputusan B5), lalu LAMBANG cek ulang.

## [CODER] 2026-12-19 security fixes v1

Selesai (temuan audit keamanan v1 dari Lambang, `security/REPORT.md` di commit d887769):

| # | Temuan | Status | Apa yang berubah untuk user / sistem |
|---|---|---|---|
| 1 | Kunci Paddle `pdl_sdbx_…` di `.env.local` belum diganti | Butuh owner | Owner harus membuat token baru di Paddle dan mengganti isi `.env.local`. Sampai itu, semua `dev`/`build` saya jalankan dengan `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` dikosongkan. |
| 2 | Open redirect setelah login (`safeNext`) | Fixed | Setelah login, user hanya bisa diarahkan ke halaman di situs ini. Alamat seperti `//evil.com`, `/\evil.com`, `/%2F%2Fevil.com`, `javascript:…`, tab/newline, dan versi ter-encode ditolak, lalu user dibawa ke `/`. |
| 3 | Header keamanan tidak ada | Fixed | Semua halaman sekarang mengirim `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kamera, mikrofon, lokasi mati), dan HSTS hanya di production. `x-powered-by` dihapus. CSP lengkap (script-src dll.) sengaja tidak dipasang supaya Paddle.js, Turnstile, dan Supabase tidak rusak. |
| 4 | Email magic link tanpa batas | Fixed (butuh migration + kunci Turnstile) | Maksimal 3 email per alamat per 15 menit dan 10 per IP per jam, dijaga di Postgres. Kalau lewat batas: "Too many sign-in tries. Please wait a bit and try again." Email dan IP hanya disimpan sebagai hash (HMAC-SHA256), tidak pernah teks asli. Cloudflare Turnstile otomatis menyala kalau dua env Turnstile diisi. |
| 5 | Webhook percaya `user_id` dari browser | Fixed (versi minimal) | Customer Paddle pertama yang membayar untuk seorang user "diikat" ke user itu. Kabar dari customer lain yang mengaku user yang sama diabaikan dan dicatat di log. Jadi orang lain tidak bisa membatalkan Pro milik user yang sudah bayar. |
| 6 | Cookie login berlaku ~400 hari | Fixed | Login sekarang habis setelah 30 hari tanpa aktivitas, dan cookie-nya `httpOnly` (tidak bisa dibaca JavaScript di halaman). |
| 7 | `siteOrigin` memakai header Host kalau `NEXT_PUBLIC_SITE_URL` kosong | Fixed | Di production, tanpa `NEXT_PUBLIC_SITE_URL` login magic link tidak mengirim email (pesan "Sign-in is not set up yet…") dan server menulis log. Di development tetap seperti dulu. |
| 8 | Webhook membaca body besar sebelum cek tanda tangan | Fixed | Tanpa header `Paddle-Signature` langsung 401 tanpa membaca body. Body di atas 1 MB (dari `Content-Length` atau saat dibaca) → 413. |
| 9 | `/pricing?already=pro` menampilkan status Pro palsu | Fixed | Status Pro di /pricing hanya muncul kalau database bilang user memang Pro. Parameter `?already=pro` sudah tidak dipakai; tombol upgrade untuk user Pro cukup memuat ulang /pricing. |
| 10 | Tanpa JavaScript, form login memakai GET (email masuk URL) | Fixed | Form login sekarang `method="post"`. |
| 11 | 4 kerentanan npm moderate (terser lewat `@opennextjs/cloudflare`) | Tidak diperbaiki | Hanya dipakai saat build (dev dependency); `npm audit --omit=dev` = 0. Menunggu versi baru `@opennextjs/cloudflare`. |
| 12 | Kunci Gemini lama pernah ditempel di grup chat | Butuh owner | Owner sebaiknya membuat kunci Gemini baru dan menghapus yang lama. |

- Sudah dicek di http://localhost:3000 (jalan dengan token Paddle dikosongkan): /, /pricing, /login, /privacy = 200 dan semua header di atas ada. Di /pricing, Paddle.js dan script Turnstile bisa dimuat tanpa error CSP. Form login `method="post"`, kotak Turnstile tidak muncul (kunci belum ada). `POST /api/webhooks/billing` tanpa tanda tangan = 401. Chunk JS yang dilayani: 0 kecocokan `pdl_sdbx`.

Belum:
- Migration `20261219040000_login_rate_limit.sql` belum dijalankan di mana pun. Sebelum dijalankan, batas login "fail open": email tetap terkirim, server menulis log "login rate limit unavailable", dan batas bawaan Supabase Auth tetap berlaku.
- Tes "banyak permintaan bersamaan" untuk batas login baru dicoba di PGlite (satu koneksi). Kuncinya `pg_advisory_xact_lock`, jadi seharusnya aman di Postgres asli; tolong dicoba setelah migration jalan di Supabase lokal.
- Tombol login sungguhan tidak saya tekan, karena `.env.local` masih menunjuk ke Supabase online dan itu akan mengirim email sungguhan.

Butuh keputusan / owner:
- #1: buat ulang client token Paddle sandbox, lalu isi `.env.local` sendiri.
- #12: buat kunci Gemini baru, hapus yang lama.
- Turnstile: buat widget di Cloudflare dashboard (Turnstile → Add site, domain produksi + `localhost`), lalu isi `NEXT_PUBLIC_TURNSTILE_SITE_KEY` dan `TURNSTILE_SECRET_KEY`. Kalau hanya salah satu yang diisi, Turnstile tetap mati.
- Di Supabase cloud (Auth → Rate Limits) sebaiknya batas email juga diperketat; boleh juga menyalakan CAPTCHA bawaan Supabase, tapi itu butuh token di browser dan tidak cocok dengan cara login kita sekarang (server action). Saran saya cukup Turnstile kita sendiri.
- Risiko #5 yang tersisa: kalau user yang sah membayar lagi dengan email lain (jadi customer Paddle baru), kabar dari customer baru itu diabaikan dan Pro-nya harus dibetulkan manual di tabel `profiles` (`billing_customer_id`). Perbaikan penuh butuh mencocokkan email customer Paddle lewat API Paddle; belum saya buat.

Permintaan ke DEVOPS (Mercy):
- Jalankan migration baru `supabase/migrations/20261219040000_login_rate_limit.sql` di Supabase lokal (jangan di project online).
- Tambahkan ke `.env.example`: `NEXT_PUBLIC_TURNSTILE_SITE_KEY=` dan `TURNSTILE_SECRET_KEY=` (keduanya opsional; kosong = Turnstile mati).
- `NEXT_PUBLIC_SITE_URL` sekarang WAJIB di production (staging dan production). Tanpa itu login magic link mati.
- `SUPABASE_SECRET_KEY` juga dipakai sebagai kunci hash untuk batas login; kalau kunci ini diganti, hitungan batas login ikut mulai dari nol (tidak masalah).
- HSTS hanya dikirim kalau `NODE_ENV=production`. Kalau Cloudflare juga memasang HSTS, pastikan nilainya tidak bertabrakan.

Teknis:
- Commit (branch `dev`, belum di-push sesuai instruksi): f9a171f (#2), 9a6e3e3 (#3), ca327a6 (#4, #7, #10), f4bc2b3 (#5), 502ca34 (#8), 74114d2 (#9), 4cbb26c (#6), 59e4837 (hapus `browsing-topics` dari Permissions-Policy karena Chrome memberi peringatan), lalu commit HANDOFF ini.
- File baru: `src/lib/security-headers.ts`, `src/lib/auth/magic-link.ts` (inti login yang bisa dites), `src/lib/auth/turnstile.ts`, `src/app/login/TurnstileWidget.tsx`, `src/lib/read-body.ts`, `src/lib/supabase/cookie-options.ts`, migration `20261219040000_login_rate_limit.sql` (tabel `login_attempts` + RPC `consume_login_attempt`, hanya `service_role`, RLS menyala tanpa policy).
- File diubah: `next.config.ts`, `src/lib/site-url.ts`, `src/lib/env.ts`, `src/app/login/{actions.ts,page.tsx,LoginForm.tsx}`, `src/lib/billing/supabase-plan-store.ts`, `src/app/api/webhooks/billing/route.ts`, `src/app/pricing/page.tsx`, `src/components/UpgradeButton.tsx`, `src/lib/billing/checkout-notice.ts`, `src/middleware.ts`, `src/lib/supabase/server.ts`, `src/app/globals.css`.
- Catatan #6: `@supabase/ssr` memaksa `maxAge` 400 hari walaupun `cookieOptions.maxAge` diisi, jadi batas 30 hari dipasang di callback `setAll` (middleware dan server client). Cookie hapus (`maxAge: 0`) tidak diubah.
- Tes baru: `tests/security-redirect.test.ts`, `security-headers.test.ts`, `security-login.test.ts`, `sql-login-limit.test.ts` (SQL asli di PGlite), `security-billing.test.ts`, `security-webhook-body.test.ts`, `security-cookie.test.ts`, plus tambahan di `checkout-notice.test.ts`.
- Hasil: `npx vitest run` = 148 tes lulus (15 file), `npx tsc --noEmit` bersih, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN= npm run build` sukses. Port 3000 sudah dinyalakan ulang dengan override yang sama.
- Saya tidak mengubah `.env.local`, Dockerfile, docker-compose, `.env.example`, wrangler, atau `supabase/config.toml`.

Next: MERCY (migration lokal + env), lalu owner (kunci Paddle, Gemini, Turnstile), lalu LAMBANG untuk cek ulang.

## [CODER] 2026-12-19

Selesai:
- Perbaikan kecil dari tes ulang QA (Shafira):
  1. Halaman /pricing?checkout=success tidak lagi menampilkan "Thank you" hanya karena alamatnya diketik. Ucapan terima kasih muncul hanya kalau plan user di database memang sudah Pro. Kalau user login tapi belum Pro, muncul "Confirming your payment…" dan halaman mengecek ulang 5 kali (tiap 3 detik), karena webhook Paddle bisa telat beberapa detik. Kalau masih belum Pro: "Payment not confirmed yet. Refresh in a minute or contact us." Pengunjung yang belum login tidak melihat pesan apa pun.
  2. Ada ikon tab browser (favicon): label gantung dengan lubang kuning marigold, sama seperti logo di menu atas (`src/app/icon.svg`). Catatan: Next.js melayaninya di /icon.svg lewat tag `<link rel="icon">`; /favicon.ico sendiri tetap 404, tapi browser memakai tag tersebut.
  - Tes: `tests/checkout-notice.test.ts`. Kasus "login tapi belum Pro" belum dicoba di browser karena Supabase lokal belum tersambung ke port 3000; yang sudah dicek di port 3000: tanpa login tidak ada pesan, ikon tampil.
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
- 71 tes otomatis lulus. `npm run build` lulus.
- Bug 1, 2, 3, 5 dan webhook 401/500 sudah dicoba di dev server port 3000 (browser + curl). Bug 4 baru lulus di tes (tes kode + tes SQL di PGlite), belum di port 3000: tabel `last_results` belum ada di Supabase lokal, dan server port 3000 tampaknya tidak punya `SUPABASE_SECRET_KEY`, jadi generate tidak bisa jalan di sana.
- Preview lokal sedang jalan di http://localhost:3000 (tanpa kunci API).

Belum:
- Belum dicoba dengan Supabase dan Paddle yang asli, karena kuncinya belum ada. Jendela pembayaran Paddle belum pernah terbuka sungguhan (butuh client token sandbox). Yang sudah dicek di browser: tombol Upgrade saat belum login membawa ke /login. Key Gemini pemilik sudah ada di `.env.local`, tapi kreditnya habis (HTTP 402), jadi generate sungguhan juga belum bisa dicoba. Semua sudah dites dengan versi palsu (fake).
- Belum dites di Supabase lokal milik DevOps: saya cek port 54321 dan tidak ada yang jalan, jadi tidak bisa. Sebagai gantinya, file SQL (kedua migration) dijalankan di PGlite (Postgres ringan di dalam tes). PGlite menjalankan perintah satu per satu, jadi tes "banyak permintaan sekaligus" di sana bukan balapan sungguhan. Perlu dites ulang di Supabase asli.
- Tanpa kunci, tombol "Email me a sign-in link" hanya menampilkan pesan error yang ramah (login belum bisa jalan).
- Halaman Terms/Privacy masih memakai placeholder email kontak (menunggu pemilik).
- File wrangler (konfigurasi Cloudflare) tidak saya buat karena itu bagian Mercy. Build Cloudflare saat ini hanya jalan dengan tambahan `--skipWranglerConfigCheck`.

Cek SELESAI JIKA:
- Status cek dengan layanan asli (2026-12-19): ketiganya BELUM bisa dicoba, karena isi `.env.local` belum benar (lihat "Masalah di .env.local" di bawah daftar ini). Tidak ada kode yang diubah.
- [ ] generate menghasilkan judul, 13 tag, dan deskripsi. Cara cek: isi `.env`, jalankan `npm run dev`, buka http://localhost:3000, isi "What are you selling?", tekan "Write my listing", login lewat email, lalu tekan lagi. Harus keluar judul, 13 tag, dan deskripsi. (Lulus dengan AI palsu di tes; belum dengan Gemini asli. Butuh GEMINI_API_KEY dan project Supabase.) TERHALANG: key Gemini yang baru tetap ditolak Google dengan HTTP 402 "prepayment credits are depleted" (dicoba 2 kali lewat kode generate aplikasi). Selain itu Supabase di `.env.local` menunjuk ke project online, bukan Supabase lokal Mercy.
- [ ] percobaan ke-4 dalam sehari muncul pesan "limit habis". Cara cek: dengan akun Free, generate 4 kali. Yang ke-4 harus muncul "Daily limit reached (3/3). Upgrade to Pro for unlimited." dan tombol upgrade. (Lulus di tes dengan data palsu dan SQL asli di PGlite; belum di Supabase asli.) TERHALANG: butuh login dan database. Supabase di `.env.local` menunjuk ke project online (*.supabase.co), jadi bagian Supabase saya hentikan sesuai instruksi (migration di sana tugas DevOps).
- [ ] pembayaran test Paddle (sandbox) bikin user jadi Pro. Lihat "Cara tes dengan akun sandbox Paddle" di bawah. (Tanda tangan webhook dan perubahan Free/Pro lulus di tes palsu; belum dengan akun sandbox Paddle asli.) TERHALANG: `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` berisi API key rahasia (`pdl_sdbx_...`), bukan client token `test_...`, dan `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO` berisi id produk (`pro_...`), bukan id harga (`pri_...`). Checkout tidak bisa dibuka dengan nilai itu. Butuh juga login (Supabase).

Masalah di .env.local (hanya nama, tanpa nilai; pemilik yang memperbaiki):
- `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` berisi API key rahasia Paddle sandbox (`pdl_sdbx_...`). Semua `NEXT_PUBLIC_*` dikirim ke browser, dan dev server port 3000 sempat memasukkannya ke file JavaScript yang bisa diunduh lewat tunnel Mercy. Saya sudah mematikan server itu, menghapus cache `.next/dev`, dan menyalakan ulang dengan nilai ini dikosongkan. Key itu harus DIGANTI (rotate) di dashboard Paddle sandbox. Isi yang benar: client-side token `test_...` (Developer tools → Authentication → Client-side tokens).
- `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO` berisi id produk (`pro_...`). Isi yang benar: id harga `pri_...` dari harga $9/bulan.
- `NEXT_PUBLIC_SUPABASE_URL` menunjuk ke project Supabase online. Untuk tes lokal isi `http://127.0.0.1:54321` dengan key Supabase lokal Mercy. Kalau memang mau pakai project online, DevOps harus menjalankan keempat migration di sana dulu.
- `GEMINI_API_KEY`: key baru tetap HTTP 402 (kredit prepayment habis). Perlu key dari project AI Studio yang benar-benar free tier, atau isi kredit.
- `GEMINI_MODEL` tidak ada (boleh, bawaan `gemini-3.5-flash-lite`).
- `SUPABASE_API_KEY` nama lama yang tidak dibaca kode; boleh dihapus.
- `PADDLE_WEBHOOK_SECRET` ada. Belum bisa dibuktikan dengan webhook Paddle asli karena checkout belum bisa jalan.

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
- Cara tes: `npm test` (71 tes, tanpa kunci asli), `npm run lint` (tsc), `npm run build`.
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
- Checklist deploy: `TRUSTED_PROXY_IP_HEADER=cf-connecting-ip` sebagai cadangan di staging DAN prod (permintaan Jannice). Ini var biasa di `wrangler.jsonc` (`env.staging.vars` / `env.production.vars`), BUKAN secret, jangan `wrangler secret put` dan jangan taruh di `.env.staging`/`.env.prod`/GitHub. Header ini diisi Cloudflare sendiri dan tidak bisa dipalsukan klien. `scripts/deploy.mjs` (`assertTrustedProxyHeader`) menolak deploy kalau var itu hilang atau nilainya selain `cf-connecting-ip`, atau kalau env shell/CI mengisinya dengan nilai lain. Di luar Cloudflare: hanya di belakang proxy tepercaya yang menimpa header (nginx: `x-real-ip` + `proxy_set_header X-Real-IP $remote_addr;`), jangan pernah `x-forwarded-for` kalau app langsung terbuka. `.env.dev` tetap kosong.
- Supabase staging: Auth Site URL = URL workers.dev staging, Redirect URLs `<site>/**`. Paddle sandbox: notification destination → `POST <site>/api/webhooks/billing` (event `subscription.*`), secret-nya jadi `PADDLE_WEBHOOK_SECRET`. Guard staging menolak `NEXT_PUBLIC_PADDLE_ENV` selain `sandbox` dan token `live_`.

## [KATHLINE] 2026-12-19
Selesai:
- `.github/workflows/ci.yml`: jalan di PR ke `dev`/`staging`/`main` dan push ke `dev`. Node 22, `npm ci` (cache npm) → `npm run lint` → `npm test` → `npm run build`. Tanpa secret, `permissions: contents: read`, run PR lama dibatalkan kalau ada push baru. Bisa dipanggil ulang lewat `workflow_call`.
- `.github/workflows/deploy-staging.yml`: jalan saat push ke `staging` + manual (`workflow_dispatch`). Urutan: CI (`ci.yml`) → job `deploy` di environment `staging`: cek secret/variable → guard `assertSupabaseProject` + `assertSiteUrl` + `assertTrustedProxyHeader` dari `scripts/_env-guard.mjs` → `npm ci` → `npm run db:push:staging` (dry run) → `npm run db:push:staging -- --apply` → `npm run deploy:staging`. Concurrency `deploy-staging`, tidak membatalkan deploy yang sedang jalan.
- Kalau ada secret/variable yang kosong (3 secret + 8 variable), job gagal di langkah pertama dengan daftar nama yang kurang (tanpa nilai), sebelum menyentuh Supabase atau Cloudflare. Juga gagal kalau `NEXT_PUBLIC_APP_ENV` bukan `staging`, `NEXT_PUBLIC_PADDLE_ENV` bukan `sandbox`, atau `NEXT_PUBLIC_SITE_URL` tidak diawali `https://`. Langkah berikutnya menjalankan guard yang sama dengan `deploy.mjs` (tanpa aturan duplikat yang berbeda): `NEXT_PUBLIC_SITE_URL` harus origin https tanpa path, bukan localhost, bukan workers.dev Worker lain; URL Supabase cocok dengan ref; tidak ada nama khusus prod; `wrangler.jsonc` `env.staging.vars.TRUSTED_PROXY_IP_HEADER` harus `cf-connecting-ip` (var Worker di repo, bukan GitHub var/secret). Semua ini sebelum migrasi.
- Semua `NEXT_PUBLIC_*` (termasuk 3 variable Paddle dan `NEXT_PUBLIC_TURNSTILE_SITE_KEY` yang opsional, tidak dicek wajib) diambil dari `vars.*` di env job, jadi tersedia saat build (di-inline oleh Next.js). Secret hanya diberikan ke langkah yang memakainya (`SUPABASE_DB_URL` ke migrasi, token Cloudflare ke deploy). Nama khusus prod (lihat `assertNoProdAccess` di `scripts/_env-guard.mjs`) tidak dipakai sama sekali.
- Sudah disesuaikan dengan Paddle (PR #1 71efba6): tidak ada nama Lemon Squeezy, tidak ada `PADDLE_API_KEY`.
- Turnstile + https site URL (PR #1 4cf613c, di-merge ke branch ini).
- `TRUSTED_PROXY_IP_HEADER` (PR #1 31c5c2c, di-merge ke branch ini): dicek lewat `assertTrustedProxyHeader('staging')` di langkah guard; dites lokal (`cf-connecting-ip` → OK, nilai lain → ditolak).
- Validasi: actionlint lulus untuk kedua file; `npm ci && npm run lint && npm test && npm run build` lulus lokal (214 tes); cek secret dites lokal (kosong → exit 1 dengan 11 nama, `http://` → exit 1, lengkap → exit 0); langkah guard dites lokal (URL staging benar → OK; workers.dev `listingspark`, URL dengan path, localhost, atau ada `SUPABASE_PROD_PROJECT_REF` → ditolak).

Belum:
- Deploy staging belum pernah jalan sungguhan: akun Cloudflare/Supabase/Paddle sandbox belum ada, nilai secret/variable belum diisi.
- Tidak ada workflow deploy production (environment `production` sudah punya required reviewer owner dan hanya `main` yang boleh deploy; workflow-nya nanti).

Butuh keputusan (PM/owner):
- Pasang required reviewer di environment `staging` kalau migrasi `--apply` harus direview manusia dulu (sekarang dry run lalu apply langsung di job yang sama).

Teknis: repo yaskurrafii/listingspark, branch `ci/github-actions` → PR #2 ke `dev` (bergantung pada PR #1, merge #1 dulu). Environment `staging` di GitHub — secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL`; variables: `SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_ENV=staging`, `NEXT_PUBLIC_PADDLE_ENV=sandbox`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` (`test_...`), `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`, opsional `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. `NEXT_PUBLIC_SITE_URL` wajib `https://listingspark-staging.<acct>.workers.dev` (origin saja). Runtime secret (`SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `PADDLE_WEBHOOK_SECRET`, opsional `TURNSTILE_SECRET_KEY`, `GEMINI_MODEL`, `PRO_DAILY_CAP`; `TURNSTILE_SECRET_KEY` jangan pernah jadi `NEXT_PUBLIC_*`) tetap di Cloudflare lewat `wrangler secret put --env staging`, bukan di GitHub.
Next: MERCY (isi nilai secret/variable environment `staging` setelah akun dibuat, lalu jalankan "Deploy staging" manual) / PM (keputusan required reviewer staging).
