// 분석 그래프 검사 (web/charts.js)
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import * as K from "./core.mjs";
const G = createRequire(import.meta.url)("../web/charts.js");
const { D, stats } = K.loadData();
let count = 0;
const test = async (name, fn) => { await fn(); console.log("ok graphs " + ++count + " " + name); };
const scene = async (spec, width = 1600) => {
  const { S, bigText } = await K.specToState(D, spec, { stats });
  return { S, sc: K.St.buildScene(D, S, K.St.createContext({ stats, bigText, emdReady: true }), width) };
};
const cn = { regions: ["충청남도"], unit: "시군구", stat: "pop" };
const has = (sc, t) => sc.texts.some((q) => (t instanceof RegExp ? t.test(q.text) : q.text === t));
const width = (sc, name) => { const xs = sc.polys.find((p) => p.name === "그래프 " + name).rings.flat(2).map((p) => p[0]); return Math.max(...xs) - Math.min(...xs); };
const tidy = (sc) => {
  for (const p of sc.polys.filter((q) => q.group === "annotation")) for (const [x, y] of p.rings.flat(2)) assert.ok(x >= 0 && y >= 0 && x <= sc.width && y <= sc.height, p.name + " " + x + "," + y);
  assert.ok(!/NaN|Infinity|undefined/.test(K.R.toSVG(sc)));
};

await test("그래프를 끄면 지도가 그대로", async () => {
  const a = (await scene(cn)).sc, b = (await scene({ ...cn, graphs: [] })).sc;
  assert.equal(K.R.toSVG(a), K.R.toSVG(b));
});
await test("모든 종류가 모두 그려지고 카드 안내문이 없다", async () => {
  const { sc } = await scene({ ...cn, graphs: true });
  for (const t of G.TYPES) assert.ok(has(sc, t.name), t.name);
  assert.ok(!sc.texts.some((t) => /주세요|이어야|없습니다|나옵니다/.test(t.text)));
  tidy(sc);
});
await test("시도 · 시군구 · 주변 지도 · 3D · 어두운 바탕 · 작은 폭에서도 화면 안에", async () => {
  for (const s of [{ nationalUnit: "시도" }, { nationalUnit: "시군구" }, { region: "대전광역시" }, { ...cn, height3d: true, yaw: 100 }, { ...cn, theme: "미드나잇" }, { ...cn, look: "네온" }]) tidy((await scene({ stat: "pop", ...s, graphs: true })).sc);
  tidy((await scene({ ...cn, graphs: true }, 800)).sc);
});
await test("쏠림: 막대 길이가 비중에 비례하고 80%까지의 곳 수를 센다", async () => {
  const { sc } = await scene({ regions: ["충청남도"], unit: "시군구", data: { table: "지역\t값\n천안시\t60\n아산시\t20\n공주시\t15\n보령시\t5", by: "값" }, graphs: ["쏠림"] });
  assert.ok(Math.abs(width(sc, "아산시") / width(sc, "천안시") - 1 / 3) < 1e-6);
  assert.ok(has(sc, /큰 곳부터 2곳이 전체의 80%/));
});
await test("구성: 합이 100이 아니어도 비중으로 나눈다", async () => {
  const { sc } = await scene({ regions: ["충청남도"], unit: "시군구", data: { table: "지역\t가\t나\n천안시\t30\t10\n아산시\t5\t5", by: "가" }, graphs: ["구성"] });
  assert.ok(Math.abs(width(sc, "천안시 가") / width(sc, "천안시 나") - 3) < 1e-6);
  assert.ok(has(sc, "75%") && has(sc, "50%"));
});
await test("늘고 준 곳: 세는 수와 색, 증감률이 표와 같다", async () => {
  const { sc } = await scene({ ...cn, graphs: ["늘고 준 곳"] });
  assert.ok(has(sc, /늘어난 곳 4 · 줄어든 곳 11/));
  assert.ok(has(sc, "+2.8%"));
  assert.notEqual(sc.polys.find((p) => p.name === "그래프 청양군").fill, sc.polys.find((p) => p.name === "그래프 서천군").fill);
});
await test("그릴 수 없는 자료는 까닭을 적고 멈추지 않는다", async () => {
  const table = "지역\t증감\n천안시\t-3\n아산시\t2", one = { regions: ["충청남도"], unit: "시군구", data: { table, by: "증감" } };
  const { sc } = await scene({ ...one, graphs: true });
  for (const re of [/서로 다른 열/, /두 개 이상 골라/, /음수가 있는 열은 더해서/, /세 개 이상 골라/]) assert.ok(has(sc, re), String(re));
  assert.ok(has((await scene({ ...cn, graphs: [{ type: "쏠림", value: "60세 이상 비율" }] })).sc, /비율은 더할 수 없습니다/));
  assert.ok(has((await scene({ ...cn, graphs: [{ type: "관계", x: "없는 열" }] })).sc, /열을 찾지 못했습니다: 없는 열/));
  await assert.rejects(async () => scene({ ...cn, graphs: ["파이"] }), /그래프 종류/);
});
await test("제외한 지역은 빠지고 강조 · 두 지역 고르기가 먹는다", async () => {
  const { sc } = await scene({ ...cn, graphs: ["순위", { type: "두 곳", a: "공주시", b: "청양군" }], chartHighlight: "공주시", excluded: ["si:" + Object.keys(D.si).find((k) => D.si[k].nm === "아산시")] });
  assert.ok(!sc.polys.some((p) => p.name === "그래프 아산시"));
  assert.ok(sc.polys.some((p) => p.name === "그래프 범례 공주시") && sc.polys.some((p) => p.name === "그래프 범례 청양군"));
  assert.equal(sc.texts.find((t) => t.text === "공주시" && t.role === "heading").weight, 700);
});
await test("아이콘: 몫만큼 세우고, 100명은 꼭 100, 열 이름으로 고른다", async () => {
  const Ic = createRequire(import.meta.url)("../web/icons.js");
  for (const [n, id] of [["공연 횟수", "mask-happy"], ["축제 수", "confetti"], ["행사 경찰 인원", "police-car"], ["총인구", "person"], ["세대수", "house"], ["0~19세 비율", "student"]]) assert.equal(Ic.pick(n).id, id, n);
  const t = { regions: ["충청남도"], unit: "시군구", data: { table: "지역\t공연\t전시\t강연\n천안시\t32\t1\t1\n아산시\t5\t1\t1", by: "공연" } };
  const { sc } = await scene({ ...t, graphs: ["아이콘", "100명"] });
  assert.ok(has(sc, /아이콘 하나가 2$/));
  const ps = sc.polys.filter((p) => p.name === "그래프 천안시"), ghost = sc.polys.filter((p) => p.name === "그래프 아산시");
  assert.equal(ps.length, 16);
  assert.equal(ghost.length, 4); // 2.5개 = 온전한 둘 + 흐린 바탕 + 반쪽
  const hundred = (await scene({ ...t, graphs: ["100명"] })).sc;
  assert.equal(hundred.polys.filter((p) => /^그래프 (공연|전시|강연)$/.test(p.name)).length, 100);
  assert.ok(has((await scene({ ...cn, graphs: ["숫자"] })).sc, "총인구"));
  await assert.rejects(async () => scene({ ...cn, graphs: [{ type: "아이콘", icon: "우주선" }] }), /아이콘을 알 수 없습니다/);
});
await test("작업 저장 · 예전 작업 파일 · 전후 비교", async () => {
  const { S } = await scene({ ...cn, graphs: ["구성", "쏠림"] });
  assert.deepEqual(K.St.mergeState(K.St.defaultState(), JSON.parse(K.St.serialize(S))).graphs.on, ["mix", "share"]);
  assert.deepEqual(K.St.mergeState(K.St.defaultState(), { mode: "all" }).graphs.on, []);
  const { sc } = await scene({ regions: ["충청남도"], unit: "시군구", data: { table: "지역\t전\t후\n천안시\t5\t9\n아산시\t5\t2\n공주시\t4\t4", by: "전" }, compare: { before: "전", after: "후" }, graphs: ["관계"] });
  assert.equal(sc.texts.filter((t) => t.text === "관계 보기").length, 1);
  tidy(sc);
});
await test("HTML 슬라이드: 표지 + 그래프마다 한 장, 빈 자료는 이유를 알린다", async () => {
  const Sl = createRequire(import.meta.url)("../web/slides.js");
  const make = async (spec) => { const { S, bigText } = await K.specToState(D, spec, { stats }); return Sl.html(D, S, K.St.createContext({ stats, bigText, emdReady: true }), K.St); };
  const all = await make({ ...cn, title: "충남 <인구>" });
  assert.equal(all.split("<section").length - 1, G.TYPES.length + 1);
  const plain = (h) => h.replace(/<\/?(span|b)\b[^>]*>/g, "");
  assert.ok(plain(all).includes("<h1>충남 &lt;인구&gt;</h1>") && plain(all).includes("15곳 가운데 4곳이 늘고 11곳이 줄었습니다"));
  assert.ok(all.includes("<b>11</b>") && !/[\u0001\u0002]/.test(all));
  for (const k of "xndrlksfj") assert.ok(all.includes(`data-fx="${k} `), "움직임 " + k);
  assert.doesNotThrow(() => new Function(all.match(/<script>([\s\S]*)<\/script>/)[1]));
  assert.ok((await make({ ...cn, height3d: true })).includes('data-fx="w '));
  assert.ok(!K.R.toSVG((await scene({ ...cn, height3d: true, graphs: true })).sc).includes("data-fx"), "그림 저장에는 표시를 넣지 않는다");
  assert.ok(!/NaN|undefined|Infinity/.test(all) && !/https?:\/\/(?!www\.w3\.org)/.test(all));
  assert.equal((await make({ ...cn, graphs: ["구성", "쏠림"] })).split("<section").length - 1, 3);
  assert.ok(plain(await make(cn)).includes("<h1>충청남도</h1>"));
  await assert.rejects(() => make({ regions: ["충청남도"], unit: "시군구" }), /그래프가 없습니다/);
  fs.writeFileSync("out/graphs-test/slides.html", all);
});
await test("SVG·PNG·PPTX 저장", async () => {
  const r = await K.renderSpec({ ...cn, graphs: true }, { out: "out/graphs-test", formats: ["svg", "png", "pptx"], name: "graphs" });
  assert.equal(r.files.length, 3);
  r.files.forEach((f) => assert.ok(fs.statSync(f).size > 1000));
});
