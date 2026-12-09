interface Source {
  name: string
  url: string
  author: string
  usedFor: string
  license: string
}

/** Requirements §8.1, in its order. */
const DICTIONARY_SOURCES: Source[] = [
  {
    name: 'jmdict-simplified (JMdict, KANJIDIC2, RADKFILE/KRADFILE)',
    url: 'https://github.com/scriptin/jmdict-simplified',
    author: 'scriptin; dữ liệu gốc của EDRDG',
    usedFor: 'Từ vựng, âm On/Kun, số nét, bộ thành phần, tra theo bộ thủ',
    license: 'EDRDG, CC BY-SA 4.0 (phải ghi công)',
  },
  {
    name: 'Unihan (trường kVietnamese)',
    url: 'https://www.unicode.org/charts/unihan.html',
    author: 'Unicode Consortium',
    usedFor: 'Âm Hán Việt của từng chữ',
    license: 'Giấy phép Unicode',
  },
  {
    name: 'hanzi-writer-data-ja',
    url: 'https://github.com/parsimonhi/animCJK',
    author: 'dữ liệu từ AnimCJK',
    usedFor: 'Hoạt hình thứ tự nét',
    license: 'Theo giấy phép AnimCJK (kiểm tra trước khi phát hành)',
  },
  {
    name: 'KanjiCanvas',
    url: 'https://github.com/asdfjkl/kanjicanvas',
    author: 'Dominik Klein',
    usedFor: 'Nhận dạng chữ viết tay, chạy trên máy',
    license: 'MIT',
  },
  {
    name: 'Kanjium',
    url: 'https://github.com/mifunetoshiro/kanjium',
    author: 'mifunetoshiro',
    usedFor: 'Cao độ (pitch accent)',
    license: 'CC BY-SA 4.0',
  },
  {
    name: 'kanji-data',
    url: 'https://github.com/davidluzgouveia/kanji-data',
    author: 'David Gouveia',
    usedFor: 'Cấp JLPT của kanji',
    license: 'Xem README của repo',
  },
  {
    name: 'kanji-frequency',
    url: 'https://github.com/scriptin/kanji-frequency',
    author: 'scriptin',
    usedFor: 'Độ phổ biến, thứ tự gợi ý học',
    license: 'CC BY 4.0',
  },
  {
    name: 'Tatoeba',
    url: 'https://tatoeba.org',
    author: 'Cộng đồng Tatoeba',
    usedFor: 'Câu ví dụ (cặp câu Nhật–Việt và Nhật–Anh)',
    license: 'CC BY 2.0 FR, một phần CC0',
  },
  {
    name: 'TALPCo',
    url: 'https://github.com/matbahasa/TALPCo',
    author: 'Đại học Ngoại ngữ Tokyo (TUFS)',
    usedFor: 'Câu tiếng Nhật có bản dịch tiếng Việt',
    license: 'CC BY 4.0',
  },
]

/** Libraries shipped in phase 1 (package.json dependencies). */
const LIBRARIES: [name: string, usedFor: string, license: string][] = [
  ['React', 'Giao diện', 'MIT'],
  ['React Router', 'Điều hướng', 'MIT'],
  ['Dexie.js', 'Lưu dữ liệu trong IndexedDB', 'Apache-2.0'],
  ['dexie-react-hooks', 'Cập nhật màn hình khi dữ liệu đổi', 'Apache-2.0'],
  ['ts-fsrs', 'Lịch ôn FSRS', 'MIT'],
  ['wanakana', 'Đổi romaji sang kana', 'MIT'],
  ['TanStack Virtual', 'Cuộn ảo bảng từ', 'MIT'],
  ['vite-plugin-pwa (Workbox)', 'Chạy offline, cài lên màn hình chính', 'MIT'],
]

const FONTS: [name: string, usedFor: string][] = [
  ['Be Vietnam Pro', 'Chữ tiếng Việt'],
  ['Klee One', 'Chữ Nhật cỡ lớn'],
  ['Zen Kaku Gothic New', 'Kana cỡ nhỏ'],
]

export default function AboutPage() {
  return (
    <div className="page prose">
      <h1 className="page-title">Giới thiệu</h1>
      <p>
        Kotoba mỗi ngày giúp người Việt học từ vựng tiếng Nhật theo lặp lại ngắt quãng (FSRS). Ứng dụng chạy hoàn toàn
        trong trình duyệt: không dùng AI, không có máy chủ, dữ liệu học nằm trên máy của bạn.
      </p>

      <h2 id="about-sources">Nguồn dữ liệu từ điển</h2>
      <p>
        Các bộ dữ liệu mở dưới đây sẽ dùng từ giai đoạn 2 (từ điển offline, trang Hán tự, thứ tự nét, câu ví dụ). Bản
        hiện tại chưa chứa dữ liệu nào trong số này. Dữ liệu CC BY-SA khi đã biến đổi vẫn giữ giấy phép CC BY-SA.
      </p>
      <div className="table-wrap">
        <table className="table" aria-labelledby="about-sources">
          <thead>
            <tr>
              <th scope="col">Nguồn</th>
              <th scope="col">Dùng cho</th>
              <th scope="col">Giấy phép</th>
            </tr>
          </thead>
          <tbody>
            {DICTIONARY_SOURCES.map((s) => (
              <tr key={s.name}>
                <td>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                  <span className="table-sub">{s.author}</span>
                </td>
                <td>{s.usedFor}</td>
                <td>{s.license}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="about-libraries">Thư viện</h2>
      <div className="table-wrap">
        <table className="table" aria-labelledby="about-libraries">
          <thead>
            <tr>
              <th scope="col">Thư viện</th>
              <th scope="col">Dùng cho</th>
              <th scope="col">Giấy phép</th>
            </tr>
          </thead>
          <tbody>
            {LIBRARIES.map(([name, usedFor, license]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{usedFor}</td>
                <td>{license}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="about-fonts">Phông chữ</h2>
      <div className="table-wrap">
        <table className="table" aria-labelledby="about-fonts">
          <thead>
            <tr>
              <th scope="col">Phông</th>
              <th scope="col">Dùng cho</th>
              <th scope="col">Giấy phép</th>
            </tr>
          </thead>
          <tbody>
            {FONTS.map(([name, usedFor]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{usedFor}</td>
                <td>SIL OFL 1.1 (Google Fonts)</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
