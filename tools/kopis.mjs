// 공연예술통합전산망(KOPIS) 장르별 통계 → 지도 없는 슬라이드 자료(JSON). 받은 자료는 PC 에만 두고, 키는 환경 변수로만 읽는다.
//   node --env-file=.env tools/kopis.mjs --from 2020 --to 2025 --genre 국악 --out out/공연통계.json
//   node tools/krmap.mjs slides out/공연통계.json --out out/공연통계.html
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const GENRES = { "연극": "연극", "뮤지컬": "뮤지컬", "서양음악(클래식)": "클래식", "한국음악(국악)": "국악", "대중음악": "대중음악", "무용(서양/한국무용)": "무용", "대중무용": "대중무용", "서커스/마술": "서커스·마술", "복합": "복합" };
// 이름은 KOPIS 개발가이드의 항목명. 티켓판매수는 취소를 뺀 값이다. 달마다 더해도 되는 값만 쓴다. 공연건수(prfcnt)는 달을 넘긴 공연이 겹쳐 세어져 뺀다
export const COLS = [
  { name: "티켓판매수", unit: "장", tag: "nmrs" },
  { name: "티켓판매액", unit: "원", tag: "amount" },
  { name: "개막편수", unit: "편", tag: "prfprocnt" },
  { name: "상연횟수", unit: "회", tag: "prfdtcnt" },
];

/** 한 달치 응답(XML) → {장르: [판매수, 판매액, 편수, 횟수]} */
export function parseMonth(xml, where) {
  const out = {}, tag = (s, t) => (s.match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1];
  if (tag(xml, "returncode")) throw new Error(`${where}: KOPIS 가 거절했습니다 (${tag(xml, "returncode")} ${tag(xml, "errmsg")})`);
  for (const [, row] of xml.matchAll(/<prfst>([\s\S]*?)<\/prfst>/g)) {
    const g = GENRES[tag(row, "cate")];
    if (!g) throw new Error(`${where}: 모르는 장르 ${tag(row, "cate")}`);
    out[g] = COLS.map((c) => { const v = Number(tag(row, c.tag)); if (tag(row, c.tag) === undefined || !Number.isFinite(v)) throw new Error(`${where}: ${g} ${c.name} 값이 없습니다`); return v; });
  }
  if (!Object.keys(out).length) throw new Error(`${where}: 받은 자료가 비어 있습니다`);
  return out;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function month(key, y, m) {
  const mm = String(m).padStart(2, "0"), where = `${y}년 ${m}월`;
  const q = new URLSearchParams({ service: key, stdate: `${y}${mm}01`, eddate: `${y}${mm}${new Date(y, m, 0).getDate()}` });
  for (let i = 0; ; i++) {
    try {
      const r = await fetch("https://kopis.or.kr/openApi/restful/prfstsCate?" + q, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "krmap" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return { y, m, by: parseMonth(await r.text(), where) };
    } catch (e) {
      if (i >= 2 || /거절|모르는|값이/.test(e.message)) throw new Error(e.message.startsWith(where) ? e.message : `${where}을 받지 못했습니다: ${e.message}`);
      await pause(1000 * (i + 1));
    }
  }
}

/** 달별 자료 → 슬라이드 자료. months: [{y, m, by}] 는 해마다 열두 달이 다 있어야 한다 */
export function build(months, { genre } = {}) {
  const years = [...new Set(months.map((q) => q.y))].sort(), names = Object.values(GENRES), last = years.at(-1), prev = years.at(-2);
  for (const y of years) if (new Set(months.filter((q) => q.y === y).map((q) => q.m)).size !== 12) throw new Error(`${y}년은 열두 달이 다 있지 않아 다른 해와 비교할 수 없습니다`);
  if (years.length < 2) throw new Error("두 해 이상을 골라 주세요");
  if (genre && !names.includes(genre)) throw new Error(`장르를 알 수 없습니다: ${genre} (${names.join(" · ")})`);
  const sum = (rows, gs = names) => COLS.map((_, i) => rows.reduce((a, q) => a + gs.reduce((b, g) => b + (q.by[g] ? q.by[g][i] : 0), 0), 0));
  const of = (y) => months.filter((q) => q.y === y), columns = COLS.map(({ name, unit }) => ({ name, unit }));
  const recent = years.slice(-3), seat = (y, g) => sum(of(y), [g])[0];
  const live = names.filter((g) => seat(last, g) > 0), order = live.slice().sort((a, b) => seat(last, b) - seat(last, a)), big = order.slice(0, 4);
  const per = (rows, n) => rows.map((v) => v / n);
  const tables = {
    월별: { it: "달", columns, rows: months.slice().sort((a, b) => a.y - b.y || a.m - b.m).map((q) => [`${q.y}년 ${q.m}월`, ...sum([q])]) },
    연도별: { it: "해", label: years[0] === 2020 ? "2020년은 코로나19로 공연이 크게 줄었던 해" : "", columns, rows: years.map((y) => [`${y}년`, ...sum(of(y))]) },
    달: { it: "달", cycle: true, label: `${recent[0]}~${last}년 평균`, columns, rows: Array.from({ length: 12 }, (_, i) => [`${i + 1}월`, ...per(sum(months.filter((q) => recent.includes(q.y) && q.m === i + 1)), recent.length)]) },
    장르별: { it: "장르", label: `${last}년`, columns, rows: live.map((g) => [g, ...sum(of(last), [g])]) },
    증감: { it: "장르", label: `${prev}년 → ${last}년`, columns: [{ name: "티켓판매수 증감률", kind: "pct" }], rows: live.filter((g) => seat(prev, g) > 0).map((g) => [g, (seat(last, g) / seat(prev, g) - 1) * 100]) },
    구성: { it: "해", columns: big.map((g) => ({ name: g + " 티켓" })).concat({ name: "나머지 티켓" }), rows: [[`${last}년 티켓`, ...big.map((g) => seat(last, g)), order.slice(4).reduce((a, g) => a + seat(last, g), 0)]] },
  };
  const slides = [
    { table: "장르별", type: "숫자 카드", title: `${last}년 한눈에` },
    { table: "연도별", type: "흐름 보기", title: "연도별 티켓판매수", value: "티켓판매수" },
    { table: "연도별", type: "흐름 보기", title: "연도별 판매액", value: "티켓판매액" },
    { table: "연도별", type: "흐름 보기", title: "연도별 개막편수", value: "개막편수" },
    { table: "달", type: "흐름 보기", title: "관객이 몰리는 달", value: "티켓판매수" },
    { table: "장르별", type: "아이콘 순위", title: "장르별 티켓판매수", value: "티켓판매수", by: "티켓판매수", icon: "표" },
    { table: "구성", type: "100명으로 보기", title: "티켓이 100장이라면", columns: big.map((g) => g + " 티켓").concat("나머지 티켓"), icon: "표" },
    { table: "장르별", type: "쏠림 보기", title: "판매액이 쏠린 장르", value: "티켓판매액", by: "티켓판매액" },
    { table: "증감", type: "늘고 준 곳", title: "늘고 준 장르", value: "티켓판매수 증감률" },
  ];
  // KOPIS 는 2023년 1월에 장르 구분을 바꿨다. 한 장르의 흐름은 그 뒤만 잇는다
  const same = years.filter((y) => y >= 2023);
  if (genre && same.length > 1) {
    tables.고른장르 = { it: "해", label: "장르 구분이 바뀐 2023년부터", columns: columns.map((c) => ({ name: `${genre} ${c.name}`, unit: c.unit })), rows: same.map((y) => [`${y}년`, ...sum(of(y), [genre])]) };
    slides.push({ table: "고른장르", type: "흐름 보기", title: `${genre} 들여다보기`, value: `${genre} 티켓판매수` });
  }
  return {
    title: `공연시장 ${years.length}년`, name: `${years[0]}~${last}년`, subtitle: "기둥 하나가 한 달 티켓판매수입니다", color: "#1C2F86",
    source: `출처: (재)예술경영지원센터 공연예술통합전산망(KOPIS), ${years[0]}~${last}년 월별 장르 통계를 더한 값 (취소 제외, ${months.length}개월)`,
    tables, cover: { table: "월별", value: "티켓판매수" }, slides,
  };
}

async function main() {
  const { values: v } = parseArgs({ options: { from: { type: "string" }, to: { type: "string" }, genre: { type: "string" }, out: { type: "string" } } });
  const now = new Date().getFullYear(), from = +(v.from || Math.max(2020, now - 6)), to = +(v.to || now - 1), key = process.env.KOPIS_API_KEY;
  if (!key) throw new Error("KOPIS_API_KEY 가 없습니다. node --env-file=.env 로 실행해 주세요");
  // 공연법에 따른 자료 전송 의무가 2019년 6월에 시작돼, 온전한 해는 2020년부터다
  if (!(from >= 2020 && to < now && from < to)) throw new Error("--from 과 --to 는 2020년부터 지난해까지, 두 해 이상으로 적어 주세요");
  const todo = [], months = [];
  for (let y = from; y <= to; y++) for (let m = 1; m <= 12; m++) todo.push([y, m]);
  await Promise.all(Array.from({ length: 4 }, async () => { for (let t; (t = todo.shift()); ) months.push(await month(key, ...t)); }));
  const out = path.resolve(v.out || "out/공연통계.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(build(months, { genre: v.genre }), null, 1));
  console.log(`${months.length}달을 받아 저장했습니다: ${out}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error("오류: " + e.message); process.exit(1); });
