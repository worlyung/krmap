// KOSIS 표 읽기와 시뮬레이션 계산 검사. 인터넷과 키 없이 돈다.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { toTable } from "./kosis.mjs";
import { loadData } from "./core.mjs";

const require = createRequire(import.meta.url);
const X = require("../web/datafill.js"), St = require("../web/state.js"), R = require("../web/render.js");
const { D, stats } = loadData();
let n = 0;
const test = (name, fn) => { try { fn(); n++; console.log("ok " + name); } catch (e) { console.error("실패 " + name); throw e; } };

const cellsOf = (rows, items) => rows.flatMap(([C1, C1_NM, ...v]) => items.map(([ITM_ID, ITM_NM, UNIT_NM], i) => ({ C1, C1_NM, ITM_ID, ITM_NM, UNIT_NM, DT: String(v[i]), PRD_DE: "2024", TBL_NM: "인구 십만명당 시설수(시도/시/군/구)" })));
const ITEMS = [["T1", "시설수＜br＞(A)", "개"], ["T2", "인구＜br＞(B)", "명"], ["T3", "인구십만명당 시설수＜br＞(A÷B×100000)", "개"]];
const RAW = cellsOf([
  ["00", "전국", 1, 1, 100000], ["11", "서울특별시", 30, 300000, 10], ["11110", "노원구", 10, 100000, 10], ["11010", "종로구", 20, 200000, 10],
  ["1224", "광주광역시", 9, 90000, 10], ["1224010", "동구", 9, 90000, 10], ["1236", "전라남도", 1, 10000, 10], ["1236010", "목포시", 1, 10000, 10],
  ["23", "인천광역시", 5, 50000, 10], ["23010", "중구", 5, 50000, 10], ["23030", "남구", "-", "-", "-"], ["29", "세종특별자치시", 4, 40000, 10],
  ["31", "경기도", 8, 80000, 10], ["31010", "수원시", 8, 80000, 10], ["31011", "장안구", 2, 20000, 10],
], ITEMS);
const T = toTable(D, RAW), ds = X.analyze(X.readTable(T.text));
const at = (levels, opt = {}) => X.build(D, levels, null, Object.assign({ by: { t: "col", c: "c2" }, palette: "blue", steps: 3 }, opt), R.sidoShort, ds);

test("KOSIS 번호가 아니라 이름으로 잇는다", () => {
  const r = at(["si"]).recs; // KOSIS 11110 은 노원구, 행정구역 11110 은 종로구
  assert.equal(r["si:11110"].name, "서울특별시 종로구");
  assert.equal(r["si:11110"].base[3], 20);
  assert.equal(r["si:11350"].base[3], 10);
  assert.ok(at(["sgg"]).recs["sgg:41111"].name.endsWith("수원시 장안구"));
});
test("세종은 시도와 시군구 두 단위에 모두 칠해진다", () => { for (const [lv, id] of [["sido", "36"], ["si", "36110"], ["sgg", "36110"]]) assert.equal(at([lv]).nums[`${lv}:${id}`], 10); });
test("합쳐진 시도는 시군구를 더해 비율을 다시 구하고, 사라진 구는 알린다", () => {
  assert.equal(at(["sido"]).nums["sido:12"], 10);
  assert.deepEqual(T.lost, ["인천광역시 중구"]);
});
test("광주·전남을 나눠 봐도 칠해진다", () => { R.useSido17(D, true); try { const r = at(["si"]); assert.equal(Object.values(r.recs).filter((q) => /동구|목포시/.test(q.name)).length, 2); assert.equal(r.unmatched.length, 0); } finally { R.useSido17(D, false); } });
test("발표값과 식이 다르거나 분류가 더 있는 표는 멈춘다", () => {
  assert.throws(() => toTable(D, RAW.map((q) => (q.ITM_ID === "T3" && q.C1 === "11010" ? { ...q, DT: "99" } : q))), /식으로 구한 값과/);
  assert.throws(() => toTable(D, RAW.map((q) => ({ ...q, C2: "1" }))), /다른 분류/);
  assert.throws(() => toTable(D, { err: "30", errMsg: "데이터가 존재하지 않습니다." }), /거절/);
});
test("식이 있는 열은 재료 두 열이 슬라이더가 된다", () => { assert.deepEqual(X.knobs(ds, { t: "col", c: "c2" }).map((c) => c.name), ["시설수(개)", "인구(명)"]); assert.equal(ds.columns[0].kind, "index"); });
test("지역 하나만 바꾸면 그 지역 비율만 다시 계산되고 색 경계는 그대로다", () => {
  const b = at(["si"]), s = at(["si"], { sim: { "si:11110": { c3: 100 } } });
  assert.equal(s.nums["si:11110"], 20);
  assert.equal(s.recs["si:11110"].base[3], 40);
  assert.equal(s.nums["si:11350"], 10);
  assert.equal(b.nums["si:11110"], 10, "원래 값은 건드리지 않는다");
  assert.equal(s.before.nums["si:11110"], 10);
  const q = X.analyze(X.readTable("지역\t값\n서울\t10\n부산\t20\n대구\t30\n대전\t40")), go = (sim) => X.build(D, ["sido"], null, { by: { t: "col", c: "c1" }, palette: "blue", steps: 4, sim }, R.sidoShort, q);
  assert.deepEqual(go({ "*": { c1: 60 } }).legend, go(null).legend);
  assert.equal(go({ "*": { c1: 100 } }).fills["sido:27"], go(null).fills["sido:30"]);
});
test("지역에 따로 정한 값이 전체 값보다 앞선다", () => { const s = at(["si"], { sim: { "*": { c3: 100 }, "si:11110": { c3: 0 } } }); assert.equal(s.nums["si:11110"], 10); assert.equal(s.nums["si:11350"], 20); });
test("비율은 %p 로 움직이고 0~100 을 넘지 않는다", () => { const c = { kind: "pct" }; assert.equal(X.nudge(c, 98, 5), 100); assert.equal(X.nudge(c, 3, -5), 0); assert.equal(X.nudge(c, -2, 5), 3); assert.equal(X.nudge(c, null, 5), null); });
test("인구 통계는 나이대를 움직이면 총인구와 비율도 맞게 움직인다", () => {
  const p = X.fromStats(stats), go = (sim) => X.build(D, ["sido"], null, { by: { t: "col", c: "youngR" }, palette: "blue", steps: 3, sim }, R.sidoShort, p), a = go(null).recs["sido:30"].base, s = go({ "sido:30": { young: 10 } }), b = s.recs["sido:30"].base;
  assert.equal(b.young, Math.round(a.young * 1.1));
  assert.equal(b.pop, b.kid + b.young + b.mid + b.old60);
  assert.ok(Math.abs(s.nums["sido:30"] - (100 * b.young) / b.pop) < 1e-9);
  assert.equal(a.pop, a.kid + a.young + a.mid + a.old60);
});
test("조정한 지도에는 가정이라고 적히고, 표가 바뀌면 조정값을 쓰지 않는다", () => {
  const S = St.defaultState(), ctx = St.createContext({ stats });
  Object.assign(S, { mode: "all", allLv: "sido" });
  Object.assign(S.data, { source: "table", text: "지역\t값\n서울\t10\n부산\t20" });
  const note = () => St.extras(D, S, ctx).heading.note;
  assert.equal(note(), "");
  S.sim = { on: true, at: "*", of: St.simOf(St.dataset(D, S, ctx)), edits: { "*": { c1: 10 } } };
  assert.match(note(), /가정한 값/);
  assert.equal(St.dataResult(D, S, ctx).nums["sido:11"], 11);
  S.sim.on = false;
  assert.equal(note(), "");
  S.sim.on = true;
  S.data.text = "지역\t다른 값\n서울\t10\n부산\t20";
  assert.equal(St.dataResult(D, S, ctx).nums["sido:11"], 10);
});
test("웹에 넣은 KOSIS 자료: 모든 지역이 이어지고 열쇠가 없다", () => {
  let all;
  globalThis.KRMAP_LOAD = (_, d) => (all = d);
  require("../web/data/kosis.js");
  assert.ok(all.length >= 10);
  for (const t of all) {
    const r = X.build(D, ["si"], null, { by: { t: "col", c: "c2" }, palette: "blue", steps: 5 }, R.sidoShort, X.analyze(X.readTable(t.text)));
    assert.deepEqual([r.unmatched, r.ambiguous], [[], []], t.name);
    assert.ok(Object.keys(r.nums).filter((k) => k.startsWith("si:")).length >= 224, t.name);
    const q = X.analyze(X.readTable(t.text));
    assert.equal(X.knobs(q, { t: "col", c: "c2" }).length, t.text.split("\n")[0].includes("÷") ? 2 : 1, t.name + " 슬라이더 수");
    assert.match(t.source, /KOSIS.+\d{4}년/);
  }
  assert.doesNotMatch(JSON.stringify(all), /apiKey/i);
});
console.log(`${n}개 통과`);
