// 3D 높이 지도 검사
import assert from "node:assert/strict";
import fs from "node:fs";
import * as K from "./core.mjs";
const { D, stats } = K.loadData();
let count = 0;
const test = async (name, fn) => { await fn(); console.log("ok relief " + ++count + " " + name); };
const scene = async (spec) => {
  const { S, bigText } = await K.specToState(D, spec, { stats });
  return { S, sc: K.St.buildScene(D, S, K.St.createContext({ stats, bigText, emdReady: true }), 1600) };
};
const table = "지역\t값\n천안시\t100\n아산시\t50\n공주시\t0\n보령시\t-10";
const spec = { regions: ["충청남도"], unit: "시군구", hideOthers: true, data: { table, by: "값" }, height3d: true };
const idOf = (nm) => Object.keys(D.si).find((k) => D.si[k].nm === nm);

await test("높이는 0 기준으로 값에 비례하고 0·음수·빈 값은 바닥", async () => {
  const { sc } = await scene(spec), h = (nm) => sc.lift["si:" + idOf(nm)];
  assert.ok(h("천안시") > 0);
  assert.ok(Math.abs(h("아산시") / h("천안시") - 0.5) < 1e-9);
  for (const nm of ["공주시", "보령시", "서산시"]) assert.equal(h(nm), 0);
  assert.match(sc.warning, /음수/);
});
await test("어느 방향에서도 높은 면이 낮은 면보다 나중에 그려지고 화면 안에 들어온다", async () => {
  for (const yaw of [-180, -95, 0, 60, 130]) for (const tilt of [20, 85]) {
    const { sc } = await scene({ ...spec, stat: "pop", data: undefined, yaw, tilt });
    const tops = sc.polys.filter((p) => p.layer === "relief" && p.lv);
    const lifts = tops.map((p) => sc.lift[p.lv + ":" + p.id]);
    assert.deepEqual(lifts, lifts.slice().sort((a, b) => a - b));
    assert.equal(tops.length, 15);
    for (const p of sc.polys) for (const [x, y] of p.rings.flat(2)) assert.ok(x >= 0 && y >= 0 && x <= sc.width && y <= sc.height, `${yaw}/${tilt} ${p.name} ${x},${y}`);
  }
});
await test("잘못된 각도는 막고 범위를 넘으면 맞춘다", async () => {
  await assert.rejects(async () => scene({ ...spec, yaw: "왼쪽" }), /숫자/);
  const { sc } = await scene({ ...spec, yaw: 190, tilt: 5, heightScale: 99 });
  assert.deepEqual(sc.relief, { yaw: -170, tilt: 20, scale: 2, style: "block" });
});
await test("평면 지도와 타일 배치는 그대로", async () => {
  assert.equal((await scene({ ...spec, height3d: false })).sc.relief, undefined);
  assert.equal((await scene({ ...spec, layout: "네모" })).sc.relief, undefined);
});
await test("작업 저장에 방향이 남고 예전 작업 파일은 기본값으로 열린다", async () => {
  const { S } = await scene({ ...spec, yaw: 33 });
  assert.equal(K.St.mergeState(K.St.defaultState(), JSON.parse(K.St.serialize(S))).data.yaw, 33);
  assert.equal(K.St.mergeState(K.St.defaultState(), { data: { symbol: "fill" } }).data.yaw, -20);
});
await test("전후 비교는 같은 높이 기준을 쓴다", async () => {
  const two = { ...spec, data: { table: "지역\t전\t후\n천안시\t50\t100\n아산시\t50\t20", by: "전" }, compare: { before: "전", after: "후", difference: false } };
  const { sc } = await scene(two);
  const wall = (i) => { const ys = sc.polys.filter((p) => p.owner && p.owner.id === idOf("천안시") && (p.rings[0][0][0][0] < sc.width / 2) === !i).flatMap((p) => p.rings.flat(2)).map((q) => q[1]); return Math.max(...ys) - Math.min(...ys); };
  assert.ok(wall(1) > wall(0) * 1.2);
});
await test("3D 모양 다섯 가지: 지역마다 하나씩, 화면 안에, 높이는 값에 비례", async () => {
  for (const heightStyle of ["지역 기둥", "막대", "뾰족탑", "떠 있는 판", "같은 두께"]) for (const yaw of [-20, 100, 180]) {
    const { sc } = await scene({ ...spec, heightStyle, yaw }), h = (nm) => sc.lift["si:" + idOf(nm)];
    assert.equal(sc.polys.filter((p) => p.layer === "relief" && p.lv).length, 15, heightStyle);
    assert.ok(sc.polys.every((p) => p.rings.flat(2).every(([x, y]) => x >= 0 && y >= 0 && x <= sc.width && y <= sc.height)), heightStyle);
    assert.ok(Math.abs(h("아산시") / h("천안시") - (heightStyle === "같은 두께" ? 1 : 0.5)) < 1e-9);
    assert.equal(h("보령시") > 0, heightStyle === "같은 두께");
    assert.equal(!!sc.warning, heightStyle !== "같은 두께");
  }
  await assert.rejects(async () => scene({ ...spec, heightStyle: "구름" }), /3D 모양/);
});
await test("SVG·PNG·PPTX 저장", async () => {
  const r = await K.renderSpec({ ...spec, stat: "pop", data: undefined }, { out: "out/relief-test", formats: ["svg", "png", "pptx"], name: "3d" });
  assert.equal(r.files.length, 3);
  r.files.forEach((f) => assert.ok(fs.statSync(f).size > 1000));
  const svg = fs.readFileSync(r.files.find((f) => f.endsWith(".svg")), "utf8");
  assert.ok(svg.includes('id="3D 높이"') && !/NaN|Infinity|undefined/.test(svg));
});
