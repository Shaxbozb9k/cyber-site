// Макет сертификата: одна SVG-картинка формата A4 (альбомная), одинаковая на экране и в PDF.
// Только атрибуты, без style: встроенные стили запрещены политикой безопасности.
import { esc } from "./render.js";

const RED = "#e50914", INK = "#f1f1f4", MUTED = "#a9a9b2";
const TITLE = "'Russo One', 'Arial Black', sans-serif", SANS = "Onest, 'Segoe UI', sans-serif", MONO = "'IBM Plex Mono', Consolas, monospace";

const text = (x, y, value, size, fill, font = SANS, extra = "") =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}" ${extra}>${esc(value)}</text>`;
const mid = (y, value, size, fill, font = SANS, extra = "") => text(745, y, value, size, fill, font, `text-anchor="middle" ${extra}`);
// длинная строка уменьшается, чтобы не выйти за рамку
const fit = (value, size, width, ratio = 0.6) => Math.min(size, Math.floor(width / (Math.max(1, [...value].length) * ratio)));

const shield = "M45 0 L90 18 V62 C90 86 66 102 45 112 C24 102 0 86 0 62 V18 Z";
const zed = "M22 30 H70 V42 L40 70 H70 V84 H20 V72 L50 44 H22 Z";

const decor = () => {
  let grid = "";
  for (let x = 70; x < 1491; x += 70) grid += `M${x} 0V1055`;
  for (let y = 70; y < 1055; y += 70) grid += `M0 ${y}H1491`;
  const slashes = (x, y, n) => Array.from({ length: n }, (_, i) => `M${x + i * 30} ${y + 24}l22 -24h16l-22 24z`).join("");
  return `<path d="${grid}" stroke="#fff" stroke-opacity=".035" fill="none"/>
<g transform="translate(1170 150) scale(4.1)" opacity=".05"><path d="${shield}" fill="none" stroke="#fff" stroke-width="5"/><path d="${zed}" fill="#fff"/></g>
<path d="M520 0 L494 24 H46 L22 48 V178 L0 200" fill="none" stroke="${RED}" stroke-width="3"/>
<path d="${slashes(1062, 58, 4)}M1185 82 l22 -24 h88 l-22 24z" fill="${RED}"/>
<path d="M1270 70 L1307 33 H1491" fill="none" stroke="${RED}" stroke-width="3"/>
<path d="M0 905 L92 997 H318 L342 1020 H60 L0 962 Z" fill="${RED}"/>
<path d="${slashes(356, 996, 5)}" fill="${RED}"/>
<path d="M330 1031 H686 L716 1001 H1150" fill="none" stroke="${RED}" stroke-width="3"/>
<path d="M1491 858 V985 L1446 1030 H1178 L1206 1002 H1420 L1448 974 V901 Z" fill="${RED}"/>`;
};

const icons = `<g fill="none" stroke="${RED}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
<path d="M94 760h20l10 10v34H94z M101 778h16 M101 787h16 M101 795h10"/>
<path d="M92 836h34v32H92z M92 846h34 M100 830v10 M118 830v10 M100 855h4 M108 855h4 M116 855h4"/>
<circle cx="109" cy="917" r="18"/><path d="M109 906v11l9 6"/></g>`;

// s: подписи на нужном языке; qr: готовый <svg> с QR-кодом
export function certSvg({ s, lang, name, track, score, id, issued, until, ok, sign, link, qr }) {
  const badge = ok ? INK : "#ff4d55";
  const facts = [[s.number, `№ ${id}`, 772], [s.issued, issued, 842], [s.until, until, 912]]
    .map(([label, value, y]) => text(162, y, `${label}:`, 20, MUTED) + text(162, y + 28, value, 24, INK, SANS, 'font-weight="700"')).join("");
  return `<svg class="cert" lang="${lang}" viewBox="0 0 1491 1055" role="img" aria-label="${esc(`${s.cert}: ${name}, ${track}, № ${id}`)}">
<defs><filter id="sig-white" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter></defs>
<rect width="1491" height="1055" fill="#0a0a0d"/>
${decor()}
<g transform="translate(106 64)"><path d="${shield}" fill="none" stroke="${RED}" stroke-width="8"/><path d="${zed}" fill="${RED}"/></g>
<text x="224" y="128" font-family="${TITLE}" font-size="46" fill="${INK}">Cyber<tspan fill="${RED}">Zen</tspan></text>
<path d="M489 87V137" stroke="#5a5a62" stroke-width="2"/>
${text(527, 119, "ORDER ABOVE CHAOS", 19, MUTED, MONO, 'letter-spacing="5"')}
${text(60, 270, ">_  cyberzen", 16, "#55555e", MONO)}${text(60, 296, ">_  learn. practice. secure.", 16, "#55555e", MONO)}
${mid(308, s.cert.toUpperCase(), fit(s.cert, 100, 800, 0.82), INK, TITLE, 'letter-spacing="6"')}
<path d="M180 365H560 M930 365H1325" stroke="${RED}" stroke-width="2"/>
${mid(375, s.certLead, fit(s.certLead, 30, 340, 0.54), MUTED)}
${mid(466, name, fit(name, 74, 1150), INK, SANS, 'font-weight="700"')}
${s.certText.map((line, i) => mid(526 + i * 40, line, fit(line, 31, 1100, 0.52), MUTED)).join("")}
<path d="M90 635H472 M1021 635H1400" stroke="${RED}" stroke-width="2"/>
<path d="M472 635L502 603H991L1021 635L991 667H502Z" fill="#14070a" stroke="${RED}" stroke-width="3"/>
${score ? `${mid(636, track.toUpperCase(), 28, RED, TITLE, 'letter-spacing="2"')}${mid(661, score.toUpperCase(), 20, INK, SANS, 'font-weight="700" letter-spacing="2"')}` : mid(648, track.toUpperCase(), 36, RED, TITLE, 'letter-spacing="2"')}
<path d="M643 708L660 688H830L848 708L830 728H660Z" fill="none" stroke="${RED}" stroke-width="2"/>
${mid(716, s.status.toUpperCase(), fit(s.status, 21, 170, 0.68), badge, SANS, 'font-weight="700"')}
<path d="M488 757V945 M1004 757V945" stroke="${RED}" stroke-width="2"/>
${icons}${facts}
${sign.image ? `<image x="590" y="752" width="312" height="122" preserveAspectRatio="xMidYMax meet" filter="url(#sig-white)" href="${sign.image}"/>` : ""}
<path d="M565 885H929" stroke="${RED}" stroke-width="2"/>
${mid(914, sign.name, fit(sign.name, 22, 460), INK)}
${mid(942, s.director, 19, MUTED)}
${qr.replace("<svg ", '<svg x="1182" y="752" width="134" height="134" ')}
${text(1249, 916, s.scan, 19, MUTED, SANS, 'text-anchor="middle"')}
${text(1249, 944, link, 17, INK, SANS, 'text-anchor="middle" font-weight="700"')}
</svg>`;
}
