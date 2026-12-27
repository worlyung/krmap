/*
 * 지도 없이 만들기 — 붙여넣은 표를 읽어 어떤 그래프가 맞는지 고르고 슬라이드 자료(slides.js 의 deck)로 바꾼다.
 * 첫 칸은 이름(연도 · 달 · 분야), 나머지는 숫자. 연도가 가로로 늘어선 표는 돌려서 읽는다. 브라우저와 Node 가 함께 쓴다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./datafill.js"), require("./icons.js"), require("./slides.js"));
  else root.KRMapTables = factory(root.KRMapData, root.KRMapIcons, root.KRMapSlides);
})(typeof self !== "undefined" ? self : this, function (X, Ic, Sl) {
  const BIG = { 십: 10, 백: 100, 천: 1e3, 만: 1e4, 십만: 1e5, 백만: 1e6, 천만: 1e7, 억: 1e8, 십억: 1e9, 백억: 1e10, 천억: 1e11, 조: 1e12 };
  const SCALE = "십만|백만|천만|십억|백억|천억|십|백|천|만|억|조", UNIT = "명|인|원|건|개|곳|회|편|장|점|대|호|가구|세대|톤|권|팀|일|시간|분|km|kg|㎡|㎢|달러";
  const TOTAL = /^(총?합계|총계|계|전체|총합|소계|total)$/i, MAX_COLS = 6, MAX_ROWS = 500;

  /** "1,234명" · "493만" · "△3.2%" → {v, pct}. 숫자로 읽을 수 없으면 null */
  function number(s) {
    const m = String(s == null ? "" : s).replace(/[\s,]/g, "").match(new RegExp(`^([-−△+]?)(\\d+(?:\\.\\d+)?|\\.\\d+)(${SCALE})?(?:(%|％)|${UNIT})?$`));
    return m ? { v: +m[2] * (BIG[m[3]] || 1) * (/[-−△]/.test(m[1]) ? -1 : 1), pct: !!m[4] } : null;
  }
  const blank = (s) => /^(|-|–|—|\.|…|x|X|N\/A|null|해당없음)$/.test(String(s == null ? "" : s).trim());

  /** "관객(천명)" → {name: "관객", unit: "명", mul: 1000}. 단위가 아닌 괄호는 그대로 둔다 */
  function header(s) {
    const t = String(s || "").trim(), m = t.match(/^(.+?)\s*[([]\s*(?:단위\s*:\s*)?([^()[\]]+?)\s*[)\]]$/);
    const u = m && m[2].replace(/\s/g, "").match(new RegExp(`^(${SCALE})?(${UNIT}|%)?$`));
    return u && u[0] ? { name: m[1], unit: u[2] === "%" ? "" : u[2] || "", mul: BIG[u[1]] || 1, pct: u[2] === "%" } : { name: t, unit: "", mul: 1, pct: false };
  }

  /** 때를 나타내는 이름 → {it, name, key, cycle} */
  function time(s) {
    const t = String(s || "").trim(), at = (re) => t.match(re);
    let m;
    if ((m = at(/^((?:19|20)\d{2})\s*(?:년도?)?$/))) return { it: "해", name: m[1] + "년", key: +m[1] };
    if ((m = at(/^((?:19|20)\d{2})\s*[-./년]\s*(\d{1,2})\s*[월.]?$/)) && m[2] >= 1 && m[2] <= 12) return { it: "달", name: `${m[1]}년 ${+m[2]}월`, key: m[1] * 12 + +m[2] };
    if ((m = at(/^((?:19|20)\d{2})\s*년?\s*[.-]?\s*(?:([1-4])\s*분기|Q([1-4]))$/i))) return { it: "분기", name: `${m[1]}년 ${m[2] || m[3]}분기`, key: m[1] * 4 + +(m[2] || m[3]) };
    if ((m = at(/^((?:19|20)\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/)) && m[2] <= 12 && m[3] <= 31) return { it: "날", name: t, key: m[1] * 372 + m[2] * 31 + +m[3] };
    if (at(/^(1[0-2]|[1-9]|0[1-9])월$/)) return { it: "달", name: +t.slice(0, -1) + "월", key: 0, cycle: true };
    if (at(/^[1-4]분기$/)) return { it: "분기", name: t, key: 0, cycle: true };
    if (at(/^[월화수목금토일](요일)?$/)) return { it: "요일", name: t, key: 0, cycle: true };
    if (at(/^([01]?\d|2[0-4])시$/)) return { it: "시간", name: t, key: 0, cycle: true };
    return null;
  }
  const times = (list) => { const t = list.map(time); return t.length && t.every((q) => q && q.it === t[0].it && !!q.cycle === !!t[0].cycle) ? t : null; };

  /** 표 글 → {table: {it, cycle, columns, rows}, notes, parts: 전체를 나눈 열들} */
  function read(text) {
    const raw = X.readTable(text), notes = [];
    let all = raw.head ? [raw.head].concat(raw.rows) : raw.rows;
    if (!all.length || all[0].length < 2) throw new Error("첫 칸은 이름, 다음 칸부터 숫자인 표를 붙여넣어 주세요");
    // 첫 줄이 머리글인가: 숫자가 하나도 없거나, 모두 연도 · 달
    const across = all.length > 1 && all[0].length > 2 && times(all[0].slice(1).filter((c) => !/^단위$/.test(c)));
    const headed = across || all[0].slice(1).every((c) => !number(c));
    let head = headed ? all[0] : all[0].map((_, i) => (i ? "값" + (all[0].length > 2 ? " " + i : "") : ""));
    let body = headed ? all.slice(1) : all;
    if (across && !times(body.map((r) => r[0]))) {
      // 연도가 가로로 늘어선 표: 돌려서 연도를 줄로
      const u = head.findIndex((c) => /^단위$/.test(c)), cols = head.map((_, i) => i).filter((i) => i && i !== u);
      const label = (r) => (u > 0 && r[u] ? `${r[0]}(${r[u]})` : r[0]);
      [head, body] = [[""].concat(body.map(label)), cols.map((i) => [head[i]].concat(body.map((r) => r[i])))];
      notes.push("가로로 적힌 시기를 줄로 바꿔 읽었습니다");
    }

    // 숫자 열과 글자 열
    const isNum = (i) => { const has = body.map((r) => r[i]).filter((c) => !blank(c)); return has.length > 0 && has.filter(number).length / has.length >= 0.8; };
    const idx = head.map((_, i) => i).slice(1), numeric = idx.filter(isNum), names = [0];
    for (let i = 1; i < head.length && !numeric.includes(i) && body.some((r) => !blank(r[i])); i++) names.push(i); // 앞쪽 글자 열은 이름에 붙인다
    const lost = idx.filter((i) => !numeric.includes(i) && !names.includes(i) && body.some((r) => !blank(r[i])));
    if (!numeric.length) throw new Error("숫자로 읽을 수 있는 열이 없습니다. 첫 칸은 이름, 다음 칸부터 숫자로 적어 주세요");
    if (lost.length) notes.push("숫자가 아니라서 뺀 열: " + lost.map((i) => head[i] || i + 1 + "번째").join(", "));

    const used = {}, columns = numeric.map((i) => {
      const h = header(head[i]), cells = body.map((r) => number(r[i])).filter(Boolean);
      const pct = h.pct || cells.filter((c) => c.pct).length > cells.length / 2 || (!h.unit && /(율|률|비율|비중)$/.test(h.name));
      const base = h.name || "값", n = (used[base] = (used[base] || 0) + 1);
      const bad = body.filter((r) => !blank(r[i]) && !number(r[i])).length;
      if (bad) notes.push(`${base}: 숫자로 읽지 못한 칸 ${bad}개를 비웠습니다`);
      return { i, mul: h.mul, name: n > 1 ? `${base} ${n}` : base, unit: h.unit, kind: pct ? "pct" : h.unit === "점" || /평균|지수|성비|만족도|점수|평점|[인회명개시]당/.test(h.name) ? "index" : "count" };
    });
    let rows = body.map((r) => [names.map((i) => r[i]).filter((c) => !blank(c)).join(" ")].concat(columns.map((c) => { const q = number(r[c.i]); return q ? q.v * c.mul : null; }))).filter((r) => r[0]);
    const kept = rows.filter((r) => !TOTAL.test(r[0].replace(/\s/g, "")));
    if (kept.length < rows.length && kept.length) { notes.push("합계 줄은 두 번 세지 않게 뺐습니다"); rows = kept; }
    if (rows.length < 2) throw new Error("이름이 있는 줄이 두 개 이상이어야 합니다");
    if (rows.length > MAX_ROWS) throw new Error(`줄이 ${rows.length}개입니다. ${MAX_ROWS}개까지 만들 수 있으니 줄여서 붙여넣어 주세요`);

    const t = times(rows.map((r) => r[0]));
    if (t) {
      rows.forEach((r, i) => { r[0] = t[i].name; r.key = t[i].key; });
      if (!t[0].cycle) rows.sort((a, b) => a.key - b.key);
      rows = rows.map((r) => r.slice());
    }
    const twice = rows.map((r) => r[0]).filter((n, i, a) => a.indexOf(n) !== i);
    if (twice.length) throw new Error(`이름이 같은 줄이 있습니다: ${[...new Set(twice)].slice(0, 3).join(", ")}. 한 이름에 한 줄씩 적어 주세요`);
    const h0 = header(head[0]).name.replace(/^(.{2,})명$/, "$1"), it = t ? t[0].it : !h0 || h0.length > 6 || /^(구분|이름|명칭|분류)$/.test(h0) ? "항목" : h0;

    // 합계 열이 나머지의 합과 같거나 비율의 합이 100이면, 나머지는 전체를 나눈 몫이다
    const total = columns.findIndex((c) => TOTAL.test(c.name)), rest = columns.map((_, j) => j).filter((j) => j !== total);
    const same = rest.length > 1 && rest.every((j) => columns[j].unit === columns[rest[0]].unit && columns[j].kind === columns[rest[0]].kind) && rows.every((r) => rest.every((j) => r[j + 1] == null || r[j + 1] >= 0));
    const whole = (r) => (total >= 0 ? r[total + 1] : columns[rest[0]].kind === "pct" ? 100 : null);
    const sure = same && rows.every((r) => { const w = whole(r); return w > 0 && Math.abs(rest.reduce((a, j) => a + (r[j + 1] || 0), 0) / w - 1) < 0.01; });
    return { table: { it, cycle: !!(t && t[0].cycle), columns: columns.map(({ name, unit, kind }) => ({ name, unit, kind })), rows }, time: !!t, notes, parts: same && columns[rest[0]].kind !== "index" ? { total: total >= 0 ? columns[total].name : "", cols: rest.map((j) => columns[j].name), sure } : null };
  }

  const EVERY = { 해: "연도별", 달: "월별" };

  /** 표 글 → {spec: 슬라이드 자료, picks: 만들 수 있는 장 [{title, say, on}] (spec.slides 와 같은 차례), notes} */
  function plan(text, o) {
    o = o || {};
    const { table: t, time: isTime, notes, parts } = read(text), n = t.rows.length, list = [];
    const vals = (c) => { const j = t.columns.indexOf(c) + 1; return t.rows.map((r) => r[j]).filter((v) => v != null); };
    const low = (c) => vals(c).some((v) => v < 0), cols = t.columns.filter((c) => vals(c).length > 1).slice(0, MAX_COLS), every = EVERY[t.it] || t.it + "별";
    if (!cols.length) throw new Error("숫자가 두 개 이상 든 열이 없습니다");
    if (t.columns.length > MAX_COLS) notes.push(`숫자 열 ${t.columns.length}개 가운데 앞의 ${MAX_COLS}개로 만듭니다`);
    const add = (on, title, type, more) => list.push(Object.assign({ on, slide: Object.assign({ table: "표", type, title }, more) }));
    const counts = cols.filter((c) => c.kind === "count" && !low(c));
    // 몫이 확실하면 나눠 보는 그림을 앞에 세우고, 몫 하나하나의 그래프는 꺼 둔다
    const split = parts && parts.sure, piece = (c) => split && parts.cols.includes(c.name), sums = counts.filter((c) => !split || c.name !== parts.total);
    if (!isTime && sums.length > 1) add(true, "한눈에", "tiles", { columns: sums.map((c) => c.name) });
    const kin = parts && t.columns.find((c) => c.name === parts.cols[0]), who = parts && (kin.unit === "명" || (!kin.unit && parts.cols.every((q) => /\d+.*[대세]|남|여|아동|청년|장년|노인|어른|어린이|학생/.test(q))));
    if (parts && parts.cols.length <= 5) add(split, "100으로 나눠 보면", "people", { columns: parts.cols, icon: who ? "사람" : kin.unit === "원" ? "돈" : kin.unit === "장" ? "표" : "그래프", highlight: isTime && !t.cycle ? t.rows[n - 1][0] : undefined });
    if (parts && parts.cols.length <= 6 && !isTime) add(split, "구성 비교", "mix", { columns: parts.cols });
    cols.forEach((c) => {
      const one = { value: c.name, by: c.name };
      if (/증감|증가|감소|성장|변화/.test(c.name) && low(c)) add(!piece(c), c.name, "change", one);
      else if (isTime && !low(c)) add(!piece(c), `${every} ${c.name}`, "trend", one);
      else if (!isTime && c.kind === "count" && !low(c) && n <= 10 && (c.unit === "명" || Ic.match(c.name))) add(!piece(c), `${every} ${c.name}`, "icons", one);
      else add(!piece(c), `${every} ${c.name}`, "rank", one);
    });
    if (!isTime && counts.length && n >= 4) add(true, `${counts[0].name} 쏠림`, "share", { value: counts[0].name, by: counts[0].name });
    if (!isTime && cols.length > 1 && n >= 8) add(true, "두 값의 관계", "relation", { x: cols[0].name, y: cols[1].name });
    const wide = cols.filter((c) => !split || c.name !== parts.total);
    if (wide.length > 2 && n <= 20) add(!isTime && !split, "한눈 표", "grid", { columns: wide.map((c) => c.name) });

    const main = (split && counts.find((c) => c.name === parts.total)) || counts[0] || cols.find((c) => vals(c).some((v) => v > 0)) || cols[0];
    const spec = {
      title: (o.title || "").trim() || `${every} ${main.name}`, name: isTime && !t.cycle ? `${t.rows[0][0]}~${t.rows[n - 1][0]}` : `${t.it} ${n}개`,
      subtitle: `막대 높이는 ${main.name}입니다`, source: (o.source || "").trim(), color: o.color, tables: { 표: t }, cover: { table: "표", value: main.name }, slides: [],
    };
    // 그려 보고 되는 것만 남긴다
    const picks = [];
    for (const q of list) {
      const card = Sl.tableCard(spec, q.slide).card;
      if (card.msg) continue;
      spec.slides.push(q.slide);
      picks.push({ title: q.slide.title, say: card.say.replace(/[\u0001\u0002]/g, ""), on: q.on });
    }
    if (!picks.length) throw new Error("이 표로 그릴 수 있는 그래프가 없습니다");
    return { spec, picks, notes };
  }
  return { number, read, plan };
});
