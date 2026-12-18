// Инструменты CYPHERN для файлов: метаданные фото, хеш, тип по первым байтам.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import "../assets/js/tools-files.js";

const { readPhoto, stripPhoto, detectType, hashAll, matchHash, parseExif } = globalThis.CZFiles;
const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))));
const u16 = (n) => [n & 255, n >> 8];
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const be32 = (n) => u32(n).reverse();
const has = (b, text) => Buffer.from(b).includes(text);

// TIFF с камерой, поворотом и координатами 41°18′36″N 69°14′24″E
function tiff(orientation = 6) {
  const ifd = (entries) => [...u16(entries.length), ...entries.flat(), ...u32(0)];
  const entry = (tag, type, count, value) => [...u16(tag), ...u16(type), ...u32(count), ...u32(value)];
  const rat = (a, b, c) => [a, 1, b, 1, c, 1].flatMap(u32);
  const model = "SecretCam 9\0";
  const modelAt = 8 + 2 + 3 * 12 + 4, gpsAt = modelAt + model.length;
  const latAt = gpsAt + 2 + 4 * 12 + 4, lonAt = latAt + 24;
  return bytes("II", [42, 0], u32(8),
    ifd([entry(0x0110, 2, model.length, modelAt), entry(0x0112, 3, 1, orientation), entry(0x8825, 4, 1, gpsAt)]),
    model,
    ifd([entry(1, 2, 2, 0x4e), entry(2, 5, 3, latAt), entry(3, 2, 2, 0x45), entry(4, 5, 3, lonAt)]),
    rat(41, 18, 36), rat(69, 14, 24));
}
const seg = (marker, data) => [0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
const SCAN = [...seg(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const jpeg = (orientation) => bytes([0xff, 0xd8],
  seg(0xe0, [...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 1, 1, 9, 9, 9]),
  seg(0xe1, [...Buffer.from("Exif\0\0"), ...tiff(orientation)]),
  seg(0xe1, [...Buffer.from("http://ns.adobe.com/xap/1.0/\0<secret-xmp/>")]),
  seg(0xe2, [...Buffer.from("ICC_PROFILE\0keep-icc")]),
  seg(0xfe, [...Buffer.from("secret-comment")]),
  seg(0xdb, [0, 1, 2]), SCAN, [0xff, 0xd9], "secret-trailer");

const chunk = (type, data) => bytes(be32(data.length), type, data, [0, 0, 0, 0]);
const png = () => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], chunk("IHDR", new Uint8Array(13)), chunk("tEXt", bytes("Author\0secret-author")),
  chunk("eXIf", tiff(3)), chunk("IDAT", bytes("pixels")), chunk("IEND", new Uint8Array(0)), "secret-trailer");

const wchunk = (type, data) => bytes(type, u32(data.length), data, data.length & 1 ? [0] : []);
const webp = () => {
  const body = bytes("WEBP", wchunk("VP8X", bytes([0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0])), wchunk("VP8 ", bytes("pixels!")), wchunk("EXIF", tiff(8)), wchunk("XMP ", bytes("secret-xmp")));
  return bytes("RIFF", u32(body.length), body);
};

test("JPEG: читает камеру и координаты, убирает всё личное и хвост, поворот остаётся", () => {
  const src = jpeg(6);
  const r = readPhoto(src);
  assert.deepEqual(r.rows, [["Координаты съёмки", "41.310000, 69.240000"], ["Камера", "SecretCam 9"]]);
  assert.ok(r.found.some((f) => f.startsWith("данные после конца")));
  const out = stripPhoto(src).bytes;
  for (const s of ["SecretCam", "secret-xmp", "secret-comment", "secret-trailer"]) assert.equal(has(out, s), false, s);
  assert.ok(has(out, "keep-icc"));
  assert.ok(has(out, Buffer.from(SCAN)), "сжатая картинка не меняется");
  assert.deepEqual([...out.slice(-2)], [0xff, 0xd9]);
  const again = readPhoto(out);
  assert.deepEqual(again.rows, []);
  assert.deepEqual(again.found, ["Exif"], "остался только поворот");
  const exifAt = Buffer.from(out).indexOf("Exif\0\0") + 6;
  assert.deepEqual(parseExif(out.slice(exifAt, exifAt + 26)), { orientation: 6 });
});

test("JPEG без поворота очищается полностью", () => {
  assert.deepEqual(readPhoto(stripPhoto(jpeg(1)).bytes).found, []);
});

test("PNG и WebP: личные блоки и хвост убраны, картинка на месте", () => {
  for (const src of [png(), webp()]) {
    assert.equal(readPhoto(src).rows[0][0], "Координаты съёмки");
    const out = stripPhoto(src).bytes;
    for (const s of ["SecretCam", "secret-"]) assert.equal(has(out, s), false, s);
    assert.ok(has(out, "pixels"));
    assert.deepEqual(readPhoto(out).rows, []);
  }
  const w = stripPhoto(webp()).bytes;
  assert.equal(new DataView(w.buffer).getUint32(4, true), w.length - 8, "размер RIFF пересчитан");
  assert.equal(w[20] & 0x0c, 0x08, "в VP8X отмечен только Exif с поворотом");
});

test("битое и чужое: ошибка вместо «очищенной» копии", () => {
  for (const make of [() => jpeg(6), png, webp]) {
    const src = make();
    for (const cut of [4, 13, 25, Math.floor(src.length / 2)]) {
      const r = stripPhoto(src.slice(0, cut));
      assert.ok(r.error && !r.bytes, `обрезано до ${cut}`);
    }
  }
  assert.ok(readPhoto(bytes("MZ\0\0")).error);
  assert.ok(readPhoto(new Uint8Array(0)).error);
  // случайные искажения не должны ронять разбор
  let seed = 1;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 3000; i++) {
    const src = [() => jpeg(6), png, webp][i % 3]();
    for (let k = 0; k < 4; k++) src[rnd(src.length)] = rnd(256);
    readPhoto(src); stripPhoto(src);
  }
});

test("хеш совпадает с node:crypto, ожидаемый принимается в разных видах", async () => {
  const data = bytes("CyberZen\n");
  const hashes = await hashAll(data);
  for (const [name, value] of hashes) assert.equal(value, createHash(name.replace("-", "").toLowerCase()).update(data).digest("hex"));
  const sha256 = hashes[0][1];
  for (const text of [sha256, ` ${sha256.toUpperCase()} `, `${sha256}  file.txt`, `SHA256: ${sha256}`]) assert.deepEqual(matchHash(text, hashes), { match: true, algo: "SHA-256" }, text);
  assert.deepEqual(matchHash("0".repeat(64), hashes), { match: false });
  assert.ok(matchHash("abc", hashes).error);
  assert.equal(matchHash("  ", hashes), null);
});

test("тип файла: подмена расширения и ловушки в имени", () => {
  const level = (r) => r.warnings.map((w) => w[0]);
  assert.deepEqual(level(detectType(jpeg(1), "photo.JPG")), []);
  assert.deepEqual(level(detectType(bytes("MZ\x90\0"), "photo.jpg")), ["bad", "warn"]);
  assert.deepEqual(level(detectType(bytes("MZ\x90\0"), "photo.jpg.exe")), ["bad", "warn"]);
  assert.deepEqual(level(detectType(bytes("MZ\x90\0"), "invoice\u202Efdp.exe")), ["bad", "warn"]);
  assert.deepEqual(level(detectType(png(), "a.jpg")), ["warn"]);
  assert.deepEqual(level(detectType(bytes("echo hi"), "run.bat")), ["warn"]);
  assert.equal(detectType(bytes("hello"), "a.txt").type, "Похоже на обычный текст");
  assert.equal(detectType(bytes([0, 1, 2, 3]), "x.zzz").type, "Не опознан");
  assert.equal(detectType(new Uint8Array(0), "empty").type, "Не опознан");
});
