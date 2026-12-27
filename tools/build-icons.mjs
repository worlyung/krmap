// 아이콘 SVG(Phosphor fill, MIT) → web/icons.js. 지도와 같은 다각형으로 펴서 PPTX 에서도 고칠 수 있는 도형이 된다.
// 쓰는 법: node tools/build-icons.mjs <@phosphor-icons/core 의 assets/fill 폴더>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// [이름, 파일, 이 낱말이 열 이름에 있으면 자동으로 고른다]. 위에서부터 먼저 맞는 것을 쓴다
const ICONS = [
  ["아기", "baby", "0~9세|영유아|아기|출생"],
  ["학생", "student", "10~19세|0~19세|학생|청소년|학교|교육"],
  ["경찰", "police-car", "경찰|보안|치안|범죄"],
  ["소방", "fire-truck", "소방|화재"],
  ["의료", "first-aid-kit", "의료|병원|응급|보건"],
  ["경보", "siren", "사고|재난|신고"],
  ["안전", "shield-star", "안전|경호"],
  ["자원봉사", "hand-heart", "봉사|기부|복지"],
  ["휠체어", "wheelchair", "장애|휠체어"],
  ["공연", "mask-happy", "공연|연극|뮤지컬|극장|개막"],
  ["무대", "microphone-stage", "콘서트|무대|가수|상연"],
  ["음악", "music-notes", "음악|국악"],
  ["미술", "paint-brush-broad", "미술|전시|체험"],
  ["문화유산", "bank", "문화재|유산|박물관"],
  ["축제", "confetti", "축제|행사|페스티벌"],
  ["먹거리", "fork-knife", "음식|식당|먹거리|푸드|맛집"],
  ["상점", "storefront", "상점|가게|소상공|시장|매장|부스"],
  ["천막", "tent", "천막|캠핑|야영"],
  ["표", "ticket", "티켓|관람권|예매|입장권"],
  ["관광", "suitcase-rolling", "관광|여행|방문"],
  ["숙박", "bed", "숙박|호텔|객실"],
  ["버스", "bus", "버스|대중교통|셔틀"],
  ["자동차", "car", "차량|자동차|주차|교통"],
  ["돈", "money", "예산|매출|소득|금액|비용|수입|만원|억원"],
  ["집", "house", "세대|가구|주택"],
  ["건물", "buildings", "시설|건물|기관"],
  ["공장", "factory", "산업|공장|기업|사업체"],
  ["농업", "plant", "농업|농가|작물"],
  ["나무", "tree", "공원|나무|숲|환경"],
  ["책", "book-open", "도서|책"],
  ["운동", "soccer-ball", "체육|스포츠|경기장"],
  ["사진", "camera", "사진|촬영"],
  ["사람들", "users-three", "단체|동아리|모임|관객"],
  ["그래프", "chart-bar", ""],
  ["사람", "person", ""],
  ["장소", "map-pin", ""],
];

const src = process.argv[2];
if (!src) throw new Error("아이콘 폴더를 적어 주세요");

/** 타원 호 → 점들 (SVG 1.1 부록 F.6) */
function arc([x1, y1], rx, ry, phi, large, sweep, [x2, y2]) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const p = (phi * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x = c * dx + s * dy, y = -s * dx + c * dy, k = Math.max(1, Math.hypot(x / rx, y / ry));
  rx *= k; ry *= k;
  const d = rx * rx * y * y + ry * ry * x * x, f = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - d) / d));
  const cx = (f * rx * y) / ry, cy = (-f * ry * x) / rx, mx = c * cx - s * cy + (x1 + x2) / 2, my = s * cx + c * cy + (y1 + y2) / 2;
  const a = Math.atan2((y - cy) / ry, (x - cx) / rx);
  let t = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - a;
  if (sweep && t < 0) t += 2 * Math.PI;
  if (!sweep && t > 0) t -= 2 * Math.PI;
  const n = Math.max(2, Math.ceil((Math.abs(t) * Math.sqrt(Math.max(rx, ry))) / 1.6));
  return Array.from({ length: n }, (_, i) => { const q = a + (t * (i + 1)) / n, u = rx * Math.cos(q), v = ry * Math.sin(q); return i === n - 1 ? [x2, y2] : [c * u - s * v + mx, s * u + c * v + my]; });
}

function rings(d) {
  const out = [];
  let cur = [0, 0], start = [0, 0], ring = null, ctrl = null;
  for (const [, cmd, body] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const C = cmd.toUpperCase(), rel = cmd !== C, need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, A: 7, Z: 0 }[C];
    if (need == null) throw new Error("모르는 명령 " + cmd);
    if (C === "Z") { cur = start; ctrl = null; continue; }
    // 호의 두 깃발은 붙여 쓸 수 있어 자리로 나눠 읽는다
    const v = [];
    for (let s = body; (s = s.replace(/^[\s,]+/, "")); ) { const m = C === "A" && (v.length % 7 === 3 || v.length % 7 === 4) ? s.match(/^[01]/) : s.match(/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i); v.push(+m[0]); s = s.slice(m[0].length); }
    if (!v.length || v.length % need) throw new Error("숫자 수가 맞지 않습니다: " + cmd + body);
    for (let i = 0; i < v.length; i += need) {
      const a = v.slice(i, i + need), at = (j) => [a[j] + (rel ? cur[0] : 0), a[j + 1] + (rel ? cur[1] : 0)];
      if (C === "M" && !i) { cur = start = at(0); out.push((ring = [cur])); ctrl = null; continue; }
      if (!ring || (ring.closed && cur === start)) out.push((ring = [cur]));
      let to, old = cur;
      if (C === "H") to = [a[0] + (rel ? cur[0] : 0), cur[1]];
      else if (C === "V") to = [cur[0], a[0] + (rel ? cur[1] : 0)];
      else to = at(need - 2);
      if (C === "A") ring.push(...arc(cur, Math.abs(a[0]), Math.abs(a[1]), a[2], a[3], a[4], to));
      else if (C === "C" || C === "S") {
        const p1 = C === "C" ? at(0) : ctrl ? [2 * old[0] - ctrl[0], 2 * old[1] - ctrl[1]] : old, p2 = at(C === "C" ? 2 : 0);
        for (let q = 1; q <= 8; q++) { const t = q / 8, r = 1 - t; ring.push([0, 1].map((j) => r * r * r * old[j] + 3 * r * r * t * p1[j] + 3 * r * t * t * p2[j] + t * t * t * to[j])); }
        ctrl = p2; cur = to; continue;
      } else ring.push(to);
      ctrl = null; cur = to;
    }
  }
  return out.map((r) => r.map((p) => p.map(Math.round)).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1])).filter((r) => r.length > 2);
}

const rows = ICONS.map(([name, file, words]) => {
  const svg = fs.readFileSync(path.join(src, file + "-fill.svg"), "utf8");
  const d = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  if (d.length !== 1 || /<(circle|rect|poly|ellipse|line)/.test(svg)) throw new Error(file + ": path 하나로 된 아이콘만 쓸 수 있습니다");
  return `    ${JSON.stringify({ id: file, name, words, rings: rings(d[0]).map((r) => r.flat()) })},`;
});
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/icons.js");
fs.writeFileSync(out, `/*
 * 인포그래픽 아이콘 — Phosphor Icons 2.1.1 (MIT, vendor/phosphor.LICENSE). tools/build-icons.mjs 가 만든 파일이라 직접 고치지 않는다.
 * rings: 256 × 256 칸 안의 [x, y, x, y, …] 고리들 (짝수 · 홀수 규칙)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KRMapIcons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ICONS = [
${rows.join("\n")}
  ];
  const byId = (q) => ICONS.find((i) => i.id === q || i.name === q);
  const match = (name) => ICONS.find((i) => i.words && new RegExp(i.words).test(name));
  /** 열 이름에 어울리는 아이콘. 맞는 낱말이 없으면 사람 */
  const pick = (name) => match(name) || byId("person");
  return { ICONS, byId, match, pick };
});
`);
console.log(ICONS.length + "개", Math.round(fs.statSync(out).size / 1024) + "KB");
