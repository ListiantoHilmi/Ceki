# Game Design & Technical Specification: Web Ceki (52-Card Variant)

Dokumen ini berisi cetak biru (*blueprint*) logika permainan, struktur data, *state machine*, arsitektur Bot AI (**FSM, Behavior Tree, & HTN**), dan antarmuka pengguna (UI) untuk membangun permainan **Ceki** berbasis web.

---

## 1. Rekomendasi Tech Stack Web

* **Frontend Framework:** React / Next.js atau Vue 3 (memudahkan manajemen *reactive state* untuk kartu di tangan, area CP, dan tumpukan kolam).
* **Styling & Animasi:** Tailwind CSS + Framer Motion (untuk animasi perpindahan kartu dari kocokan/kolam ke tangan, efek kartu BOM berputar menyamping, dan kartu penutup terbalik).
* **AI Engine (Client-Side):** TypeScript berbasis *Strategy Pattern* (mendukung mode *Human vs Bot* dengan pilihan tingkat kesulitan AI maupun simulasi *Bot vs Bot* untuk *balancing* aturan).
* **Multiplayer / Real-time (Opsional):** Socket.io, Supabase Realtime, atau PartyKit (jika ingin dimainkan *online* antar perangkat).

---

## 2. Struktur Data Utama (*Data Models*)

### A. Objek Kartu (`Card`)

```typescript
type Suit = 'SPADE' | 'HEART' | 'DIAMOND' | 'CLUB';
type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

interface Card {
  id: string;          // Contoh: "7_HEART"
  suit: Suit;
  rank: Rank;
  numericValue: number; // 2-10 = 2..10, J=11, Q=12, K=13, A=14 (tidak dipakai untuk urutan seri)
  isBom: boolean;       // True jika rank === bomRank
}
```

### B. State Pemain (`Player`)

```typescript
type BotDifficulty = 'EASY_FSM' | 'MEDIUM_BT' | 'HARD_HTN';

interface Meld {
  id: string;
  type: 'SERI' | 'TRIS' | 'ACE_SET';
  cards: Card[];
  usesBom: boolean;
}

interface Player {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  seatIndex: number;          // 0..3 (Urutan giliran: (seatIndex + 1) % totalPlayers -> ke kanan)
  hand: Card[];               // Kartu tertutup di tangan
  cardPointArea: Meld[];      // Kartu terbuka di area CP
  hasTakenFromKolam: boolean; // True jika pernah ambil dari KOLAM di ronde ini (menggugurkan syarat 250/300 murni)
  isCeki: boolean;            // True jika sudah deklarasi 'CEKI'
  roundBonusPoints: number;   // Bonus awal (50/100/150) & penalti BOM yang dibuang selama ronde berjalan
  totalScore: number;         // Akumulasi skor lintas game (Target: 1000)
}
```

### C. State Meja Permainan (`GameState`)

```typescript
interface KolamItem {
  card: Card;
  discardedBy: string;    // Player ID pembuang
  isLockedByBom: boolean; // True jika kartu ini BOM (menyamping) atau berada di bawah kartu BOM
  turnDiscarded: number;
}

type GamePhase = 
  | 'SETUP' 
  | 'TURN_DRAW'     // Menunggu pemain tarik dari KOCOKAN atau KOLAM
  | 'TURN_DISCARD'  // Menunggu pemain membuang 1 kartu (atau menutup permainan)
  | 'ROUND_END'     // Penghitungan skor ronde & aturan salip poin
  | 'MATCH_END';    // Ada pemain mencapai >= 1000 poin

interface GameState {
  gameNumber: number;
  players: Player[];
  currentTurnIndex: number;
  turnCountInRound: number;   // Untuk melacak selesainya 1 putaran penuh pertama
  kocokan: Card[];            // Deck tertutup
  kolam: KolamItem[];         // Index 0 = paling bawah, index terakhir = paling atas (terbaru)
  bomIndicatorCard: Card;     // 1 kartu tertutup yang di-reveal setelah turnCountInRound === players.length
  isBomRevealed: boolean;
  phase: GamePhase;
}
```

---

## 3. Mesin Aturan & Validasi Logika (*Rule Engine*)

### A. Validasi Kombinasi (`SERI`, `TRIS`, `ACE_SET`)

1. **Aturan Khusus AS (`ACE_SET`):**
   * Jika semua kartu non-BOM adalah `'A'`, minimal total 3 kartu (misal `A_SPADE, A_HEART, A_DIAMOND` atau `A_SPADE, BOM, BOM`).
   * *Flag khusus:* `ACE_SET` mengembalikan `isValidSeri = true` **DAN** `isValidTris = true`.
2. **Validasi `TRIS`:**
   * Minimal 3 kartu (maksimal 4 kartu).
   * Semua kartu non-BOM memiliki `rank` yang sama dan `suit` yang berbeda-beda. Kartu BOM (`isBom === true`) boleh mengisi slot yang kurang.
3. **Validasi `SERI`:**
   * Minimal 3 kartu. Kartu `'A'` **dilarang** masuk dalam kombinasi ini (kecuali berfungsi sebagai BOM jika `bomRank === 'A'`).
   * Semua kartu non-BOM memiliki `suit` yang sama.
   * Urutkan kartu non-BOM berdasarkan `numericValue` (2 sampai 13). Selisih antar kartu berurutan dikurangi 1 harus dapat ditutup oleh jumlah kartu BOM yang tersedia di kombinasi tersebut ($\sum (\text{gap} - 1) \le \text{jumlah BOM}$).

### B. Mekanik Kartu BOM & Efek Surut Putaran 1

* **Setup:** Sisihkan 1 kartu dari `kocokan` ke `bomIndicatorCard` (`isBomRevealed = false`).
* **Trigger Reveal:** Saat `turnCountInRound === players.length` (1 putaran penuh selesai):
  1. Set `isBomRevealed = true`.
  2. Tandai seluruh kartu di dek, tangan, dan kolam dengan `card.rank === bomIndicatorCard.rank` menjadi `isBom = true`.
  3. **Efek Surut (*Retroactive Lock & Penalty*):** Periksa seluruh `kolam`. Jika ditemukan kartu BOM yang sudah terlanjur dibuang di putaran pertama:
     * Ubah tampilan kartu tersebut menjadi menyamping/terbalik (`isLockedByBom = true`), dan tandai seluruh kartu dengan indeks lebih kecil (di bawahnya) menjadi `isLockedByBom = true`.
     * Kurangi `roundBonusPoints` pemain `discardedBy` sesuai nilai kartu BOM (`2-10`: -50, `J/Q/K`: -100, `AS`: -150).

### C. Validasi Pengambilan dari `KOLAM`

Saat pemain memilih indeks target `targetIdx` pada array `kolam` (di mana `topIdx = kolam.length - 1`):

1. **Cek Kedalaman Maksimal 7 Kartu:**
   * `const depth = topIdx - targetIdx + 1;`
   * Syarat wajib: `depth >= 1 && depth <= 7`. (Jika `depth >= 8`, tombol ambil dinonaktifkan).
2. **Cek Kunci BOM:**
   * Semua kartu dari `targetIdx` hingga `topIdx` harus memiliki `isLockedByBom === false`.
3. **Cek Syarat Kunci Pembuka (`SERI`):**
   * *Kondisi 1 (Belum punya SERI di CP):* Gabungan kartu di `hand` + kartu yang diambil dari kolam (`kolam[targetIdx..topIdx]`) **wajib** bisa membentuk minimal satu kombinasi `SERI` atau `ACE_SET` yang sah. Setelah diambil, kombinasi `SERI` tersebut otomatis dipindahkan ke `cardPointArea` (CP).
   * *Kondisi 2 (Sudah punya SERI/ACE_SET di CP):* Pemain bebas mengambil kartu kolam untuk membentuk kombinasi baru (`SERI`, `TRIS`, atau `ACE_SET`), dan kombinasi baru tersebut langsung dipindahkan ke `cardPointArea`.
4. **Kewajiban Setelah Ambil Kolam:**
   * Set `player.hasTakenFromKolam = true`.
   * Pemain langsung masuk ke fase `TURN_DISCARD` (tidak boleh tarik dari `kocokan`).

### D. Deklarasi `'CEKI'` & Penalti Suapan

1. **Tombol Aksi `'CEKI'`:**
   * Muncul pada fase `TURN_DISCARD` jika setelah membuang 1 kartu, sisa kartu di `hand` pemain tepat kurang 1 kartu untuk menyempurnakan seluruh kombinasi (kondisi *waiting/ready hand*).
   * Jika pemain menekan tombol **CEKI & Buang**, set `player.isCeki = true` dan munculkan notifikasi visual/audio `"CEKI!"` ke semua pemain.
2. **Pembatalan CEKI:**
   * Jika di giliran berikutnya pemain menarik kartu baru dan memutuskan merombak kombinasi (tidak lagi dalam kondisi kurang 1 kartu), pemain dapat menekan tombol **Batalkan CEKI** (`player.isCeki = false`).
3. **Eksekusi Suapan dari Pemain Sebelah Kiri:**
   * Pemain sebelah kiri adalah pemain dengan indeks giliran persis sebelum pemain aktif (`leftPlayerIndex = (cekiPlayerIndex - 1 + totalPlayers) % totalPlayers`).
   * Jika `leftPlayer` baru saja membuang kartu `X` ke puncak `kolam`, dan `cekiPlayer` mengambil kartu `X` tersebut untuk langsung menutup permainan (dan memenuhi syarat memiliki `SERI`/`ACE_SET`):
     * Hitung nilai kartu penutup `C_close` yang dibuang terbalik oleh `cekiPlayer` (`2-10`: 50, `J/Q/K`: 100, `AS`: 150).
     * Jika `cekiPlayer.isCeki === true`: `leftPlayer.roundBonusPoints -= nilai(C_close)`.
     * Jika `cekiPlayer.isCeki === false` (lupa deklarasi): `cekiPlayer` tetap menang/menutup ronde, tetapi `leftPlayer` **tidak** dikenakan denda.

### E. Kondisi Menutup Permainan (*Win/Close Condition*)

Pemain dapat menekan tombol **Tutup Permainan** pada fase `TURN_DISCARD` jika:

1. Seluruh kartu di `hand` (kecuali tepat 1 kartu penutup) dapat dipartisi sempurna menjadi kombinasi `SERI`, `TRIS`, dan/atau `ACE_SET` yang valid (minimal terdiri dari 3 kartu per set).
2. 1 kartu sisa dibuang ke `kolam` dalam posisi tertutup/terbalik (`faceDown = true`).
3. **Kondisi Menunggu:** Jika seluruh kartu di `hand` sudah jadi (misal 7 kartu = 1 set isi 4 + 1 set isi 3) tanpa ada 1 kartu sisa untuk dibuang, tombol **Tutup Permainan** belum aktif; pemain wajib menunggu giliran berikutnya untuk menarik 1 kartu dari `kocokan` lalu membuang 1 kartu secara terbalik.

---

## 4. Arsitektur Bot AI (`FSM`, `Behavior Tree`, & `HTN`)

Untuk mode **Single Player (Human vs Bot)** maupun simulasi otomatis, sistem menggunakan **Strategy Pattern** dengan satu kontrak *interface* seragam agar ketiga tingkat kecerdasan AI dapat bertukar peran secara mulus tanpa mengubah *Rule Engine*.

### A. Kontrak Interface Bot (`CekiBotStrategy`)

```typescript
type DrawAction = 
  | { type: 'DRAW_KOCOKAN' }
  | { type: 'TAKE_KOLAM'; targetIndex: number };

type DiscardAction = 
  | { type: 'DISCARD_NORMAL'; cardId: string; declareCeki: boolean; cancelCeki?: boolean }
  | { type: 'CLOSE_ROUND'; closingCardId: string };

interface CekiBotStrategy {
  difficulty: BotDifficulty;
  decideDraw(state: GameState, bot: Player): DrawAction;
  decideDiscard(state: GameState, bot: Player): DiscardAction;
}
```

### B. Implementasi 1: Finite State Machine (`EASY_FSM` — Reaktif Dasar)

Bot tingkat pemula yang beroperasi berdasarkan transisi *state* kaku tanpa membaca perilaku lawan atau skor papan klasemen.

* **Diagram State & Transisi:**
  1. `STATE_CHECK_KOLAM`: Memindai 7 kartu teratas di `kolam` (yang tidak terkunci BOM). Jika ada kartu yang langsung melengkapi `SERI` pembuka (atau `TRIS` jika CP sudah terbuka), ambil dari kolam. Jika tidak, transisi ke `STATE_DRAW_KOCOKAN`.
  2. `STATE_EVALUATE_HAND`: Mempartisi kartu di tangan menggunakan *greedy solver* (prioritas `SERI` $\rightarrow$ `ACE_SET` $\rightarrow$ `TRIS` $\rightarrow$ sisa kartu mati).
  3. `STATE_CLOSE_OR_CEKI`:
     * Jika seluruh kombinasi lengkap + 1 kartu sisa $\rightarrow$ eksekusi `CLOSE_ROUND`.
     * Jika kurang 1 kartu untuk lengkap $\rightarrow$ buang kartu mati dengan nilai terendah dan set `declareCeki = true`.
     * Jika belum siap $\rightarrow$ buang kartu mati pertama yang ditemukan (rentan membuang BOM jika tidak hati-hati atau menyuapi pemain sebelah kanan).

### C. Implementasi 2: Behavior Tree (`MEDIUM_BT` — Taktis & Defensif)

Bot tingkat menengah yang mengevaluasi pohon keputusan dari prioritas tertinggi ke terendah di setiap fase giliran.

* **Struktur Pohon Fase Tarik (`Draw BT`):**
  ```text
  [Selector: RootDraw]
   ├── [Sequence: Ambil Kolam untuk Menutup Instan]
   │    ├── Condition: Target di Kolam (<= kedalaman 7 & tidak terkunci BOM)
   │    ├── Condition: Memenuhi syarat SERI pembuka
   │    ├── Condition: Mengambil target membuat seluruh kartu jadi + 1 sisa
   │    └── Action: TAKE_KOLAM(targetIndex)
   ├── [Sequence: Ambil Kolam untuk Buka CP / Tambah Meld]
   │    ├── Condition: Target di Kolam (<= kedalaman 7 & tidak terkunci BOM)
   │    ├── Condition: Membentuk SERI baru (atau TRIS jika CP sudah ada SERI)
   │    └── Action: TAKE_KOLAM(targetIndex)
   └── [Action: Fallback] -> DRAW_KOCOKAN
  ```

* **Struktur Pohon Fase Buang (`Discard BT`):**
  ```text
  [Selector: RootDiscard]
   ├── [Sequence: Tutup Permainan]
   │    ├── Condition: Semua kombinasi valid + tepat 1 kartu sisa
   │    └── Action: CLOSE_ROUND(closingCardId)
   ├── [Sequence: Buang Aman & Deklarasi CEKI]
   │    ├── Action: Filter kartu mati (bukan bagian dari SERI/TRIS potensial)
   │    ├── Action: Hindari membuang kartu berstatus BOM (kecuali terpaksa)
   │    ├── Action: Cek apakah pemain sebelah kanan (giliran berikutnya) berstatus 'CEKI' -> hindari buang kartu yang berpotensi melengkapi set lawan
   │    └── Action: DISCARD_NORMAL(safestCard, declareCeki = isOneCardAway)
  ```

### D. Implementasi 3: Hierarchical Task Network (`HARD_HTN` — Perencana Strategis)

Bot tingkat ahli yang menyusun rencana jangka panjang (*plan decomposition*) berdasarkan *World State* (skor total seluruh pemain, sisa kartu kocokan, status BOM, dan posisi lawan) serta mampu melakukan *re-planning*.

* **Dekomposisi Tugas Utama (`Compound Task: WinMatchStrategically`):**
  * **Method 1: `PursuePureSpecialWin` (Mengejar 250 / 300 Poin)**
    * *Precondition:* `bot.hasTakenFromKolam === false`, `state.kocokan.length > 15`, dan di tangan sudah terbentuk minimal 2 pasang kombinasi murni (misal 2 pasang TRIS atau 1 SERI + 1 TRIS) dengan jarak $\le 2$ kartu menuju lengkap.
    * *Subtasks:*
      1. `ForbidKolamTake()` (Mengunci aksi `DRAW_KOCOKAN` saja agar status *Murni* tidak gugur).
      2. `PrioritizeTrisOverSeri()` (Jika peluang 300 Poin terbuka).
      3. `CancelCekiIfHigherComboFound()` (Jika sudah berstatus `CEKI` pada 250 Poin, lalu menarik kartu yang membuka jalan ke 300 Poin, bot membatalkan CEKI dan menyusun ulang rencana).
  * **Method 2: `ExecuteOvertakeReset` (Strategi Salip Poin ke 0)**
    * *Precondition:* Ada lawan dengan `totalScore > bot.totalScore` dengan selisih $\le 80$ poin.
    * *Subtasks:*
      1. `MaximizeSpeedOverPoints()` (Segera buka CP lewat KOLAM begitu syarat SERI terpenuhi).
      2. `UseBomAsWildcardImmediately()` (Gunakan BOM untuk mempercepat penutupan ronde demi memicu reset skor lawan menjadi `0`).
  * **Method 3: `DefensiveControlAndTrap` (Kontrol Meja & Anti-Suapan)**
    * *Precondition:* Pemain di sebelah kanan (`nextPlayer`) berstatus `isCeki === true` atau `state.isBomRevealed === false` (Putaran 1).
    * *Subtasks:*
      1. `CalculateDangerCards()` (Menghitung kartu yang sudah keluar di kolam & CP untuk memprediksi kartu tunggu lawan sebelah kanan).
      2. `HoldUnrevealedBomCandidates()` (Pada putaran 1 sebelum BOM di-*reveal*, menahan kartu yang belum muncul sama sekali di meja untuk mengurangi risiko terkena *efek surut penalti BOM*).
      3. `DiscardSafestCard()` (Membuang kartu yang dipastikan mati/aman sambil tetap menjaga kondisi `CEKI` pribadi).

### E. Simulasi Giliran Bot di Frontend (`Bot Turn Controller`)

Agar interaksi terasa natural dan terbaca oleh pemain manusia:
1. Berikan jeda visual (*artificial thinking delay*) sekitar **800ms – 1.200ms** sebelum bot melakukan aksi `decideDraw`, dan **800ms – 1.200ms** sebelum `decideDiscard`.
2. Tampilkan *toast notification* atau *speech bubble* di avatar bot saat melakukan aksi penting:
   * `"Mengambil 3 kartu dari Kolam..."`
   * `"CEKI!"` (disertai efek suara dan indikator merah menyala pada avatar bot).
   * `"Membatalkan CEKI!"` (khusus bot `HARD_HTN` saat merombak strategi).

---

## 5. Algoritma Penghitungan Skor Ronde & Match

### A. Cek Kemenangan Spesial (250 & 300 Poin)

Sebelum menghitung poin reguler, periksa pemain yang menutup permainan (atau semua pemain jika `kocokan` habis):

* Syarat wajib: `player.hasTakenFromKolam === false` (tidak pernah mengambil kartu dari `kolam`, kartu `BOM` sebagai *wildcard* diperbolehkan).
* **Full Tris Murni (+300 Poin):** Seluruh kombinasi di tangan/CP bertipe `TRIS` atau `ACE_SET`.
* **Full Seri / Seri & Tris Murni (+250 Poin):** Seluruh kombinasi bertipe `SERI` (atau campuran `SERI` + `TRIS`/`ACE_SET`).
* **Efek:** Pemenang spesial mendapat **+250** atau **+300 Poin (Flat)** — bonus penutup tidak ditambahkan, dan perolehan poin seluruh pemain lain di ronde tersebut diabaikan (`0`).

### B. Perhitungan Skor Reguler (Jika Tidak Ada Kemenangan Spesial)

Untuk setiap pemain:

1. **Cek Syarat Wajib SERI:** Apakah pemain memiliki minimal 1 kombinasi `SERI` atau `ACE_SET` (baik di `cardPointArea` maupun di `hand`)?
   * **Jika TIDAK punya SERI:**
     * Semua kartu di `hand` (termasuk yang membentuk TRIS) dihitung **MINUS** (`2-10`: -5, `J/Q/K`: -10, `AS`: -15).
     * Kartu BOM di `hand` yang tidak terpakai dalam kombinasi sah dihitung **MINUS BOM** (`2-10`: -50, `J/Q/K`: -100, `AS`: -150).
   * **Jika PUNYA SERI:**
     * Kartu di `cardPointArea` + kombinasi sah di `hand` dihitung **PLUS** (`2-10`: +5, `J/Q/K`: +10, `AS`: +15).
     * Kartu sisa (mati/tidak terpasang) di `hand` dihitung **MINUS** (`2-10`: -5, `J/Q/K`: -10, `AS`: -15; khusus BOM sisa mati: -50/-100/-150).
2. **Tambahkan Bonus & Penalti Ronde:**
   * Bonus Pembagian Awal (7 kartu pertama langsung ada SERI/TRIS): `+50 / +100 / +150`.
   * Bonus Penutup Permainan (berdasarkan kartu yang dibuang terbalik): `+50 / +100 / +150`.
   * Jumlahkan dengan `roundBonusPoints` (penalti membuang BOM & denda suapan CEKI).

### C. Aturan Salip Poin (*Overtake Reset*) & Penentuan Giliran Berikutnya

```typescript
function applyScoresAndOvertake(players: Player[], roundScores: Record<string, number>) {
  // Simpan skor sebelum ronde ini untuk cek siapa yang berada di atas
  const previousScores = Object.fromEntries(players.map(p => [p.id, p.totalScore]));

  // Tambahkan skor ronde ke totalScore
  players.forEach(p => {
    p.totalScore += roundScores[p.id];
  });

  // Cek aturan salip poin: jika pemain A sebelumnya < pemain B, dan sekarang totalScore A > totalScore B
  const playersToReset = new Set<string>();
  for (const overtaker of players) {
    for (const target of players) {
      if (overtaker.id !== target.id) {
        if (previousScores[overtaker.id] < previousScores[target.id] && 
            overtaker.totalScore > target.totalScore) {
          playersToReset.add(target.id);
        }
      }
    }
  }

  players.forEach(p => {
    if (playersToReset.has(p.id)) {
      p.totalScore = 0;
    }
  });

  // Cek pemenang utama (>= 1000 Poin)
  const winner = players.find(p => p.totalScore >= 1000);
  
  // Pemain pertama untuk game berikutnya = peraih roundScore tertinggi pada game yang baru selesai
  const nextStarter = [...players].sort((a, b) => roundScores[b.id] - roundScores[a.id])[0];

  return { winner, nextStarter };
}
```

---

## 6. Panduan Desain UI/UX Layar Permainan

1. **Lobby / Pengaturan Kursi Bot:**
   * Pemain dapat memilih jumlah pemain (3 atau 4 kursi) dan mengatur setiap kursi lawan sebagai **Human (Online)** atau **Bot AI** dengan pilihan tingkat kesulitan (`Easy - FSM`, `Medium - BT`, `Hard - HTN`).
2. **Tata Letak Meja (*Top-Down Table View*):**
   * **Bawah:** Area pemain lokal (`hand` interaktif yang bisa di-drag/sort otomatis berdasarkan Suit atau Rank, serta `cardPointArea` di depan pemain).
   * **Kiri, Atas, Kanan:** Area lawan/Bot (menampilkan nama & lencana AI seperti `[BOT - HTN]`, jumlah kartu di tangan dalam bentuk kipas tertutup, `cardPointArea` terbuka, badge status **"CEKI!"** berkedip merah jika aktif, dan skor total).
   * **Tengah Meja:**
     * Tumpukan **KOCOKAN** beserta indikator angka sisa kartu.
     * Slot **Kartu Penentu BOM** (tertutup di putaran 1, terbuka otomatis setelah putaran 1 selesai dengan lencana angka BOM yang menyala).
     * Area **KOLAM** yang dirender berjejer horizontal/diagonal agar pemain bisa melihat urutan 1 sampai 7 kartu teratas dengan jelas. Kartu pada kedalaman $\ge 8$ dan kartu di bawah BOM diberi efek *dimmed* (gelap/terkunci) dengan ikon gembok.
3. **Panel Aksi Kontekstual (*Action Bar*):**
   * Saat giliran menarik: Tombol **Ambil Kocokan** atau klik langsung kartu ke-1 s.d. ke-7 di Kolam (dengan *highlight* kartu-kartu di atasnya yang akan ikut terambil).
   * Saat giliran membuang: Tombol **Buang Kartu**, **Buang & Teriak CEKI** (otomatis menyala saat deteksi *ready hand*), **Batalkan CEKI**, dan **Tutup Permainan** (otomatis menyala saat seluruh kombinasi lengkap + 1 kartu sisa).