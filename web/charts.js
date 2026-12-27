/*
 * 데이터 분석 그래프 — 지도와 같은 표로 그래프 카드를 그려 지도 오른쪽에 붙인다. 브라우저와 Node 가 함께 쓴다.
 * 지도와 같은 scene 도형이라 SVG · PNG · PPTX 저장이 그대로 되고, PPTX 에서는 도형을 하나씩 고칠 수 있다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./render.js"), require("./datafill.js"), require("./colors.js"), require("./icons.js"));
  else root.KRMapCharts = factory(root.KRMapRender, root.KRMapData, root.KRMapColors, root.KRMapIcons);
})(typeof self !== "undefined" ? self : this, function (R, X, Cl, Ic) {
  const TYPES = [
    { id: "rank", name: "순위" },
    { id: "spread", name: "전국 속 위치" },
    { id: "relation", name: "관계 보기", fields: [["x", "가로"], ["y", "세로"], ["size", "원 크기"]] },
    { id: "change", name: "늘고 준 곳", fields: [["value", "증감 열"]] },
    { id: "mix", name: "구성 비교", list: "나눠 볼 열", max: 6 },
    { id: "share", name: "쏠림 보기", fields: [["value", "더할 열"]] },
    { id: "grid", name: "한눈 표", list: "표에 넣을 열", max: 10 },
    { id: "duel", name: "두 곳 비교", list: "비교할 열", max: 8, regions: [["a", "첫째 지역"], ["b", "둘째 지역"]] },
    { id: "icons", name: "아이콘 순위", fields: [["value", "셀 열"]], icon: true },
    { id: "people", name: "100명으로 보기", list: "나눠 볼 열", max: 5, regions: [["a", "볼 지역"]], icon: true },
    { id: "tiles", name: "숫자 카드", list: "보여 줄 열", max: 6 },
  ];
  // 지도 없이 표만으로 만드는 슬라이드(S.table)에서만 쓰는 종류
  const ALL = TYPES.concat({ id: "trend", name: "흐름 보기", fields: [["value", "볼 열"]] });
  // 내장 통계에서 처음 고르는 열. 붙여넣은 표에서는 앞쪽 숫자 열부터 쓴다
  const FIRST = {
    relation: { x: "youngR", y: "old60R", size: "pop" }, change: { value: "yoyR" }, share: { value: "pop" },
    mix: ["kidR", "youngR", "midR", "old60R"], duel: ["kidR", "youngR", "midR", "old60R"],
    icons: { value: "pop" }, people: ["kidR", "youngR", "midR", "old60R"], tiles: ["pop", "hh", "kid", "young", "mid", "old60"],
    grid: ["a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"],
  };
  const ROWS = 15; // 한 그래프에 줄로 세우는 지역 수
  const ok = (v) => typeof v === "number" && isFinite(v);

  /** ["관계 보기", {type:"구성", columns:[…]}] 또는 true → 작업 상태의 graphs */
  function parse(v, highlight, table) {
    const g = { on: [], hi: highlight || "", cols: {} };
    if (v == null || v === false) return g;
    for (const it of v === true ? TYPES.map((t) => t.id) : [].concat(v)) {
      const o = typeof it === "string" ? { type: it } : it, want = String(o.type || "").replace(/\s/g, "");
      const t = want && (table ? ALL : TYPES).find((q) => q.id === want || q.name.replace(/\s/g, "").startsWith(want));
      if (!t) throw new Error("그래프 종류를 알 수 없습니다: " + o.type + " (" + TYPES.map((q) => q.name).join(" · ") + ")");
      if (!g.on.includes(t.id)) g.on.push(t.id);
      const set = {};
      for (const [k] of (t.fields || []).concat(t.regions || [])) if (o[k] != null) set[k] = o[k];
      if (o.columns) set.list = [].concat(o.columns);
      if (o.icon) { const ic = Ic.byId(o.icon); if (!ic) throw new Error("아이콘을 알 수 없습니다: " + o.icon + " (" + Ic.ICONS.map((q) => q.name).join(" · ") + ")"); set.icon = ic.id; }
      if (Object.keys(set).length) g.cols[t.id] = set;
    }
    return g;
  }

  /** 그래프가 쓸 열: 고른 것 → 처음 값. {fields:{x:열}, list:[열], missing:못 찾은 이름} */
  function columnsOf(ds, g, type) {
    const t = ALL.find((q) => q.id === type), nums = ds.columns.filter((c) => c.kind !== "text");
    const find = (q) => nums.find((c) => c.id === q || c.name === q);
    const set = (g.cols || {})[type] || {}, first = FIRST[type] || {}, out = { fields: {}, list: [], missing: null };
    (t.fields || []).forEach(([k], i) => {
      if (set[k] === "none") return (out.fields[k] = null);
      if (set[k] && !find(set[k])) out.missing = set[k];
      out.fields[k] = find(set[k]) || find(first[k]) || (k === "size" ? null : nums[Math.min(i, nums.length - 1)]);
    });
    if (t.list) {
      if (set.list) set.list.forEach((q) => (find(q) ? out.list.push(find(q)) : (out.missing = q)));
      else out.list = first.every(find) ? first.map(find) : nums.slice(0, t.max);
      out.list = out.list.slice(0, t.max);
    }
    return out;
  }

  const wide = (s, size) => [...String(s)].reduce((a, ch) => a + (/[ㄱ-힣]/.test(ch) ? 0.95 : 0.58), 0) * size;
  const cut = (s, w, size) => { s = String(s); if (wide(s, size) <= w) return s; while (s.length > 1 && wide(s + "…", size) > w) s = s.slice(0, -1); return s + "…"; };
  const plainNum = (c, v) => (!ok(v) ? "-" : c.kind === "pct" ? (Math.round(v * 10) / 10).toFixed(1) + "%" : c.kind === "index" ? X.fmt(Math.round(v * 10) / 10) : Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + "조" : c.unit != null && Math.abs(v) >= 1e5 && Math.abs(v) < 1e6 ? +(v / 1e4).toFixed(1) + "만" : X.compact(v));
  const show = (c, v) => { const s = plainNum(c, v); return s + (c.unit && ok(v) ? (/\d$/.test(s) ? "" : " ") + c.unit : ""); };
  const median = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function ticks(lo, hi, n) {
    const raw = (hi - lo || Math.abs(hi) || 1) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    const step = (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1) * p, out = [];
    for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(+(i * step).toPrecision(12));
    return out;
  }

  const num = (s) => String(s).split(" ").map((w) => "\u0001" + w + "\u0002").join(" "); // 한 줄 결론에서 강조할 숫자
  const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };

  /** 자료 1: 지도에 보이는 지역 (분석에서 뺀 지역은 빼고) */
  function fromMap(D, S, ctx, St) {
    const ds = St.dataset(D, S, ctx), dr = ds && St.dataResult(D, S, ctx);
    if (!dr) return null;
    const excluded = new Set(S.excluded || []), recs = dr.recs, seen = {};
    const keys = [...St.visibleKeys(D, S)].filter((k) => recs[k] && !excluded.has(k));
    const feat = (k) => { const [lv, id] = k.split(":"); return D[lv][id]; };
    keys.forEach((k) => (seen[feat(k).nm] = (seen[feat(k).nm] || 0) + 1));
    return {
      ds, recs, keys, excluded, by: dr.by, numeric: dr.kind === "num", nums: dr.kind === "num" && dr.nums ? dr.nums : {},
      main: { fmt: dr.fmt || X.fmt, name: (dr.legend && dr.legend.title) || "값" },
      ramp: ((dr.legend && dr.legend.items) || []).map((i) => i.color).filter((c) => /^#[0-9a-f]{6}$/i.test(c)),
      nameOf: (k) => { const f = feat(k); return seen[f.nm] > 1 && !k.startsWith("sido:") ? R.sidoShort(D.sido[f.sido].nm) + " " + f.nm : f.nm; },
      w: { it: "곳", n: "곳", all: "지도 속 지역", each: "지역" },
    };
  }

  /**
   * 자료 2: 지도와 상관없는 표. {it: 줄 하나를 부르는 말, columns: [{name, kind, unit}], rows: [[이름, 값…]], by: 대표 열,
   * label: 자료 시점, cycle: 달 · 요일처럼 돌고 도는 줄}
   */
  function fromTable(t) {
    const columns = t.columns.map((c, i) => Object.assign({ kind: "count", unit: "" }, c, { id: c.name, get: (r) => r[i + 1] }));
    const by = columns.find((c) => c.name === t.by) || columns[0], keys = t.rows.map((_, i) => "row:" + i), recs = {}, nums = {};
    keys.forEach((k, i) => { recs[k] = t.rows[i]; nums[k] = by.get(t.rows[i]); });
    return { ds: { columns }, recs, keys, by: by.id, numeric: true, nums, main: { fmt: (v) => show(by, v), name: by.name }, ramp: [], nameOf: (k) => String(recs[k][0]), w: { it: t.it, n: "개 " + t.it, all: t.it, each: t.it } };
  }

  /**
   * 지도 장면 오른쪽에 그래프 카드를 붙인다. u: 지도 폭 1600 을 1 로 본 배율
   * bare: 테두리와 제목 없이 그래프 하나만 그리고 제목 · 한 줄 결론은 sc.card 에 담는다 (HTML 슬라이드용)
   */
  function decorate(sc, D, S, ctx, St, u, bare) {
    const g = S.graphs || {}, on = (S.table ? ALL : TYPES).filter((t) => (g.on || []).includes(t.id));
    const src = !on.length ? null : S.table ? fromTable(S.table) : fromMap(D, S, ctx, St);
    if (!src) return sc;

    // 1) 자료
    const { ds, recs, keys, nums, main, nameOf, w: W } = src;
    const keyOf = (q) => (keys.includes(q) ? q : S.table ? keys.find((k) => nameOf(k) === q) : undefined); // 표는 이름으로 고른다
    const valued = keys.filter((k) => ok(nums[k])).sort((a, b) => nums[b] - nums[a]);
    const target = S.mode === "around" ? S.target.lv + ":" + S.target.id : "";
    const hi = [keyOf(g.hi), target, valued[0], keys[0]].find((k) => k && keys.includes(k));
    const val = (c, k) => { const v = c.get(recs[k]); return ok(v) ? v : null; };
    // 강조 지역은 순위 밖이어도 늘 보이게
    const top = (list, n) => { const out = list.slice(0, n); if (list.length > n && !out.includes(hi) && list.includes(hi)) out[n - 1] = hi; return out; };

    // 2) 색: 지도 색 단계에서 가장 진한 색을 강조로
    const panel = sc.bg || "#FFFFFF", dark = Cl.isDark(panel), ink = dark ? "#F1F3F5" : "#1E2633";
    const ramp = src.ramp;
    const accent = !dark && src.numeric && ramp.length > 2 ? ramp[ramp.length - 1] : S.colors.target;
    const soft = R.mix(accent, panel, 0.55), faint = R.mix(accent, panel, 0.86), muted = R.mix(ink, panel, 0.38), hair = R.mix(ink, panel, 0.88);
    const lum = (c) => Cl.hexToRgb(c).reduce((a, v, i) => a + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), 0);
    const on2 = (fill) => (1.05 / (lum(fill) + 0.05) >= (lum(fill) + 0.05) / (lum("#1E2633") + 0.05) ? "#FFFFFF" : "#1E2633"); // 더 또렷한 쪽
    const UP = "#C23A2E", DOWN = "#1F56B3"; // 증감 색은 지도의 증감 범례와 같다

    // 3) 그리는 도구. 도형은 그린 순서대로 겹친다
    // fx: HTML 슬라이드의 움직임. "종류 기다림(ms) [기준점]" — x 막대, n 숫자, d 점, r 떨어지는 점, l 선, k 칸, s 도형, f 나타남
    const FS = 15 * u, ROW = 25 * u, out = { polys: [], lines: [], texts: [] };
    const box = (name, x, y, w, h, fill, extra) => { if (w > 0 && h > 0) out.polys.push(Object.assign({ name: "그래프 " + name, rings: [[[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]], fill, stroke: null, width: 0, group: "annotation" }, extra)); };
    const dot = (name, cx, cy, r, fill, extra) => out.polys.push(Object.assign({ name: "그래프 " + name, rings: [[Array.from({ length: 32 }, (_, i) => [cx + r * Math.cos((i * Math.PI) / 16), cy + r * Math.sin((i * Math.PI) / 16)])]], circle: { cx, cy, r }, fill, stroke: panel, width: 1 * u, group: "annotation" }, extra));
    const line = (pts, stroke, width, fx) => out.lines.push({ lines: [pts], stroke, width, group: "annotation", fx });
    const text = (s, x, y, o) => out.texts.push(Object.assign({ text: String(s), x, y, size: FS, weight: 500, fill: ink, anchor: "start", role: "heading" }, o));
    const nameCol = (list) => Math.max(...list.map((k) => wide(nameOf(k), FS))) + 12 * u;
    const rowName = (k, x, y) => text(nameOf(k), x, y, { anchor: "end", weight: k === hi ? 700 : 500, fill: k === hi ? ink : muted });

    /** 아이콘 하나. part(0~1)만큼 왼쪽부터 칠한다 */
    const icon = (name, ic, x, y, size, fill, part, fx) => {
      let rings = ic.rings.map((r) => { const out = []; for (let i = 0; i < r.length; i += 2) out.push([x + (r[i] * size) / 256, y + (r[i + 1] * size) / 256]); return out; });
      if (part < 1) rings = rings.map((r) => R.clipRing(r, x, y, x + size * part, y + size)).filter((r) => r && r.length > 2);
      if (rings.length) out.polys.push({ name: "그래프 " + name, rings: [rings], fill, stroke: null, width: 0, group: "annotation", fx });
    };
    const iconOf = (type, col) => Ic.byId(((g.cols || {})[type] || {}).icon) || pickIcon(col);
    const pickIcon = (col) => Ic.match(col.name) || Ic.byId(col.unit === "원" ? "money" : S.table && col.unit !== "명" && !/인구|사람|[인명]원|회원|방문/.test(col.name) ? "chart-bar" : "person");
    const plain = (s) => s.replace(/\s*(인구|비율|티켓)$/, "");

    /** 가로 막대 줄. 음수가 있으면 0 을 가운데 두고 양쪽으로 */
    function bars(list, get, fmt, color) {
      return { h: Math.max(8 * ROW, list.length * ROW), draw(x, y, w, h) {
        const vs = list.map(get), lo = Math.min(0, ...vs), up = Math.max(0, ...vs), lab = Math.max(...vs.map((v) => wide(fmt(v), FS))) + 10 * u;
        const nx = x + nameCol(list), x0 = nx + (lo < 0 ? lab : 0), span = x + w - lab - x0, at = (v) => x0 + (span * (v - lo)) / (up - lo || 1), rh = h / list.length;
        list.forEach((k, i) => {
          const v = vs[i], cy = y + rh * (i + 0.5), bh = Math.min(rh * 0.66, 24 * u);
          rowName(k, nx - 12 * u, cy);
          box(nameOf(k), Math.min(at(0), at(v)), cy - bh / 2, Math.abs(at(v) - at(0)), bh, color(k, v), { fx: `x ${i * 55} ${at(0).toFixed(1)}` });
          text(fmt(v), at(v) + (v < 0 ? -6 : 6) * u, cy, { anchor: v < 0 ? "end" : "start", weight: k === hi ? 700 : 500, fill: k === hi ? ink : muted, fx: `n ${i * 55}` });
        });
        if (lo < 0) box("기준선", at(0) - 0.5 * u, y, 1 * u, h, muted);
      } };
    }

    const make = {
      rank() {
        if (valued.length < 2) return { msg: "숫자로 색칠하면 순위가 나옵니다." };
        const list = top(valued, ROWS);
        const a = valued[0], z = valued[valued.length - 1], times = nums[z] > 0 ? nums[a] / nums[z] : 0;
        return Object.assign({ say: `값이 가장 큰 ${josa(W.it, "은", "는")} ${nameOf(a)} ${num(main.fmt(nums[a]))}, ` + (times >= 1.5 ? `${nameOf(z)}의 ${num(times.toFixed(1))}배입니다` : `가장 작은 ${josa(W.it, "은", "는")} ${nameOf(z)} ${num(main.fmt(nums[z]))}입니다`), sub: main.name + (list.length < valued.length ? ` · ${valued.length}${W.n} 가운데 ${list.length}${W.n}` : "") }, bars(list, (k) => nums[k], main.fmt, (k) => (k === hi ? accent : soft)));
      },
      spread() {
        if (valued.length < 2) return { msg: "숫자로 색칠하면 값이 퍼진 모습이 나옵니다." };
        const lvs = new Set(keys.map((k) => k.split(":")[0])), mine = new Set(St.visibleKeys(D, S));
        const rest = Object.keys(recs).filter((k) => lvs.has(k.split(":")[0]) && !mine.has(k) && !src.excluded.has(k)).map((k) => X.valueOf(ds, recs[k], src.by)).filter(ok);
        const lanes = [{ name: `지도 속 ${valued.length}곳`, v: valued.map((k) => nums[k]), c: soft }].concat(rest.length ? [{ name: `그 외 ${rest.length}곳`, v: rest, c: R.mix(ink, panel, 0.74) }] : []);
        return { say: `지도 속 지역의 중앙값은 ${num(main.fmt(median(lanes[0].v)))}` + (rest.length ? `, 전국 나머지 지역은 ${num(main.fmt(median(rest)))}입니다` : "입니다"), sub: main.name + " · 세로줄은 중앙값", h: 330 * u, draw(x, y, w, h) {
          const all = lanes.flatMap((l) => l.v), lo = Math.min(...all), up = Math.max(...all), at = (v) => x + 12 * u + ((w - 24 * u) * (v - lo)) / (up - lo || 1), lh = (h - 26 * u) / lanes.length;
          for (const t of ticks(lo, up, 5)) { box("눈금", at(t), y, 0.8 * u, h - 24 * u, hair); text(main.fmt(t), at(t), y + h - 8 * u, { size: FS * 0.86, fill: muted, anchor: "middle" }); }
          lanes.forEach((l, li) => {
            const y0 = y + lh * li, mid = y0 + lh * 0.6;
            // 같은 자리에 몰린 점은 위아래로 쌓고, 넘치면 점을 줄인다
            let r = 6 * u, bins;
            for (; ; r *= 0.85) { bins = {}; for (const v of l.v) { const b = Math.round(at(v) / (2 * r)); bins[b] = (bins[b] || 0) + 1; } if (Math.max(...Object.values(bins)) * 2 * r <= lh * 0.72 || r < 1 * u) break; }
            const used = {}, wait = (v) => Math.round(li * 260 + (700 * (v - lo)) / (up - lo || 1));
            const place = (v) => { const b = Math.round(at(v) / (2 * r)), n = (used[b] = (used[b] || 0) + 1) - 1; return [at(v), mid + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 2 * r]; };
            text(l.name, x, y0 + 12 * u, { weight: 600, fill: li ? muted : ink });
            const m = median(l.v);
            box("중앙값", at(m) - 1 * u, mid - lh * 0.36, 2 * u, lh * 0.72, li ? muted : accent, { fx: "f 1100" });
            text(main.fmt(m), x + w, y0 + 12 * u, { anchor: "end", weight: 600, fill: li ? muted : ink, fx: "n 500" });
            if (!li && ok(nums[hi])) { const p = place(nums[hi]); valued.filter((k) => k !== hi).forEach((k) => dot(nameOf(k), ...place(nums[k]), r, l.c, { fx: "r " + wait(nums[k]) })); dot(nameOf(hi), p[0], p[1], r * 1.25, accent, { fx: "r " + (wait(nums[hi]) + 350) }); const tw = wide(nameOf(hi), FS) / 2, near = Math.max(...Object.keys(used).filter((b) => Math.abs(b * 2 * r - p[0]) <= tw + r).map((b) => used[b])); text(nameOf(hi), Math.min(x + w - tw, Math.max(x + tw, p[0])), mid - Math.ceil((near - 1) / 2) * 2 * r - r * 1.25 - FS * 0.8, { fx: "f 1500", weight: 700, anchor: "middle", halo: true, haloColor: panel }); }
            else l.v.forEach((v) => dot(l.name, ...place(v), r, l.c, { stroke: null, width: 0, fx: "r " + wait(v) }));
          });
        } };
      },
      relation(c) {
        const { x: cx, y: cy, size: cs } = c.fields, list = keys.filter((k) => val(cx, k) != null && val(cy, k) != null);
        if (cx === cy) return { msg: "가로와 세로에 서로 다른 열을 골라 주세요." };
        if (list.length < 3) return { msg: "두 값이 모두 있는 지역이 세 곳 이상이어야 합니다." };
        const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length, xs = list.map((k) => val(cx, k)), ys = list.map((k) => val(cy, k)), mx = avg(xs), my = avg(ys);
        const cor = xs.reduce((s, v, i) => s + (v - mx) * (ys[i] - my), 0) / (Math.sqrt(xs.reduce((s, v) => s + (v - mx) ** 2, 0) * ys.reduce((s, v) => s + (v - my) ** 2, 0)) || 1);
        // 상관계수 0.5 이상이고 여덟 곳은 되어야 경향을 말한다
        const say = list.length < 8 || Math.abs(cor) < 0.5 ? `${josa(cx.name, "과", "와")} ${cy.name} 사이에 뚜렷한 경향은 보이지 않습니다` : `${josa(cx.name, "이", "가")} 높은 ${W.it}일수록 ${josa(cy.name, "은", "는")} ${cor < 0 ? "낮은" : "높은"} 편입니다`;
        return { say, sub: `가로 ${cx.name} · 세로 ${cy.name}` + (cs ? ` · 원 크기 ${cs.name}` : ""), h: 375 * u, draw(x, y, w, h) {
          const vx = list.map((k) => val(cx, k)), vy = list.map((k) => val(cy, k)), big = cs ? Math.max(...list.map((k) => Math.max(0, val(cs, k) || 0))) : 0;
          const rMax = Math.min(30, Math.max(9, 110 / Math.sqrt(list.length))) * u, rad = (k) => (big ? Math.max(2.5 * u, rMax * Math.sqrt(Math.max(0, val(cs, k) || 0) / big)) : 6 * u);
          const range = (a) => { const lo = Math.min(...a), up = Math.max(...a), e = (up - lo || Math.abs(up) || 1) * 0.1; return [lo - e, up + e]; };
          const [x0, x1] = range(vx), [y0, y1] = range(vy), left = x + 54 * u, bot = y + h - 26 * u;
          const at = (k) => [left + ((x + w - left) * (val(cx, k) - x0)) / (x1 - x0), bot - ((bot - y) * (val(cy, k) - y0)) / (y1 - y0)];
          for (const t of ticks(y0, y1, 5)) { const py = bot - ((bot - y) * (t - y0)) / (y1 - y0); box("눈금", left, py, x + w - left, 0.8 * u, hair); text(show(cy, t), left - 8 * u, py, { size: FS * 0.86, fill: muted, anchor: "end" }); }
          for (const t of ticks(x0, x1, 6)) text(show(cx, t), left + ((x + w - left) * (t - x0)) / (x1 - x0), bot + 16 * u, { size: FS * 0.86, fill: muted, anchor: "middle" });
          const order = list.slice().sort((a, b) => rad(b) - rad(a));
          const step = Math.min(70, 1000 / order.length);
          order.forEach((k, i) => dot(nameOf(k), ...at(k), rad(k), k === hi ? accent : soft, { fillOpacity: 0.86, fx: "d " + Math.round(i * step) }));
          const placed = [];
          for (const k of [hi].concat(order.filter((q) => q !== hi)).filter((q) => list.includes(q))) {
            const [px, py] = at(k), r = rad(k), tw = wide(nameOf(k), FS * 0.92) / 2, th = FS * 0.55;
            const spot = [[px + r + 5 * u + tw, py], [px - r - 5 * u - tw, py], [px, py - r - 5 * u - th], [px, py + r + 5 * u + th]].find(([a, b]) => a - tw >= left && a + tw <= x + w && b - th >= y && b + th <= bot &&
              !placed.some((q) => a - tw < q[2] && a + tw > q[0] && b - th < q[3] && b + th > q[1]) && !order.some((q) => { const p = at(q), s = rad(q) * 0.8; return q !== k && a - tw < p[0] + s && a + tw > p[0] - s && b - th < p[1] + s && b + th > p[1] - s; }));
            if (!spot) continue; // 놓을 자리가 없으면 이름을 뺀다
            placed.push([spot[0] - tw, spot[1] - th, spot[0] + tw, spot[1] + th]);
            text(nameOf(k), spot[0], spot[1], { fx: "f " + Math.round(order.indexOf(k) * step + 350), size: FS * 0.92, anchor: "middle", weight: k === hi ? 700 : 500, fill: k === hi ? ink : muted });
          }
        } };
      },
      change(c) {
        const col = c.fields.value, list = keys.filter((k) => val(col, k) != null).sort((a, b) => val(col, b) - val(col, a));
        if (list.length < 2) return { msg: "값이 있는 지역이 두 곳 이상이어야 합니다." };
        const many = list.length > 20, pick = many ? list.slice(0, 10).concat(list.slice(-10)) : list, plus = list.filter((k) => val(col, k) > 0).length, minus = list.filter((k) => val(col, k) < 0).length;
        return Object.assign({ say: `${list.length}${W.n} 가운데 ${num(plus)}${josa(W.n, "이", "가")} 늘고 ${num(minus)}${josa(W.n, "이", "가")} 줄었습니다`, sub: `${col.name} · 늘어난 ${W.it} ${plus} · 줄어든 ${W.it} ${minus}` + (many ? " · 위아래 10곳씩" : "") }, bars(pick, (k) => val(col, k), (v) => (v > 0 ? "+" : "") + show(col, v), (k, v) => (v < 0 ? DOWN : UP)));
      },
      mix(c) {
        const cols = c.list, sum = (k) => cols.reduce((a, q) => a + (val(q, k) || 0), 0);
        if (cols.length < 2) return { msg: "나눠 볼 열을 두 개 이상 골라 주세요." };
        if (keys.some((k) => cols.some((q) => val(q, k) < 0))) return { msg: "음수가 있는 열은 구성으로 나눌 수 없습니다." };
        const last = cols[cols.length - 1], part = (q, k) => (val(q, k) || 0) / sum(k);
        const all = keys.filter((k) => sum(k) > 0).sort((a, b) => part(last, b) - part(last, a)), list = top(all, ROWS);
        if (!list.length) return { msg: "합계가 0보다 큰 지역이 없습니다." };
        const shade = cols.map((_, i) => R.mix(accent, panel, 0.84 * (1 - i / (cols.length - 1))));
        return { say: `${last.name.replace(/\s*비율$/, "")} 비중이 가장 큰 ${josa(W.it, "은", "는")} ${nameOf(all[0])}, ${num(Math.round(part(last, all[0]) * 100))}%입니다`, sub: `고른 열의 합을 100%로 본 비중` + (list.length < all.length ? ` · ${all.length}${W.n} 가운데 ${list.length}${W.n}` : ""), h: 30 * u + Math.max(8, list.length) * ROW, draw(x, y, w, h) {
          let lx = x; const lw = w / cols.length;
          cols.forEach((q, i) => { box("범례 " + q.name, lx, y + 2 * u, 13 * u, 13 * u, shade[i]); text(cut(q.name, lw - 24 * u, FS * 0.9), lx + 18 * u, y + 9 * u, { size: FS * 0.9, fill: muted }); lx += lw; });
          const nx = x + nameCol(list), y0 = y + 30 * u, rh = (h - 30 * u) / list.length;
          list.forEach((k, i) => {
            const cy = y0 + rh * (i + 0.5), bh = Math.min(rh * 0.76, 26 * u);
            rowName(k, nx - 12 * u, cy);
            let px = nx;
            cols.forEach((q, j) => {
              const bw = (x + w - nx) * part(q, k), s = Math.round(part(q, k) * 100) + "%";
              box(nameOf(k) + " " + q.name, px, cy - bh / 2, bw, bh, shade[j], { stroke: panel, width: 1 * u, fx: `x ${i * 55} ${nx.toFixed(1)}` });
              if (bw > wide(s, FS * 0.86) + 6 * u) text(s, px + bw / 2, cy, { fx: "f " + (i * 55 + 450), size: FS * 0.86, anchor: "middle", fill: on2(shade[j]), weight: k === hi ? 700 : 500 });
              px += bw;
            });
          });
        } };
      },
      share(c) {
        const col = c.fields.value, all = keys.filter((k) => val(col, k) > 0).sort((a, b) => val(col, b) - val(col, a)), total = all.reduce((a, k) => a + val(col, k), 0);
        if (col.kind !== "count") return { msg: "비율은 더할 수 없습니다. 인구처럼 개수인 열을 골라 주세요." };
        if (keys.some((k) => val(col, k) < 0)) return { msg: "음수가 있는 열은 더해서 볼 수 없습니다." };
        if (all.length < 2) return { msg: "0보다 큰 값이 두 곳 이상 있어야 합니다." };
        let acc = 0; const cum = all.map((k) => (acc += val(col, k)) / total), need = cum.findIndex((v) => v >= 0.8 - 1e-9) + 1, list = all.slice(0, ROWS);
        return { say: `${all.length}${W.n} 가운데 ${num(need)}${W.n}에 전체의 ${num(Math.round(cum[need - 1] * 100))}%가 모여 있습니다`, sub: `${col.name} · 큰 ${W.it}부터 ${need}${josa(W.n, "이", "가")} 전체의 ${Math.round(cum[need - 1] * 100)}%` + (list.length < all.length ? ` · ${list.length}${W.n}까지 표시` : ""), h: 26 * u + Math.max(8, list.length) * ROW, draw(x, y, w, h) {
          const nx = x + nameCol(list), span = x + w - nx - 44 * u, at = (p) => nx + span * p, rh = (h - 26 * u) / list.length;
          for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) { box("눈금", at(t), y, (t === 0.8 ? 1.6 : 0.8) * u, h - 24 * u, t === 0.8 ? muted : hair); text(t * 100 + "%", at(t), y + h - 9 * u, { size: FS * 0.86, fill: t === 0.8 ? ink : muted, anchor: "middle" }); }
          const pts = list.map((k, i) => [at(cum[i]), y + rh * (i + 0.5)]);
          let run = 0; // 선이 지나갈 때 점이 켜진다
          const far = pts.map((p, i) => (run += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0)), when = (i) => Math.round(500 + (1100 * far[i]) / (run || 1));
          list.forEach((k, i) => { const cy = pts[i][1], bh = Math.min(rh * 0.66, 24 * u); rowName(k, nx - 12 * u, cy); box(nameOf(k), nx, cy - bh / 2, (span * val(col, k)) / total, bh, i < need ? accent : soft, { fx: `x ${i * 40} ${nx.toFixed(1)}` }); });
          line(pts, muted, 1.6 * u, "l 500");
          pts.forEach((p, i) => { dot("누적 " + nameOf(list[i]), p[0], p[1], 3.4 * u, ink, { fx: "d " + when(i) }); text(Math.round(cum[i] * 100) + "%", p[0] + 9 * u, p[1], { fx: "f " + when(i), size: FS * 0.86, fill: muted, halo: true, haloColor: panel }); });
        } };
      },
      grid(c) {
        const cols = c.list, share = cols.every((q) => q.kind === "count") && cols.length > 1, same = share || cols.every((q) => q.kind === "pct");
        if (!cols.length) return { msg: "표에 넣을 열을 골라 주세요." };
        const get = (q, k) => { const v = val(q, k); if (!share || v == null) return v; const s = cols.reduce((a, p) => a + (val(p, k) || 0), 0); return s > 0 ? (v / s) * 100 : null; };
        const list = top(valued.length ? valued : keys, 20), nm = (s) => s.replace(/\s*(인구|비율)$/, "");
        const range = (qs) => { const v = qs.flatMap((q) => list.map((k) => get(q, k))).filter(ok); return [Math.min(...v), Math.max(...v)]; }, whole = same && range(cols);
        let best = null;
        if (same) for (const k of list) for (const q of cols) { const v = get(q, k); if (ok(v) && (!best || v > best.v)) best = { v, k, q }; }
        return { say: best ? `가장 진한 칸은 ${nameOf(best.k)} ${nm(best.q.name)}, ${num(best.v.toFixed(1))}%입니다` : `${S.table ? list.length + "개 " + W.it : `지역 ${list.length}곳`}의 ${cols.length}가지 값을 한눈에 봅니다`, sub: (share ? W.each + "마다 고른 열의 합을 100%로 본 비중(%)" : same ? "단위 %" : "열마다 가장 큰 값이 가장 진함") + (list.length < keys.length ? ` · ${keys.length}${W.n} 가운데 ${list.length}${W.n}` : ""), h: 24 * u + Math.max(8, list.length) * ROW, draw(x, y, w, h) {
          const nx = x + nameCol(list), cw = (x + w - nx) / cols.length, rh = (h - 24 * u) / list.length;
          cols.forEach((q, j) => {
            const [lo, up] = whole || range([q]), px = nx + cw * j;
            text(cut(nm(q.name), cw - 4 * u, FS * 0.86), px + cw / 2, y + 9 * u, { size: FS * 0.86, fill: muted, anchor: "middle" });
            list.forEach((k, i) => {
              const v = get(q, k), fill = v == null ? hair : R.mix(panel, accent, 0.06 + (0.88 * (v - lo)) / (up - lo || 1)), py = y + 24 * u + rh * i;
              box(nameOf(k) + " " + q.name, px + 1.5 * u, py + 1.5 * u, cw - 3 * u, rh - 3 * u, fill, { fx: "k " + (i + j) * 45 });
              text(v == null ? "-" : same ? v.toFixed(1) : show(q, v), px + cw / 2, py + rh / 2, { fx: "f " + ((i + j) * 45 + 180), size: FS * 0.84, anchor: "middle", fill: on2(fill), weight: k === hi ? 700 : 500 });
            });
          });
          list.forEach((k, i) => rowName(k, nx - 12 * u, y + 24 * u + rh * (i + 0.5)));
        } };
      },
      duel(c) {
        const cols = c.list, set = (g.cols || {}).duel || {}, full = keys.filter((k) => cols.every((q) => val(q, k) != null));
        if (cols.length < 3) return { msg: "비교할 열을 세 개 이상 골라 주세요." };
        if (full.length < 2) return { msg: "고른 열의 값이 모두 있는 지역이 두 곳 이상이어야 합니다." };
        if (full.some((k) => cols.some((q) => val(q, k) < 0))) return { msg: "음수가 있는 열은 비교할 수 없습니다." };
        const order = valued.filter((k) => full.includes(k)), a = full.includes(keyOf(set.a)) ? keyOf(set.a) : full.includes(hi) ? hi : full[0];
        const b = full.includes(keyOf(set.b)) && keyOf(set.b) !== a ? keyOf(set.b) : order.slice().reverse().concat(full).find((k) => k !== a);
        const same = cols.every((q) => q.kind === "pct"), most = (qs) => Math.max(...qs.flatMap((q) => (same ? [a, b] : full).map((k) => val(q, k)))) || 1, whole = same && most(cols), B = "#E0822B";
        const gap = (q) => Math.abs(val(q, a) - val(q, b)) / (whole || most([q])), far = cols.reduce((m, q) => (gap(q) > gap(m) ? q : m));
        return { say: gap(far) > 0 ? `${josa(nameOf(a), "과", "와")} ${nameOf(b)}의 차이가 가장 큰 항목은 ${far.name}입니다` : `${josa(nameOf(a), "과", "와")} ${josa(nameOf(b), "은", "는")} 고른 값이 모두 같습니다`, sub: same ? "바깥쪽일수록 큰 비율" : `축마다 ${S.table ? W.all : "지도"} 속 가장 큰 값이 바깥 끝`, h: 375 * u, draw(x, y, w, h) {
          const cx = x + w / 2, cy = y + 24 * u + (h - 24 * u) / 2, r = (h - 24 * u) / 2 - 40 * u, dir = (i) => [Math.sin((2 * Math.PI * i) / cols.length), -Math.cos((2 * Math.PI * i) / cols.length)];
          let lx = x;
          for (const [k, col] of [[a, accent], [b, B]]) { box("범례 " + nameOf(k), lx, y + 2 * u, 13 * u, 13 * u, col); text(nameOf(k), lx + 18 * u, y + 9 * u, { weight: 700 }); lx += wide(nameOf(k), FS) + 46 * u; }
          for (const s of [0.25, 0.5, 0.75, 1]) { const p = cols.map((_, i) => [cx + dir(i)[0] * r * s, cy + dir(i)[1] * r * s]); line(p.concat([p[0]]), hair, 1 * u); }
          cols.forEach((q, i) => {
            const [dx, dy] = dir(i), tx = cx + dx * (r + 14 * u), ty = cy + dy * (r + 24 * u), anchor = Math.abs(dx) < 0.2 ? "middle" : dx > 0 ? "start" : "end";
            line([[cx, cy], [cx + dx * r, cy + dy * r]], hair, 1 * u);
            const room = anchor === "middle" ? w / 2 : anchor === "start" ? x + w - tx : tx - x;
            text(cut(q.name, room, FS * 0.92), tx, ty - 9 * u, { size: FS * 0.92, anchor, weight: 600 });
            text(`${show(q, val(q, a))} · ${show(q, val(q, b))}`, tx, ty + 9 * u, { size: FS * 0.86, anchor, fill: muted });
          });
          for (const [k, col] of [[b, B], [a, accent]]) {
            const fx = `s ${k === b ? 100 : 650} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
            const p = cols.map((q, i) => { const s = val(q, k) / (whole || most([q])); return [cx + dir(i)[0] * r * s, cy + dir(i)[1] * r * s]; });
            out.polys.push({ name: "그래프 " + nameOf(k), rings: [[p]], fill: col, fillOpacity: 0.18, stroke: col, width: 2.4 * u, group: "annotation", fx });
            p.forEach((q) => dot(nameOf(k), q[0], q[1], 3.6 * u, col, { fx }));
          }
        } };
      },
      icons(c) {
        const col = c.fields.value, all = keys.filter((k) => val(col, k) != null).sort((a, b) => val(col, b) - val(col, a)), list = top(all, 10);
        if (all.length < 2) return { msg: "값이 있는 지역이 두 곳 이상이어야 합니다." };
        if (all.some((k) => val(col, k) < 0)) return { msg: "음수가 있는 열은 아이콘으로 셀 수 없습니다." };
        const max = val(col, all[0]), z = all[all.length - 1], ic = iconOf("icons", col);
        if (!max) return { msg: "0보다 큰 값이 있어야 합니다." };
        // 가장 긴 줄이 아이콘 열여섯 개를 넘지 않게, 하나의 몫을 1 · 2 · 5 로 끝나는 수로
        const raw = max / 16, p10 = Math.pow(10, Math.floor(Math.log10(raw))), one = [1, 2, 5, 10].map((q) => +(q * p10).toPrecision(3)).find((q) => q >= raw * 0.999);
        return { say: `가장 많은 ${josa(W.it, "은", "는")} ${nameOf(all[0])} ${num(show(col, max))}, ` + (val(col, z) > 0 && max / val(col, z) >= 1.5 ? `${nameOf(z)}의 ${num((max / val(col, z)).toFixed(1))}배입니다` : `가장 적은 ${josa(W.it, "은", "는")} ${nameOf(z)} ${num(show(col, val(col, z)))}입니다`), sub: `${col.name} · 아이콘 하나가 ${show(col, one)}` + (list.length < all.length ? ` · ${all.length}${W.n} 가운데 ${list.length}${W.n}` : ""), h: Math.max(6, list.length) * 37 * u, draw(x, y, w, h) {
          const nx = x + nameCol(list), lab = Math.max(...list.map((k) => wide(show(col, val(col, k)), FS))) + 12 * u, rh = h / list.length, size = Math.min(rh * 0.88, 36 * u, (x + w - lab - nx) / Math.ceil(max / one - 1e-9));
          list.forEach((k, i) => {
            const n = val(col, k) / one, cells = Math.ceil(n - 1e-9), cy = y + rh * (i + 0.5);
            rowName(k, nx - 12 * u, cy);
            for (let j = 0; j < cells; j++) {
              const part = Math.min(1, n - j), at = [nx + j * size, cy - size / 2, size], fx = `j ${i * 60 + j * 55}`;
              if (part < 0.999) icon(nameOf(k), ic, ...at, faint, 1, fx);
              icon(nameOf(k), ic, ...at, k === hi ? accent : soft, part, fx);
            }
            text(show(col, val(col, k)), nx + cells * size + 8 * u, cy, { weight: k === hi ? 700 : 500, fill: k === hi ? ink : muted, fx: `n ${i * 60 + cells * 55}` });
          });
        } };
      },
      people(c) {
        const cols = c.list, set = (g.cols || {}).people || {}, a = keyOf(set.a) || hi, vs = cols.map((q) => val(q, a) || 0), sum = vs.reduce((s, v) => s + v, 0);
        if (cols.length < 2) return { msg: "나눠 볼 열을 두 개 이상 골라 주세요." };
        if (vs.some((v) => v < 0)) return { msg: "음수가 있는 열은 나눠 볼 수 없습니다." };
        if (!sum) return { msg: `${nameOf(a)}에는 합계가 0보다 큰 값이 없습니다.` };
        // 반올림해도 꼭 100이 되게, 소수점 아래가 큰 것부터 하나씩 채운다
        const exact = vs.map((v) => (v / sum) * 100), cnt = exact.map(Math.floor);
        exact.map((v, i) => [v - cnt[i], i]).sort((p, q) => q[0] - p[0]).slice(0, 100 - cnt.reduce((s, v) => s + v, 0)).forEach(([, i]) => cnt[i]++);
        const own = Ic.byId(set.icon), ic = own || Ic.byId("person"), human = /^(person|baby|student|users-three|wheelchair)$/.test(ic.id), unit = human ? "명" : ic.id === "ticket" ? "장" : "칸";
        const big = cnt.indexOf(Math.max(...cnt)), shade = cols.map((_, i) => (i === big ? accent : R.mix(accent, panel, 0.8 - (0.4 * i) / cols.length)));
        return { say: `${josa(nameOf(a), "은", "는")} 100${unit} 가운데 ${num(cnt[big])}${josa(unit, "이", "가")} ${plain(cols[big].name)}입니다`, sub: `${nameOf(a)} · 고른 열의 합을 100${josa(unit, "으로", "로")} 본 수`, h: 375 * u, draw(x, y, w, h) {
          const size = Math.min(h / 10, (w * 0.6) / 10);
          let k = 0;
          cols.forEach((q, i) => { for (let n = 0; n < cnt[i]; n++, k++) icon(plain(q.name), ic, x + (k % 10) * size + size * 0.04, y + Math.floor(k / 10) * size + size * 0.04, size * 0.92, shade[i], 1, `j ${k * 13}`); });
          const lx = x + size * 10 + 32 * u, rh = (size * 10) / cols.length;
          let run = 0;
          cols.forEach((q, i) => {
            const cy = y + rh * (i + 0.5), wait = (run += cnt[i]) * 13, s = Math.min(34 * u, rh * 0.5);
            box("범례 " + q.name, lx, cy - rh * 0.36, 4 * u, rh * 0.72, shade[i], { fx: "f " + wait });
            text(cnt[i] + unit, lx + 16 * u, cy - s * 0.34, { size: s, weight: 700, fill: i === big ? accent : ink, fx: "n " + wait });
            text(cut(plain(q.name), x + w - lx - 16 * u, FS), lx + 16 * u, cy + s * 0.55, { fill: muted, fx: "f " + wait });
          });
        } };
      },
      tiles(c) {
        const cols = c.list, rows = cols.map((q) => { const vs = keys.map((k) => val(q, k)).filter(ok); return { q, n: vs.length, v: !vs.length ? null : q.kind === "count" ? vs.reduce((s, v) => s + v, 0) : median(vs) }; });
        if (!cols.length) return { msg: "보여 줄 열을 골라 주세요." };
        const first = rows.find((r) => r.v != null), how = (r) => (r.q.kind === "count" ? "합계" : "중앙값");
        if (!first) return { msg: "고른 열에 값이 없습니다." };
        const across = cols.length > 4 ? 3 : Math.min(2, cols.length), down = Math.ceil(cols.length / across);
        return { say: `${first.n}${W.n}의 ${first.q.name} ${how(first)}${how(first) === "합계" ? "는" : "은"} ${num(show(first.q, first.v))}입니다`, sub: rows.every((r) => r.q.kind === "count") ? josa(W.all, "을", "를") + " 모두 더한 값" : "개수는 합계, 비율과 지수는 중앙값", h: Math.max(180, down * 172) * u, draw(x, y, w, h) {
          const cw = w / across, rh = h / down;
          rows.forEach((r, i) => {
            const px = x + cw * (i % across), py = y + rh * Math.floor(i / across), wait = i * 160, room = cw - 14 * u;
            if (i >= across) box("구분선", px, py, room, 1 * u, hair);
            icon(r.q.name, pickIcon(r.q), px, py + 16 * u, 58 * u, i ? soft : accent, 1, "j " + wait);
            const s = show(r.q, r.v), big = Math.min(36 * u, (36 * u * room) / wide(s, 36 * u));
            text(s, px, py + 100 * u, { size: big, weight: 700, fill: i ? ink : accent, fx: "n " + (wait + 150) });
            text(cut(r.q.name, room, FS), px, py + 134 * u, { fill: muted, fx: "f " + (wait + 200) });
          });
        } };
      },
    };

    // 시간 순서로 세운 기둥. 표의 줄 순서를 그대로 쓴다
    make.trend = (c) => {
      const col = c.fields.value, list = keys.filter((k) => val(col, k) != null), cyc = S.table.cycle;
      if (list.length < 2) return { msg: "값이 있는 줄이 두 개 이상이어야 합니다." };
      if (list.some((k) => val(col, k) < 0)) return { msg: "음수가 있는 열은 기둥으로 세울 수 없습니다." };
      const order = list.slice().sort((a, b) => val(col, b) - val(col, a)), most = order[0], least = order[order.length - 1], max = val(col, most);
      if (!max) return { msg: "0보다 큰 값이 있어야 합니다." };
      const a = cyc ? least : list[0], z = cyc ? most : list[list.length - 1], va = val(col, a), vz = val(col, z), r = va ? vz / va : 0, to = show(col, vz);
      const say = cyc ? `가장 많은 ${josa(W.it, "은", "는")} ${nameOf(z)} ${num(to)}, ` + (r >= 1.05 ? `가장 적은 ${nameOf(a)}의 ${num(r.toFixed(1))}배입니다` : "나머지와 비슷합니다")
        : `${josa(col.name, "은", "는")} ${nameOf(a)} ${show(col, va)}에서 ${nameOf(z)} ${num(to)}${josa(to, "으로", "로").slice(to.length)} ` + (r >= 1.5 && col.kind === "count" ? `${num(r.toFixed(1))}배가 됐습니다` : !va || Math.abs(r - 1) < 0.01 ? "거의 그대로입니다" : col.kind !== "count" ? `${num(Math.abs(vz - va).toFixed(1) + (col.kind === "pct" ? "%p" : col.unit))} ${r > 1 ? "높아졌습니다" : "낮아졌습니다"}` : `${num(Math.abs((r - 1) * 100).toFixed(1) + "%")} ${r > 1 ? "늘었습니다" : "줄었습니다"}`);
      return { say, sub: col.name + (col.unit ? ` (${col.unit})` : ""), h: 375 * u, draw(x, y, w, h) {
        const step = w / list.length, bw = Math.min(step * 0.64, 74 * u), bot = y + h - 30 * u, top0 = y + 28 * u, fs = Math.min(FS * 1.1, (FS * step * 0.96) / Math.max(...list.map((k) => wide(plainNum(col, val(col, k)), FS))));
        box("바닥선", x, bot, w, 1 * u, hair);
        // 줄이 많으면 이름은 띄엄띄엄, 값은 처음 · 끝 · 강조만 적는다
        const every = Math.ceil((Math.max(...list.map((k) => wide(nameOf(k), FS * 0.86))) + 8 * u) / step), few = fs >= 10 * u, end = list.length - 1, zi = list.indexOf(z), wait = Math.min(90, 1400 / list.length);
        const near = (i, js, gap) => js.some((j) => j !== i && Math.abs(i - j) * step < gap);
        list.forEach((k, i) => {
          const cx = x + step * (i + 0.5), bh = ((bot - top0) * val(col, k)) / max, on = k === z;
          box(nameOf(k), cx - bw / 2, bot - bh, bw, bh, on ? accent : soft, { fx: `g ${Math.round(i * wait)} ${cx.toFixed(1)} ${bot.toFixed(1)}` });
          if (few || i === zi || ((!i || i === end) && !near(i, [zi], 70 * u))) text(plainNum(col, val(col, k)), few ? cx : Math.min(x + w - 24 * u, Math.max(x + 24 * u, cx)), bot - bh - 13 * u, { size: few ? fs : FS, halo: !few, haloColor: panel, anchor: "middle", weight: on ? 700 : 500, fill: on ? accent : muted, fx: "n " + Math.round(i * wait + 350) });
          if (every < 2 || !i || (i % every === 0 && i >= every * 1.5 && end - i >= every * 1.5) || i === end) text(nameOf(k), every < 2 ? cx : !i ? x : i === end ? x + w : cx, bot + 17 * u, { size: every < 2 ? FS : FS * 0.86, anchor: every < 2 ? "middle" : !i ? "start" : i === end ? "end" : "middle", weight: on ? 700 : 500, fill: on ? ink : muted });
        });
      } };
    };

    // 4) 카드 크기를 먼저 재고 1~3줄로 세운다
    const cards = on.map((t) => {
      const c = columnsOf(ds, g, t.id);
      const card = c.missing ? { msg: "열을 찾지 못했습니다: " + c.missing } : !keys.length ? { msg: "표와 이어진 지역이 없습니다." } : make[t.id](c);
      return Object.assign({ title: t.name, h: 90 * u }, card);
    });
    const per = cards.length <= 2 ? 1 : cards.length <= 6 ? 2 : 3, CW = 600 * u, pad = bare ? 0 : 24 * u, gap = bare ? 4 * u : 20 * u, headH = bare ? 0 : 72 * u;
    const rowH = [];
    cards.forEach((c, i) => { const r = Math.floor(i / per); rowH[r] = Math.max(rowH[r] || 0, headH + c.h + pad); });
    const need = rowH.reduce((a, h) => a + h, 0) + gap * (rowH.length + 1), H = Math.max(sc.height, Math.ceil(need)), dy = (H - sc.height) / 2;
    if (dy > 0.5) {
      // 그래프가 지도보다 길면 지도를 세로 가운데로 내린다
      const mv = (p) => [p[0], p[1] + dy], project = sc.projectPoint;
      sc.polys = sc.polys.map((p) => Object.assign({}, p, { rings: p.rings.map((poly) => poly.map((r) => r.map(mv))) }, p.circle && { circle: Object.assign({}, p.circle, { cy: p.circle.cy + dy }) }, p.regionAnchor && { regionAnchor: mv(p.regionAnchor) }));
      sc.lines = sc.lines.map((l) => Object.assign({}, l, { lines: l.lines.map((r) => r.map(mv)) }));
      sc.texts = sc.texts.map((t) => Object.assign({}, t, { y: t.y + dy }));
      if (project) sc.projectPoint = (p) => mv(project(p));
    }
    const X0 = sc.width + gap;
    let y = (H - need) / 2 + gap;
    cards.forEach((c, i) => {
      const x = X0 + (i % per) * (CW + gap), h = rowH[Math.floor(i / per)];
      if (i && i % per === 0) y += rowH[Math.floor(i / per) - 1] + gap;
      if (bare) { sc.card = { title: c.title, sub: c.sub, say: c.say, msg: c.msg, accent, name: main.name }; if (!c.msg) c.draw(x, y, CW, h); return; }
      box("카드 " + c.title, x, y, CW, h, panel, { stroke: hair, width: 1.4 * u });
      text(c.title, x + pad, y + 30 * u, { size: 23 * u, weight: 700, track: -0.02 });
      if (c.msg) return text(c.msg, x + pad, y + headH + 12 * u, { fill: muted });
      text(cut(c.sub, CW - 2 * pad, FS * 0.95), x + pad, y + 55 * u, { size: FS * 0.95, fill: muted });
      c.draw(x + pad, y + headH, CW - 2 * pad, h - headH - pad);
    });
    for (const k of ["polys", "lines", "texts"]) sc[k].push(...out[k]);
    sc.width = Math.ceil(X0 + per * CW + per * gap);
    sc.height = H;
    return sc;
  }
  return { TYPES, ALL, parse, columnsOf, decorate };
});
