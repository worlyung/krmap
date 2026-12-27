/*
 * 3D 높이 지도 — 평평한 scene(render.js)을 비스듬히 내려다본 기둥 지도로 바꾼다. 브라우저와 Node 가 함께 쓴다.
 *
 * 결과도 같은 scene 이라 SVG · PNG · PPTX 저장이 그대로 된다 (외부 3D 라이브러리 없음).
 * 가림 처리: 위에서 내려다보면 한 시선 위의 두 점 중 높은 쪽이 늘 앞이다.
 * 그래서 옆면을 얇은 층으로 나눠 낮은 층부터 칠하면 어느 방향에서 봐도 앞뒤가 맞는다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./render.js"));
  else root.KRMapRelief = factory(root.KRMapRender);
})(typeof self !== "undefined" ? self : this, function (R) {
  const REGION = /^(target|neighbor|inner|picked|all)$/;
  const DEFAULTS = { yaw: -20, tilt: 45, scale: 1 };
  const LIMITS = { yaw: [-180, 180], tilt: [20, 85], scale: [0.2, 2] };
  const STYLES = [{ id: "block", name: "지역 기둥" }, { id: "bar", name: "막대" }, { id: "spike", name: "뾰족탑" }, { id: "float", name: "떠 있는 판" }, { id: "slab", name: "같은 두께" }];
  const LAYERS = 24; // 가장 높은 기둥을 적어도 이만큼의 층으로 나눈다
  const MAX_HEIGHTS = 60;

  /** 방향 · 기울기 · 높이 배율을 쓸 수 있는 범위로 맞춘다 (방향은 한 바퀴 돌면 이어진다) */
  function normalize(r) {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) {
      const v = r && r[k] != null && r[k] !== "" ? Number(r[k]) : DEFAULTS[k];
      if (!Number.isFinite(v)) throw new Error("3D 방향·기울기·높이는 숫자로 입력하세요");
      const [lo, hi] = LIMITS[k];
      out[k] = k === "yaw" ? ((((v + 180) % 360) + 360) % 360) - 180 : Math.max(lo, Math.min(hi, v));
    }
    const want = String((r && r.style) || "block").replace(/\s/g, "");
    const style = STYLES.find((s) => s.id === want || s.name.replace(/\s/g, "") === want);
    if (!style) throw new Error("3D 모양은 " + STYLES.map((s) => s.name).join(" · ") + " 가운데 고르세요");
    out.style = style.id;
    return out;
  }

  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
  const bbox = (pts) => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  function inside(polys, x, y) {
    let yes = false;
    for (const poly of polys) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
    }
    return yes;
  }

  /**
   * flat: buildScene 결과, o: {heights: {"lv:id": 값}, max(높이 기준 최댓값, 없으면 보이는 지역에서), yaw, tilt, scale, style}
   * 값이 없거나 0 이하인 지역은 바닥에 눕힌다. 높이는 0 을 바닥으로 값에 비례한다.
   * style: block 지역째 솟음, bar·spike 평평한 지역 위에 막대·뾰족탑, float 얇은 판이 떠 있음, slab 값과 상관없이 같은 두께
   */
  function apply(flat, o) {
    const view = normalize(o), values = o.heights || {}, style = view.style;
    const stand = style === "bar" || style === "spike", paper = flat.bg || "#FFFFFF";
    const regions = flat.polys.filter((p) => p.lv && REGION.test(p.group)).map((p) => ({ p, key: p.lv + ":" + p.id, bb: bbox(p.rings.flat(2)) }));
    if (!regions.length) return flat;
    const valueOf = (r) => { const v = values[r.key]; return typeof v === "number" && isFinite(v) ? v : null; };
    const max = o.max > 0 ? o.max : Math.max(0, ...regions.map(valueOf).filter((v) => v != null));

    // 1) 바닥 좌표: 지도 가운데를 축으로 돌린다. ry 가 클수록 보는 사람과 가깝다
    const all = regions.reduce((b, r) => [Math.min(b[0], r.bb[0]), Math.min(b[1], r.bb[1]), Math.max(b[2], r.bb[2]), Math.max(b[3], r.bb[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    const cx = (all[0] + all[2]) / 2, cy = (all[1] + all[3]) / 2;
    const ya = (view.yaw * Math.PI) / 180, ti = (view.tilt * Math.PI) / 180;
    const cos = Math.cos(ya), sin = Math.sin(ya), st = Math.sin(ti), ct = Math.cos(ti);
    const turn = (p) => [(p[0] - cx) * cos - (p[1] - cy) * sin, (p[0] - cx) * sin + (p[1] - cy) * cos];

    // 2) 높이(지도 px). 가장 큰 값이 지도 폭의 약 1/3
    const top = Math.max(all[2] - all[0], all[3] - all[1]) * 0.34 * view.scale;
    const heightOf = (v) => (style === "slab" ? (v == null ? 0 : top * 0.12) : v > 0 && max > 0 ? (Math.min(v, max) / max) * top : 0);
    const land = regions.reduce((a, r) => a + r.p.rings.reduce((b, poly) => b + Math.abs(area(poly[0])), 0), 0);
    const foot = Math.sqrt(land / regions.length) * (style === "bar" ? 0.16 : 0.2); // 막대·뾰족탑 밑면 반지름
    regions.forEach((r) => {
      r.h = heightOf(valueOf(r));
      r.floor = valueOf(r) != null && (stand || (style === "float" && r.h)) ? R.mix(r.p.fill, paper, 0.62) : r.p.fill;
      if (stand && r.h) {
        const [x, y] = r.p.regionAnchor;
        r.up = [[[[x - foot, y - foot], [x + foot, y - foot], [x + foot, y + foot], [x - foot, y + foot]]]];
        r.isles = r.p.rings;
        return;
      }
      // 본토보다 훨씬 작은 섬까지 세우면 막대기처럼 보이므로 바닥에 둔다
      const size = r.p.rings.map((poly) => Math.abs(area(poly[0]))), big = Math.max(...size);
      r.up = r.p.rings.filter((poly, i) => size[i] >= big * 0.02);
      r.isles = style === "float" && r.h ? r.p.rings : r.p.rings.filter((poly, i) => size[i] < big * 0.02);
    });
    // shortcut: 높이가 60가지를 넘으면 60단계로 맞춘다(최대 높이의 1% 미만 차이). 전국 읍면동을 정확히 세우려면 WebGL 로 바꾼다
    if (new Set(regions.map((r) => r.h)).size > MAX_HEIGHTS) regions.forEach((r) => { if (r.h) r.h = Math.max(1, Math.round((r.h / top) * MAX_HEIGHTS)) * (top / MAX_HEIGHTS); });
    // 떠 있는 판은 아래쪽을 비워 둔다
    regions.forEach((r) => (r.lo = style === "float" ? Math.max(0, r.h - top * 0.05) : 0));
    const levels = [];
    for (const h of [...new Set([0, ...regions.flatMap((r) => [r.lo, r.h])])].sort((a, b) => a - b)) {
      const prev = levels.length ? levels[levels.length - 1] : 0;
      const n = Math.ceil((h - prev) / (top / LAYERS) - 1e-6);
      for (let i = 1; i < n; i++) levels.push(prev + ((h - prev) * i) / n);
      levels.push(h);
    }

    // 3) 그릴 자리(제목 · 범례 · 출처를 뺀 곳)에 맞춘다
    let box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of regions) {
      r.turned = r.up.map((poly) => poly.map((ring) => ring.map(turn)));
      const b = bbox(r.turned.flat(2));
      r.front = b[3];
      for (const [q, h] of [[b, r.h]].concat(r.isles.length ? [[bbox(r.isles.flat(2).map(turn)), 0]] : []))
        box = [Math.min(box[0], q[0]), Math.min(box[1], q[1] * st - h * ct), Math.max(box[2], q[2]), Math.max(box[3], q[3] * st)];
    }
    const f = flat.frame || [0, 0, flat.width, flat.height], m = flat.width * 0.03;
    const k = Math.min((f[2] - f[0] - 2 * m) / (box[2] - box[0]), (f[3] - f[1] - 2 * m) / (box[3] - box[1]));
    const ox = (f[0] + f[2] - k * (box[0] + box[2])) / 2, oy = (f[1] + f[3] - k * (box[1] + box[3])) / 2;
    const screen = (g, z) => [ox + g[0] * k, oy + (g[1] * st - z * ct) * k];
    const put = (p, z) => screen(turn(p), z || 0);

    const base = flat.width / 1600;
    const items = []; // {at: 그리는 순서, front, poly}
    regions.forEach((r) => {
      const p = r.p, li = levels.indexOf(r.h);
      if (r.isles.length) items.push({ at: -1, front: r.front, poly: { name: p.name + " 바닥", owner: { lv: p.lv, id: p.id }, layer: "relief", group: "floor", rings: r.isles.map((poly) => poly.map((ring) => ring.map((g) => put(g)))), fill: r.floor, stroke: p.stroke, width: p.width * (stand ? 1 : 0.5) } });
      if (style === "spike" && r.h) {
        // 바닥에 따로 선 뿔이라 뒤에서 앞으로 그리면 된다. 오른쪽 절반은 그늘
        const c = turn(p.regionAnchor), tip = screen(c, r.h);
        const arc = Array.from({ length: 13 }, (_, i) => screen([c[0] + foot * Math.cos((Math.PI * i) / 12), c[1] + foot * Math.sin((Math.PI * i) / 12)], 0));
        items.push({ at: 1, front: c[1], poly: Object.assign({}, p, { layer: "relief", rings: [[[tip].concat(arc)]], regionAnchor: tip, stroke: paper, width: 0.6 * base, fx: `g 0 0 ${arc[0][1].toFixed(1)}` }) });
        items.push({ at: 1, front: c[1], sheet: 1, poly: { name: "옆면 " + p.name, owner: { lv: p.lv, id: p.id }, layer: "relief", group: "wall", rings: [[[tip].concat(arc.slice(0, 7))]], fill: R.mix(p.fill, "#0B1526", 0.3), stroke: null, width: 0, fx: `g 0 0 ${arc[0][1].toFixed(1)}` } });
        return;
      }
      items.push({ at: li - 0.5, front: r.front, poly: Object.assign({}, p, { layer: "relief", fill: r.h ? p.fill : r.floor, rings: r.turned.map((poly) => poly.map((ring) => ring.map((g) => screen(g, r.h)))), regionAnchor: p.regionAnchor && put(p.regionAnchor, r.h), fx: r.h ? "c " + (r.h * ct * k).toFixed(1) : null }) });
      if (!r.h) return;
      // 4) 앞을 보는 변만 이어서 띠로 모은다. 맞닿은 이웃보다 낮은 부분은 어차피 가려지니 그 위만 세운다
      const strips = [];
      r.up.forEach((poly, pi) => poly.forEach((ring, ri) => {
        const g = r.turned[pi][ri], n = ring.length;
        const sign = (area(ring) > 0 ? 1 : -1) * (ri ? -1 : 1);
        let cur = null;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, dx = g[j][0] - g[i][0], dy = g[j][1] - g[i][1], len = Math.hypot(dx, dy);
          if (len < 1e-9) continue;
          const nx = (dy * sign) / len, ny = (-dx * sign) / len;
          if (ny <= 1e-6) { cur = null; continue; }
          const ex = ring[j][0] - ring[i][0], ey = ring[j][1] - ring[i][1];
          const px = (ring[i][0] + ring[j][0]) / 2 + ((ey * sign) / len) * 1.5, py = (ring[i][1] + ring[j][1]) / 2 - ((ex * sign) / len) * 1.5;
          const nb = style !== "float" && regions.find((q) => q !== r && q.h > 0 && inBox(q.bb, px, py) && inside(q.up, px, py));
          const lo = nb ? nb.h : r.lo;
          if (lo >= r.h) { cur = null; continue; }
          const shade = Math.min(2, Math.floor(((nx + 1) / 2) * 3)); // 왼쪽에서 빛이 온다: 0 밝음 ~ 2 어두움
          if (!cur || cur.lo !== lo || cur.shade !== shade) strips.push((cur = { lo, shade, pts: [g[i]] }));
          cur.pts.push(g[j]);
        }
      }));
      for (const s of strips) {
        const b = bbox(s.pts);
        s.x0 = b[0]; s.x1 = b[2]; s.front = b[3];
      }
      strips.sort((a, b) => a.front - b.front);
      for (let i = 0; i < li; i++) {
        // 가로로 겹치는 띠끼리는 다른 도형으로 나눈다 (한 도형 안에서 겹치면 구멍이 뚫린다)
        const z1 = levels[i + 1], sheets = [];
        for (const s of strips) {
          if (s.lo >= z1 - 1e-9) continue;
          let q = sheets.length;
          while (q > 0 && !sheets[q - 1].some((t) => t.x0 < s.x1 && s.x0 < t.x1)) q--;
          (sheets[q] = sheets[q] || []).push(s);
        }
        sheets.forEach((sheet, q) => {
          for (const shade of [0, 1, 2]) {
            const rings = sheet.filter((s) => s.shade === shade).map((s) => {
              const z0 = Math.max(s.lo, levels[i]);
              const under = s.pts.map((g) => screen(g, z0)).reverse();
              if (i) under.forEach((v) => (v[1] += 0.6 * base)); // 층 사이에 실선이 비치지 않게 조금 겹친다
              return [s.pts.map((g) => screen(g, z1)).concat(under)];
            });
            if (!rings.length) continue;
            const fill = R.mix(p.fill, "#0B1526", 0.16 + shade * 0.13);
            items.push({ at: i, front: r.front, sheet: q, poly: { name: "옆면 " + p.name, owner: { lv: p.lv, id: p.id }, layer: "relief", group: "wall", rings, fill, stroke: fill, width: 0.5 * base, fx: "w " + (levels[i] * ct * k).toFixed(1) } });
          }
        });
      }
    });
    items.sort((a, b) => a.at - b.at || a.front - b.front || (a.sheet || 0) - (b.sheet || 0));

    // 5) 바닥의 배경 지역 · 시도 경계, 화면에 고정된 범례 · 제목, 핀
    const clip = [0, f[1], flat.width, f[3]];
    const scene = Object.assign({}, flat, { polys: [], lines: [], texts: [], shadow: null, relief: view, lift: {} });
    const byKey = {};
    regions.forEach((r) => { byKey[r.key] = r; scene.lift[r.key] = r.h * ct * k; });
    const shiftPin = (q) => {
      const own = (q.pinKeys || []).map((key) => byKey[key]).find(Boolean), to = put(q.pinAt, own && !stand ? own.h : 0);
      return [to[0] - q.pinAt[0], to[1] - q.pinAt[1]];
    };
    for (const p of flat.polys) {
      if (p.group === "context") {
        const rings = p.rings.map((poly) => poly.map((ring) => R.clipRing(ring.map((q) => put(q)), ...clip)).filter(Boolean)).filter((poly) => poly.length);
        if (rings.length) scene.polys.push(Object.assign({}, p, { rings }));
      } else if (p.group === "pin") {
        const [dx, dy] = shiftPin(p);
        scene.polys.push(Object.assign({}, p, { rings: p.rings.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x + dx, y + dy]))) }));
      } else if (p.group === "legend") scene.polys.push(p);
    }
    items.forEach((it) => scene.polys.push(it.poly));
    for (const l of flat.lines) {
      if (l.group === "context" || l.group === "sido") {
        const lines = l.lines.flatMap((line) => R.clipLine(line.map((q) => put(q)), ...clip));
        if (lines.length) scene.lines.push(Object.assign({}, l, { lines, group: "context" }));
      } else if (l.group === "legend") scene.lines.push(l);
    }

    // 6) 이름: 윗면 가운데에. 앞 기둥에 가렸거나 겹치면 뺀 뒤 몇 곳인지 알려 준다
    const labels = new Map();
    for (const t of flat.texts) {
      if (t.role === "pin") { const [dx, dy] = shiftPin(t); scene.texts.push(Object.assign({}, t, { x: t.x + dx, y: t.y + dy })); }
      else if (t.role) scene.texts.push(t);
      else if (t.lv && byKey[t.lv + ":" + t.id]) labels.set(t.lv + ":" + t.id, (labels.get(t.lv + ":" + t.id) || []).concat(t));
    }
    const hidden = (r, at) => {
      const reach = (top - r.h) * (ct / st), step = Math.max(4 * base, reach / 60);
      for (let d = step; d <= reach; d += step) {
        // 보는 사람 쪽(ry+)으로 나아간 자리를 원래 지도 좌표로 되돌려 확인한다
        const x = at[0] + d * sin, y = at[1] + d * cos, z = r.h + d * (st / ct);
        if (regions.some((q) => q !== r && q.h > z && inBox(q.bb, x, y) && inside(q.up, x, y))) return true;
      }
      return false;
    };
    // 막대·뾰족탑이 차지한 자리: 이름이 남의 막대를 덮지 않게 비켜 놓는다
    const posts = stand ? regions.filter((r) => r.h).map((r) => { const [x, y] = put(r.p.regionAnchor, 0), w = foot * k; return { r, box: [x - w, y - r.h * ct * k - (style === "bar" ? w * st : 0), x + w, y + w * st] }; }) : [];
    const clash = (b, q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1];
    const placed = [], ink = o.ink || "#1E2633";
    const wide = (t) => [...t.text].reduce((a, ch) => a + (/[ㄱ-힣]/.test(ch) ? 1 : 0.58), 0) * t.size;
    scene.hiddenLabels = 0;
    const order = [...labels.keys()].sort((a, b) => (byKey[b].p.group === "target") - (byKey[a].p.group === "target") || byKey[b].h - byKey[a].h);
    for (const key of order) {
      const r = byKey[key], ts = labels.get(key), at = r.p.regionAnchor;
      const c = put(at, r.h);
      const y0 = Math.min(...ts.map((t) => t.y - t.size / 2)), y1 = Math.max(...ts.map((t) => t.y + t.size / 2));
      const w = Math.max(...ts.map(wide)) / 2, h = (y1 - y0) / 2;
      const post = posts.find((q) => q.r === r), boxAt = ([x, y]) => [x - w, y - h, x + w, y + h];
      if (post) {
        // 꼭대기 위 → 아래 → 오른쪽 → 왼쪽 순서로 빈자리를 찾는다
        const [x0, y0, x1, y1] = post.box, gap = 5 * base, mid = Math.min(y1 - h, (y0 + y1) / 2);
        const spots = [[c[0], y0 - gap - h], [c[0], y1 + gap + h], [x1 + gap + w, mid], [x0 - gap - w, mid]];
        const free = (p) => !placed.some((q) => clash(boxAt(p), q));
        const spot = spots.find((p) => free(p) && !posts.some((q) => q !== post && clash(boxAt(p), q.box))) || spots.find(free) || spots[0];
        c[0] = spot[0]; c[1] = spot[1];
      }
      const b = boxAt(c);
      if ((style !== "spike" && hidden(r, at)) || placed.some((q) => clash(b, q))) { scene.hiddenLabels++; continue; }
      placed.push(b);
      for (const t of ts) scene.texts.push(Object.assign({}, t, { x: c[0], y: c[1] + t.y - (y0 + y1) / 2, fill: ink, halo: true, haloColor: paper }));
    }
    if (style !== "slab" && regions.some((r) => valueOf(r) < 0)) scene.warning = "음수인 지역은 높이를 만들 수 없어 바닥에 두었습니다.";

    scene.projectPoint = (p) => put(flat.projectPoint(p));
    return scene;
  }
  return { apply, normalize, DEFAULTS, LIMITS, STYLES };
});
