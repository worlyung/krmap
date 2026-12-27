/*
 * HTML 슬라이드 — 지금 지도와 분석 그래프를 한 장에 메시지 하나씩 담은 발표 화면(파일 하나)으로 만든다.
 * 인터넷 없이 열리고, ← → 키 · 화면 양쪽 누르기 · 밀기로 넘긴다. 인쇄하면 한 쪽에 한 장씩 나온다.
 * 움직임은 도형에 붙은 data-fx(charts.js · relief.js)를 읽어 건다. 끝나거나 멈추면 늘 완성된 그림이 남는다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./render.js"), require("./colors.js"), require("./charts.js"));
  else root.KRMapSlides = factory(root.KRMapRender, root.KRMapColors, root.KRMapCharts);
})(typeof self !== "undefined" ? self : this, function (R, Cl, G) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const CSS = `
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:var(--paper);color:var(--ink);font-family:Pretendard,"Pretendard Variable","Malgun Gothic",sans-serif;word-break:keep-all}
#stage{position:absolute;left:50%;top:50%;width:1600px;height:900px;transform-origin:0 0;overflow:hidden}
.s{position:absolute;inset:0;display:grid;grid-template-columns:500px 1fr;column-gap:70px;padding:84px 80px 92px;background:var(--paper);visibility:hidden}
.s.was{visibility:visible}.s.on{visibility:visible;z-index:1}
.t{align-self:start}.k{font-size:20px;font-weight:600;color:var(--accent);margin:0 0 22px;letter-spacing:-.01em}
h1,h2{margin:0;font-weight:700;letter-spacing:-.03em;text-wrap:balance}h2{font-size:50px;line-height:1.22}h1{font-size:74px;line-height:1.14}
.w{display:inline-block;overflow:hidden;vertical-align:top}.w>span{display:inline-block}.w b{display:inline-block;color:var(--accent);text-align:right;font-variant-numeric:tabular-nums}
#wipe{position:absolute;inset:0;z-index:2;background:var(--accent);visibility:hidden;pointer-events:none}
#bar{position:absolute;left:0;bottom:0;z-index:3;width:100%;height:6px;background:var(--accent);transform-origin:0 0;transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.s:not(.cover) .v :is(path,circle)[data-fx]{transition:opacity .2s}.s:not(.cover) .v svg:has(:is(path,circle)[data-fx]:hover) :is(path,circle)[data-fx]:not(:hover){opacity:.3}
.d{font-size:21px;line-height:1.5;color:var(--muted);margin:26px 0 0;letter-spacing:-.01em}
.v{min-width:0;min-height:0;display:flex;align-items:center;justify-content:flex-end}.v svg{width:100%;height:100%;display:block}
.f{position:absolute;left:80px;right:80px;bottom:34px;font-size:15px;color:var(--muted);letter-spacing:-.01em}
.cover{padding:0;grid-template-columns:600px 1fr;column-gap:0;background:var(--accent);color:var(--on)}
.cover .t{align-self:end;padding:0 40px 108px 80px}.cover .k,.cover .d,.cover .f{color:inherit;opacity:.82}.cover .f{right:auto;width:500px}
.cover .v{background:var(--map);padding:44px}
nav{position:fixed;right:22px;bottom:18px;display:flex;align-items:center;gap:4px;font-size:14px;color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:3px}
nav button{font:inherit;color:inherit;background:none;border:0;border-radius:6px;min-width:34px;height:32px;cursor:pointer}nav button:hover{background:var(--line)}nav button:focus-visible{outline:2px solid var(--accent)}nav output{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}
@media (max-width:600px){nav{right:6px;bottom:6px;font-size:12px;padding:1px}nav button{min-width:28px;height:26px}nav #r,nav #u{display:none}}
@page{size:1600px 900px;margin:0}
@media print{html,body{height:auto;overflow:visible}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;transition:none!important}#stage{overflow:visible;position:static;transform:none!important;height:auto}.s{position:relative;height:900px;visibility:visible;break-after:page}nav,#wipe,#bar{display:none}}`;

  const JS = `
var s=[].slice.call(document.querySelectorAll(".s")),i=0,st=document.getElementById("stage"),n=document.getElementById("n");
function fit(){var k=Math.min(innerWidth/1600,innerHeight/900);st.style.transform="scale("+k+") translate(-50%,-50%)"}
var A=[],back=[],run=0,calm=matchMedia("(prefers-reduced-motion:reduce)"),OUT="cubic-bezier(.2,.8,.2,1)",POP="cubic-bezier(.34,1.7,.5,1)";
// 멈추면 걸어 둔 움직임을 모두 걷어 내 완성된 그림으로 돌린다
function stop(){run++;A.forEach(function(a){a.cancel()});A=[];back.forEach(function(f){f()});back=[];s.forEach(function(e){e.classList.remove("was")})}
function an(e,k,d,ms,ez){A.push(e.animate(k,{delay:d,duration:ms,easing:ez||OUT,fill:"backwards"}))}
function tick(d,ms,fn,end){var r=run,t0=performance.now()+d;back.push(end);fn(0);requestAnimationFrame(function f(t){if(r!==run)return;var p=Math.max(0,Math.min(1,(t-t0)/ms));fn(1-Math.pow(1-p,3));if(p<1)requestAnimationFrame(f)})}
function count(e,d){var o=e.textContent,m=o.match(/[0-9][0-9,]*([.][0-9]+)?/);if(!m)return;var v=+m[0].replace(/,/g,""),q=m[1]?m[1].length-1:0,g=m[0].indexOf(",")>0;
tick(d,1000,function(p){var x=v*p;e.textContent=o.replace(m[0],g?x.toLocaleString("en-US",{minimumFractionDigits:q,maximumFractionDigits:q}):x.toFixed(q))},function(){e.textContent=o})}
function box(e){e.style.transformBox="fill-box";e.style.transformOrigin="center"}
var FX={
x:function(e,d,a){e.style.transformOrigin=a[0]+"px 0";an(e,[{transform:"scaleX(0)"},{transform:"none"}],d,900)},
n:function(e,d){an(e,[{opacity:0},{opacity:1}],d,300);count(e,d)},
d:function(e,d){box(e);an(e,[{transform:"scale(0)"},{transform:"none"}],d,520,POP)},
r:function(e,d){an(e,[{transform:"translateY(-420px)",opacity:0,easing:"cubic-bezier(.5,0,.9,.6)"},{transform:"none",opacity:1,offset:.55,easing:"ease-out"},{transform:"translateY(-14px)",opacity:1,offset:.75,easing:"ease-in"},{transform:"none",opacity:1}],d,760,"linear")},
l:function(e,d){var L=e.getTotalLength();an(e,[{strokeDasharray:L,strokeDashoffset:L},{strokeDasharray:L,strokeDashoffset:0}],d,1100,"linear")},
j:function(e,d){box(e);an(e,[{transform:"translate(-46px,-10px) scale(.3) rotate(-25deg)",opacity:0},{transform:"none",opacity:1}],d,480,POP)},
k:function(e,d){box(e);an(e,[{transform:"scale(.2) rotate(-12deg)",opacity:0},{transform:"none",opacity:1}],d,460,POP)},
s:function(e,d,a){e.style.transformOrigin=a[0]+"px "+a[1]+"px";an(e,[{transform:"scale(0) rotate(-50deg)"},{transform:"none"}],d,950,"cubic-bezier(.3,1.4,.5,1)")},
g:function(e,d,a){e.style.transformOrigin=a[0]+"px "+a[1]+"px";an(e,[{transform:"scaleY(0)"},{transform:"none"}],d,1300,"cubic-bezier(.3,1.25,.5,1)")},
f:function(e,d){an(e,[{opacity:0},{opacity:1}],d,400)}};
// 3D 지도: 옆면을 바닥부터 쌓고, 지붕은 쌓인 높이만큼만 올려 둔다
function rise(v,d){var w=[],c=[],top=0,i=0;v.querySelectorAll('[data-fx^="w "],[data-fx^="c "]').forEach(function(e){var a=e.dataset.fx.split(" "),h=+a[1];if(a[0]==="w")w.push([h,e]);else{c.push([h,e]);top=Math.max(top,h)}});if(!c.length)return false;
w.sort(function(a,b){return a[0]-b[0]});w.forEach(function(q){q[1].style.visibility="hidden"});
tick(d,1900,function(p){var t=top*p;for(;i<w.length&&(w[i][0]<t||p===1);i++)w[i][1].style.visibility="";c.forEach(function(q){q[1].style.transform=q[0]>t?"translateY("+(q[0]-t)+"px)":""})},function(){w.forEach(function(q){q[1].style.visibility=""});c.forEach(function(q){q[1].style.transform=""})});return true}
function play(e,d){if(calm.matches||document.hidden||!e.animate)return;var r=run,v=e.querySelector(".v");
e.querySelectorAll(".w>span").forEach(function(w,q){an(w,[{transform:"translateY(105%)"},{transform:"none"}],d+q*70,700)});
e.querySelectorAll(".w b").forEach(function(b){b.style.minWidth=b.offsetWidth+"px";count(b,d+250)});
e.querySelectorAll(".k,.d").forEach(function(q){an(q,[{opacity:0,transform:"translateY(14px)"},{}],d+200,600)});
var up=rise(v,d+200);
v.querySelectorAll("[data-fx]").forEach(function(q){var a=q.dataset.fx.split(" ");if(FX[a[0]])FX[a[0]](q,d+150+(+a[1]),a.slice(2))});
if(e.classList.contains("cover")){if(!up&&!v.querySelector('[data-fx^="g "]')){var g=v.querySelectorAll('g:not([id="배경"])>path[id],g:not([id="배경"])>circle[id]');g.forEach(function(q,j){box(q);an(q,[{transform:"scale(.3)",opacity:0},{transform:"none",opacity:1}],d+j*900/g.length,600,POP)});v.querySelectorAll('g[id="그림자"]').forEach(function(q){FX.f(q,d+1200)})}
v.querySelectorAll('g[id="지명"],g[id="지점"],g[id="범례"]').forEach(function(q){FX.f(q,d+(up?1700:1100))})}
setTimeout(function(){if(r===run)stop()},d+4500)}
function go(j){j=Math.max(0,Math.min(s.length-1,j));var old=s[i],fwd=j>i,same=j===i;stop();i=j;s.forEach(function(e,q){e.classList.toggle("on",q===i);e.setAttribute("aria-hidden",q!==i)});n.textContent=(i+1)+" / "+s.length;document.getElementById("bar").style.transform="scaleX("+(i+1)/s.length+")";
if(!same&&!calm.matches&&!document.hidden&&old.animate){old.classList.add("was");var E="cubic-bezier(.65,0,.25,1)";
an(document.getElementById("wipe"),[{visibility:"visible",transform:"translateX("+(fwd?100:-100)+"%)"},{visibility:"visible",transform:"translateX("+(fwd?-100:100)+"%)"}],0,900,E);
an(s[i],[{clipPath:fwd?"inset(0 0 0 200%)":"inset(0 200% 0 0)"},{clipPath:"inset(0 0 0 0)"}],0,900,E)}
play(s[i],same?100:480)}
document.addEventListener("visibilitychange",function(){if(document.hidden)stop()});addEventListener("beforeprint",stop);
function full(){if(document.fullscreenElement)document.exitFullscreen();else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen()}
document.getElementById("p").onclick=function(){go(i-1)};document.getElementById("x").onclick=function(){go(i+1)};document.getElementById("u").onclick=full;document.getElementById("r").onclick=function(){go(i)};
addEventListener("keydown",function(e){if(e.ctrlKey||e.metaKey||e.altKey)return;var k=e.key;if(k==="ArrowRight"||k==="PageDown"||(k===" "&&e.target.tagName!=="BUTTON")){e.preventDefault();go(i+1)}else if(k==="ArrowLeft"||k==="PageUp"){e.preventDefault();go(i-1)}else if(k==="Home")go(0);else if(k==="End")go(s.length-1);else if(k==="r"||k==="R")go(i);else if(k==="f"||k==="F")full()});
st.addEventListener("click",function(e){if(!String(getSelection()))go(i+(e.clientX<innerWidth/3?-1:1))});
var x0=null;addEventListener("touchstart",function(e){x0=e.touches[0].clientX},{passive:true});addEventListener("touchend",function(e){if(x0===null)return;var d=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(d)>50)go(i+(d<0?1:-1))});
addEventListener("resize",fit);fit();go(0);`;

  /** 제목을 낱말마다 감싸 하나씩 올라오게 하고, 결론의 숫자(\u0001…\u0002)는 강조한다 */
  const words = (s) => s.split(" ").map((w) => `<span class="w"><span>${esc(w).replace(/\u0001([^\u0002]*)\u0002/g, "<b>$1</b>")}</span></span>`).join(" ");

  /** 지금 상태 → HTML 한 장. 고른 그래프가 없으면 그릴 수 있는 것을 모두 넣는다. fontCss: 글꼴을 담은 CSS */
  function html(D, S, ctx, St, fontCss) {
    const copy = (patch) => St.mergeState(St.defaultState(), Object.assign(JSON.parse(JSON.stringify(S, (k, v) => (v instanceof Set ? [...v] : v))), patch));
    const on = S.graphs.on.length ? S.graphs.on : G.TYPES.map((t) => t.id);
    const cards = G.TYPES.filter((t) => on.includes(t.id))
      .map((t) => G.decorate({ width: 0, height: 0, polys: [], lines: [], texts: [], bg: "#FFFFFF", title: t.name }, D, Object.assign({}, S, { graphs: Object.assign({}, S.graphs, { on: [t.id] }) }), ctx, St, 1, true))
      .filter((sc) => sc.card && !sc.card.msg);
    if (!cards.length) throw new Error("슬라이드로 만들 그래프가 없습니다. 데이터 탭에서 숫자 자료를 먼저 골라 주세요");
    const heading = Object.assign({}, S.heading, { title: "", subtitle: "", note: false });
    const map = St.buildScene(D, copy({ heading, graphs: { on: [] }, labelPick: S.labelPick }), ctx, 1600);
    const accent = cards[0].card.accent, name = cards[0].card.name;
    // 한 시도 안의 지역을 모두 골랐으면 그 시도 이름을 제목으로
    const picked = [...St.visibleKeys(D, S)].map((k) => { const [lv, id] = k.split(":"); return { lv, sido: D[lv][id].sido }; }), p0 = picked[0];
    const whole = S.mode === "pick" && p0 && p0.lv !== "sido" && picked.every((p) => p.lv === p0.lv && p.sido === p0.sido) && Object.values(D[p0.lv]).filter((q) => q.sido === p0.sido).length === picked.length;
    const title = St.regionTitle(D, S, S.heading.title || (whole ? D.sido[p0.sido].nm : "{지역}")), source = St.sourceNote(D, S, ctx);
    return page({ title, name, subtitle: S.heading.subtitle, cover: map, accent, source, cards }, fontCss);
  }

  /** 표지 장면과 그래프 장면들 → HTML 한 장 */
  function page({ title, name, subtitle, cover, accent, source, cards }, fontCss) {
    const slides = [`<section class="s cover"><div class="t"><p class="k">${esc(name)}</p><h1>${words(title)}</h1>${subtitle ? `<p class="d">${esc(subtitle)}</p>` : ""}</div><div class="v">${R.toSVG(cover, { motion: true })}</div><p class="f">${esc(source)}</p></section>`]
      .concat(cards.map((sc) => `<section class="s"><div class="t"><p class="k">${esc(sc.card.title)}</p><h2>${words(sc.card.say)}</h2><p class="d">${esc(sc.card.sub)}</p></div><div class="v">${R.toSVG(sc, { motion: true }).replace("<svg ", '<svg preserveAspectRatio="xMaxYMin meet" ').replace(/<title>그래프 /g, "<title>")}</div><p class="f">${esc(source)}</p></section>`));
    const vars = `:root{--accent:${accent};--on:${Cl.isDark(accent) ? "#FFFFFF" : "#1E2633"};--map:${cover.bg || "#FFFFFF"};--paper:#FFFFFF;--ink:#1E2633;--muted:#5D6675;--line:#E3E7EC}`;
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${fontCss || ""}${vars}${CSS}</style></head><body><main id="stage">${slides.join("")}<div id="wipe"></div><div id="bar"></div></main><nav aria-label="슬라이드 넘기기"><button id="p" aria-label="이전 장">←</button><output id="n" aria-live="polite"></output><button id="x" aria-label="다음 장">→</button><button id="r">효과 다시</button><button id="u">전체 화면</button></nav><script>${JS}</script></body></html>`;
  }
  /**
   * 지도 없이 표만으로 만드는 슬라이드.
   * spec: {title, subtitle, name, source, color, tables: {이름: 표(charts.js 의 fromTable)}, cover: {table, value}, slides: [{table, type, title, 열 설정…}]}
   */
  const colorOf = (spec) => (/^#[0-9a-f]{6}$/i.test(spec.color) ? spec.color : "#1C2F86"); // CSS 에 그대로 들어가므로 색만 받는다
  function tableOf(spec, n) {
    const t = (spec.tables || {})[n];
    if (!t || !Array.isArray(t.rows) || !t.rows.length || !Array.isArray(t.columns)) throw new Error("표를 찾을 수 없거나 비어 있습니다: " + n);
    return t;
  }
  /** 표 그래프 한 장. 그릴 수 없으면 card.msg 에 까닭이 담긴다 */
  function tableCard(spec, o) {
      const accent = colorOf(spec), t = tableOf(spec, o.table), graphs = G.parse([o], o.highlight, true);
      const sc = G.decorate({ width: 0, height: 0, polys: [], lines: [], texts: [], bg: "#FFFFFF", title: o.title || o.type }, null, { graphs, table: Object.assign({}, t, o.by ? { by: o.by } : {}), colors: { target: accent } }, null, null, 1, true);
      if (!sc.card.msg) Object.assign(sc.card, { title: o.title || sc.card.title, sub: sc.card.sub + (t.label ? " · " + t.label : "") });
      return sc;
  }
  function deck(spec, fontCss) {
    const accent = colorOf(spec);
    if (!(spec.slides || []).length) throw new Error("slides 에 그래프를 하나 이상 적어 주세요");
    const cards = spec.slides.map((o) => { const sc = tableCard(spec, o); if (sc.card.msg) throw new Error((o.title || o.type) + ": " + sc.card.msg); return sc; });
    // 표지: 표의 값을 촘촘한 기둥으로 세운다
    const ct = tableOf(spec, spec.cover.table), j = ct.columns.findIndex((c) => c.name === spec.cover.value) + 1;
    if (!j) throw new Error("표지에 쓸 열을 찾지 못했습니다: " + spec.cover.value);
    const vs = ct.rows.map((r) => Math.max(0, r[j] || 0)), max = Math.max(...vs) || 1, W = 912, H = 812, base = H - 100, step = W / vs.length, polys = [], texts = [];
    vs.forEach((v, i) => { const x = step * (i + 0.14), w = step * 0.72, h = ((base - 40) * v) / max; if (h > 0) polys.push({ name: "그래프 " + ct.rows[i][0], rings: [[[[x, base - h], [x + w, base - h], [x + w, base], [x, base]]]], fill: R.mix(accent, "#FFFFFF", 0.72 * (1 - v / max)), stroke: null, width: 0, group: "annotation", fx: `g ${Math.round((1500 * i) / vs.length)} ${(x + w / 2).toFixed(1)} ${base}` }); });
    [[0, 0, "start"], [vs.length - 1, W, "end"]].forEach(([i, x, anchor]) => texts.push({ text: String(ct.rows[i][0]), x, y: H - 74, size: 19, weight: 500, fill: "#5D6675", anchor, role: "heading" }));
    return page({ title: spec.title, name: spec.name || "", subtitle: spec.subtitle, cover: { width: W, height: H, polys, lines: [], texts, bg: "#FFFFFF", title: spec.title }, accent, source: spec.source || "", cards }, fontCss);
  }
  return { html, deck, tableCard };
});
