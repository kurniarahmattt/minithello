# MiniThello

**Reversi berbasis web dengan AI minimax alpha-beta, Mode Belajar Minimax, dan PvP online.**
Main di **https://minithello.marsupilami.tech**

MiniThello lahir pada 2013 sebagai skripsi S1 Sistem Informasi UNIKOM, *“Penerapan Algoritma Minimax Menggunakan Metode DFS pada Permainan Reversi Berbasis Windows Phone”* (Rahmat Kurnia). Versi Windows Phone-nya ditulis dalam C# dan minimax-nya tidak sempat berjalan di aplikasi akhir. Repo ini menghidupkan kembali rancangan skripsi itu di web, dan kali ini AI-nya benar-benar berpikir.

## Fitur

- **Lawan AI, 5 level.** Semua memakai fungsi evaluasi asli skripsi.

  | Level | Cara kerja |
  |---|---|
  | Retro 2013 | Replika AI versi rilis 2013: selalu mengambil langkah legal pertama dari kiri-atas. |
  | Pemula | Minimax kedalaman 2, sesekali sengaja salah langkah. |
  | Mudah | Minimax α-β kedalaman 3 (level Mudah di skripsi). |
  | Sedang | Kedalaman 6, ditambah hitungan sempurna untuk 12 petak terakhir. |
  | Sulit | Iterative deepening hingga kedalaman 9 (±2,5 detik), ditambah endgame eksak. |

- **Mode Belajar Minimax.** Bermain sambil melihat isi "kepala" AI:
  - **Nilai langkah:** heatmap nilai setiap langkah legal di papan, plus variasi utamanya.
  - **Rumus:** rincian `−3·disc + 5·sudut + 9·stabil + 7·mobilitas − 5·frontier` untuk posisi sekarang.
  - **Pohon:** pohon pencarian MAX/MIN dengan α/β, cutoff, dan cabang yang dipangkas. Bisa diputar ulang langkah demi langkah sesuai urutan DFS, dan langsung terlihat berapa simpul yang dihemat alpha-beta.
  - **Pikiran AI:** kenapa AI memilih langkah terakhirnya (nilai, kedalaman, simpul, waktu, variasi utama).
- **Main online.**
  - Buat room lalu bagikan link `…/r/KODE`, atau cari lawan acak.
  - Tersedia penonton, reaksi emoji, main lagi dengan tukar warna, dan reconnect otomatis.
  - Server bersifat otoritatif: setiap langkah divalidasi dengan engine yang sama, jadi pemain tidak bisa curang.
- **2 pemain** bergantian di satu perangkat. Tersedia undo, petunjuk, simpan/lanjutkan otomatis, dan suara sintetis (WebAudio).
- **PWA.** Bisa dipasang di HP dan dimainkan offline (kecuali mode online). Navigasi keyboard juga didukung (tombol panah + Enter).

## Menjalankan

Butuh [Bun](https://bun.sh) ≥ 1.1.

```bash
bun install          # hanya dependensi dev (TypeScript, font, generator ikon)
bun run build        # bundel klien → dist/
bun run start        # server di http://localhost:33338 (PORT/HOST bisa diatur lewat env)
bun test             # 20 tes: aturan (perft), evaluasi, pencarian, trace, lobi online
bun run typecheck
```

Server **tidak punya dependensi runtime**: cukup Bun, folder `src/` dan `dist/`.

## Struktur

```
src/engine/   aturan Reversi, fungsi evaluasi skripsi, negamax α-β + iterative deepening + endgame solver, trace pohon
src/client/   UI (TypeScript murni tanpa framework), Web Worker AI, Mode Belajar, klien online
src/server/   Bun.serve: file statis dari dist/ + WebSocket /ws (lobi, room, matchmaking)
public/       HTML, CSS, manifest PWA, service worker, ikon
scripts/      build & pembuat ikon
deploy/       contoh docker compose
```

### Catatan teknis

- **Papan:** `Int8Array(64)` dengan sinar arah yang dihitung di awal. Langkah dimainkan dan dibatalkan di tempat (make/unmake), tanpa menyalin papan.
- **Evaluasi:** rumus skripsi dihitung relatif (milik sendiri − milik lawan), sehingga simetris dan cocok untuk negamax.
- **AI:** berjalan di Web Worker, jadi UI tidak pernah macet (di versi 2013, AI berjalan di thread UI).
- **Hasil uji:** di kedalaman 6, alpha-beta memeriksa ±19 ribu simpul, dibanding ±2,2 juta simpul pada minimax biasa.
- **Keamanan server:**
  - Hanya menyajikan file yang ada di `dist/` (tanpa dotfile).
  - Memasang header CSP ketat.
  - Membatasi laju dan ukuran pesan WebSocket, serta jumlah koneksi per IP.
  - Nama pemain disanitasi dan semua teks dirender lewat `textContent`.

## Lisensi

MIT © 2013–2026 Rahmat Kurnia. "Othello" adalah merek dagang pemiliknya; MiniThello adalah permainan Reversi.
