// 지도 없이 표만으로 만드는 슬라이드와 공연통계(KOPIS) 정리 검사: node tools/test-deck.mjs (인터넷 없이 돈다)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build, parseMonth } from "./kopis.mjs";
import { deckHtml, Tb } from "./core.mjs";
const G = createRequire(import.meta.url)("../web/charts.js");

let n = 0;
const test = (name, fn) => { fn(); console.log(`ok deck ${++n} ${name}`); };
const draw = (table, o) => G.decorate({ width: 0, height: 0, polys: [], lines: [], texts: [], bg: "#FFFFFF" }, null, { graphs: G.parse([o], o.highlight, true), table, colors: { target: "#1C2F86" } }, null, null, 1, true);
const say = (sc) => sc.card.say.replace(/[\u0001\u0002]/g, "");

const row = (cate, a) => `<prfst><cate>${cate}</cate><prfprocnt>${a[2]}</prfprocnt><prfdtcnt>${a[3]}</prfdtcnt><amount>${a[1]}</amount><nmrs>${a[0]}</nmrs></prfst>`;
const xml = (rows) => `<?xml version="1.0"?><prfsts>${rows.join("")}</prfsts>`;
// 해마다 티켓이 두 배, 12월은 세 배
const months = [2023, 2024, 2025].flatMap((y, i) => Array.from({ length: 12 }, (_, m) => { const k = 2 ** i * (m === 11 ? 3 : 1); return { y, m: m + 1, by: parseMonth(xml([row("뮤지컬", [600000 * k, 9e10 * k, 10, 20]), row("한국음악(국악)", [100000 * k, 1e9 * k, 5, 6]), row("연극", [300000, 5e9, 7, 8])]), "검사") }; }));

test("한 달 응답 읽기: 거절 · 모르는 장르 · 빈 값이면 멈춘다", () => {
  assert.deepEqual(parseMonth(xml([row("한국음악(국악)", [1, 2, 3, 4])]), "검사"), { 국악: [1, 2, 3, 4] });
  assert.throws(() => parseMonth("<dbs><db><returncode>05</returncode><errmsg>최대 31일</errmsg></db></dbs>", "검사"), /거절했습니다 \(05 최대 31일\)/);
  assert.throws(() => parseMonth(xml([row("새 장르", [1, 2, 3, 4])]), "검사"), /모르는 장르/);
  assert.throws(() => parseMonth("<prfsts><prfst><cate>연극</cate></prfst></prfsts>", "검사"), /값이 없습니다/);
  assert.throws(() => parseMonth("<prfsts></prfsts>", "검사"), /비어/);
});
test("달별 값을 해 · 달 · 장르로 더한 값이 손계산과 같다", () => {
  const t = build(months, { genre: "국악" }).tables;
  assert.deepEqual(t.연도별.rows.map((r) => r[1]), [1, 2, 4].map((k) => 700000 * 14 * k + 300000 * 12));
  assert.equal(t.달.rows[11][1], (700000 * 3 * 7) / 3 + 300000);
  assert.equal(t.장르별.rows.find((r) => r[0] === "뮤지컬")[1], 600000 * 14 * 4);
  assert.equal(t.장르별.rows.length, 3); // 관객이 없는 장르는 줄을 세우지 않는다
  assert.deepEqual(t.증감.rows.map((r) => [r[0], Math.round(r[1])]), [["연극", 0], ["뮤지컬", 100], ["국악", 100]]);
  assert.equal(t.고른장르.rows[2][1], 100000 * 14 * 4);
  const old = build(months.map((q) => ({ ...q, y: q.y - 1 })), { genre: "국악" }).tables;
  assert.deepEqual([old.고른장르.rows.map((r) => r[0]), old.연도별.rows.length], [["2023년", "2024년"], 3]); // 장르 구분이 바뀐 2023년부터만 잇는다
});
test("빠진 달 · 한 해 · 모르는 장르는 만들지 않는다", () => {
  assert.throws(() => build(months.slice(1)), /2023년은 열두 달/);
  assert.throws(() => build(months.filter((q) => q.y === 2025)), /두 해 이상/);
  assert.throws(() => build(months, { genre: "판소리" }), /장르를 알 수 없습니다/);
});
test("흐름: 순서를 지키고 처음과 끝을 견준다. 달은 많은 달과 적은 달을 견준다", () => {
  const year = { it: "해", columns: [{ name: "관객 수", unit: "명" }], rows: [["2023년", 500000], ["2024년", 900000], ["2025년", 550000]] }, o = { type: "흐름 보기", value: "관객 수" };
  const sc = draw(year, o), bars = sc.polys.filter((p) => /년$/.test(p.name)), tall = (p) => p.rings[0][0][2][1] - p.rings[0][0][0][1];
  assert.equal(say(sc), "관객 수는 2023년 50만 명에서 2025년 55만 명으로 10.0% 늘었습니다");
  assert.deepEqual(bars.map((p) => p.name), ["그래프 2023년", "그래프 2024년", "그래프 2025년"]);
  assert.ok(Math.abs(tall(bars[0]) / tall(bars[1]) - 5 / 9) < 1e-6);
  assert.equal(say(draw({ ...year, it: "달", cycle: true, rows: [["1월", 200000], ["2월", 100000], ["12월", 300000]] }, o)), "가장 많은 달은 12월 30만 명, 가장 적은 2월의 3.0배입니다");
  assert.ok(draw({ ...year, rows: [["2023년", -1], ["2024년", 2]] }, o).card.msg);
});
test("표의 줄은 곳이 아니라 그 이름으로 부르고, 이름으로 강조한다", () => {
  const t = { it: "장르", columns: [{ name: "관객 수", unit: "명" }, { name: "판매액", unit: "원" }], rows: [["뮤지컬", 800, 2.5e12], ["연극", 150, 3e8], ["국악", 50, 1e8]] };
  assert.equal(say(draw(t, { type: "쏠림", value: "관객 수" })), "3개 장르 가운데 1개 장르에 전체의 80%가 모여 있습니다");
  assert.equal(say(draw(t, { type: "아이콘", value: "판매액" })), "가장 많은 장르는 뮤지컬 2.50조 원, 국악의 25000.0배입니다");
  assert.equal(draw(t, { type: "순위", highlight: "국악" }).texts.find((q) => q.text === "국악").weight, 700);
  for (const type of ["순위", "아이콘", "쏠림", "숫자", "한눈"]) assert.ok(!/지도|지역|[0-9]곳/.test(say(draw(t, { type })) + draw(t, { type }).card.sub), type);
});
test("슬라이드: 표지 + 그래프마다 한 장, 잘못된 자료는 이유를 알린다", () => {
  const d = build(months, { genre: "국악" }), html = deckHtml(d);
  assert.equal(html.split("<section").length - 1, d.slides.length + 1);
  assert.ok(html.includes("공연예술통합전산망") && html.includes("@font-face") && !/NaN|undefined|Infinity/.test(html.replace(/base64,[^)]*/g, "").replace(/<script>[\s\S]*<\/script>/, "")));
  assert.throws(() => deckHtml({ ...d, slides: [{ table: "없는 표", type: "순위" }] }), /표를 찾을 수 없/);
  assert.throws(() => deckHtml({ ...d, slides: [{ table: "증감", type: "숫자", columns: ["없는 열"] }] }), /열을 찾지 못했습니다/);
  assert.throws(() => deckHtml({ ...d, slides: [] }), /하나 이상/);
  assert.ok(deckHtml({ ...d, title: "<img src=x onerror=1>" }).includes("&lt;img"));
});
test("지도 쪽 그래프에는 흐름 보기가 섞이지 않는다", () => {
  assert.throws(() => G.parse(["흐름"]), /그래프 종류를 알 수 없습니다/);
  assert.ok(!G.parse(true).on.includes("trend"));
});

// ---------- 붙여넣은 표 읽기 (웹의 통계 탭) ----------
const T = (...rows) => rows.map((r) => r.join("\t")).join("\n");
const rowsOf = (text) => Tb.read(text).table.rows;
test("숫자 읽기: 쉼표 · 단위 · 만/억 · △ · %, 숫자가 아니면 비운다", () => {
  for (const [q, v] of [["1,234명", 1234], ["493만", 4930000], ["1.5억 원", 1.5e8], ["△3.2%", -3.2], ["-7", -7], ["0", 0], [".5", 0.5]]) assert.equal(Tb.number(q).v, v, q);
  for (const q of ["", "-", "약 300", "1~2", "2024-01", "없음", "12,3a"]) assert.equal(Tb.number(q), null, q);
});
test("단위: (천명) · (백만원)은 곱해서 읽고, 단위가 아닌 괄호는 이름에 남긴다", () => {
  const { table: t } = Tb.read(T(["연도", "관객(천명)", "매출 (백만원)", "값(예시)", "만족도(점)", "비율(%)"], ["2023", "12", "3", "1", "80.5", "10"], ["2024", "15", "4.5", "2", "82", "12"]));
  assert.deepEqual(t.columns.map((c) => [c.name, c.unit, c.kind]), [["관객", "명", "count"], ["매출", "원", "count"], ["값(예시)", "", "count"], ["만족도", "점", "index"], ["비율", "", "pct"]]);
  assert.deepEqual(t.rows, [["2023년", 12000, 3e6, 1, 80.5, 10], ["2024년", 15000, 4.5e6, 2, 82, 12]]);
});
test("때: 연도는 차례대로 세우고, 1월~12월은 도는 줄로 본다", () => {
  assert.deepEqual(rowsOf(T(["연도", "값"], ["2025년", "3"], ["2023", "1"], ["2024", "2"])).map((r) => r[0]), ["2023년", "2024년", "2025년"]);
  assert.deepEqual(rowsOf(T(["월", "값"], ["2024.12", "3"], ["2025-1", "1"])).map((r) => r[0]), ["2024년 12월", "2025년 1월"]);
  const m = Tb.read(T(["월", "값"], ["1월", "3"], ["2월", "1"], ["12월", "9"])).table;
  assert.ok(m.cycle && m.it === "달");
});
test("가로로 늘어선 연도는 돌려 읽고, 단위 열은 이름에 붙이지 않는다", () => {
  const { table: t, time } = Tb.read(T(["구분", "단위", "2023", "2024", "2025"], ["관객", "천명", "10", "20", "30"], ["공연", "회", "5", "6", "7"]));
  assert.ok(time);
  assert.deepEqual(t.columns.map((c) => [c.name, c.unit]), [["관객", "명"], ["공연", "회"]]);
  assert.deepEqual(t.rows, [["2023년", 10000, 5], ["2024년", 20000, 6], ["2025년", 30000, 7]]);
});
test("합계 줄은 두 번 세지 않고, 합계 열은 구성인지 가리는 데 쓴다", () => {
  const p = Tb.plan(T(["장르", "티켓(장)"], ["뮤지컬", "60"], ["연극", "30"], ["국악", "10"], ["합 계", "100"], ["", ""]));
  assert.equal(p.spec.tables.표.rows.length, 3);
  assert.ok(p.notes.some((q) => /합계 줄/.test(q)));
  const part = (w) => Tb.read(T(["행사", "청년", "노인", "합계"], ["봄", "3", "7", w], ["가을", "4", "6", "10"])).parts;
  assert.deepEqual(part("10"), { total: "합계", cols: ["청년", "노인"], sure: true });
  assert.equal(part("15").sure, false);
});
test("구성표: 합계 열은 나눠 보는 그림에 섞이지 않고, 사람이 아니면 명이라 하지 않는다", () => {
  const p = Tb.plan(T(["해", "인건비(만원)", "운영비(만원)", "홍보비(만원)", "합계(만원)"], ["봄", "50", "30", "20", "100"], ["가을", "60", "20", "20", "100"]));
  for (const q of p.spec.slides.filter((s) => /people|mix|grid|tiles/.test(s.type))) assert.ok(!q.columns.includes("합계"), q.type);
  assert.match(p.picks.find((q) => /100으로/.test(q.title)).say, /100칸 가운데 \d+칸이 인건비/);
  assert.deepEqual(p.picks.filter((q) => /별 /.test(q.title)).map((q) => q.on), [false, false, false, true]); // 몫은 꺼 두고 합계만
  assert.match(Tb.plan(T(["행사", "10대 이하", "20~30대", "합계"], ["봄", "4", "6", "10"], ["가을", "3", "7", "10"])).picks.find((q) => /100으로/.test(q.title)).say, /100명 가운데/);
});
test("읽을 수 없는 표는 까닭을 알린다", () => {
  const many = T(...Array.from({ length: 502 }, (_, i) => ["줄" + i, i]));
  for (const [text, why] of [["", /숫자인 표/], ["안녕하세요", /숫자인 표/], [T(["이름", "메모"], ["가", "나"], ["다", "라"]), /숫자로 읽을 수 있는 열/], [T(["연도", "값"], ["2023", "1"]), /두 개 이상/], [T(["장르", "값"], ["국악", "1"], ["국악", "2"]), /이름이 같은 줄/], [many, /500개까지/]]) assert.throws(() => Tb.plan(text), why);
  assert.ok(Tb.plan(T(["장르", "값"], ["가", "1"], ["나", "약 2"], ["다", "3"], ["라", "4"], ["마", "5"], ["바", "6"])).notes.some((q) => /읽지 못한 칸 1개/.test(q)));
});
test("비율은 %p 로 말하고, 음수는 순위로, 사람이 아니면 사람 아이콘을 쓰지 않는다", () => {
  const says = (text) => Tb.plan(text).picks.map((p) => p.say);
  assert.equal(says(T(["연도", "참여율"], ["2023", "40%"], ["2024", "70%"]))[0], "참여율은 2023년 40.0%에서 2024년 70.0%로 30.0%p 높아졌습니다");
  assert.match(says(T(["지역명", "손익(만원)"], ["가", "-300"], ["나", "500"]))[0], /값이 가장 큰 지역은 나 500만 원, 가장 작은 지역은 가 -300만 원/);
  assert.equal(says(T(["연도", "방문객(명)", "만족도(점)"], ["2024", "42000", "78.2"], ["2025", "143000", "88.4"])).slice(0, 2).join("|"), "방문객은 2024년 42,000명에서 2025년 14.3만 명으로 3.4배가 됐습니다|만족도는 2024년 78.2점에서 2025년 88.4점으로 10.2점 높아졌습니다");
  assert.ok(!Tb.plan(T(["공정", "톤수(톤)"], ["가", "3"], ["나", "5"])).spec.slides.some((q) => q.type === "icons"));
});
test("표에서 고른 장이 모두 슬라이드로 나온다: 줄이 많아도, 빈칸이 있어도", () => {
  const long = T(["월", "방문객(명)", "매출(원)", "만족도(점)"], ...Array.from({ length: 60 }, (_, i) => [`${2021 + Math.floor(i / 12)}-${(i % 12) + 1}`, i % 7 ? 1000 + i * 13 : "", 5e6 + i * 1e5, 70 + (i % 20)]));
  const kinds = T(["프로그램", "참여(명)", "횟수(회)", "예산(만원)"], ...["가", "나", "다", "라", "마", "바", "사", "아", "자"].map((n, i) => [n, 100 * (i + 1), 9 - i, 50 + i * i]));
  for (const text of [long, kinds]) {
    const p = Tb.plan(text, { title: "<b>제목</b>", color: "red}</style><script>alert(1)</script>" }), html = deckHtml(p.spec), body = html.replace(/base64,[^)]*/g, "").replace(/<script>[\s\S]*<\/script>/, "");
    assert.equal(html.split("<section").length - 1, p.picks.length + 1);
    assert.ok(!/NaN|undefined|Infinity/.test(body), (body.match(/.{40}(NaN|undefined|Infinity).{20}/) || [])[0]);
    assert.ok(!html.includes("alert(1)") && html.includes("&lt;b&gt;"));
  }
  assert.ok(!/<img|<svg onload|<i>/.test(deckHtml(Tb.plan(T(["<img src=x>", "<svg onload=1>"], ["<i>가", "1"], ["나", "2"])).spec)));
});
