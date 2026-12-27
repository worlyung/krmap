/* 행정구역 지도 추출기 — 화면 조작, 검색, 내보내기(SVG/PNG/PPTX). 지도 그리기는 render.js */
(function () {
  const R = window.KRMapRender;
  const X = window.KRMapData;
  const Cl = window.KRMapColors;
  const Pn = window.KRMapPins;
  const $ = (id) => document.getElementById(id);
  const ORDER = R.LEVEL_ORDER;
  const LV_KO = { sido: "시도", si: "시군구", sgg: "구", emd: "읍면동" };

  const St = window.KRMapState;
  const PRESETS = St.PRESETS;
  const S = St.defaultState();
  // 기본 통계·큰 CSV·읍면동 로드 상태와 계산 캐시 (지도 설정은 S, 나머지는 ctx)
  const ctx = St.createContext();

  let D = null; // 병합된 데이터 {meta, sido, si, sgg, emd?, nb, sido17, nb17}
  let emdState = "none"; // none | loading | ready
  let index = [];
  let lastScene = null;
  const V = window.KRMapViewport;
  let viewBox = null, viewKey = "", suppressMapClickUntil=0;
  function openDokdo() {
    const g=window.KRMapDokdo.geometry(R.decode(D.si['47940']));
    if(!g)return;
    $('dokdoArt').innerHTML=window.KRMapDokdo.svg(g);
    if(!$('dokdoDialog').open)$('dokdoDialog').showModal();
  }
  function showDokdo(svg) {
    svg.querySelector('[data-dokdo]')?.remove();
    const owner=lastScene.projectPoint && !lastScene.tiles && !S.compare.enabled && lastScene.polys.find(p=>
      ['target','neighbor','all','picked','inner'].includes(p.group) && p.lv &&
      (R.contains(D,p.lv,p.id,'si','47940') || (p.lv==='emd' && p.id.startsWith('47940') && D.emd[p.id].bb[2]>64000)));
    $('dokdoSecret').hidden=!owner;
    if(!owner)return;
    const g=window.KRMapDokdo.geometry(R.decode(D.si['47940']));
    if(!g)return;
    const off=lastScene.regionOffsets?.[owner.lv+':'+owner.id]||[0,0];
    const [x,y]=lastScene.projectPoint(g.center.map((v,i)=>v+off[i]));
    if(x<viewBox[0] || y<viewBox[1] || x>viewBox[0]+viewBox[2] || y>viewBox[1]+viewBox[3])return;
    const ns='http://www.w3.org/2000/svg',marker=document.createElementNS(ns,'g');
    marker.setAttribute('data-dokdo','1');marker.setAttribute('role','button');marker.setAttribute('tabindex','0');
    marker.setAttribute('aria-label','독도 확대 상자 열기');marker.style.cursor='pointer';
    marker.setAttribute('transform',`translate(${x} ${y}) scale(${1/svg.getScreenCTM().a})`);
    const circle=document.createElementNS(ns,'circle');circle.setAttribute('r','18');circle.setAttribute('fill','transparent');
    const label=document.createElementNS(ns,'text');label.textContent='독도 ↗';
    for(const [k,v] of Object.entries({x:'-8',y:'-12','text-anchor':'end','font-size':'13',fill:'#1e2633',stroke:'white','stroke-width':'3','paint-order':'stroke','font-weight':'700'}))label.setAttribute(k,v);
    marker.append(circle,label);
    marker.addEventListener('pointerdown',e=>e.stopPropagation());
    marker.addEventListener('click',e=>{e.stopPropagation();openDokdo();});
    marker.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();openDokdo();}});
    svg.append(marker);
  }
  function viewFrame() {
    const rect=$("map").querySelector("svg").getBoundingClientRect();
    const ratio=rect.width/rect.height;
    return {width:Math.max(lastScene.width,lastScene.height*ratio),height:Math.max(lastScene.height,lastScene.width/ratio)};
  }
  function targetBounds(scene) {
    if (S.mode !== "around" || !scene.projectPoint || scene.tiles || scene.relief || S.graphs.on.length || S.compare.enabled || S.report.enabled || S.infographic.bars?.enabled) return null;
    const f=D[S.target.lv]?.[S.target.id];
    if (!f) return null;
    const off=S.offsets[S.target.lv+":"+S.target.id] || [0,0];
    const bounds=V.regionBounds(R.decode(f),f.bb,S.look==='regionDots');
    const a=scene.projectPoint([bounds[0]+off[0],bounds[1]+off[1]]);
    const b=scene.projectPoint([bounds[2]+off[0],bounds[3]+off[1]]);
    return [...a,...b];
  }
  function showView() {
    const svg=$("map").querySelector("svg");
    if (!svg || !lastScene || !viewBox || S.panel === "table") return; // 숨은 지도는 크기가 0이라 배율을 셈할 수 없다
    const frame=viewFrame(),ratio=frame.width/frame.height;
    const w=Math.max(viewBox[2],viewBox[3]*ratio),h=w/ratio;
    viewBox=[viewBox[0]+(viewBox[2]-w)/2,viewBox[1]+(viewBox[3]-h)/2,w,h];
    svg.setAttribute("viewBox",viewBox.join(" "));
    // 섬 중심 확대에서 화면 밖으로 나간 대상 이름은 섬 안으로 옮겨 표시한다.
    // 원본 장면은 바꾸지 않아 전체 맞춤·내보내기의 이름과 지시선은 유지된다.
    svg.querySelectorAll('[data-view-label]').forEach(el=>{el.removeAttribute('transform');el.removeAttribute('data-view-label');});
    svg.querySelectorAll('[data-view-hidden]').forEach(el=>{el.style.display='';el.removeAttribute('data-view-hidden');});
    if(S.mode==='around') {
      const key=S.target.lv+':'+S.target.id,bounds=targetBounds(lastScene);
      for(const el of svg.querySelectorAll(`text[data-k="${key}"]`)) {
        const b=el.getBBox();
        if(bounds && (b.x<viewBox[0] || b.y<viewBox[1] || b.x+b.width>viewBox[0]+w || b.y+b.height>viewBox[1]+h)) {
          const k=Math.min(1,24/Math.max(1,b.height*svg.getScreenCTM().a),(bounds[2]-bounds[0])*.6/Math.max(1,b.width));
          el.setAttribute('transform',`translate(${(bounds[0]+bounds[2])/2} ${(bounds[1]+bounds[3])/2}) scale(${k}) translate(${-b.x-b.width/2} ${-b.y-b.height/2})`);
          el.setAttribute('data-view-label','1');
          svg.querySelectorAll(`#지시선 [data-k="${key}"]`).forEach(line=>{line.style.display='none';line.setAttribute('data-view-hidden','1');});
        }
      }
    }
    const level=frame.width/viewBox[2];
    $("zoomLevel").textContent=Math.round(level*100)+"%";
    $("zoomIn").disabled=level>=16;
    $("zoomOut").disabled=level<=.5;
    $("zoomTarget").disabled=!targetBounds(lastScene);
    showDokdo(svg);
  }
  let lastList = []; // 목록 복사용 [{lv,id}]

  // ---------- 데이터 ----------
  function initData() {
    const B = window.KRMAP.base;
    D = {
      meta: B.meta, sido: B.sido, si: B.si, sgg: B.sgg, emd: null,
      nb: Object.assign({}, B.nb), sido17: B.sido17, nb17: Object.assign({}, B.nb17 || {}),
    };
    buildIndex();
  }
  function loadEmd() {
    if (emdState !== "none") return;
    emdState = "loading";
    (window.KRMAP.waiting.emd = window.KRMAP.waiting.emd || []).unshift(() => {
      const E = window.KRMAP.emd;
      D.emd = E.emd;
      Object.assign(D.nb, E.nb);
      Object.assign(D.nb17, E.nb17 || {});
      R.useSido17(D, S.sido17);
      emdState = "ready";
      buildIndex();
      render();
    });
    const s = document.createElement("script");
    s.src = "data/emd.js";
    s.onerror = () => { emdState = "none"; toast("읍면동 데이터를 불러오지 못했습니다. 새로고침해 보세요."); };
    document.head.appendChild(s);
  }
  const needsEmd = () => St.needsEmd(S);

  function buildIndex() {
    index = [];
    const push = (lv, id, f) => index.push({ lv, id, full: f.full, nm: f.nm, key: f.full.replace(/\s+/g, "") });
    for (const id in D.sido) push("sido", id, D.sido[id]);
    for (const id in D.si) push("si", id, D.si[id]);
    for (const id in D.sgg) if (D.sgg[id].city) push("sgg", id, D.sgg[id]);
    if (D.emd) for (const id in D.emd) push("emd", id, D.emd[id]);
  }

  // ---------- 단위 바꾸기 ----------
  const eff = (lv) => St.eff(S, lv);
  /** 한 지역을 다른 단위의 지역 목록으로: 더 잘게면 안쪽 지역들, 더 크게면 소속 지역 */
  function convert(lv, id, to) {
    if (lv === to) return [id];
    const f = D[lv][id];
    if (!f) return [];
    if (ORDER[to] > ORDER[lv] || (lv === "si" && to === "sgg")) return R.featuresInside(D, lv, id, to);
    if (to === "sido") return [f.sido];
    if (to === "si") return [f.si];
    if (to === "sgg") return f.sgg ? [f.sgg] : [];
    return [];
  }
  /** 17개 시도 전환 때 시도 코드(12 ↔ 29·46)를 맞춘다 */
  function remapSido(ids) {
    const out = new Set();
    for (const id of ids) {
      if (D.sido[id]) out.add(id);
      else if (S.sido17 && id === D.meta.merged) Object.keys(D.sido17).forEach((k) => out.add(k));
      else if (!S.sido17 && D.sido17 && D.sido17[id]) out.add(D.meta.merged);
    }
    return [...out];
  }

  // ---------- 상태 → 렌더 옵션 (state.js 와 같은 계산) ----------
  const syncCtx = () => { ctx.stats = window.KRMAP.stats || null; ctx.emdReady = emdState === "ready"; return ctx; };
  const innerFor = (t) => St.innerFor(D, S, t);
  const sceneOpts = (width) => St.sceneOptions(D, S, syncCtx(), width);
  const drawnLevels = () => St.drawnLevels(D, S);
  const visibleKeys = () => St.visibleKeys(D, S);
  const dataSource = () => St.dataText(S, ctx);
  const dataset = () => St.dataset(D, S, syncCtx());
  const dataResult = () => St.dataResult(D, S, syncCtx());
  const pinCats = () => St.pinCats(S);
  const sourceNote = () => St.sourceNote(D, S, syncCtx());

  // ---------- 되돌리기 · 자동 저장 · 작업 파일 ----------
  const STORE = "krmap.work.v1";
  const snapshot = () => St.serialize(S);
  function restore(json) {
    St.mergeState(S, typeof json === "string" ? JSON.parse(json) : json);
    R.useSido17(D, S.sido17);
    buildIndex();
  }
  let hist = [], hpos = -1, histT = null, restoring = false;
  function recordHistory() {
    if (restoring) return;
    clearTimeout(histT);
    histT = setTimeout(() => {
      const snap = snapshot();
      if (hist[hpos] === snap) return;
      hist = hist.slice(0, hpos + 1);
      hist.push(snap);
      if (hist.length > 80) hist.shift();
      hpos = hist.length - 1;
      try { localStorage.setItem(STORE, snap); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
      syncUndo();
    }, 300);
  }
  function syncUndo() {
    $("undo").disabled = hpos <= 0;
    $("redo").disabled = hpos >= hist.length - 1;
  }
  function stepHistory(d) {
    const to = hpos + d;
    if (to < 0 || to >= hist.length) return;
    hpos = to;
    restoring = true;
    restore(hist[hpos]);
    render();
    restoring = false;
    syncUndo();
  }

  // ---------- 그리기 ----------
  function render() {
    if (!D) return;
    syncControls();
    if (needsEmd() && emdState !== "ready") {
      loadEmd();
      $("map").innerHTML = '<span class="loading">읍면동 경계를 불러오는 중입니다…</span>';
      return;
    }
    let scene;
    try { scene = St.buildScene(D, S, ctx, 1600); }
    catch (e) { toast(e.message); return; }
    lastScene = scene;
    $("map").innerHTML = R.toSVG(scene, { interactive: true });
    const nextViewKey=JSON.stringify([S.mode,S.target,S.layout,S.look,S.inner,S.pick.ids,scene.width,scene.height,S.compare.enabled,!!scene.relief]);
    if (!viewBox || viewKey!==nextViewKey) viewBox=V.focus(S.look==='regionDots'?viewFrame():scene,targetBounds(scene));
    viewKey=nextViewKey;
    showView();
    $("slide").style.background = S.fillBg ? S.colors.bg : "#FFFFFF";
    renderInfo(scene);
    if (scene.hiddenLabels) $("meta").textContent += ` · 가려진 이름 ${scene.hiddenLabels}곳`;
    if (scene.warning) $("meta").innerHTML += ` · <span class="warn">${scene.warning}</span>`;
    renderDataReport();
    renderSim();
    renderGraphs();
    if (advancedUI) advancedUI.refresh();
    recordHistory();
    renderLabelPick(scene);
    renderEditor();
    try {
      const h = S.mode === "around" ? `#${S.target.lv}-${S.target.id}` : `#${S.mode}`;
      history.replaceState(null, "", h);
    } catch (e) { /* 미리보기 환경 */ }
  }

  const ver = () => { const m = D.meta.version; return `${m.slice(0, 4)}.${m.slice(4, 6)}.${m.slice(6)}`; };
  const shortName = (lv, f) => (f.city && lv === "sgg" ? `${f.city} ${f.nm}` : f.nm);
  function chip(lv, id, homeSido, onclick, extraClass) {
    const f = D[lv][id];
    const b = document.createElement("button");
    b.className = "chip" + (extraClass ? " " + extraClass : "");
    b.textContent = shortName(lv, f);
    if (homeSido && f.sido !== homeSido && lv !== "sido") {
      const sm = document.createElement("small");
      sm.textContent = R.sidoShort(D.sido[f.sido].nm);
      b.appendChild(sm);
    }
    b.title = f.full;
    b.onclick = onclick;
    return b;
  }

  // ---------- 시뮬레이션 바: 값을 움직이면 지도 · 그래프 · 순위가 바로 바뀐다 ----------
  let simSig = "", simFrame = 0;
  const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
  const plainName = (c) => c.name.replace(/\(([^()]*)\)$/, "");
  const unitOf = (c) => (c.name.match(/\((명|개|건|대|가구|곳|회|원)\)$/) || [])[1] || (c.kind === "pct" ? "%" : "");
  function setSim(ds, at, id, v) {
    const of = St.simOf(ds), edits = S.sim.of === of ? Object.assign({}, S.sim.edits) : {};
    edits[at] = Object.assign({}, edits[at], { [id]: v });
    // 전체와 같은 값이면 지역에 따로 적지 않는다
    if (at !== "*" && v === ((edits["*"] || {})[id] || 0)) delete edits[at][id];
    S.sim = { on: true, of, at, edits };
    if (!simFrame) simFrame = requestAnimationFrame(() => { simFrame = 0; render(); });
  }
  function renderSim() {
    const dr = dataResult(), ds = dr && dr.ds, cols = dr ? X.knobs(ds, dr.by) : [];
    $("simBar").hidden = !cols.length;
    if (!cols.length) { simSig = ""; return; }
    const own = S.sim.of === St.simOf(ds) ? S.sim.edits : {}, base = dr.before || dr;
    const keys = [...visibleKeys()].filter((k) => base.recs[k] && Object.prototype.hasOwnProperty.call(base.fills, k));
    const at = keys.includes(S.sim.at) ? S.sim.at : "*";
    const nameOf = (k) => { const [lv, id] = k.split(":"); return D[lv][id].full; };
    const sig = JSON.stringify([ctx.dsCache.ver, cols.map((c) => c.id), keys, at]);
    if (sig !== simSig) {
      simSig = sig;
      $("simAt").replaceChildren(new Option("지도에 보이는 모든 지역", "*"), ...keys.map((k) => new Option(nameOf(k), k)));
      $("simAt").value = at;
      $("simKnobs").replaceChildren(...cols.map((c) => {
        const row = document.createElement("div"), name = document.createElement("span"), range = document.createElement("input"), out = document.createElement("output");
        const [lo, hi] = c.kind === "pct" ? [-30, 30] : [-50, 100];
        const step = (d, label) => {
          const b = document.createElement("button");
          b.className = "btn sm";
          b.textContent = d < 0 ? "−" : "+";
          b.setAttribute("aria-label", `${plainName(c)} ${label}`);
          b.onclick = () => setSim(ds, at, c.id, Math.max(lo, Math.min(hi, +range.value + d)));
          return b;
        };
        row.className = "simknob";
        name.textContent = plainName(c);
        Object.assign(range, { type: "range", min: lo, max: hi, step: 1 });
        range.dataset.id = out.dataset.id = c.id;
        range.setAttribute("aria-label", plainName(c));
        range.oninput = () => setSim(ds, at, c.id, +range.value);
        row.append(name, step(c.kind === "pct" ? -1 : -5, "줄이기"), range, step(c.kind === "pct" ? 1 : 5, "늘리기"), out);
        return row;
      }));
    }
    for (const c of cols) {
      const v = (own[at] || {})[c.id] ?? ((own["*"] || {})[c.id] || 0), range = $("simKnobs").querySelector(`input[data-id="${c.id}"]`), out = $("simKnobs").querySelector(`output[data-id="${c.id}"]`);
      if (+range.value !== v) range.value = v;
      const now = at === "*" ? null : dr.recs[at] && c.get(dr.recs[at]), was = at === "*" ? null : c.get(base.recs[at]), u = unitOf(c);
      const move = signed(v) + (c.kind === "pct" ? "%p" : "%");
      out.textContent = was == null ? move : v || now !== was ? `${X.fmt(was)} → ${X.fmt(now)}${u}` : X.fmt(was) + u;
      range.setAttribute("aria-valuetext", out.textContent);
    }
    const changed = Object.values(own).some((e) => Object.values(e).some(Boolean));
    document.querySelectorAll("#simOn button").forEach((b) => { const on = (b.dataset.v === "on") === !!dr.before; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.disabled = !changed; });
    $("simReset").disabled = !changed;
    const say = [], a = base.nums, b = dr.nums;
    if (!changed) say.push(at === "*" ? "슬라이더를 움직이거나 −, + 버튼을 눌러 보세요." : `${nameOf(at)}의 값만 바꿉니다.`);
    else if (!dr.before) say.push("원래 값을 보고 있습니다. 조정한 값은 그대로 남아 있습니다.");
    else {
      if (at !== "*" && a && b && a[at] != null && b[at] != null) {
        const rank = (n) => 1 + keys.filter((k) => n[k] > n[at]).length;
        say.push(`${nameOf(at)}: ${dr.fmt(a[at])} → ${dr.fmt(b[at])}, 높은 순 ${rank(a)}위 → ${rank(b)}위 (${keys.length}곳 중)`);
      }
      say.push(`색이 바뀐 지역 ${keys.filter((k) => base.fills[k] !== dr.fills[k]).length}곳`);
    }
    $("simResult").textContent = say.join(" · ");
  }
  function bindSim() {
    $("simAt").onchange = (e) => { S.sim = Object.assign({}, S.sim, { at: e.target.value }); render(); };
    $("simReset").onclick = () => { S.sim = Object.assign({}, S.sim, { on: true, edits: {} }); render(); };
    document.querySelectorAll("#simOn button").forEach((b) => (b.onclick = () => { S.sim = Object.assign({}, S.sim, { on: b.dataset.v === "on" }); render(); }));
    for (const t of window.KRMAP.kosis || []) {
      const b = document.createElement("button");
      b.className = "chip sm";
      b.textContent = t.name;
      b.dataset.src = t.source;
      b.title = t.source;
      b.onclick = () => {
        Object.assign(S.data, { source: "table", origin: t.source, text: t.text, file: "", by: { t: "col", c: "c2" }, labels: null, cuts: [] });
        ctx.bigText = "";
        $("dataText").value = t.text;
        S.compare.enabled = S.timeline.enabled = false;
        S.heading.note = true;
        if (S.legend.pos === "none") S.legend.pos = "br";
        render();
      };
      $("kosisList").appendChild(b);
    }
  }

  /** 분석 그래프 고르기: 종류 칩과, 켠 그래프가 쓸 열 · 지역 */
  let graphSig = "";
  function renderGraphs() {
    const G = window.KRMapCharts, g = S.graphs, ds = St.dataset(D, S, ctx);
    $("graphBox").hidden = !ds;
    if (!ds) return;
    const nums = ds.columns.filter((c) => c.kind !== "text");
    const regions = [...St.visibleKeys(D, S)].map((k) => { const [lv, id] = k.split(":"); return [k, D[lv][id].full]; });
    const sig = JSON.stringify([g, nums.map((c) => [c.id, c.name]), regions.map((r) => r[0])]);
    if (sig === graphSig) return;
    graphSig = sig;
    const toggle = (box, name, on, fn, disabled) => {
      const b = document.createElement("button");
      b.className = "chip" + (on ? " on" : "");
      b.textContent = name;
      b.setAttribute("aria-pressed", String(!!on));
      b.disabled = !!disabled;
      b.onclick = fn;
      box.appendChild(b);
    };
    const choose = (box, name, list, value, fn) => {
      const label = document.createElement("label"), sel = document.createElement("select");
      label.className = "graphsel";
      label.append(name, sel);
      sel.className = "field";
      list.forEach(([v, t]) => sel.add(new Option(t, v)));
      sel.value = value;
      sel.onchange = () => { fn(sel.value); render(); };
      box.appendChild(label);
    };
    const types = $("graphTypes"), opts = $("graphOpts");
    const open = new Set([...opts.querySelectorAll("details[open]")].map((d) => d.dataset.t));
    types.innerHTML = opts.innerHTML = "";
    for (const t of G.TYPES) toggle(types, t.name, g.on.includes(t.id), () => { S.graphs = Object.assign({}, g, { on: g.on.includes(t.id) ? g.on.filter((x) => x !== t.id) : g.on.concat(t.id) }); render(); });
    if (!g.on.length) return;
    choose(opts, "강조할 지역", [["", "자동"]].concat(regions), g.hi || "", (v) => (S.graphs = Object.assign({}, S.graphs, { hi: v })));
    const set = (t, patch) => { S.graphs = Object.assign({}, S.graphs, { cols: Object.assign({}, S.graphs.cols, { [t]: Object.assign({}, (S.graphs.cols || {})[t], patch) }) }); };
    for (const t of G.TYPES) {
      if (!g.on.includes(t.id) || !(t.fields || t.list)) continue;
      const now = G.columnsOf(ds, g, t.id), mine = (g.cols || {})[t.id] || {};
      const box = document.createElement("details"), sum = document.createElement("summary");
      box.dataset.t = t.id;
      box.open = open.has(t.id);
      sum.textContent = t.name + " 설정";
      box.appendChild(sum);
      for (const [k, name] of t.fields || []) choose(box, name, (k === "size" ? [["none", "모두 같게"]] : []).concat(nums.map((c) => [c.id, c.name])), now.fields[k] ? now.fields[k].id : "none", (v) => set(t.id, { [k]: v }));
      if (t.icon) choose(box, "아이콘", [["", "자동"]].concat(window.KRMapIcons.ICONS.map((i) => [i.id, i.name])), mine.icon || "", (v) => set(t.id, { icon: v }));
      for (const [k, name] of t.regions || []) choose(box, name, [["", "자동"]].concat(regions), mine[k] || "", (v) => set(t.id, { [k]: v }));
      if (t.list) {
        const lbl = document.createElement("span"), chips = document.createElement("div"), ids = now.list.map((c) => c.id);
        lbl.className = "lbl";
        lbl.textContent = `${t.list} (${t.max}개까지)`;
        chips.className = "chips";
        for (const c of nums) { const has = ids.includes(c.id); toggle(chips, c.name, has, () => { set(t.id, { list: has ? ids.filter((x) => x !== c.id) : nums.map((q) => q.id).filter((q) => q === c.id || ids.includes(q)) }); render(); }, !has && ids.length >= t.max); }
        box.append(lbl, chips);
      }
      opts.appendChild(box);
    }
  }

  function renderInfo(scene) {
    const list = $("nbList");
    list.innerHTML = "";
    lastList = [];
    $("copyList").hidden = false;
    if (S.mode === "all") {
      $("title").textContent = scene.title;
      $("meta").textContent = `${D.sido17 && S.sido17 ? "17개 시도 · " : ""}기준 ${ver()}`;
      $("nbHead").textContent = "지역을 누르면 그 지역과 주변이 나옵니다";
      $("copyList").hidden = true;
      return;
    }
    if (S.mode === "pick") {
      const lv = eff(S.pick.lv);
      const ids = S.pick.ids.filter((k) => D[lv][k]);
      $("title").textContent = ids.length ? scene.title : `${R.LEVEL_NAME[lv]} 고르기`;
      const area = ids.reduce((a, k) => a + D[lv][k].a, 0);
      $("meta").textContent = `${R.LEVEL_NAME[lv]} ${ids.length}곳` + (ids.length ? ` · 면적 ${Math.round(area).toLocaleString("ko-KR")} km²` : "") + ` · 기준 ${ver()}`;
      $("nbHead").textContent = ids.length ? `고른 ${R.LEVEL_NAME[lv]} ${ids.length}곳 (누르면 뺍니다)` : "아직 고른 지역이 없습니다. 지도를 눌러 넣어 보세요.";
      const home = ids.length ? D[lv][ids[0]].sido : null;
      for (const id of ids) list.appendChild(chip(lv, id, home, () => togglePick(id)));
      lastList = ids.map((id) => ({ lv, id }));
      return;
    }
    const T = D[S.target.lv][S.target.id];
    $("title").textContent = T.full + (S.depth ? " 주변" : "");
    $("meta").textContent = `${LV_KO[S.target.lv]} · 코드 ${S.target.id} · 면적 ${T.a.toLocaleString("ko-KR")} km² · 기준 ${ver()}`;
    const nbLv = eff(S.nbLevel);
    const nbs = S.depth ? R.neighborsOf(D, S.target.lv, S.target.id, nbLv, S.depth) : [];
    lastList = nbs.map((n) => ({ lv: nbLv, id: n.id }));
    const r1 = nbs.filter((n) => n.ring === 1).length;
    $("nbHead").textContent = S.depth
      ? `맞닿은 ${R.LEVEL_NAME[nbLv]} ${r1}곳` + (S.depth === 2 ? ` · 한 겹 더 ${nbs.length - r1}곳` : "")
      : "주변 지역 표시가 꺼져 있습니다";
    for (const n of nbs) list.appendChild(chip(nbLv, n.id, T.sido, () => setTarget({ lv: nbLv, id: n.id }), n.ring === 2 ? "r2" : ""));
    if (!nbs.length && S.depth) list.innerHTML = '<span class="empty">맞닿은 지역이 없습니다 (섬 지역 등).</span>';
  }

  /** 이름 "고른 것만": 그려진 지역 목록을 켜고 끄는 칩으로 */
  function renderLabelPick(scene) {
    const box = $("labelPickBox");
    box.hidden = S.labelMode !== "pick";
    if (box.hidden) return;
    const el = $("labelPickList");
    el.innerHTML = "";
    const seen = new Set();
    const items = [];
    for (const p of scene.polys) {
      if (!p.lv || !D[p.lv] || !D[p.lv][p.id]) continue;
      const key = p.lv + ":" + p.id;
      if (seen.has(key)) continue;
      seen.add(key);
      // 흐린 배경 지역은 이미 이름을 넣은 것만 목록에 둔다 (지도에서 눌러 추가)
      if (p.group === "context" && !S.labelPick.has(key)) continue;
      items.push(p);
    }
    const on = items.filter((p) => S.labelPick.has(p.lv + ":" + p.id)).length;
    $("labelPickCount").textContent = `${on} / ${items.length}곳` + (items.length > 400 ? " · 많아서 지도에서 누르는 편이 빠릅니다" : "");
    for (const p of items.slice(0, 400)) {
      const key = p.lv + ":" + p.id;
      const b = chip(p.lv, p.id, null, () => toggleLabel(key));
      b.setAttribute("aria-pressed", S.labelPick.has(key) ? "true" : "false");
      el.appendChild(b);
    }
    const row = document.createElement("div");
    row.className = "row";
    row.style.width = "100%";
    const all = document.createElement("button");
    all.className = "btn sm";
    all.textContent = "목록 전부 켜기";
    all.onclick = () => { items.forEach((p) => S.labelPick.add(p.lv + ":" + p.id)); render(); };
    const none = document.createElement("button");
    none.className = "btn sm";
    none.textContent = "전부 끄기";
    none.onclick = () => { S.labelPick.clear(); render(); };
    row.append(all, none);
    el.appendChild(row);
  }

  // ---------- 조작판 ----------
  const HEIGHT_NOTE = {
    block: "값이 클수록 지역이 통째로 높이 솟습니다.",
    bar: "지역마다 막대를 세웁니다. 땅이 넓다고 커 보이지 않습니다.",
    spike: "가느다란 뿔을 세웁니다. 지역이 많은 전국 지도에 어울립니다.",
    float: "값이 클수록 얇은 판이 높이 뜹니다.",
    slab: "두께는 모두 같고 값은 색으로만 보입니다. 비율이나 증감률에 어울립니다.",
  };
  function seg(id, get, set) {
    const el = $(id);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      set(b.dataset.v);
      render();
    });
    el._sync = () => el.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === String(get())));
  }
  function syncControls() {
    if (S.panel === "look") S.panel = "region";
    ["mode", "depth", "nbLevel", "inner", "aspect", "pickLv", "pickFit", "allLv", "labelMode", "clickAction"].forEach((id) => $(id)._sync());
    $("secAround").hidden = S.mode !== "around";
    $("secPick").hidden = S.mode !== "pick";
    $("secAll").hidden = S.mode !== "all";
    $("insetBox").hidden = S.allLv === "sido";
    const ins = new Set(S.insets || []);
    $("insetList").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === "*" ? ins.size === Object.keys(R.INSETS).length : ins.has(b.dataset.v))));
    $("crumbs").hidden = S.mode !== "around";
    $("q").placeholder = S.mode === "pick" ? "찾아서 넣기 — 충청남도, 공주시…" : "지역 찾기 — 대전, 유성구, 정자동";
    $("inner").querySelectorAll("button").forEach((b) => {
      const v = b.dataset.v;
      if(v==='')b.textContent=S.look==='regionDots'&&S.target.lv!=='emd'?'자동 읍면동':'나누지 않음';
      b.disabled = !!(v && ORDER[eff(v)] <= ORDER[S.target.lv]);
    });
    $("nbLevel").querySelectorAll("button").forEach((b) => (b.disabled = !S.depth));
    const canBackground=S.mode!=="all" && S.layout!=="explode" && (S.mode==="pick" || S.layout==="real");
    const background=S.mode==="pick" ? !S.pick.hideOthers : S.context;
    $("backgroundRegions").disabled=!canBackground;
    $("backgroundRegions").checked=canBackground && background;
    $("backgroundHelp").textContent=canBackground ? "배경 지역을 끄면 바깥 회색 면과 선이 함께 사라집니다." : "현재 지도 방식에는 별도의 배경 지역이 없습니다.";
    $("sidoLines").disabled=S.layout==="explode" || (S.layout==="real" && S.mode!=="all" && !background);
    $("sidoLines").checked=!$("sidoLines").disabled && S.sidoLines;
    $("boundaryHelp").textContent=$("sidoLines").disabled ? "현재는 시도 경계 강조가 적용되지 않습니다. 지역 사이의 기본 경계는 유지됩니다." : "표시한 지역 사이의 기본 경계는 유지됩니다.";
    $("snapRegions").checked=S.snapRegions!==false;
    $("snapRegions").disabled=S.compare.enabled;
    $("sido17").checked = S.sido17;
    $("sido17").closest("label").hidden = !D.sido17;
    $("labelHint").hidden = S.labelMode !== "pick";
    $("leaders").checked = S.leaders !== false;
    $("labelPlace")._sync();
    $("leadersRow").hidden = S.labelPlace === "side";
    $("clickMain").textContent = S.mode === "pick" ? "영역 넣기·빼기" : "그 지역으로 이동";
    ["layout", "legPos", "ptab", "look"].forEach((id) => $(id)._sync());
    const LOOK_NOTE = {
      glass: "유리: 색 그라데이션 바탕 위에 반투명한 면. 지역 색의 색상을 바탕에 씁니다.",
      paper: "입체: 지역이 종이를 오려 붙인 듯 아래로 두께가 생깁니다.",
      soft: "소프트: 바탕과 같은 색의 지역이 빛과 그늘로 살짝 솟아 보입니다.",
      neon: "네온: 어두운 바탕에 빛나는 경계선.",
      dots: "도트: 지역 안을 같은 간격의 점으로 채웁니다. 점 색은 지역·데이터 색을 따릅니다. 점 개수는 통계 수량을 뜻하지 않습니다. 이름을 양옆으로 빼면 참고 이미지처럼 정리됩니다.",
      regionDots: "지역별 점: 주변 지역 보기에서는 선택한 도·시군구 안의 읍면동을 기본으로 표시합니다. ‘안쪽 나누기’에서 시군구·읍면동을 바꿀 수 있습니다. 동별 표를 연결하면 점 색으로 차이를 봅니다. 점은 실제 사건·거주 위치가 아니며 리 단위는 지원하지 않습니다.",
    };
    $("lookNote").hidden = !LOOK_NOTE[S.look];
    $("lookNote").textContent = LOOK_NOTE[S.look] || "";
    $("explodeRow").hidden = S.layout !== "explode";
    $("tileGapRow").hidden = $("tileNote").hidden = !(S.layout === "square" || S.layout === "hex");
    document.querySelectorAll(".pane").forEach((el) => (el.hidden = (el.dataset.pane === "look" ? "region" : el.dataset.pane) !== S.panel));
    tblPanel();
    $("clickGroup").hidden = !S.groups.length;
    const setVal = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
    setVal("hTitle", S.heading.title);
    setVal("hSub", S.heading.subtitle);
    setVal("legTitle", S.legend.title);
    if (!S.data.file) setVal("dataText", S.data.text);
    $("hNote").checked = S.heading.note;
    setVal("hNoteText", S.heading.noteText || "");
    $("dataSteps").value = String(S.data.steps);
    $("dataSymbol")._sync();
    const bubble = S.data.symbol === "bubble";
    $("bubbleRow").hidden = !bubble;
    const height = S.data.symbol === "height";
    $("heightRow").hidden = !height;
    $("heightStyle")._sync();
    $("heightNote").textContent = HEIGHT_NOTE[S.data.heightStyle] || HEIGHT_NOTE.block;
    $("bubbleNote").hidden = height;
    ["yaw", "tilt", "heightScale"].forEach((id) => ($(id).value = String(S.data[id])));
    $("bubbleScale").value = String(S.data.bubbleScale || 1);
    ["paletteLbl", "palettes"].forEach((id) => ($(id).hidden = bubble));
    $("dataSteps").closest(".row").hidden = bubble;
    $("dataMethod").value = S.data.method;
    $("dataValues").checked = S.data.showValues;
    document.querySelectorAll(".pal").forEach((b) => b.classList.toggle("on", b.dataset.v === S.data.palette));
    const tp = (k) => document.querySelector(`.pal[data-v="${k}"] i`);
    if (tp("theme")) tp("theme").style.background = `linear-gradient(90deg,${Cl.rampStops(S.colors.target).join(",")})`;
    if (tp("themeDiverge")) tp("themeDiverge").style.background = `linear-gradient(90deg,${Cl.divergingStops(S.colors.target).join(",")})`;
    if (document.activeElement !== $("baseColor")) $("baseColor").value = (S.colors.base || S.colors.target).toLowerCase();
    $("baseDark").checked = !!(S.colors.base && S.colors.fillBg);
    renderGroups();
    $("dataSrc")._sync();
    $("srcStats").hidden = S.data.source !== "stats";
    document.querySelectorAll("#kosisList .chip").forEach((b) => b.setAttribute("aria-pressed", String(S.data.source === "table" && S.data.origin === b.dataset.src)));
    document.querySelectorAll("#statQuick .chip").forEach((b) => b.setAttribute("aria-pressed", S.data.source === "stats" && S.data.by && S.data.by.c === b.dataset.id ? "true" : "false"));
    $("srcTable").hidden = S.data.source !== "table";
    $("srcPins").hidden = S.data.source !== "pins";
    $("pinShape")._sync();
    $("pinColor").value = S.pins.color;
    $("pinLabels").checked = S.pins.labels;
    $("pinByCat").checked = S.pins.byCat;
    $("pinOnline").checked = S.pins.online;
    $("pinSize").value = String(S.pins.size);
    if (document.activeElement !== $("pinText")) $("pinText").value = S.pins.text;
    renderPinList();
    $("map").classList.toggle("editing", S.clickAction === "edit");
    $("cTargetLbl").firstChild.textContent = S.mode === "pick" ? "고른 지역" : S.mode === "all" ? "강조" : "대상";
    $("cNeighborLbl").firstChild.textContent = S.mode === "all" ? "지역" : "주변";
    $("cTarget").value = S.colors.target;
    $("cNeighbor").value = S.colors.neighbor;
    $("cContext").value = S.colors.context;
    $("fillBg").checked = S.fillBg;
    $("shadow").checked = S.shadow;
    document.querySelectorAll(".theme").forEach((b, i) => b.classList.toggle("on", PRESETS[i].name === S.colors.name));
    fillSidoSelect();
    renderCrumbs();
  }

  function fillSidoSelect() {
    const sel = $("pickSido");
    const keys = Object.keys(D.sido).join(",");
    if (sel._keys === keys) return;
    sel._keys = keys;
    const cur = sel.value;
    sel.innerHTML = Object.keys(D.sido).map((k) => `<option value="${k}">${D.sido[k].nm}</option>`).join("");
    if (D.sido[cur]) sel.value = cur;
  }

  function renderCrumbs() {
    const el = $("crumbs");
    el.innerHTML = "";
    if (S.mode !== "around") return;
    const chain = [{ label: "전국", go: () => { S.mode = "all"; render(); } }];
    const t = S.target;
    const f = D[t.lv][t.id];
    chain.push({ label: D.sido[f.sido].nm, t: { lv: "sido", id: f.sido } });
    if (t.lv !== "sido") {
      if (D.si[f.si]) chain.push({ label: D.si[f.si].nm, t: { lv: "si", id: f.si } });
      const sggId = t.lv === "emd" ? f.sgg : t.lv === "sgg" ? t.id : null;
      if (sggId && D.sgg[sggId].city) chain.push({ label: D.sgg[sggId].nm, t: { lv: "sgg", id: sggId } });
      if (t.lv === "emd") chain.push({ label: f.nm, t });
    }
    chain.forEach((c, i) => {
      if (i) {
        const sp = document.createElement("span");
        sp.textContent = "›";
        el.appendChild(sp);
      }
      const last = i === chain.length - 1;
      const n = document.createElement(last ? "b" : "button");
      n.textContent = c.label;
      if (!last) n.onclick = c.go || (() => setTarget(c.t));
      el.appendChild(n);
    });
  }

  function setTarget(t) {
    viewKey="";
    S.mode = "around";
    S.target = t;
    if (S.inner && ORDER[eff(S.inner)] <= ORDER[t.lv]) S.inner = "";
    render();
  }
  function togglePick(id) {
    const i = S.pick.ids.indexOf(id);
    if (i >= 0) S.pick.ids.splice(i, 1);
    else S.pick.ids.push(id);
    render();
  }
  function addPick(ids) {
    for (const id of ids) if (!S.pick.ids.includes(id)) S.pick.ids.push(id);
    render();
  }
  function toggleLabel(key) {
    if (S.labelPick.has(key)) S.labelPick.delete(key);
    else S.labelPick.add(key);
    render();
  }
  function setPickLv(v) {
    const from = eff(S.pick.lv), to = eff(v);
    S.pick.lv = v;
    if (from === to) return;
    const ids = new Set();
    const go = () => { for (const id of S.pick.ids) for (const k of convert(from, id, to)) ids.add(k); S.pick.ids = [...ids]; };
    if (to === "emd" && emdState !== "ready") {
      // 읍면동이 올라온 뒤에 바꾼다
      (window.KRMAP.waiting.emd = window.KRMAP.waiting.emd || []).push(() => { go(); render(); });
    } else go();
  }

  function bindControls() {
    $('dokdoSecret').onclick=openDokdo;
    // 지역 검색 바로 아래에서 색과 이름을 꾸미고, 나머지 지역·배치 설정을 이어서 사용한다.
    const regionPane=document.querySelector('[data-pane="region"]');
    regionPane.firstElementChild.after($("styleHeading").closest("section"),$("nameHeading").closest("section"));
    $("zoomIn").onclick=()=>{if(lastScene){viewBox=V.zoom(viewFrame(),viewBox,1.25);showView();}};
    $("zoomOut").onclick=()=>{if(lastScene){viewBox=V.zoom(viewFrame(),viewBox,.8);showView();}};
    $("zoomFit").onclick=()=>{if(lastScene){viewBox=V.full(lastScene);showView();}};
    $("zoomTarget").onclick=()=>{if(lastScene){viewBox=V.focus(S.look==='regionDots'?viewFrame():lastScene,targetBounds(lastScene));showView();}};
    $("slide").addEventListener("wheel",e=>{
      if (!(e.ctrlKey || e.metaKey) || !lastScene) return;
      const svg=$("map").querySelector("svg"), matrix=svg?.getScreenCTM();
      if (!matrix) return;
      e.preventDefault();
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
      viewBox=V.zoom(viewFrame(),viewBox,e.deltaY<0?1.15:1/1.15,[(p.x-viewBox[0])/viewBox[2],(p.y-viewBox[1])/viewBox[3]]);
      showView();
    },{passive:false,capture:true});
    const mapPan=$("map");let pan=null,turnFrame=0;
    mapPan.style.touchAction='none';
    mapPan.addEventListener('pointerdown',e=>{
      if(e.button!==0||!viewBox||!lastScene||e.target.closest('button,a'))return;
      if(S.clickAction==='edit'&&e.target.closest('[data-id]'))return;
      const matrix=mapPan.querySelector('svg')?.getScreenCTM();if(!matrix)return;
      pan={id:e.pointerId,x:e.clientX,y:e.clientY,box:viewBox.slice(),k:1/matrix.a,moved:false,turn:lastScene.relief&&!e.shiftKey?{yaw:S.data.yaw,tilt:S.data.tilt}:null};
    });
    mapPan.addEventListener('pointermove',e=>{
      if(!pan||e.pointerId!==pan.id)return;
      const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
      if(!pan.moved&&Math.hypot(dx,dy)<4)return;
      if(!pan.moved)mapPan.setPointerCapture(e.pointerId);
      pan.moved=true;e.preventDefault();mapPan.classList.add('panning');
      if(pan.turn){
        S.data.yaw=Math.round(((pan.turn.yaw-dx*.4+180)%360+360)%360-180);
        S.data.tilt=Math.round(Math.max(20,Math.min(85,pan.turn.tilt+dy*.3)));
        // 돌리는 동안은 지도만 한 화면에 한 번씩 다시 그리고, 놓을 때 나머지를 맞춘다
        turnFrame=turnFrame||requestAnimationFrame(()=>{turnFrame=0;lastScene=St.buildScene(D,S,ctx,1600);mapPan.innerHTML=R.toSVG(lastScene,{interactive:true});showView();});
        return;
      }
      viewBox=[pan.box[0]-dx*pan.k,pan.box[1]-dy*pan.k,pan.box[2],pan.box[3]];showView();
    });
    const endPan=e=>{if(!pan||e.pointerId!==pan.id)return;if(pan.moved)suppressMapClickUntil=Date.now()+400;const turned=pan.moved&&pan.turn;pan=null;mapPan.classList.remove('panning');if(mapPan.hasPointerCapture(e.pointerId))mapPan.releasePointerCapture(e.pointerId);if(turned){cancelAnimationFrame(turnFrame);turnFrame=0;render();}};
    mapPan.addEventListener('pointerup',endPan);mapPan.addEventListener('pointercancel',endPan);
    window.addEventListener("resize",()=>{if(lastScene)showView();});
    seg("mode", () => S.mode, (v) => {
      if (v === "pick" && !S.pick.ids.length && S.mode === "around") {
        // 지금 보던 대상을 처음 고른 영역으로
        S.pick.ids = convert(S.target.lv, S.target.id, eff(S.pick.lv));
      }
      S.mode = v;
    });
    seg("depth", () => S.depth, (v) => (S.depth = +v));
    seg("nbLevel", () => S.nbLevel, (v) => (S.nbLevel = v));
    seg("inner", () => S.inner, (v) => (S.inner = v));
    seg("aspect", () => (S.aspect ? String(S.aspect) : ""), (v) => (S.aspect = v ? +v : null));
    seg("pickLv", () => S.pick.lv, setPickLv);
    seg("pickFit", () => (S.pick.fit ? "1" : "0"), (v) => (S.pick.fit = v === "1"));
    seg("allLv", () => S.allLv, (v) => (S.allLv = v));
    $("insetList").innerHTML = Object.keys(R.INSETS).map((n) => `<button class="chip sm" data-v="${n}" aria-pressed="false">${n}</button>`).join("")
      + `<button class="chip sm" data-v="*" aria-pressed="false">모두</button>`;
    $("insetList").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const all = Object.keys(R.INSETS), cur = new Set(S.insets || []);
      if (b.dataset.v === "*") S.insets = cur.size === all.length ? [] : all;
      else { cur.has(b.dataset.v) ? cur.delete(b.dataset.v) : cur.add(b.dataset.v); S.insets = all.filter((n) => cur.has(n)); }
      render();
    });
    seg("labelMode", () => S.labelMode, (v) => {
      if (v === "pick" && S.labelMode !== "pick" && !S.labelPick.size && lastScene) {
        // 지금 보이는 이름들에서 시작해 빼고 싶은 것만 끄면 되도록
        for (const t of lastScene.texts) if (!t.sub) S.labelPick.add(t.lv + ":" + t.id);
      }
      if (v === "pick") S.clickAction = "label";
      S.labelMode = v;
    });
    seg("clickAction", () => S.clickAction, (v) => {
      if (v === "label" && S.labelMode !== "pick") {
        if (!S.labelPick.size && lastScene) for (const t of lastScene.texts) if (!t.sub) S.labelPick.add(t.lv + ":" + t.id);
        S.labelMode = "pick";
      }
      if (v !== "edit") S.editKey = null;
      S.clickAction = v;
    });
    seg("layout", () => S.layout, (v) => (S.layout = v));
    seg("look", () => S.look || "flat", (v) => (S.look = v));
    seg("legPos", () => S.legend.pos, (v) => (S.legend.pos = v));
    seg("ptab", () => S.panel, (v) => { S.panel = v; tblPanel(); });
    $("tileGap").addEventListener("input", (e) => { S.tileGap = +e.target.value; clearTimeout(bindControls._t); bindControls._t = setTimeout(render, 40); });
    bindExtras();
    $("explodeAmt").addEventListener("input", (e) => { S.explodeAmt = +e.target.value; clearTimeout(bindControls._t); bindControls._t = setTimeout(render, 40); });
    $("resetEdits").onclick = () => { S.offsets = {}; S.styles = {}; S.editKey = null; render(); };
    bindEditor();
    bindDeck();

    const chk = (id, set) => $(id).addEventListener("change", (e) => { set(e.target.checked); render(); });
    chk("splitGu", (v) => {
      const before = eff(S.pick.lv);
      S.splitGu = v;
      const after = eff(S.pick.lv);
      if (before !== after) {
        const ids = new Set();
        for (const id of S.pick.ids) for (const k of convert(before, id, after)) ids.add(k);
        S.pick.ids = [...ids];
      }
    });
    chk("sido17", (v) => {
      S.sido17 = v;
      R.useSido17(D, v);
      buildIndex();
      if (S.target.lv === "sido" && !D.sido[S.target.id]) S.target = { lv: "sido", id: remapSido([S.target.id])[0] };
      if (S.pick.lv === "sido") S.pick.ids = remapSido(S.pick.ids);
    });
    chk("backgroundRegions", (v) => {if(S.mode==="pick")S.pick.hideOthers=!v;else S.context=v;});
    chk("snapRegions", (v) => (S.snapRegions=v));
    chk("sidoLines", (v) => (S.sidoLines = v));
    chk("subLabel", (v) => (S.subLabel = v));
    chk("leaders", (v) => (S.leaders = v));
    seg("labelPlace", () => S.labelPlace || "auto", (v) => (S.labelPlace = v));
    chk("halo", (v) => (S.halo = v));
    chk("distinct", (v) => (S.distinct = v));
    chk("shadow", (v) => (S.shadow = v));
    chk("fillBg", (v) => (S.fillBg = v));
    let t;
    const slider = (id, set) => $(id).addEventListener("input", (e) => { set(+e.target.value); clearTimeout(t); t = setTimeout(render, 60); });
    slider("fontScale", (v) => (S.fontScale = v));
    slider("lineScale", (v) => (S.lineScale = v));
    const col = (id, key) => $(id).addEventListener("input", (e) => { S.colors[key] = e.target.value.toUpperCase(); S.colors.name = null; clearTimeout(t); t = setTimeout(render, 60); });
    col("cTarget", "target");
    col("cNeighbor", "neighbor");
    col("cContext", "context");

    // 기준 색 하나 → 색 조합 전체
    let sugN = 0;
    const applyBase = (hex) => {
      S.colors = Cl.themeFrom(hex, { dark: $("baseDark").checked });
      S.fillBg = $("baseDark").checked ? true : S.fillBg && !!S.colors.fillBg;
      if (!["theme", "themeDiverge"].includes(S.data.palette)) S.data.palette = S.data.palette === "diverge" ? "themeDiverge" : "theme";
      render();
    };
    $("baseColor").addEventListener("input", (e) => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => applyBase(v), 60); });
    $("baseSuggest").onclick = () => { const hex = Cl.suggest(sugN++); $("baseColor").value = hex.toLowerCase(); applyBase(hex); };
    $("baseDark").addEventListener("change", () => applyBase($("baseColor").value));

    const ps = $("presets");
    PRESETS.forEach((p) => {
      const b = document.createElement("button");
      b.className = "theme";
      b.setAttribute("aria-label", `색 테마: ${p.name}`);
      b.innerHTML =
        `<div class="pv" style="background:${p.context}"><i class="n1" style="background:${p.neighbor}"></i>` +
        `<i class="n2" style="background:${p.neighbor}"></i><i class="t" style="background:${p.target}"></i></div><span>${p.name}</span>`;
      b.onclick = () => {
        const wasDark = !!S.colors.fillBg;
        S.colors = Object.assign({}, p);
        if (p.fillBg) S.fillBg = true;
        else if (wasDark) S.fillBg = false;
        render();
      };
      ps.appendChild(b);
    });

    $("pickAddSido").onclick = () => {
      const lv = eff(S.pick.lv);
      if (lv === "emd" && emdState !== "ready") { loadEmd(); toast("읍면동을 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요."); return; }
      addPick(convert("sido", $("pickSido").value, lv));
    };
    $("pickClear").onclick = () => { S.pick.ids = []; render(); };

    // 지도 클릭
    $("map").addEventListener("click", (e) => {
      if(Date.now()<suppressMapClickUntil)return;
      const p = e.target.closest("[data-id]");
      if (!p) return;
      const lv = p.dataset.lv, id = p.dataset.id;
      if (S.clickAction === "edit") return; // 끌기·선택은 pointer 이벤트에서
      if (S.clickAction === "group") return paintGroup(lv + ":" + id);
      if (S.labelMode === "pick" && S.clickAction === "label") return toggleLabel(lv + ":" + id);
      if (S.mode === "pick") return togglePick(id);
      setTarget({ lv, id });
    });

    $("slidesOpen").onclick = () => D && openSlides(slidesHtml);
    bindTable();
    $("slidesSave").onclick = () => D && saveSlides(slidesHtml);
    $("dlSvg").onclick = exportSVG;
    $("dlPng").onclick = exportPNG;
    $("dlPptx").onclick = exportPPTX;
    $("copyList").onclick = copyList;
    bindSearch();
    bindSim();
  }

  // ---------- 데이터 · 그룹 · 범례 · 제목 조작 ----------
  function renderDataReport() {
    const el = $("dataReport");
    const dr = dataResult();
    renderDataCols(dr);
    $("dataLook").hidden = !dr;
    if (S.data.source === "stats") {
      const st = window.KRMAP.stats;
      $("statsNote").textContent = st ? `행정안전부 주민등록 인구통계 ${st.meta.month}월말 기준 · 시도·시군구 단위. ${st.meta.note}` : "기본 통계를 불러오지 못했습니다.";
      if (drawnLevels().includes("emd") && dr && !Object.keys(dr.fills).length) {
        el.className = "note warn";
        el.textContent = "기본 통계는 시도·시군구 단위까지 있습니다. 지도 단위를 시군구 이상으로 바꿔 주세요.";
        return;
      }
    }
    if (S.data.source === "pins" && !dr) {
      el.className = "note";
      el.textContent = "아직 찍은 핀이 없습니다. '지점' 탭에서 핀을 찍어 주세요.";
      return;
    }
    if (!S.data.source) { el.className = "note"; el.textContent = "기본 통계(인구·세대·연령), 내 표·파일(통계·여론조사), 지점 수 중에서 골라 지도를 칠합니다."; return; }
    if (S.data.file && !ctx.bigText) {
      el.className = "note warn";
      el.textContent = `파일(${S.data.file})은 브라우저에 남지 않습니다. 다시 열어 주세요.`;
      return;
    }
    if (S.data.source === "table" && !dataSource().trim()) {
      el.className = "note";
      el.textContent = "숫자는 크기에 따라 단계별로, 글자(본사·지사 등)는 분류별로, 후보별 지지율은 1위 색으로 칠합니다. 지금 지도 단위(시도·시군구·읍면동)에 맞춰 이름이나 행정기관코드로 지역을 찾습니다.";
      return;
    }
    if (!dr) { el.textContent = "읍면동을 불러오는 중입니다…"; return; }
    const what = { cat: "분류별", num: "숫자 단계", win: "1위 색" }[dr.kind] || "";
    const shown = Object.keys(dr.fills).length;
    const parts = [(S.data.file ? `${S.data.file}: ` : "") + `지도에서 ${shown}곳을 칠했습니다` + (what ? ` (${what})` : "") + (dr.matched > shown ? ` · 표에서 찾은 지역 ${dr.matched}곳` : "")];
    if (dr.ds.note) parts.push(dr.ds.note);
    const kosis = S.data.origin && (window.KRMAP.kosis || []).find((t) => t.source === S.data.origin);
    if (kosis) parts.push(kosis.source + (kosis.lost.length ? `. 구역이 바뀌어 자료가 없는 옛 지역: ${kosis.lost.join(", ")}` : ""));
    if (/\(예시\)/.test(dataSource())) parts.push("예시 숫자는 무작위입니다. 실제 통계가 아닙니다");
    if (dr.ds.builtin) { el.textContent = parts.join(" · "); el.className = "note"; return; }
    if (dr.ambiguous.length) parts.push(`같은 이름이 여러 곳: ${dr.ambiguous.slice(0, 6).join(", ")} — "대전 중구"처럼 시도를 붙여 주세요`);
    if (dr.unmatched.length) parts.push(`못 찾은 이름 ${dr.unmatched.length}개: ${dr.unmatched.slice(0, 6).join(", ")}${dr.unmatched.length > 6 ? " …" : ""}`);
    el.textContent = parts.join(" · ");
    el.className = "note" + (dr.unmatched.length || dr.ambiguous.length ? " warn" : "");
  }
  /** 색칠 기준 · 비율 · 1위 항목 · 이름 아래 값 고르기 */
  function renderDataCols(dr) {
    const box = $("dataCols");
    const ds = dr && dr.ds;
    box.hidden = !ds || !ds.columns.length;
    if (box.hidden) return;
    const sig = JSON.stringify([ctx.dsCache.ver, S.data.by, S.data.labels, dr.by]);
    if (box._sig === sig) return;
    box._sig = sig;
    const by = dr.by || {};
    const nums = ds.columns.filter((c) => c.kind !== "text");
    const sel = $("dataBy");
    sel.innerHTML =
      ds.columns.map((c) => `<option value="col:${c.id}">${c.name}${c.kind === "text" ? " (분류)" : ""}</option>`).join("") +
      (nums.length >= 2 ? `<option value="ratio">두 값의 비율 (A ÷ B)</option><option value="win">여론조사 1위 (항목 중 가장 큰 값)</option>` : "");
    sel.value = by.t === "col" ? "col:" + by.c : by.t || "";
    $("ratioRow").hidden = by.t !== "ratio";
    $("winRow").hidden = by.t !== "win";
    const opts = nums.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
    if (by.t === "ratio") {
      $("ratioA").innerHTML = opts; $("ratioB").innerHTML = opts;
      $("ratioA").value = by.a; $("ratioB").value = by.b;
    }
    const chipRow = (el, items, isOn, onClick) => {
      el.innerHTML = "";
      for (const c of items) {
        const b = document.createElement("button");
        b.className = "chip sm";
        b.textContent = c.name;
        b.setAttribute("aria-pressed", isOn(c) ? "true" : "false");
        b.onclick = () => onClick(c);
        el.appendChild(b);
      }
    };
    if (by.t === "win") chipRow($("winCols"), nums, (c) => by.cols.includes(c.id), (c) => {
      const cols = by.cols.includes(c.id) ? by.cols.filter((x) => x !== c.id) : by.cols.concat(c.id);
      if (cols.length >= 2) { S.data.by = { t: "win", cols }; render(); } else toast("1위를 가리려면 두 항목 이상이 필요합니다");
    });
    const current = S.data.labels || (by.t === "col" ? [by.c] : []);
    chipRow($("labelCols"), ds.columns, (c) => current.includes(c.id), (c) => {
      let next = current.includes(c.id) ? current.filter((x) => x !== c.id) : current.concat(c.id);
      if (next.length > 3) next = next.slice(-3);
      S.data.labels = next;
      if (!S.data.showValues) S.data.showValues = true;
      render();
    });
  }
  function renderGroups() {
    const el = $("groupList");
    const sig = JSON.stringify([S.groups, S.activeGroup, Object.values(S.styles).map((x) => x.group)]);
    if (el._sig === sig) return;
    el._sig = sig;
    el.innerHTML = "";
    if (!S.groups.length) { el.innerHTML = '<p class="note">예: 본사 · 지사 · 대리점처럼 지역을 묶어 같은 색으로 칠하고 범례에 이름을 넣습니다.</p>'; return; }
    for (const g of S.groups) {
      const n = Object.values(S.styles).filter((x) => x.group === g.id).length;
      const row = document.createElement("div");
      row.className = "grp" + (S.activeGroup === g.id ? " on" : "");
      row.innerHTML = `<input type="radio" name="grp" aria-label="이 그룹으로 칠하기" ${S.activeGroup === g.id ? "checked" : ""}>` +
        `<input type="color" value="${g.color}" aria-label="그룹 색"><input type="text" maxlength="20" aria-label="그룹 이름"><small>${n}곳</small><button class="x" aria-label="그룹 지우기">✕</button>`;
      const [radio, color, name, , del] = row.children;
      name.value = g.name;
      radio.onchange = () => { S.activeGroup = g.id; S.clickAction = "group"; render(); };
      color.oninput = (e) => { g.color = e.target.value.toUpperCase(); clearTimeout(renderGroups._t); renderGroups._t = setTimeout(render, 50); };
      name.oninput = (e) => { g.name = e.target.value; clearTimeout(renderGroups._t); renderGroups._t = setTimeout(render, 250); };
      del.onclick = () => {
        S.groups = S.groups.filter((x) => x !== g);
        for (const k in S.styles) if (S.styles[k].group === g.id) { delete S.styles[k].group; if (!Object.keys(S.styles[k]).length) delete S.styles[k]; }
        if (S.activeGroup === g.id) { S.activeGroup = null; if (S.clickAction === "group") S.clickAction = "main"; }
        render();
      };
      el.appendChild(row);
    }
  }
  function paintGroup(key) {
    if (!S.activeGroup) { toast("왼쪽 '데이터 · 범례'에서 칠할 그룹을 먼저 고르세요"); return; }
    const st = Object.assign({}, S.styles[key]);
    if (st.group === S.activeGroup) delete st.group;
    else st.group = S.activeGroup;
    if (Object.keys(st).length) S.styles[key] = st;
    else delete S.styles[key];
    render();
  }
  const QUICK = [["pop", "총인구"], ["young", "20~39세"], ["youngR", "20~39세 비율"], ["old60R", "60세 이상 비율"], ["old70R", "70세 이상 비율"], ["yoyR", "1년 증감률"], ["hh", "세대수"], ["agingI", "고령화 지수"]];
  function renderPinList() {
    const el = $("pinList");
    const sig = JSON.stringify([S.pins.items, S.pins.byCat, S.pins.color]);
    if (el._sig === sig) return;
    el._sig = sig;
    el.innerHTML = "";
    const cats = pinCats();
    S.pins.items.forEach((it, i) => {
      const row = document.createElement("div");
      row.className = "pinrow";
      const col = S.pins.byCat && it.cat ? (cats.find((c) => c.name === it.cat) || {}).color : S.pins.color;
      row.innerHTML = `<i style="background:${it.x != null ? col : "transparent"};border:1px solid ${col}"></i><span></span><small class="${it.x == null ? "bad" : ""}"></small><button class="x" aria-label="이 지점 빼기">✕</button>`;
      row.children[1].textContent = it.name + (it.cat ? ` · ${it.cat}` : "");
      row.children[1].title = it.addr || "";
      const best = it.keys && (it.keys.emd || it.keys.sgg || it.keys.si || it.keys.sido);
      const reg = best ? (([l, d]) => (D[l] && D[l][d] ? D[l][d].nm : ""))(best.split(":")) : "";
      row.children[2].textContent = it.q + (reg && it.q !== "못 찾음" ? ` · ${reg}` : "");
      row.children[3].onclick = () => { S.pins.items.splice(i, 1); render(); };
      el.appendChild(row);
    });
  }
  function waitEmd() {
    if (emdState === "ready") return Promise.resolve();
    return new Promise((ok) => { (window.KRMAP.waiting.emd = window.KRMAP.waiting.emd || []).push(ok); loadEmd(); });
  }
  let onlineBlocked = false;
  async function placePins() {
    const list = Pn.parse($("pinText").value);
    S.pins.text = $("pinText").value;
    if (!list.length) { toast("지점 목록이 비어 있습니다"); return; }
    const btn = $("pinApply");
    btn.disabled = true;
    try {
      await waitEmd();
      const idx = Pn.aliasIndex(D, R.sidoShort);
      const items = [];
      let online = S.pins.online && !onlineBlocked;
      for (let n = 0; n < list.length; n++) {
        const it = list[n];
        let res = null;
        if (it.ll) {
          const [x, y] = Pn.toData(it.ll[0], it.ll[1]);
          res = { x, y, keys: Pn.locate(D, x, y, R.decode), q: "정확" };
        } else {
          if (online) {
            $("pinReport").textContent = `주소 검색 중… ${n + 1} / ${list.length}`;
            try {
              const ll = await Pn.geocodeOnline(it.addr);
              if (ll) { const [x, y] = Pn.toData(ll[0], ll[1]); const keys = Pn.locate(D, x, y, R.decode); if (keys) res = { x, y, keys, q: "인터넷 검색" }; }
              await new Promise((r) => setTimeout(r, 1100)); // 이용 규칙: 1초에 한 번
            } catch (e) {
              online = false;
              onlineBlocked = true;
              toast("이 화면에서는 인터넷 주소 검색이 막혀 있어, 주소 속 동·시군구 이름으로 대략 찍습니다");
            }
          }
          if (!res) {
            const r = Pn.findRegion(D, it.addr, R.sidoShort, idx);
            if (r) { const [l, i] = r.key.split(":"); const lp = D[l][i].lp; res = { x: lp[0], y: lp[1], keys: Pn.keysOf(D, r.key), q: r.quality }; }
          }
        }
        items.push(Object.assign({ name: it.name, addr: it.addr, cat: it.cat }, res || { q: "못 찾음" }));
      }
      S.pins.items = items;
      const exact = items.filter((x) => x.q === "정확" || x.q === "인터넷 검색").length, rough = items.filter((x) => x.x != null).length - exact, fail = items.length - exact - rough;
      $("pinReport").textContent = `${items.length}곳 중 정확 ${exact} · 대략(지역 가운데) ${rough}` + (fail ? ` · 못 찾음 ${fail}` : "") + (rough ? ". 정확히 찍으려면 위도·경도를 넣어 주세요" : "");
      render();
    } finally {
      btn.disabled = false;
    }
  }
  function bindExtras() {
    let t;
    seg("dataSrc", () => S.data.source || "", (v) => { S.data.source = v; S.data.by = null; S.data.labels = null; if (v && S.legend.pos === "none") S.legend.pos = "br"; });
    const q = $("statQuick");
    for (const [id, name] of QUICK) {
      const b = document.createElement("button");
      b.className = "chip sm";
      b.textContent = name;
      b.dataset.id = id;
      b.onclick = () => { S.data.source = "stats"; S.data.by = { t: "col", c: id }; S.data.labels = null; render(); };
      q.appendChild(b);
    }
    seg("pinShape", () => S.pins.shape, (v) => (S.pins.shape = v));
    $("pinColor").addEventListener("input", (e) => { S.pins.color = e.target.value.toUpperCase(); clearTimeout(t); t = setTimeout(render, 60); });
    $("pinLabels").onchange = (e) => { S.pins.labels = e.target.checked; render(); };
    $("pinByCat").onchange = (e) => { S.pins.byCat = e.target.checked; render(); };
    $("pinOnline").onchange = (e) => { S.pins.online = e.target.checked; render(); };
    $("pinSize").addEventListener("input", (e) => { S.pins.size = +e.target.value; clearTimeout(t); t = setTimeout(render, 60); });
    $("pinText").addEventListener("input", (e) => { S.pins.text = e.target.value; });
    $("pinApply").onclick = placePins;
    $("pinClear").onclick = () => { S.pins.items = []; S.pins.text = ""; $("pinText").value = ""; render(); };
    $("pinCount").onclick = () => { S.data.source = "pins"; S.data.by = null; S.data.labels = null; S.panel = "data"; if (S.legend.pos === "none") S.legend.pos = "br"; render(); };
    $("pinSample").onclick = () => {
      $("pinText").value = "이름\t주소\t분류\n대전 본사(예시)\t36.3504, 127.3845\t본사\n세종 지점(예시)\t세종특별자치시 보람동\t지점\n청주 지점(예시)\t충청북도 청주시 상당구 북문로\t지점\n공주 매장(예시)\t충남 공주시 웅진동\t매장\n논산 매장(예시)\t충남 논산시 취암동\t매장";
      placePins();
    };
    $("pinFile").onclick = () => $("pinFileInput").click();
    $("pinFileInput").onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      const buf = await f.arrayBuffer();
      let text = new TextDecoder("utf-8").decode(buf);
      if (text.includes("\uFFFD")) { try { text = new TextDecoder("euc-kr").decode(buf); } catch (err) { /* 그대로 */ } }
      $("pinText").value = text.replace(/,/g, "\t");
      placePins();
    };
    const later = (ms) => { clearTimeout(t); t = setTimeout(render, ms); };
    $("hTitle").addEventListener("input", (e) => { S.heading.title = e.target.value; later(200); });
    $("hSub").addEventListener("input", (e) => { S.heading.subtitle = e.target.value; later(200); });
    $("hNote").addEventListener("change", (e) => { S.heading.note = e.target.checked; render(); });
    $("hNoteText").addEventListener("input", (e) => { S.heading.noteText = e.target.value; if (e.target.value) S.heading.note = true; clearTimeout(bindControls._n); bindControls._n = setTimeout(render, 200); });
    $("legTitle").addEventListener("input", (e) => { S.legend.title = e.target.value; later(200); });
    $("dataText").addEventListener("input", (e) => { S.data.text = e.target.value; S.data.origin = S.data.file = ""; ctx.bigText = ""; });
    const newData = () => { S.data.by = null; S.data.labels = null; S.compare.enabled=false; S.timeline.enabled=false; };
    $("dataApply").onclick = () => {
      S.data.source = "table";
      if (!S.data.file) S.data.text = $("dataText").value;
      newData();
      if (S.legend.pos === "none") S.legend.pos = "br";
      if (S.labelMode === "none") S.labelMode = "all";
      render();
      const dr = dataResult();
      if (dr && dr.matched) toast(`지도에서 ${Object.keys(dr.fills).length}곳을 칠했습니다`);
    };
    $("dataClear").onclick = () => { S.data.text = S.data.origin = S.data.file = ""; ctx.bigText = ""; $("dataText").value = ""; newData(); render(); };
    // 예시: 지금 보이는 지역 이름으로 무작위 숫자 표를 만든다 (열 이름에 "(예시)"를 붙여 실제 통계와 헷갈리지 않게)
    document.querySelectorAll("[data-sample]").forEach((btn) => (btn.onclick = () => {
      const lv = drawnLevels()[0];
      const keys = lastScene ? [...new Set(lastScene.polys.filter((p) => !/context|shadow|legend/.test(p.group) && p.lv === lv).map((p) => p.id))] : [];
      const ids = (keys.length ? keys : Object.keys(D[lv])).slice(0, 80);
      const nm = (id) => { const f = D[lv][id]; return lv === "sido" ? f.nm : R.sidoShort(D.sido[f.sido].nm) + " " + (f.city && lv === "sgg" ? f.city + " " : "") + f.nm; };
      const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
      let text;
      if (btn.dataset.sample === "stat") {
        text = "지역\t총인구(예시)\t청년 19~34세(예시)\t노인 65세 이상(예시)\n" + ids.map((id) => {
          const p = rnd(30000, 600000), y = Math.round(p * (0.12 + Math.random() * 0.14)), o = Math.round(p * (0.12 + Math.random() * 0.25));
          return `${nm(id)}\t${p}\t${y}\t${o}`;
        }).join("\n");
      } else if (btn.dataset.sample === "poll") {
        text = "지역\t후보 A(예시)\t후보 B(예시)\t후보 C(예시)\n" + ids.map((id) => {
          const a = rnd(25, 55), b = rnd(25, 55), c = Math.max(0, 100 - a - b - rnd(0, 10));
          return `${nm(id)}\t${a}%\t${b}%\t${c}%`;
        }).join("\n");
      } else {
        text = "지역\t값(예시)\n" + ids.map((id) => `${nm(id)}\t${rnd(20, 200)}`).join("\n");
      }
      S.data.text = text; S.data.origin = S.data.file = ""; ctx.bigText = "";
      $("dataText").value = text;
      $("dataApply").click();
    }));
    $("dataFile").onclick = () => $("dataFileInput").click();
    $("dataFileInput").onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      const text = await fileText(f);
      const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
      S.data.source = "table";
      if (text.length > 150000) {
        ctx.bigText = text; S.data.file = f.name; S.data.text = S.data.origin = "";
        $("dataText").value = `[파일] ${f.name} — ${lines.toLocaleString("ko-KR")}줄 (지우기를 누르면 직접 붙여넣을 수 있습니다)`;
      } else {
        S.data.text = text; S.data.origin = S.data.file = ""; ctx.bigText = "";
        $("dataText").value = text;
      }
      newData();
      if (S.legend.pos === "none") S.legend.pos = "br";
      render();
      const dr = dataResult();
      toast(dr && dr.matched ? `지도에서 ${Object.keys(dr.fills).length}곳을 칠했습니다` : "파일에서 지역을 찾지 못했습니다. 지역 이름이나 행정기관코드 열이 있는지 확인해 주세요");
    };
    $("dataBy").onchange = (e) => {
      const v = e.target.value, ds = dataset();
      const nums = ds.columns.filter((c) => c.kind !== "text");
      if (v.startsWith("col:")) S.data.by = { t: "col", c: v.slice(4) };
      else if (v === "ratio") {
        const total = nums.find((c) => /총인구|인구$|합계|전체/.test(c.name)) || nums[nums.length - 1];
        const part = nums.find((c) => c !== total && c.kind === "count") || nums[0];
        S.data.by = { t: "ratio", a: part.id, b: total.id };
      } else if (v === "win") S.data.by = { t: "win", cols: nums.map((c) => c.id) };
      S.data.labels = null;
      render();
    };
    const ratio = () => { S.data.by = { t: "ratio", a: $("ratioA").value, b: $("ratioB").value }; render(); };
    $("ratioA").onchange = ratio;
    $("ratioB").onchange = ratio;
    const pal = $("palettes");
    for (const [k, p] of Object.entries(X.PALETTES)) {
      const b = document.createElement("button");
      b.className = "pal";
      b.dataset.v = k;
      b.innerHTML = `<i style="background:linear-gradient(90deg,${p.stops.join(",")})"></i>${p.name}`;
      b.onclick = () => { S.data.palette = k; render(); };
      pal.appendChild(b);
    }
    // 지금 색 조합에서 만든 단계 (색 조합을 바꾸면 따라 바뀐다)
    for (const [k, name] of [["theme", "테마 색"], ["themeDiverge", "테마 ↔ 반대"]]) {
      const b = document.createElement("button");
      b.className = "pal";
      b.dataset.v = k;
      b.innerHTML = `<i></i>${name}`;
      b.onclick = () => { S.data.palette = k; render(); };
      pal.appendChild(b);
    }
    $("dataSteps").onchange = (e) => { S.data.steps = +e.target.value; render(); };
    seg("dataSymbol", () => S.data.symbol || "fill", (v) => (S.data.symbol = v));
    $("bubbleScale").addEventListener("input", (e) => { S.data.bubbleScale = +e.target.value; clearTimeout(bindControls._b); bindControls._b = setTimeout(render, 50); });
    seg("heightStyle", () => S.data.heightStyle || "block", (v) => (S.data.heightStyle = v));
    for (const id of ["yaw", "tilt", "heightScale"]) $(id).addEventListener("input", (e) => { S.data[id] = +e.target.value; clearTimeout(bindControls._h); bindControls._h = setTimeout(render, 50); });
    $("dataMethod").onchange = (e) => { S.data.method = e.target.value; render(); };
    $("dataValues").onchange = (e) => { S.data.showValues = e.target.checked; render(); };
    const GROUP_COLORS = ["#EF6B4C", "#14A37F", "#F2B33D", "#8B5CF6", "#3361E0", "#E0559A", "#4BB3D9", "#8C6D46"];
    $("groupAdd").onclick = () => {
      const id = "g" + Date.now().toString(36);
      const names = ["본사", "지사", "대리점", "예정", "그룹 5", "그룹 6", "그룹 7", "그룹 8"];
      S.groups.push({ id, name: names[S.groups.length] || `그룹 ${S.groups.length + 1}`, color: GROUP_COLORS[S.groups.length % GROUP_COLORS.length] });
      S.activeGroup = id;
      S.clickAction = "group";
      if (S.legend.pos === "none") S.legend.pos = "br";
      render();
      toast("지도에서 지역을 누르면 이 그룹 색으로 칠해집니다");
    };

    // 되돌리기 · 작업 파일 · 이미지 복사
    $("undo").onclick = () => stepHistory(-1);
    $("redo").onclick = () => stepHistory(1);
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "z") { e.preventDefault(); stepHistory(e.shiftKey ? 1 : -1); }
      else if (k === "y") { e.preventDefault(); stepHistory(1); }
    });
    $("saveWork").onclick = () => {
      const body = JSON.stringify({ app: "행정구역 지도 추출기", version: 1, saved: new Date().toISOString(), state: JSON.parse(snapshot()), deck: deck.length ? deck.map((it) => it.state) : undefined, fileText: S.data.file ? ctx.bigText : undefined }, null, 1);
      saveFile("지도작업_" + baseName(lastScene || { title: "지도" }) + ".json", body, "application/json");
    };
    $("loadWork").onclick = () => $("loadFile").click();
    $("loadFile").onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      try {
        const o = JSON.parse(await f.text());
        ctx.bigText = o.fileText || "";
        restore(o.state || o);
        if (Array.isArray(o.deck)) { deck = o.deck.map((st, i) => ({ state: st, title: (st.heading && st.heading.title) || `지도 ${i + 1}` })); saveDeck(); }
        if (S.data.file && ctx.bigText) $("dataText").value = `[파일] ${S.data.file}`;
        render();
        toast("작업을 불러왔습니다");
      } catch (err) {
        toast("작업 파일을 읽지 못했습니다. 이 도구에서 저장한 .json 파일인지 확인해 주세요.");
      }
    };
    $("copyImg").onclick = copyImage;
  }

  // ---------- 슬라이드 묶음 ----------
  const DECK = "krmap.deck.v1", DECK_MAX = 300;
  let deck = [];
  try { deck = JSON.parse(localStorage.getItem(DECK) || "[]") || []; } catch (e) { deck = []; }
  function saveDeck() {
    try { localStorage.setItem(DECK, JSON.stringify(deck)); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    renderDeck();
  }
  // 제목에 {지역} 이 있으면 바꿔 넣고, 없으면 지역 이름을 앞에 붙인다 (명령줄 --each 와 같은 규칙)
  const titledFor = (title, name) => (title && title.includes("{지역}") ? title.split("{지역}").join(name) : [name, title].filter(Boolean).join(" "));
  function renderDeck() {
    $("deckWarnings").hidden = true;
    $("deckWarnings").textContent = "";
    const list = $("deckList");
    list.innerHTML = "";
    deck.forEach((it, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<button class="open" title="이 장을 편집기로 불러오기"></button><button class="x" aria-label="빼기">×</button>`;
      li.querySelector(".open").textContent = it.title;
      li.querySelector(".open").onclick = () => { restore(it.state); render(); toast(`${i + 1}번째 장을 불러왔습니다`); };
      li.querySelector(".x").onclick = () => { deck.splice(i, 1); saveDeck(); };
      list.appendChild(li);
    });
    $("deckCount").textContent = deck.length ? `${deck.length}장` : "비어 있음";
    $("deckActions").hidden = !deck.length;
  }
  function pushSlides(states) {
    const room = DECK_MAX - deck.length;
    if (room <= 0) { toast(`묶음은 ${DECK_MAX}장까지 담을 수 있습니다`); return; }
    const add = states.slice(0, room);
    for (const st of add) deck.push({ state: st, title: st.heading.title || st._label || "지도" });
    add.forEach((st) => delete st._label);
    saveDeck();
    toast(add.length === 1 ? "묶음에 담았습니다" : `${add.length}장을 담았습니다`);
  }
  const baseState = () => { const st = JSON.parse(snapshot()); st.offsets = {}; st.editKey = null; return st; };
  function bindDeck() {
    renderDeck();
    $("deckAdd").onclick = () => {
      const st = JSON.parse(snapshot());
      const name = S.mode === "around" && D[S.target.lv][S.target.id] ? D[S.target.lv][S.target.id].nm : "";
      if (st.heading.title && st.heading.title.includes("{지역}")) st.heading.title = titledFor(st.heading.title, name);
      st._label = (lastScene && lastScene.title) || "지도";
      pushSlides([st]);
    };
    $("deckEachSido").onclick = () => {
      const base = baseState();
      pushSlides(Object.keys(D.sido).map((id) => {
        const st = JSON.parse(JSON.stringify(base));
        st.mode = "around";
        st.target = { lv: "sido", id };
        st.heading.title = titledFor(base.heading.title, D.sido[id].nm);
        return st;
      }));
    };
    $("deckEachSi").onclick = () => {
      const t = S.mode === "around" ? S.target : S.mode === "pick" && S.pick.ids.length ? { lv: S.pick.lv, id: S.pick.ids[0] } : null;
      const sid = t && (t.lv === "sido" ? t.id : D[t.lv][t.id] && D[t.lv][t.id].sido);
      if (!sid || !D.sido[sid]) { toast("먼저 시도나 시군구 하나를 고르세요"); return; }
      const base = baseState();
      pushSlides(R.featuresInside(D, "sido", sid, "si").map((id) => {
        const st = JSON.parse(JSON.stringify(base));
        st.mode = "around";
        st.target = { lv: "si", id };
        st.heading.title = titledFor(base.heading.title, D.si[id].nm);
        return st;
      }));
    };
    $("deckClear").onclick = () => { deck = []; saveDeck(); };
    $("deckSave").onclick = exportDeck;
  }
  async function exportDeck() {
    if (!D || !deck.length) return;
    const btn = $("deckSave");
    const warningBox = $("deckWarnings");
    warningBox.hidden = true;
    warningBox.textContent = "";
    btn.disabled = true;
    toast(`${deck.length}장을 만드는 중입니다…`);
    const keep = S.sido17;
    try {
      const states = deck.map((it) => St.mergeState(St.defaultState(), it.state));
      if (states.some((st) => St.needsEmd(st))) await waitEmd();
      await loadPptx();
      const scenes = [], notes = [], warnings = [];
      for (const S2 of states) {
        R.useSido17(D, S2.sido17);
        const c2 = St.createContext({ stats: window.KRMAP.stats || null, bigText: ctx.bigText, emdReady: emdState === "ready" });
        scenes.push(St.buildScene(D, S2, c2, 1600));
        const dr = St.dataResult(D, S2, c2);
        const problems = [];
        if (dr && dr.ambiguous.length) problems.push(`같은 이름이 여러 곳: ${dr.ambiguous.join(", ")} — 시도를 붙여 주세요`);
        if (dr && dr.unmatched.length) problems.push(`못 찾은 이름: ${dr.unmatched.join(", ")}`);
        if (problems.length) warnings.push(`${scenes.length}번째 장 (${S2.heading.title || scenes[scenes.length - 1].title}): ${problems.join(" · ")}`);
        notes.push(S2.heading.note ? "" : `${St.sourceNote(D, S2, c2)} · github.com/vuski/admdongkor`);
      }
      if (warnings.length) {
        warningBox.textContent = "일부 지역은 색칠하지 못했습니다. 아래 항목을 확인해 주세요.\n" + warnings.join("\n");
        warningBox.hidden = false;
      }
      const backgrounds = [];
      for (const sc of scenes) backgrounds.push(await backdropImage(sc));
      const pptx = window.KRMapPptx.buildPptx(window.PptxGenJS, scenes, { footnote: notes, title: "지도 묶음", backgrounds });
      const blob = await pptx.write({ outputType: "blob" });
      await saveFile(`지도묶음_${scenes.length}장.pptx`, blob, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    } catch (e) {
      console.error(e);
      toast("묶음 PPTX를 만들지 못했습니다");
    } finally {
      R.useSido17(D, keep);
      btn.disabled = false;
    }
  }

  // ---------- 하나씩 꾸미기 ----------
  function regionOf(key) {
    const [lv, id] = key.split(":");
    return D[lv] && D[lv][id] ? { lv, id, f: D[lv][id] } : null;
  }
  function renderEditor() {
    $("editBox").hidden = S.clickAction !== "edit";
    if (S.clickAction !== "edit") return;
    const r = S.editKey && regionOf(S.editKey);
    $("editEmpty").hidden = !!r;
    $("editForm").hidden = !r;
    if (!r) return;
    const st = S.styles[S.editKey] || {};
    const poly = lastScene && lastScene.polys.find((p) => p.lv + ":" + p.id === S.editKey && p.group !== "shadow");
    $("editName").textContent = r.f.full;
    $("editFill").value = st.fill || (poly ? poly.fill : "#888888");
    if (document.activeElement !== $("editText")) $("editText").value = st.text || "";
    $("editText").placeholder = r.f.nm;
    $("editHide").checked = !!st.hideLabel;
    $("map").querySelectorAll(`[data-k="${S.editKey}"][data-id]`).forEach((el) => el.classList.add("sel"));
  }
  function setStyle(patch) {
    const k = S.editKey;
    if (!k) return;
    const st = Object.assign({}, S.styles[k], patch);
    for (const p in st) if (st[p] === "" || st[p] === false || st[p] == null) delete st[p];
    if (Object.keys(st).length) S.styles[k] = st;
    else delete S.styles[k];
  }
  function bindEditor() {
    let t;
    $("editFill").addEventListener("input", (e) => { setStyle({ fill: e.target.value.toUpperCase() }); clearTimeout(t); t = setTimeout(render, 50); });
    $("editText").addEventListener("input", (e) => { setStyle({ text: e.target.value.trim() }); clearTimeout(t); t = setTimeout(render, 200); });
    $("editHide").addEventListener("change", (e) => { setStyle({ hideLabel: e.target.checked }); render(); });
    $("editReset").onclick = () => { delete S.styles[S.editKey]; delete S.offsets[S.editKey]; render(); };
    $("editDone").onclick = () => { S.editKey = null; render(); };

    // 끌어서 옮기기: 끄는 동안은 transform 으로만 움직이고, 놓을 때 위치를 저장한 뒤 다시 그린다
    const map = $("map");
    let drag = null;
    const dragPosition = (d,e) => {
      const f=d.k/lastScene.scale, old=S.offsets[d.key] || [0,0];
      const proposed=[old[0]+(e.clientX-d.x)*f,old[1]+(e.clientY-d.y)*f];
      return e.altKey || S.snapRegions===false ? {offset:proposed,neighbor:null} : R.snapOffset(D,lastScene,d.key,proposed,old,12*f);
    };
    map.addEventListener("pointerdown", (e) => {
      if (S.clickAction !== "edit" || !lastScene) return;
      if (!Number.isFinite(lastScene.scale)) { toast("한 장 보기에서 지역을 옮겨 주세요"); return; }
      const p = e.target.closest("[data-id]");
      if (!p || p.closest("#배경") || p.closest("#확대")) return;
      const key = p.dataset.k;
      const svg = map.querySelector("svg");
      drag = { key, x: e.clientX, y: e.clientY, moved: false, els: [...svg.querySelectorAll(`[data-k="${key}"]`)], k: 1 / svg.getScreenCTM().a };
      drag.transforms=new Map(drag.els.map(el=>[el,el.getAttribute("transform")||""]));
      map.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    map.addEventListener("pointermove", (e) => {
      if (!drag || lastScene.relief) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) { drag.moved = true; map.classList.add("dragging"); drag.els.forEach((el) => el.parentNode.appendChild(el)); }
      const result=dragPosition(drag,e),old=S.offsets[drag.key]||[0,0];
      map.classList.toggle("snapping",!!result.neighbor);
      drag.els.forEach((el) => el.setAttribute("transform", `translate(${(result.offset[0]-old[0])*lastScene.scale} ${(result.offset[1]-old[1])*lastScene.scale}) ${drag.transforms.get(el)}`));
    });
    const end = (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      map.classList.remove("dragging","snapping");
      if (d.moved) {
        const result=dragPosition(d,e);
        S.offsets[d.key] = result.offset;
        if(result.neighbor)toast(result.neighbor==='grid'?"타일 격자에 맞췄습니다":"원래 경계에 맞춰 붙였습니다");
      }
      S.editKey = d.key;
      render();
    };
    map.addEventListener("pointerup", end);
    map.addEventListener("pointercancel", () => { drag = null; map.classList.remove("dragging","snapping"); render(); });
  }

  // ---------- 검색 ----------
  function bindSearch() {
    const q = $("q"), box = $("results");
    let sel = 0, hits = [];
    const show = () => {
      const v = q.value.replace(/\s+/g, "");
      if (!v) { box.hidden = true; return; }
      if (emdState === "none") loadEmd();
      const toks = q.value.trim().split(/\s+/);
      hits = index
        .filter((e) => toks.every((t) => e.key.includes(t)))
        .map((e) => ({ e, score: (e.nm === v ? 0 : e.nm.startsWith(toks[toks.length - 1]) ? 1 : 2) * 10 + ORDER[e.lv] }))
        .sort((a, b) => a.score - b.score || a.e.full.length - b.e.full.length)
        .slice(0, 14)
        .map((h) => h.e);
      sel = 0;
      box.innerHTML = hits.length
        ? hits.map((h, i) => `<button data-i="${i}" class="${i === sel ? "on" : ""}"><span>${h.full}</span><small>${LV_KO[h.lv]}</small></button>`).join("")
        : `<div class="empty" style="padding:8px 12px">${emdState === "loading" ? "읍면동 목록을 불러오는 중…" : "찾는 지역이 없습니다"}</div>`;
      box.hidden = false;
    };
    const pick = (h) => {
      if (!h) return;
      q.value = "";
      box.hidden = true;
      if (S.mode === "pick") {
        const lv = eff(S.pick.lv);
        if (lv === "emd" && emdState !== "ready") { toast("읍면동을 불러오는 중입니다. 잠시 뒤 다시 골라 주세요."); return; }
        const ids = convert(h.lv, h.id, lv);
        if (ids.length) addPick(ids);
        toast(`${h.full}: ${R.LEVEL_NAME[lv]} ${ids.length}곳을 넣었습니다`);
      } else setTarget({ lv: h.lv, id: h.id });
    };
    q.addEventListener("input", show);
    q.addEventListener("focus", show);
    q.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)));
        box.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i === sel));
      } else if (e.key === "Enter") { e.preventDefault(); pick(hits[sel]); }
      else if (e.key === "Escape") box.hidden = true;
    });
    box.addEventListener("mousedown", (e) => {
      const b = e.target.closest("button");
      if (b) { e.preventDefault(); pick(hits[+b.dataset.i]); }
    });
    q.addEventListener("blur", () => setTimeout(() => (box.hidden = true), 120));
    (window.KRMAP.waiting.emd = window.KRMAP.waiting.emd || []).push(() => { if (document.activeElement === q) show(); });
  }

  // ---------- 지도 없이 만들기 (통계 탭) ----------
  const TBL_SAMPLE = {
    year: ["축제 5년 (예시 수치)", "연도\t방문객(명)\t매출(백만원)\t만족도(점)\n2021\t42000\t180\t78.2\n2022\t81000\t420\t81.5\n2023\t96000\t515\t83.1\n2024\t118000\t640\t84.9\n2025\t143000\t790\t88.4"],
    kind: ["축제 프로그램 (예시 수치)", "프로그램\t참여 인원(명)\t공연 횟수(회)\n국악 공연\t18200\t24\n마당극\t12400\t12\n전통 체험\t26800\t40\n먹거리 장터\t41000\t10\n야간 행진\t9600\t4\n합계\t108000\t90"],
    part: ["방문객 나이 (예시 수치)", "행사\t10대 이하\t20~30대\t40~50대\t60대 이상\t합계\n봄 축제\t3200\t8400\t9100\t4300\t25000\n여름 음악회\t2100\t12900\t6200\t1800\t23000\n가을 축제\t5400\t9800\t13600\t7200\t36000"],
  };
  let tbl = null, tblTimer = 0, tblRun = 0; // tbl: {spec, picks, notes}
  const tblKeep = (v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem("krmap-table") || "null"); localStorage.setItem("krmap-table", JSON.stringify(v)); } catch (e) { /* 저장이 막힌 화면 */ } return null; };
  async function tblHtml() {
    const slides = tbl ? tbl.spec.slides.filter((_, i) => tbl.picks[i].on) : [];
    if (!slides.length) throw new Error(tbl ? "넣을 장을 하나 이상 골라 주세요" : "표를 먼저 붙여넣어 주세요");
    return window.KRMapSlides.deck(Object.assign({}, tbl.spec, { slides }), await embeddedFonts());
  }
  /** 고른 장으로 미리보기를 다시 그린다 */
  async function tblShow() {
    const run = ++tblRun, view = $("tblView"), empty = $("tblEmpty");
    let html = "", why = "왼쪽에 표를 붙여넣으면 여기에 슬라이드가 나옵니다.";
    if (tbl) try { html = await tblHtml(); } catch (e) { why = e.message; }
    if (run !== tblRun) return;
    view.hidden = !html;
    empty.hidden = !!html;
    empty.textContent = why;
    if (html) view.srcdoc = html; else view.removeAttribute("srcdoc");
  }
  /** 붙여넣은 글(표 또는 슬라이드 자료 JSON)을 읽는다. 껐던 장은 제목이 같으면 꺼진 채로 둔다 */
  function tblRead() {
    const text = $("tblText").value, was = new Map((tbl ? tbl.picks : []).map((p) => [p.title, p.on])), opt = { title: $("tblTitle").value, source: $("tblSource").value, color: $("tblColor").value };
    tblKeep(text.length < 200000 ? { text, title: opt.title, source: opt.source, color: opt.color } : null);
    let msg = "";
    tbl = null;
    try {
      if (/^\s*\{/.test(text)) {
        const spec = JSON.parse(text);
        if (!Array.isArray(spec.slides) || !spec.cover) throw new Error("슬라이드 자료 파일이 아닙니다");
        if (opt.title) spec.title = opt.title;
        if (opt.source) spec.source = opt.source;
        spec.color = opt.color;
        const cards = spec.slides.map((s) => window.KRMapSlides.tableCard(spec, s).card), good = cards.map((c) => !c.msg);
        spec.slides = spec.slides.filter((_, i) => good[i]);
        tbl = { spec, picks: cards.filter((c) => !c.msg).map((c) => ({ title: c.title, say: c.say.replace(/[\u0001\u0002]/g, ""), on: true })), notes: [] };
      } else if (text.trim()) tbl = window.KRMapTables.plan(text, opt);
      if (tbl) { tbl.picks.forEach((p) => { if (was.has(p.title)) p.on = was.get(p.title); }); msg = [`${tbl.picks.length}장을 만들 수 있습니다`].concat(tbl.notes).join("\n"); }
    } catch (e) { msg = e instanceof SyntaxError ? "자료 파일을 읽지 못했습니다" : e.message; }
    $("tblReport").textContent = msg;
    $("tblBox").hidden = !tbl;
    const box = $("tblPicks");
    box.innerHTML = "";
    if (tbl) tbl.picks.forEach((p) => {
      const l = document.createElement("label"), c = document.createElement("input"), b = document.createElement("span"), n = document.createElement("span");
      l.className = "tblpick"; c.type = "checkbox"; c.checked = p.on; b.textContent = p.title; n.className = "note"; n.textContent = p.say;
      c.onchange = () => { p.on = c.checked; tblShow(); };
      l.append(c, b, n);
      box.appendChild(l);
    });
    tblShow();
  }
  function bindTable() {
    const later = () => { clearTimeout(tblTimer); tblTimer = setTimeout(tblRead, 500); }, put = (text, title) => { $("tblText").value = text; $("tblTitle").value = title || ""; tbl = null; tblRead(); };
    const kept = tblKeep();
    if (kept) { $("tblText").value = kept.text || ""; $("tblTitle").value = kept.title || ""; $("tblSource").value = kept.source || ""; $("tblColor").value = kept.color || "#1C2F86"; }
    // 예시 위에 다른 표를 붙여넣으면 예시 제목은 지운다
    $("tblText").addEventListener("input", () => { if (Object.values(TBL_SAMPLE).some((q) => q[0] === $("tblTitle").value)) $("tblTitle").value = ""; });
    ["tblText", "tblTitle", "tblSource", "tblColor"].forEach((id) => $(id).addEventListener("input", later));
    document.querySelectorAll("[data-tbl]").forEach((b) => (b.onclick = () => put(TBL_SAMPLE[b.dataset.tbl][1], TBL_SAMPLE[b.dataset.tbl][0])));
    $("tblClear").onclick = () => { $("tblSource").value = ""; put(""); };
    $("tblFile").onclick = () => $("tblFileInput").click();
    $("tblFileInput").onchange = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) put(await fileText(f)); };
    $("tblOpen").onclick = () => openSlides(tblHtml);
    $("tblSave").onclick = () => saveSlides(tblHtml);
  }
  let tblOn = false;
  function tblPanel() {
    const on = S.panel === "table";
    document.querySelector(".wrap").classList.toggle("tableon", on);
    $("tblStage").hidden = !on;
    if (on && !tblOn) tblRead();
    tblOn = on;
  }

  // ---------- 내보내기 ----------
  let downloadsCap = null;
  if (window.claude && typeof window.claude.use === "function") {
    downloadsCap = window.claude.use("downloads").catch(() => null);
  }
  /** 행정안전부 CSV 는 EUC-KR(CP949)인 경우가 많다: UTF-8 로 깨지면 EUC-KR 로 다시 읽는다 */
  async function fileText(f) {
    const buf = await f.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.includes("\uFFFD")) { try { text = new TextDecoder("euc-kr").decode(buf); } catch (err) { /* 그대로 */ } }
    return text;
  }
  async function saveFile(filename, data, mime) {
    const cap = downloadsCap ? await downloadsCap : null;
    if (cap) {
      try {
        await cap.save({ filename, data });
        toast(`${filename} 저장했습니다`);
      } catch (e) {
        if (e && e.code !== "declined") toast(`저장하지 못했습니다 (${e.code || "오류"})`);
      }
      return;
    }
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const baseName = (scene) => scene.title.replace(/[\\/:*?"<>|]/g, "").replace(/[\s,]+/g, "_").slice(0, 80);
  function freshScene() {
    if (needsEmd() && emdState !== "ready") { toast("읍면동을 불러오는 중입니다"); return null; }
    try { return St.buildScene(D, S, ctx, 1600); } catch(e) {toast(e.message);return null;}
  }
  function exportSVG() {
    const scene = D && freshScene();
    if (scene) saveFile(baseName(scene) + ".svg", R.toSVG(scene), "image/svg+xml");
  }
  // 그림으로 바꿀 때는 SVG 가 페이지 글꼴을 못 쓰므로 프리텐다드를 SVG 안에 넣는다 (못 읽으면 컴퓨터 글꼴로)
  let fontCss = null;
  function embeddedFonts() {
    if (fontCss) return fontCss;
    const b64 = (buf) => { const u = new Uint8Array(buf); let t = ""; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); };
    const ws = [[400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"]];
    fontCss = Promise.all(ws.map(([w, n]) => fetch(`vendor/fonts/Pretendard-${n}.subset.woff2`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((buf) => `@font-face{font-family:Pretendard;font-weight:${w};src:url(data:font/woff2;base64,${b64(buf)}) format("woff2")}`)))
      .then((list) => list.join(""), () => "");
    return fontCss;
  }
  async function sceneToPng(scene, scale) {
    const css = await embeddedFonts();
    let svg = R.toSVG(scene);
    if (css) svg = svg.replace(/^(<svg[^>]*>)/, `$1<defs><style>${css}</style></defs>`);
    return new Promise((ok, fail) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = Math.round(scene.width * scale);
        c.height = Math.round(scene.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? ok(b) : fail(new Error("png"))), "image/png");
      };
      img.onerror = fail;
      img.src = url;
    });
  }
  // 그림이 아니라 글자로 남으므로 글꼴도 파일 안에 넣는다
  async function slidesHtml() {
    if (needsEmd()) await waitEmd();
    return window.KRMapSlides.html(D, S, ctx, St, await embeddedFonts());
  }
  async function openSlides(make) {
    const w = window.open("", "_blank"); // 누른 순간에 열어야 팝업 차단에 걸리지 않는다
    try {
      const html = await make();
      if (!w) { toast("새 창이 막혀 있습니다. HTML 슬라이드 저장을 써 주세요"); return; }
      w.location.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    } catch (e) { if (w) w.close(); toast(e.message || "슬라이드를 만들지 못했습니다"); }
  }
  async function saveSlides(make) {
    try { const html = await make(); await saveFile((new DOMParser().parseFromString(html, "text/html").title + "_슬라이드").replace(/[\\/:*?"<>|]/g, "_") + ".html", html, "text/html;charset=utf-8"); } catch (e) { toast(e.message || "슬라이드를 만들지 못했습니다"); }
  }
  function exportPNG() {
    const scene = D && freshScene();
    if (!scene) return;
    sceneToPng(scene, 2.5).then((b) => saveFile(baseName(scene) + ".png", b, "image/png"), () => toast("PNG를 만들지 못했습니다"));
  }
  function copyImage() {
    const scene = D && freshScene();
    if (!scene) return;
    // 바탕이 투명하면 PPT 에 붙였을 때 보기 어려워 흰 바탕(또는 테마 바탕)을 깐다
    const solid = Object.assign({}, scene, { bg: scene.bg || "#FFFFFF" });
    const png = sceneToPng(solid, 2);
    try {
      navigator.clipboard
        .write([new ClipboardItem({ "image/png": png })])
        .then(() => toast("이미지를 복사했습니다. PPT에서 붙여넣기(Ctrl+V) 하세요"), () => toast("이 화면에서는 이미지 복사가 막혀 있습니다. PNG 저장을 써 주세요"));
    } catch (e) {
      toast("이 브라우저는 이미지 복사를 지원하지 않습니다. PNG 저장을 써 주세요");
    }
  }

  function loadPptx() {
    if (window.PptxGenJS) return Promise.resolve();
    return new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "vendor/pptxgen.bundle.js";
      s.onload = ok;
      s.onerror = fail;
      document.head.appendChild(s);
    });
  }
  // 그라데이션 바탕(유리 · 네온)은 슬라이드 크기 그림으로 만들어 PPTX 배경에 깐다
  function backdropImage(scene) {
    const svg = R.backdropSVG(scene, 1600, 900);
    if (!svg) return Promise.resolve(null);
    return new Promise((ok) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = 1600; c.height = 900;
        c.getContext("2d").drawImage(img, 0, 0, 1600, 900);
        URL.revokeObjectURL(url);
        ok(c.toDataURL("image/png").replace(/^data:/, ""));
      };
      img.onerror = () => ok(null);
      img.src = url;
    });
  }
  async function exportPPTX() {
    const scene = D && freshScene();
    if (!scene) return;
    const btn = $("dlPptx");
    btn.disabled = true;
    try {
      await loadPptx();
      const backgrounds = [await backdropImage(scene)];
      const pptx = window.KRMapPptx.buildPptx(window.PptxGenJS, scene, { footnote: S.heading.note ? "" : `${sourceNote()} · github.com/vuski/admdongkor`, backgrounds });
      const blob = await pptx.write({ outputType: "blob" });
      await saveFile(baseName(scene) + ".pptx", blob, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    } catch (e) {
      console.error(e);
      toast("PPTX를 만들지 못했습니다");
    } finally {
      btn.disabled = false;
    }
  }

  async function copyList() {
    if (!lastList.length) return;
    const home = S.mode === "around" ? D[S.target.lv][S.target.id].sido : D[lastList[0].lv][lastList[0].id].sido;
    const names = lastList.map(({ lv, id }) => {
      const f = D[lv][id];
      const nm = shortName(lv, f);
      return f.sido !== home && lv !== "sido" ? `${nm}(${R.sidoShort(D.sido[f.sido].nm)})` : nm;
    });
    const head = S.mode === "around" ? `${D[S.target.lv][S.target.id].full} 주변` : "고른 지역";
    const text = `${head} ${names.length}곳: ${names.join(", ")}`;
    try {
      await navigator.clipboard.writeText(text);
      toast("목록을 복사했습니다");
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      ta.remove();
      toast(ok ? "목록을 복사했습니다" : text);
    }
  }

  let toastT;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => (el.hidden = true), 2600);
  }

  // ---------- 시작 ----------
  function readHash() {
    const h = (location.hash || "").slice(1);
    if (h === "all" || h === "pick") { S.mode = h; return; }
    const m = h.match(/^(sido|si|sgg|emd)-(\d+)$/);
    if (m && (m[1] === "emd" || D[m[1]][m[2]])) {S.mode='around';S.target = { lv: m[1], id: m[2] };}
  }
  let advancedUI = null;
  function start() {
    initData();
    // 주소에 지역이 없으면 지난번 작업을 이어서 연다
    if (!location.hash) {
      try {
        const saved = localStorage.getItem(STORE);
        if (saved) { restore(saved); setTimeout(() => toast("지난 작업을 이어서 열었습니다 (↶ 되돌리기로 이전 상태로)"), 600); }
      } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    }
    readHash();
    window.addEventListener('hashchange',()=>{readHash();viewKey='';render();});
    bindControls();
    advancedUI = window.KRMapAdvancedUI.bind({S,ctx,getD:()=>D,render,saveFile,toast,waitEmd, getDeck:()=>deck,saveDeck});
    $("credit").innerHTML =
      `경계: 통계청 SGIS 행정구역 경계(공공누리 제1유형), <a href="https://github.com/vuski/admdongkor" target="_blank" rel="noopener">vuski/admdongkor</a> 가공본 (CC BY 4.0). 기준 시점 ${ver()}` +
      (D.sido17 ? ". 이 시점에는 광주광역시와 전라남도가 전남광주통합특별시로 합쳐져 있습니다(2026.7.1). 17개 시도로 보려면 '지도 편집'의 \"광주·전남 나눠 보기\"를 켜세요." : ".") +
      (window.KRMAP.stats ? ` 기본 통계: 행정안전부 주민등록 인구통계 ${window.KRMAP.stats.meta.month}월말.` : "") +
      " 지점 인터넷 주소 검색: © OpenStreetMap 기여자. 슬라이드에 쓸 때 출처를 함께 적어 주세요.";
    render();
    // 검색이 바로 되도록 읍면동은 뒤에서 미리 받아 둔다
    setTimeout(loadEmd, 800);
  }
  if (window.KRMAP.base) start();
  else (window.KRMAP.waiting.base = window.KRMAP.waiting.base || []).push(start);
})();
