// Инструменты CYPHERN для файлов: метаданные фото, хеш, тип по первым байтам. Только чистые функции, без DOM.
// Файл это чужие данные: все смещения проверяются, а если разобрать нельзя, «очищенную» копию не отдаём.
(function (root) {
  "use strict";

  const ascii = (b, from, len) => String.fromCharCode(...b.subarray(from, from + len));
  const has = (b, sig, at = 0) => sig.every((x, i) => b[at + i] === x);
  const concat = (parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const broken = () => new Error("broken");

  /* ---------- Exif (это TIFF внутри картинки) ---------- */
  const TAGS = {
    main: { 0x010f: "make", 0x0110: "model", 0x0112: "orientation", 0x0131: "software", 0x0132: "modified", 0x013b: "author", 0x8298: "copyright", 0x8769: "exif", 0x8825: "gps" },
    exif: { 0x9003: "taken", 0xa430: "owner", 0xa431: "serial", 0xa434: "lens" },
    gps: { 1: "latRef", 2: "lat", 3: "lonRef", 4: "lon", 6: "alt" },
  };
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  function parseExif(t) {
    const out = {};
    if (t.length < 8) return out;
    const le = t[0] === 0x49;
    if (!le && t[0] !== 0x4d) return out;
    const view = new DataView(t.buffer, t.byteOffset, t.byteLength);
    const u16 = (o) => view.getUint16(o, le), u32 = (o) => view.getUint32(o, le);
    function ifd(offset, tags, dest) {
      if (offset < 8 || offset + 2 > t.length) return;
      const count = Math.min(u16(offset), 500);
      for (let i = 0; i < count; i++) {
        const e = offset + 2 + i * 12;
        if (e + 12 > t.length) return;
        const name = tags[u16(e)];
        if (!name) continue;
        const type = u16(e + 2), n = u32(e + 4), size = (SIZE[type] || 0) * n;
        const at = size <= 4 ? e + 8 : u32(e + 8);
        if (!size || at + size > t.length) continue;
        if (type === 2) dest[name] = new TextDecoder().decode(t.subarray(at, at + Math.min(n, 200))).replace(/\0[\s\S]*$/, "").trim();
        else if (type === 3) dest[name] = u16(at);
        else if (type === 4) dest[name] = u32(at);
        else if (type === 1) dest[name] = t[at];
        else if (type === 5) dest[name] = Array.from({ length: Math.min(n, 3) }, (_, k) => { const d = u32(at + k * 8 + 4); return d ? u32(at + k * 8) / d : 0; });
      }
    }
    ifd(u32(4), TAGS.main, out);
    if (out.exif) ifd(out.exif, TAGS.exif, out);
    if (out.gps) { const g = {}; ifd(out.gps, TAGS.gps, g); out.gps = g; }
    return out;
  }

  // Exif, в котором есть только поворот: без него очищенный снимок с телефона ляжет набок.
  const orientationTiff = (o) => Uint8Array.of(0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, o, 0, 0, 0, 0, 0, 0, 0);
  const rotated = (exif) => exif.orientation >= 2 && exif.orientation <= 8;
  const stripExifPrefix = (d) => (ascii(d, 0, 6) === "Exif\0\0" ? d.subarray(6) : d);

  /* ---------- JPEG ---------- */
  function jpegSegments(b) {
    const parts = []; // { marker, raw, data }
    let i = 2;
    for (;;) {
      if (b[i] !== 0xff) throw broken();
      while (b[i + 1] === 0xff) i++; // байты-заполнители
      const marker = b[i + 1];
      if (marker === undefined) throw broken();
      if (marker === 0xd9) return { parts, end: i + 2 };
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { parts.push({ marker, raw: b.subarray(i, i + 2) }); i += 2; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (!(len >= 2) || i + 2 + len > b.length) throw broken();
      let next = i + 2 + len;
      parts.push({ marker, raw: b.subarray(i, next), data: b.subarray(i + 4, next) });
      if (marker === 0xda) { // после SOS идёт сжатая картинка до следующего настоящего маркера
        const start = next;
        while (next + 1 < b.length && !(b[next] === 0xff && b[next + 1] !== 0 && !(b[next + 1] >= 0xd0 && b[next + 1] <= 0xd7))) next++;
        if (next + 1 >= b.length) throw broken();
        parts.push({ marker: 0, raw: b.subarray(start, next) });
      }
      i = next;
    }
  }

  function jpegMeta(p) {
    const head = p.data ? ascii(p.data, 0, 12) : "";
    if (p.marker === 0xfe) return "комментарий";
    if (p.marker === 0xe0) return head.startsWith("JFXX") ? "миниатюра" : null;
    if (p.marker === 0xe1) return head.startsWith("Exif") ? "Exif" : "XMP";
    if (p.marker === 0xe2) return head === "ICC_PROFILE\0" ? null : "служебный блок APP2";
    if (p.marker >= 0xe3 && p.marker <= 0xef && p.marker !== 0xee) return p.marker === 0xed ? "IPTC (Photoshop)" : `служебный блок APP${p.marker - 0xe0}`;
    return null;
  }

  function readJpeg(b) {
    const { parts, end } = jpegSegments(b);
    const found = new Set();
    let exif = {};
    for (const p of parts) {
      const kind = jpegMeta(p);
      if (kind) found.add(kind);
      if (kind === "Exif" && !Object.keys(exif).length) exif = parseExif(p.data.subarray(6));
    }
    if (end < b.length) found.add(`данные после конца картинки (${b.length - end} байт)`);
    return { exif, found: [...found] };
  }

  function stripJpeg(b) {
    const { parts } = jpegSegments(b);
    const { exif } = readJpeg(b);
    const keep = parts.filter((p) => !jpegMeta(p)).map((p) =>
      // в самом JFIF тоже может лежать миниатюра: оставляем только заголовок
      p.marker === 0xe0 && ascii(p.data, 0, 5) === "JFIF\0" && p.data.length > 14
        ? { marker: 0xe0, raw: concat([Uint8Array.of(0xff, 0xe0, 0, 16), p.data.subarray(0, 12), Uint8Array.of(0, 0)]) }
        : p);
    const out = keep.map((p) => p.raw);
    if (rotated(exif)) {
      const seg = concat([Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0), orientationTiff(exif.orientation)]);
      out.splice(keep[0] && keep[0].marker === 0xe0 ? 1 : 0, 0, seg);
    }
    return concat([Uint8Array.of(0xff, 0xd8), ...out, Uint8Array.of(0xff, 0xd9)]);
  }

  /* ---------- PNG ---------- */
  const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "hIST", "sPLT", "acTL", "fcTL", "fdAT", "cICP", "mDCv", "cLLi"]);
  const pngMeta = (type) => !PNG_KEEP.has(type) && (type[0] === type[0].toLowerCase()); // неизвестные обязательные блоки не трогаем

  function crc32(b) {
    let c = 0xffffffff;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return (c ^ 0xffffffff) >>> 0;
  }
  const u32be = (n) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);

  function pngChunks(b) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const chunks = [];
    let i = 8;
    for (;;) {
      if (i + 12 > b.length) throw broken();
      const len = view.getUint32(i);
      if (i + 12 + len > b.length) throw broken();
      const type = ascii(b, i + 4, 4);
      chunks.push({ type, raw: b.subarray(i, i + 12 + len), data: b.subarray(i + 8, i + 8 + len) });
      i += 12 + len;
      if (type === "IEND") return { chunks, end: i };
    }
  }

  function readPng(b) {
    const { chunks, end } = pngChunks(b);
    const found = new Set(), texts = [];
    let exif = {};
    for (const c of chunks) {
      if (!pngMeta(c.type)) continue;
      found.add(c.type === "eXIf" ? "Exif" : `блок ${c.type}`);
      if (c.type === "eXIf") exif = parseExif(stripExifPrefix(c.data));
      if (c.type === "tEXt") texts.push(new TextDecoder("latin1").decode(c.data.subarray(0, 300)).replace("\0", ": "));
      if (c.type === "iTXt" || c.type === "zTXt") texts.push(new TextDecoder().decode(c.data.subarray(0, 80)).replace(/\0[\s\S]*$/, ""));
    }
    if (end < b.length) found.add(`данные после конца картинки (${b.length - end} байт)`);
    return { exif, found: [...found], texts: texts.slice(0, 20) };
  }

  function stripPng(b) {
    const { chunks } = pngChunks(b);
    const { exif } = readPng(b);
    const out = chunks.filter((c) => !pngMeta(c.type)).map((c) => c.raw);
    if (rotated(exif)) {
      const body = concat([Uint8Array.of(0x65, 0x58, 0x49, 0x66), orientationTiff(exif.orientation)]);
      out.splice(1, 0, concat([u32be(body.length - 4), body, u32be(crc32(body))]));
    }
    return concat([b.subarray(0, 8), ...out]);
  }

  /* ---------- WebP ---------- */
  const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);
  function webpChunks(b) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const end = 8 + view.getUint32(4, true);
    if (end > b.length || end < 12) throw broken();
    const chunks = [];
    for (let i = 12; i < end;) {
      if (i + 8 > end) throw broken();
      const len = view.getUint32(i + 4, true);
      if (i + 8 + len > end) throw broken();
      chunks.push({ type: ascii(b, i, 4), raw: b.subarray(i, i + 8 + len + (len & 1)), data: b.subarray(i + 8, i + 8 + len) });
      i += 8 + len + (len & 1);
    }
    return { chunks, end };
  }

  function readWebp(b) {
    const { chunks, end } = webpChunks(b);
    const found = new Set();
    let exif = {};
    for (const c of chunks) {
      if (WEBP_KEEP.has(c.type)) continue;
      found.add(c.type === "EXIF" ? "Exif" : c.type === "XMP " ? "XMP" : "неизвестный блок");
      if (c.type === "EXIF") exif = parseExif(stripExifPrefix(c.data));
    }
    if (end < b.length) found.add(`данные после конца картинки (${b.length - end} байт)`);
    return { exif, found: [...found] };
  }

  const u32le = (n) => Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24);
  function stripWebp(b) {
    const { chunks } = webpChunks(b);
    const { exif } = readWebp(b);
    const turn = rotated(exif) && chunks.some((c) => c.type === "VP8X");
    const out = chunks.filter((c) => WEBP_KEEP.has(c.type)).map((c) => {
      if (c.type !== "VP8X") return c.raw.length & 1 ? concat([c.raw, Uint8Array.of(0)]) : c.raw;
      const raw = c.raw.slice(); // в VP8X отмечено, есть ли Exif (0x08) и XMP (0x04)
      raw[8] = (raw[8] & ~0x0c) | (turn ? 0x08 : 0);
      return raw;
    });
    if (turn) out.push(concat([Uint8Array.of(0x45, 0x58, 0x49, 0x46), u32le(26), orientationTiff(exif.orientation)]));
    const body = concat([Uint8Array.of(0x57, 0x45, 0x42, 0x50), ...out]);
    return concat([Uint8Array.of(0x52, 0x49, 0x46, 0x46), u32le(body.length), body]);
  }

  /* ---------- общее для фото ---------- */
  function photoKind(b) {
    if (has(b, [0xff, 0xd8, 0xff])) return { format: "JPEG", ext: "jpg", read: readJpeg, strip: stripJpeg };
    if (has(b, PNG_SIG)) return { format: "PNG", ext: "png", read: readPng, strip: stripPng };
    if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return { format: "WebP", ext: "webp", read: readWebp, strip: stripWebp };
    return null;
  }
  const NOT_PHOTO = "Это не JPEG, PNG и не WebP. HEIC и другие форматы здесь не поддерживаются.";
  const BROKEN = "Файл повреждён или устроен необычно: разобрать его целиком не получилось, поэтому очищенную копию не отдаю.";

  function coordinate(parts, ref) {
    if (!Array.isArray(parts) || parts.length < 3) return null;
    const v = parts[0] + parts[1] / 60 + parts[2] / 3600;
    return ref === "S" || ref === "W" ? -v : v;
  }

  function readPhoto(b) {
    const kind = photoKind(b);
    if (!kind) return { error: NOT_PHOTO };
    try {
      const { exif: x, found, texts = [] } = kind.read(b);
      const rows = [];
      const add = (label, value) => { if (value) rows.push([label, value]); };
      const gps = x.gps || {};
      const lat = coordinate(gps.lat, gps.latRef), lon = coordinate(gps.lon, gps.lonRef);
      if (lat !== null && lon !== null) add("Координаты съёмки", `${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      if (Array.isArray(gps.alt)) add("Высота, м", String(Math.round(gps.alt[0])));
      add("Камера", [x.make, x.model].filter(Boolean).join(" "));
      add("Объектив", x.lens);
      add("Серийный номер", x.serial);
      add("Снято", x.taken);
      add("Изменено", x.modified);
      add("Программа", x.software);
      add("Владелец камеры", x.owner);
      add("Автор", x.author);
      add("Права", x.copyright);
      for (const t of texts) add("Текст внутри PNG", t);
      return { format: kind.format, ext: kind.ext, rows, found };
    } catch (_) {
      return { error: BROKEN };
    }
  }

  function stripPhoto(b) {
    const kind = photoKind(b);
    if (!kind) return { error: NOT_PHOTO };
    try {
      return { bytes: kind.strip(b), ext: kind.ext };
    } catch (_) {
      return { error: BROKEN };
    }
  }

  /* ---------- хеш ---------- */
  const ALGOS = ["SHA-256", "SHA-1", "SHA-512"];
  async function hashAll(b) {
    const out = [];
    for (const name of ALGOS) {
      const d = new Uint8Array(await root.crypto.subtle.digest(name, b));
      out.push([name, [...d].map((x) => x.toString(16).padStart(2, "0")).join("")]);
    }
    return out;
  }
  // Принимает и голый хеш, и строку вида «хеш  имя_файла», и Get-FileHash заглавными буквами.
  function matchHash(expected, hashes) {
    const text = expected.trim().toLowerCase();
    if (!text) return null;
    const token = text.replace(/^sha-?(1|256|512)\s*[:=]?\s+/, "").split(/\s+/)[0].replace(/:/g, "");
    if (!/^([0-9a-f]{40}|[0-9a-f]{64}|[0-9a-f]{128})$/.test(token)) return { error: "Это не похоже на SHA-1, SHA-256 или SHA-512." };
    const hit = hashes.find(([, v]) => v === token);
    return hit ? { match: true, algo: hit[0] } : { match: false };
  }

  /* ---------- тип файла по первым байтам ---------- */
  const at = (offset, text) => (b) => ascii(b, offset, text.length) === text;
  const magic = (...sig) => (b) => has(b, sig);
  const riff = (kind) => (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === kind;
  // [проверка, название, обычные расширения, это программа]
  const TYPES = [
    [magic(0xff, 0xd8, 0xff), "Фото JPEG", "jpg jpeg jfif"],
    [magic(...PNG_SIG), "Картинка PNG", "png apng"],
    [at(0, "GIF8"), "Картинка GIF", "gif"],
    [riff("WEBP"), "Картинка WebP", "webp"],
    [riff("WAVE"), "Звук WAV", "wav"],
    [riff("AVI "), "Видео AVI", "avi"],
    [at(0, "%PDF-"), "Документ PDF", "pdf"],
    [magic(0x50, 0x4b, 0x03, 0x04), "Архив ZIP (так же устроены docx, xlsx, apk и jar)", "zip docx xlsx pptx odt ods odp apk jar epub xpi"],
    [at(0, "Rar!\x1a\x07"), "Архив RAR", "rar"],
    [magic(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c), "Архив 7z", "7z"],
    [magic(0x1f, 0x8b), "Архив GZIP", "gz tgz"],
    [at(0, "MZ"), "Программа Windows (EXE или DLL)", "exe dll sys scr com cpl ocx drv", true],
    [at(0, "\x7fELF"), "Программа Linux (ELF)", "elf so bin o", true],
    [(b) => has(b, [0xcf, 0xfa, 0xed, 0xfe]) || has(b, [0xce, 0xfa, 0xed, 0xfe]), "Программа macOS (Mach-O)", "dylib bundle o", true],
    [magic(0xca, 0xfe, 0xba, 0xbe), "Класс Java или программа macOS", "class dylib", true],
    [magic(0x4c, 0, 0, 0, 0x01, 0x14, 0x02, 0), "Ярлык Windows (LNK)", "lnk", true],
    [at(0, "#!"), "Скрипт, который запускается сам", "sh py pl rb command run", true],
    [magic(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), "Старый формат Office или установщик MSI", "doc xls ppt msg msi"],
    [(b) => at(4, "ftyp")(b) && /^(heic|heix|mif1|msf1)$/.test(ascii(b, 8, 4)), "Фото HEIC", "heic heif"],
    [(b) => at(4, "ftyp")(b) && ascii(b, 8, 4) === "avif", "Картинка AVIF", "avif"],
    [at(4, "ftyp"), "Видео или звук MP4", "mp4 m4a m4v mov 3gp"],
    [(b) => has(b, [0x49, 0x44, 0x33]) || has(b, [0xff, 0xfb]) || has(b, [0xff, 0xf3]), "Звук MP3", "mp3"],
    [at(0, "OggS"), "Звук или видео OGG", "ogg oga ogv opus"],
    [magic(0x1a, 0x45, 0xdf, 0xa3), "Видео MKV или WebM", "mkv webm"],
    [at(0, "BM"), "Картинка BMP", "bmp"],
    [(b) => has(b, [0x49, 0x49, 0x2a, 0]) || has(b, [0x4d, 0x4d, 0, 0x2a]), "Картинка TIFF", "tif tiff dng"],
    [magic(0, 0, 1, 0), "Значок ICO", "ico"],
    [at(0, "SQLite format 3\0"), "База данных SQLite", "db sqlite sqlite3"],
  ];
  // расширения, которые Windows запускает двойным щелчком
  const RUNS = new Set("exe scr com bat cmd ps1 vbs vbe js jse wsf hta msi lnk jar pif cpl reg".split(" "));

  // head: первые байты файла, хватит 4 КБ
  function detectType(head, name) {
    const parts = name.toLowerCase().split(".");
    const ext = parts.length > 1 ? parts.pop().trim() : "";
    const hit = TYPES.find(([test]) => test(head));
    const textual = !hit && head.length > 0 && !head.includes(0);
    const warnings = [];
    if (/[\u202a-\u202e\u2066-\u2069]/.test(name)) warnings.push(["bad", "В имени есть скрытый знак, который переворачивает буквы: настоящее расширение не то, что видно."]);
    const before = parts.length > 1 ? parts[parts.length - 1].trim() : "";
    if (RUNS.has(ext) && /^(jpe?g|png|gif|pdf|docx?|xlsx?|txt|mp[34]|zip)$/.test(before))
      warnings.push(["bad", `Двойное расширение: выглядит как .${before}, а на деле .${ext}.`]);
    const program = Boolean(hit && hit[3]);
    if (hit && ext && !hit[2].split(" ").includes(ext)) warnings.push([program ? "bad" : "warn",
      program ? `Это программа, а расширение .${ext}: так прячут вредоносные файлы. Не открывай.` : `Расширение .${ext} не совпадает с содержимым.`]);
    if (program || RUNS.has(ext)) warnings.push(["warn", "Такой файл может выполнять действия на компьютере. Открывай, только если знаешь, откуда он."]);
    return {
      type: hit ? hit[1] : textual ? "Похоже на обычный текст" : "Не опознан",
      ext, warnings,
      known: Boolean(hit),
    };
  }

  root.CZFiles = { readPhoto, stripPhoto, detectType, hashAll, matchHash, parseExif };
})(globalThis);
