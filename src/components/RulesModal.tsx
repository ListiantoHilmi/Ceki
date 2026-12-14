import React from 'react';
import { BookOpen, X } from 'lucide-react';

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h2 className="text-lg font-extrabold text-amber-300 flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            Panduan Aturan CEKI (Dek 52 Kartu Tanpa Joker)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
          <section>
            <h3 className="font-bold text-emerald-300 mb-1">
              1. Setup, Putaran 1 & Kartu BOM (Wildcard)
            </h3>
            <p>
              Setiap pemain (3–4 pemain) mendapat 7 kartu. 1 kartu penentu <strong>BOM</strong> disisihkan tertutup dan baru dibuka setelah <strong>1 putaran penuh pertama</strong> selesai. <strong>Aturan Putaran 1:</strong> semua pemain <strong>tidak boleh mengambil kartu dari KOLAM</strong> (wajib tarik dari KOCOKAN), dan tidak boleh ada pemain yang membuang kartu dengan angka/nilai yang sama (misal jika pemain 1–3 membuang <strong>A, Q, 8</strong>, maka pemain ke-4 tidak boleh membuang <strong>A, Q, maupun 8</strong>). Setelah Putaran 1 selesai, kartu BOM dibuka dan semua kartu dengan angka sama menjadi <strong>BOM</strong>. <strong>Fungsi Wildcard BOM aktif apabila pemain sudah memiliki minimal 1 kombinasi SERI (atau AS SET) murni — baik di area CP maupun yang masih di tangan</strong>. Jika belum memiliki SERI murni sama sekali, kartu BOM hanya berlaku sesuai angka &amp; suit aslinya. Jika di Putaran 1 ada pemain yang terlanjur membuang kartu BOM ke Kolam, kartu itu otomatis berputar menyamping, mengunci semua kartu di bawahnya, dan pelakunya terkena denda minus BOM (<strong>-50 / -100 / -150</strong>).
            </p>
          </section>

          <section>
            <h3 className="font-bold text-emerald-300 mb-1">
              2. Kombinasi Sah & Aturan Khusus Kartu AS
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>SERI:</strong> Minimal 3 kartu berurutan dengan jenis (suit) sama. Kartu <strong>angka (2–10)</strong> hanya bisa dipasangkan dengan sesama angka (2–10), dan kartu <strong>gambar (J–Q–K)</strong> hanya bisa dipasangkan dengan sesama J–Q–K (tidak bisa 9-10-J atau 10-J-Q). Kartu <strong>AS tidak bisa</strong> masuk SERI (kecuali AS berstatus BOM aktif).
              </li>
              <li>
                <strong>TRIS:</strong> 3–4 kartu dengan angka sama dan suit berbeda.
              </li>
              <li>
                <strong>AS SET:</strong> Minimal 3 kartu AS (boleh dibantu BOM). Sah dihitung sebagai <strong>SERI sekaligus TRIS</strong>!
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-bold text-emerald-300 mb-1">
              3. Akses KOLAM & Area Card Point (CP)
            </h3>
            <p>
              Pengambilan pertama dari <strong>KOLAM</strong> wajib membentuk <strong>SERI</strong> atau <strong>AS SET</strong> lalu langsung diturunkan ke area CP. Setelah punya SERI di CP, boleh mengambil untuk TRIS. Kombinasi yang dibentuk dari KOLAM wajib melibatkan <strong>minimal 2 kartu dari tangan</strong> (contoh: tangan <code>2, 3</code> + kolam <code>4</code> sah; tangan <code>2</code> + kolam <code>3, 4</code> belum bisa diambil; tangan <code>2, 5</code> + kolam <code>3, 4</code> sah membentuk <code>2-3-4-5</code>). Maksimal mengambil hingga urutan <strong>ke-7 teratas</strong> (wajib mengambil seluruh kartu di atasnya) dan tidak boleh melewati kartu <strong>BOM yang terkunci</strong>.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-emerald-300 mb-1">
              4. Deklarasi CEKI & Denda Suapan
            </h3>
            <p>
              Jika kurang 1 kartu untuk menutup, tekan <strong>Buang &amp; Teriak CEKI!</strong> (bisa dibatalkan di giliran berikutnya jika ingin mengejar kombo lebih besar). Jika pemain tepat di sebelah kiri membuang kartu yang dibutuhkan dan Anda langsung menutup, pemain sebelah kiri terkena denda (<strong>2–10: -50, J/Q/K: -100, AS: -150</strong>) sesuai kartu penutup Anda. Jika lupa deklarasi CEKI, Anda tetap boleh menutup namun tidak mendenda lawan.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-emerald-300 mb-1">
              5. Sistem Poin, Kemenangan Spesial & Salip Poin
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Kemenangan Spesial Flat (Murni dari Kocokan tanpa ambil Kolam):</strong> <strong>+250 Poin</strong> (Full Seri / Seri &amp; Tris) atau <strong>+300 Poin</strong> (Full Tris / AS). Karena belum ada SERI di CP, fungsi wildcard BOM tidak aktif (kartu BOM hanya bisa dipakai secara natural). Bonus penutup tidak dihitung &amp; poin lawan ronde itu hangus (0).
              </li>
              <li>
                <strong>Poin Reguler:</strong> Kartu jadi di CP/tangan (+5 / +10 / +15, wajib punya ≥1 SERI), kartu mati (-5 / -10 / -15), BOM mati/dibuang (-50 / -100 / -150), Bonus Awal &amp; Bonus Penutup (+50 / +100 / +150).
              </li>
              <li>
                <strong>Salip Poin &amp; Target 1.000:</strong> Jika total skor Anda menyalip total skor pemain di atas Anda yang sedang memiliki <strong>poin positif (&gt; 0)</strong> pada akhir ronde, skor pemain yang disalip langsung <strong>di-reset ke 0</strong>! Pemain dengan poin <strong>minus</strong> tidak dapat disalip (tidak di-reset ke 0). Peraih poin tertinggi tiap ronde jalan pertama di game berikutnya.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
