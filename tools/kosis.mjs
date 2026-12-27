// 국가통계포털(KOSIS) 시도·시군구 통계표 → krmap 이 읽는 표. 키는 환경 변수로만 읽고 결과에는 넣지 않는다.
//   node --env-file=.env tools/kosis.mjs --table DT_1YL20931 --out out/문화시설.tsv   (한 표)
//   node --env-file=.env tools/kosis.mjs --web                                       (웹 화면의 KOSIS 버튼 자료 web/data/kosis.js)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { ROOT, loadData } from "./core.mjs";

const require = createRequire(import.meta.url);
const X = require("../web/datafill.js"), R = require("../web/render.js");

// 웹 화면에 버튼으로 넣는 표. item 을 적으면 그 항목만 쓴다
export const WEB = [
  { id: "DT_1YL20931", name: "문화시설" },
  { id: "DT_1YL21161", name: "1인 가구" },
  { id: "DT_1YL20631", name: "고령 인구" },
  { id: "INH_1B81A17", name: "합계출산율" },
  { id: "DT_1YL20842", name: "사업체" },
  { id: "DT_1YL20852", name: "일자리" },
  { id: "DT_1YL20921", name: "재정자립도", item: "T20" },
  { id: "DT_1YL20731", name: "자동차" },
  { id: "DT_1YL21051", name: "교통사고" },
  { id: "DT_1YL8601", name: "화재" },
];
// 2026년 7월에 합쳐진 시도. 시군구 이름은 그대로라 새 이름으로 잇는다 (두 시도의 합계 줄은 쓰지 않는다)
const MERGED = { 광주광역시: "전남광주통합특별시", 전라남도: "전남광주통합특별시" };
const clean = (s) => String(s).replace(/＜br＞|<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
const FORMULA = /\(([A-Z])÷([A-Z])(?:×([\d,]+))?\)/;

/** KOSIS 응답 한 표 → {title, year, text, count, lost}. KOSIS 지역 번호는 행정구역 코드와 달라 반드시 이름으로 잇고, krmap 코드를 적어 둔다 */
export function toTable(D, raw, { item } = {}) {
  if (!Array.isArray(raw)) throw new Error(/objL/.test(raw && raw.errMsg) ? "지역 말고 다른 분류(성별·연령 등)가 더 있는 표는 아직 받지 못합니다" : `KOSIS 가 거절했습니다: ${(raw && raw.errMsg) || "알 수 없는 응답"}`);
  if (raw.some((q) => q.C2 != null)) throw new Error("지역 말고 다른 분류가 더 있는 표는 아직 받지 못합니다");
  const year = raw.map((q) => q.PRD_DE).sort().at(-1), rows = raw.filter((q) => q.PRD_DE === year && (!item || q.ITM_ID === item));
  if (!rows.length) throw new Error("받은 자료가 비어 있습니다");
  const items = [...new Map(rows.map((q) => [q.ITM_ID, q])).values()].map((q) => {
    const nm = clean(q.ITM_NM), f = nm.match(FORMULA), letter = (nm.match(/\(([A-Z])\)$/) || [])[1];
    // 합계출산율처럼 단위 칸에 설명이 길게 적힌 표가 있다
    const unit = clean(q.UNIT_NM || "").split(" ").at(-1);
    return { id: q.ITM_ID, letter, f, unit, name: nm.replace(FORMULA, "").replace(/\([A-Z]\)$/, "").replace(/\([A-Z](?:\+[A-Z])+\)$/, "").trim() };
  });
  const head = items.map((c) => {
    const a = c.f && items.find((x) => x.letter === c.f[1]), b = c.f && items.find((x) => x.letter === c.f[2]), nm = c.name + (c.unit ? `(${c.unit})` : "");
    c.calc = a && b ? { a, b, k: +(c.f[3] || "1").replace(/,/g, "") } : null;
    return { c, text: c.calc ? `${nm} = ${a.name} ÷ ${b.name}${c.calc.k === 1 ? "" : ` × ${c.calc.k}`}` : nm };
  }).sort((p, q) => !!q.c.calc - !!p.c.calc); // 비율을 맨 앞에
  const names = new Map(rows.map((q) => [q.C1, clean(q.C1_NM)])), isSido = (c) => /^(\d{2}|12\d{2})$/.test(c);
  const find = { sido: X.matcher(D, ["sido"], R.sidoShort), si: X.matcher(D, ["si"], R.sidoShort), sgg: X.matcher(D, ["sgg"], R.sidoShort) };
  const cell = new Map(rows.map((q) => [q.C1 + "|" + q.ITM_ID, /^-?[\d.]+$/.test(q.DT) ? q.DT : ""]));
  const out = new Map(), lost = [];
  for (const [c, nm] of names) {
    const vals = head.map((h) => cell.get(c + "|" + h.c.id) || "");
    if (+c === 0 || vals.every((v) => v === "") || (isSido(c) && MERGED[nm])) continue;
    let key;
    if (isSido(c)) key = find.sido(nm);
    else {
      const top = names.get([...names.keys()].filter((p) => isSido(p) && c.startsWith(p)).sort((a, b) => b.length - a.length)[0]);
      if (!top) throw new Error(`시도를 알 수 없는 지역입니다: ${c} ${nm}`);
      const sd = MERGED[top] || top, city = /0$/.test(c) ? "" : names.get(c.slice(0, -1) + "0") || "";
      key = city ? find.sgg(`${sd} ${city}${nm}`) : find.si(`${sd} ${nm}`);
      if (!key && sd === "세종특별자치시") continue; // 시도 줄과 같은 곳
    }
    if (!key || key === "ambiguous") { lost.push(`${names.get(c.slice(0, 2)) || ""} ${nm}`.trim()); continue; }
    const [lv, id] = key.split(":");
    head.forEach((h, i) => {
      if (!h.c.calc || vals[i] === "") return;
      const a = +vals[head.findIndex((x) => x.c === h.c.calc.a)], b = +vals[head.findIndex((x) => x.c === h.c.calc.b)], digits = (vals[i].split(".")[1] || "").length;
      if (Math.abs((h.c.calc.k * a) / b - vals[i]) > 1.01 * 10 ** -digits) throw new Error(`${nm}: 발표된 ${h.c.name} ${vals[i]} 이 식으로 구한 값과 다릅니다`);
    });
    // 세종은 시도이면서 시군구라, 시군구 번호로 적어야 두 단위에서 다 칠해진다
    out.set(D[lv][id].full, [id === "36" ? "36110" : id, ...vals]);
  }
  return {
    title: clean(rows[0].TBL_NM).replace(/\(시도\/시\/군\/구\)$/, ""), year, count: out.size, lost,
    text: [["지역", "코드", ...head.map((h) => h.text)], ...[...out].map(([k, v]) => [k, ...v])].map((r) => r.join("\t")).join("\n"),
  };
}

async function fetchTable(key, org, id) {
  const q = new URLSearchParams({ method: "getList", apiKey: key, format: "json", jsonVD: "Y", orgId: org, tblId: id, itmId: "ALL", objL1: "ALL", prdSe: "Y", newEstPrdCnt: "1" });
  for (let i = 0; ; i++) {
    try {
      const r = await fetch("https://kosis.kr/openapi/Param/statisticsParameterData.do?" + q, { signal: AbortSignal.timeout(25000), headers: { "User-Agent": "krmap" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return JSON.parse(await r.text());
    } catch (e) {
      if (i >= 2) throw new Error(`${id} 를 받지 못했습니다: ${e instanceof SyntaxError ? "응답을 읽을 수 없습니다" : e.message}`);
      await new Promise((ok) => setTimeout(ok, 1000 * (i + 1)));
    }
  }
}

async function main() {
  const { values: v } = parseArgs({ options: { table: { type: "string" }, org: { type: "string" }, item: { type: "string" }, out: { type: "string" }, web: { type: "boolean" } } });
  const key = process.env.KOSIS_API_KEY, { D } = loadData();
  if (!key) throw new Error("KOSIS_API_KEY 가 없습니다. node --env-file=.env 로 실행해 주세요");
  if (!v.web && !/^[A-Za-z0-9_]+$/.test(v.table || "")) throw new Error("--table 에 통계표 ID 를 적어 주세요 (예: DT_1YL20931)");
  const org = v.org || "101", list = v.web ? WEB : [{ id: v.table, item: v.item }];
  const done = await Promise.all(list.map(async (t) => {
    const r = toTable(D, await fetchTable(key, org, t.id), t);
    console.log(`${t.id} ${r.title} ${r.year}년: ${r.count}곳` + (r.lost.length ? ` · 지금 경계에 없는 지역 ${r.lost.join(", ")}` : ""));
    return { id: t.id, name: t.name || r.title, source: `국가데이터처 KOSIS, ${r.title}(${t.id}, ${r.year}년)`, lost: r.lost, text: r.text };
  }));
  const out = path.resolve(v.web ? path.join(ROOT, "web/data/kosis.js") : v.out || `out/${v.table}.tsv`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, v.web ? `KRMAP_LOAD("kosis",${JSON.stringify(done)});\n` : done[0].text);
  console.log(`저장했습니다: ${out}` + (v.web ? "" : `\n출처: ${done[0].source}`));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error("오류: " + e.message); process.exit(1); });
