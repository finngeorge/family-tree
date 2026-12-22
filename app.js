/* Family archive — vanilla JS + d3 v7. Data: data/people.json (+ encrypted data/living.enc). */
(() => {
"use strict";

let HOME = null; // structural anchor (from data): branches are Houghton/Kinnicutt/George/Pat relative to this generation
let ME = null; // whose perspective relationship labels use
const S = {
  people: [], byId: new Map(), kids: new Map(),
  focus: null, view: "tree", gens: 5, dgens: 2, fanGens: 8,
  unlocked: false, branchOf: new Map(), relCache: new Map(),
};
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const BRANCHES = {
  houghton: { label: "Houghton", color: "var(--b-houghton)", hex: "#2f4f7f" },
  kinnicutt: { label: "Kinnicutt", color: "var(--b-kinnicutt)", hex: "#3f6e52" },
  george: { label: "George", color: "var(--b-george)", hex: "#8f4a2c" },
  pat: { label: "Pat's family", color: "var(--b-pat)", hex: "#6b4c80" },
  self: { label: "Nina & Kent's family", color: "var(--b-self)", hex: "#444444" },
};
const TAG_LABEL = {
  politician: "Politicians", diplomat: "Diplomats", business: "Business", founder: "Founders", military: "Military",
  clergy: "Clergy", author: "Authors", philanthropist: "Philanthropists", immigrant: "Immigrants", art: "Arts",
  education: "Education", law: "Law", medicine: "Medicine", science: "Science",
};
const SRC_ICON = { wiki: "📖", census: "📋", vital: "📜", obituary: "🕯", grave: "⚱", newspaper: "📰", book: "📚", genealogy: "🌳", other: "🔗" };
const SRC_LABEL = { wiki: "Encyclopedic", census: "Census records", vital: "Vital records", obituary: "Obituaries", grave: "Burial & memorials", newspaper: "Newspapers", book: "Books & published genealogies", genealogy: "Genealogy databases", other: "Other sources" };

/* ---------------- data ---------------- */
async function load() {
  const res = await fetch("data/people.json", { cache: "no-cache" });
  const data = await res.json();
  HOME = data.home; S.people = data.people;
  ME = localStorage.getItem("ft-me") || HOME; S.focus = HOME;
  index();
  const pw = sessionStorage.getItem("ft-pw");
  if (pw) await unlock(pw).catch(() => sessionStorage.removeItem("ft-pw"));
}
function index() {
  S.byId = new Map(S.people.map((p) => [p.id, p]));
  S.kids = new Map();
  for (const p of S.people) {
    for (const par of [p.father, p.mother]) if (par) {
      if (!S.kids.has(par)) S.kids.set(par, []);
      S.kids.get(par).push(p.id);
    }
    p.spouses = p.spouses || [];
  }
  // symmetric spouses
  for (const p of S.people) for (const sp of p.spouses) {
    const o = S.byId.get(sp.id);
    if (o && !o.spouses.some((x) => x.id === p.id)) o.spouses.push({ ...sp, id: p.id });
  }
  for (const k of S.kids.values()) k.sort((a, b) => yr(get(a)?.birth) - yr(get(b)?.birth));
  S.relCache.clear();
  computeBranches();
}
const get = (id) => S.byId.get(id);
function yr(ev) { const m = ev && String(ev.date || "").match(/\d{4}/); return m ? +m[0] : NaN; }
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function fmtDate(d) {
  if (!d) return "";
  const m = String(d).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!m) return d;
  return (m[3] ? +m[3] + " " : "") + MONTHS[+m[2] - 1] + " " + m[1];
}
function years(p) {
  if (!p) return "";
  const b = yr(p.birth), d = yr(p.death);
  if (p.living) return isNaN(b) ? "" : `b. ${b}`;
  if (isNaN(b) && isNaN(d)) return "";
  return `${isNaN(b) ? "?" : b}–${isNaN(d) ? "?" : d}`;
}
const displayName = (p) => (p ? p.name || "Unknown" : "Unknown");
function parents(id) { const p = get(id); return p ? [p.father, p.mother].filter((x) => x && get(x)) : []; }
function siblings(id) {
  const p = get(id); if (!p) return [];
  const set = new Set();
  for (const par of [p.father, p.mother]) if (par) for (const k of S.kids.get(par) || []) if (k !== id) set.add(k);
  return [...set].sort((a, b) => yr(get(a)?.birth) - yr(get(b)?.birth));
}

/* ancestors: Map id -> generation distance (min) */
function ancestorMap(id, max = 60) {
  const out = new Map([[id, 0]]);
  let frontier = [id];
  for (let g = 1; g <= max && frontier.length; g++) {
    const next = [];
    for (const x of frontier) for (const par of parents(x)) if (!out.has(par)) { out.set(par, g); next.push(par); }
    frontier = next;
  }
  return out;
}

function computeBranches() {
  S.branchOf.clear();
  const root = get(HOME); if (!root) return;
  const mom = get(root.mother), dad = get(root.father);
  const set = (id, b) => { if (id && !S.branchOf.has(id)) S.branchOf.set(id, b); };
  [HOME, root.mother, root.father].forEach((id) => set(id, "self"));
  const lines = [[mom?.father, "houghton"], [mom?.mother, "kinnicutt"], [dad?.father, "george"], [dad?.mother, "pat"]];
  for (const [gp, b] of lines) if (gp) for (const a of ancestorMap(gp).keys()) set(a, b);
  // collateral relatives: branch of nearest common ancestor; spouses inherit partner's branch
  for (const p of S.people) if (!S.branchOf.has(p.id)) {
    const r = relation(p.id); if (r && r.via) set(p.id, S.branchOf.get(r.via));
  }
  for (const p of S.people) if (!S.branchOf.has(p.id)) {
    const sp = p.spouses.map((s) => S.branchOf.get(s.id)).find(Boolean); if (sp) set(p.id, sp);
  }
}
const branchHex = (id) => BRANCHES[S.branchOf.get(id)]?.hex || "#8b8174";

/* ---------------- relationship to Finn ---------------- */
const ROOT_ANC = () => (S._rootAnc ||= ancestorMap(ME));
const HOME_ANC = () => (S._homeAnc ||= ancestorMap(HOME));
function ord(n) { const s = ["th","st","nd","rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function greats(n) { return n <= 0 ? "" : n === 1 ? "great-" : n === 2 ? "great-great-" : `${ord(n)} great-`; }
function gword(p, m, f, u) { return p?.sex === "M" ? m : p?.sex === "F" ? f : u; }
function relation(id) {
  if (S.relCache.has(id)) return S.relCache.get(id);
  const r = computeRelation(id); S.relCache.set(id, r); return r;
}
function computeRelation(id) {
  const p = get(id); if (!p) return null;
  if (id === ME) return { text: "You", d1: 0, d2: 0, self: true };
  const ra = ROOT_ANC();
  if (ra.has(id)) {
    const g = ra.get(id);
    const base = gword(p, "father", "mother", "parent");
    const text = g === 1 ? base : g === 2 ? "grand" + base : greats(g - 2) + "grand" + base;
    return { text: `${text[0].toUpperCase()}${text.slice(1)}`, d1: g, d2: 0, via: id, direct: true };
  }
  const xa = ancestorMap(id);
  let best = null;
  for (const [a, d2] of xa) if (ra.has(a)) {
    const d1 = ra.get(a);
    if (!best || d1 + d2 < best.d1 + best.d2) best = { a, d1, d2 };
  }
  if (best) {
    const { d1, d2 } = best;
    let t;
    if (d2 === 0) t = "relative";
    else if (d1 === 0) t = d2 === 1 ? gword(p, "son", "daughter", "child") : greats(d2 - 2) + (d2 > 1 ? "grand" : "") + gword(p, "son", "daughter", "child");
    else if (d1 === 1 && d2 === 1) t = gword(p, "brother", "sister", "sibling");
    else if (d2 === 1) t = greats(d1 - 2) + gword(p, "uncle", "aunt", "aunt/uncle");
    else if (d1 === 1) t = greats(d2 - 2) + gword(p, "nephew", "niece", "niece/nephew");
    else {
      const n = Math.min(d1, d2) - 1, rem = Math.abs(d1 - d2);
      t = `${ord(n)} cousin` + (rem ? ` ${rem === 1 ? "once" : rem === 2 ? "twice" : rem + " times"} removed` : "");
    }
    return { text: t[0].toUpperCase() + t.slice(1), d1, d2, via: best.a };
  }
  // in-law: spouse of a relative
  for (const sp of p.spouses) {
    const o = get(sp.id);
    if (o && (ra.has(sp.id) || ancestorMap(sp.id).size > 1)) {
      const r = sp.id === ME ? { text: "you" } : (ra.has(sp.id) ? { text: relationText(sp.id) } : null);
      const rr = r || relationShallow(sp.id);
      if (rr) return { text: `${gword(p, "Husband", "Wife", "Spouse")} of ${displayName(o)} (${rr.text.toLowerCase()})`, via: rr.via, inlaw: true };
    }
  }
  return null;
}
function relationText(id) { return meChosen() ? relation(id)?.text || "" : ""; }
function subtitle(p) { return (p.roles && p.roles[0]) || p.occupation || ""; }
function relationShallow(id) { const r = computeRelationNoSpouse(id); return r; }
function computeRelationNoSpouse(id) {
  const p = get(id); const save = p.spouses; p.spouses = [];
  const r = computeRelation(id); p.spouses = save; return r;
}

const meChosen = () => !!localStorage.getItem("ft-me");
const firstName = (p) => (p?.nickname || displayName(p).split(" ")[0]);
function setMe(id) {
  if (id) localStorage.setItem("ft-me", id); else localStorage.removeItem("ft-me");
  ME = id || HOME; S._rootAnc = null; S.relCache.clear(); S.focus = ME;
  updateViewingAs(); setHash({ focus: ME }); readHash();
}
function updateViewingAs() {
  const el = $("#viewing-as"), p = get(ME);
  el.innerHTML = meChosen() && p ? `Viewing as <b>${esc(firstName(p))}</b> <a href="#" data-clear-me="1" title="Stop viewing as this person">×</a>` : `<span title="Open your own card and click 'This is me' to see how everyone is related to you">Find yourself → “This is me”</span>`;
}

/* ---------------- routing ---------------- */
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  S.view = h.get("view") || "tree";
  if (h.get("focus") && get(h.get("focus"))) S.focus = h.get("focus");
  const p = h.get("p");
  render();
  if (p && get(p)) openPanel(p, false); else closePanel(false);
}
function setHash(patch, replace = false) {
  const h = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of Object.entries(patch)) v == null ? h.delete(k) : h.set(k, v);
  const s = "#" + h.toString();
  if (replace) history.replaceState(null, "", s); else history.pushState(null, "", s);
}
window.addEventListener("popstate", readHash);

function go(view) { setHash({ view }); readHash(); }
function focusOn(id, view) {
  S.focus = id;
  setHash({ view: view || (S.view === "fan" ? "fan" : "tree"), focus: id });
  readHash();
}

/* ---------------- render dispatch ---------------- */
function render() {
  document.querySelectorAll("#views button").forEach((b) => b.classList.toggle("on", b.dataset.view === S.view));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "view-" + S.view));
  ({ tree: renderTree, fan: renderFan, notables: renderNotables, timeline: renderTimeline, sources: renderSources, research: renderResearch }[S.view] || renderTree)();
}

/* ---------------- tree view ---------------- */
const CW = 200, CH = 64, GX = 18, LH = 120;
let treeZoom, treeG, lastTreeFocus = null;
function initTree() {
  const svg = d3.select("#tree-svg");
  treeG = svg.append("g");
  treeZoom = d3.zoom().scaleExtent([0.08, 2.5]).on("zoom", (e) => treeG.attr("transform", e.transform));
  svg.call(treeZoom).on("dblclick.zoom", null);
}
function ancHier(id, depth) {
  const p = get(id);
  const node = { id, ghost: !p };
  if (p && depth > 0) {
    const ch = [];
    for (const [par, sex] of [[p.father, "M"], [p.mother, "F"]]) {
      if (par && get(par)) ch.push(ancHier(par, depth - 1));
      else if (!p.living || p.id === HOME) ch.push({ id: null, ghost: true, sex, of: id });
    }
    if (ch.some((c) => !c.ghost)) node.children = ch; // only show ghosts next to a known parent
    else if (depth === S.gens) node.children = ch;
  }
  return node;
}
function descHier(id, depth) {
  const node = { id };
  if (depth > 0) {
    const ks = S.kids.get(id) || [];
    if (ks.length) node.children = ks.map((k) => descHier(k, depth - 1));
  }
  return node;
}
function renderTree() {
  $("#gens-val").textContent = S.gens; $("#dgens-val").textContent = S.dgens;
  treeG.selectAll("*").remove();
  const focus = S.focus;
  const layout = d3.tree().nodeSize([CW + GX, LH]).separation((a, b) => (a.parent === b.parent ? 1 : 1.15));
  const up = layout(d3.hierarchy(ancHier(focus, S.gens)));
  const down = layout(d3.hierarchy(descHier(focus, S.dgens)));
  const nodes = [], links = [];
  up.each((n) => { nodes.push({ ...n.data, x: n.x, y: -n.y, depth: n.depth, dir: "up" }); if (n.parent) links.push([n.parent.x, -n.parent.y, n.x, -n.y]); });
  down.each((n) => { if (n.depth === 0) return; nodes.push({ ...n.data, x: n.x, y: n.y, depth: n.depth, dir: "down" }); links.push([n.parent.x, n.parent.y, n.x, n.y]); });
  // spouses of focus, to the right of the focus card
  const fp = get(focus);
  const spouseNodes = (fp?.spouses || []).filter((s) => get(s.id) && !parents(focus).includes(s.id)).map((s, i) => ({ id: s.id, x: (i + 1) * (CW + 40) + 40 + rightEdge(up, down), y: 0, spouse: true }));
  function rightEdge() { return 0; }
  // shift spouses past any ancestor nodes at row 0 (only focus at row 0)
  const sg = treeG.append("g");
  sg.selectAll("path.link").data(links).join("path").attr("class", "link")
    .attr("d", ([x1, y1, x2, y2]) => { const my = (y1 + y2) / 2; return `M${x1},${y1 + (y2 < y1 ? -CH / 2 : CH / 2)}V${my}H${x2}V${y2 + (y2 < y1 ? CH / 2 : -CH / 2)}`; });
  sg.selectAll("path.spouse").data(spouseNodes).join("path").attr("class", "link spouse")
    .attr("d", (d) => `M${CW / 2},0H${d.x - CW / 2}`);
  const all = nodes.concat(spouseNodes);
  const ng = sg.selectAll("g.node").data(all).join("g")
    .attr("class", (d) => {
      const p = get(d.id);
      return ["node", d.ghost ? "ghost" : "", p?.notable ? "notable" : "", d.id === focus && !d.spouse ? "focus" : "", p?.living ? "living" : ""].join(" ");
    })
    .attr("transform", (d) => `translate(${d.x - CW / 2},${d.y - CH / 2})`);
  ng.append("rect").attr("class", "card").attr("width", CW).attr("height", CH).attr("rx", 7);
  ng.filter((d) => !d.ghost).append("rect").attr("width", 5).attr("height", CH).attr("rx", 2).attr("fill", (d) => branchHex(d.id));
  ng.each(function (d) {
    const g = d3.select(this), p = get(d.id);
    if (d.ghost) {
      g.append("text").attr("class", "nm").attr("x", 14).attr("y", 28).text(d.sex === "M" ? "Father unknown" : d.sex === "F" ? "Mother unknown" : "Unknown");
      g.append("text").attr("class", "dt").attr("x", 14).attr("y", 46).text("Research needed");
      return;
    }
    const name = displayName(p);
    g.append("text").attr("class", "nm").attr("x", 14).attr("y", 22).text(trunc(name, p.notable ? 21 : 23));
    if (p.notable) g.append("text").attr("class", "star").attr("x", CW - 18).attr("y", 20).text("★");
    g.append("text").attr("class", "dt").attr("x", 14).attr("y", 39).text(trunc([years(p), placeShort(p)].filter(Boolean).join(" · "), 32));
    const rel = d.spouse ? "Spouse" : (meChosen() ? relationText(d.id) : subtitle(p));
    g.append("text").attr("class", "rl").attr("x", 14).attr("y", 55).text(trunc((rel || "").toUpperCase(), 31));
  });
  ng.filter((d) => !d.ghost)
    .on("click", (e, d) => { e.stopPropagation(); openPanel(d.id); })
    .on("dblclick", (e, d) => { e.stopPropagation(); focusOn(d.id, "tree"); })
    .on("mouseenter", (e, d) => showTip(e, d.id)).on("mousemove", moveTip).on("mouseleave", hideTip);

  // legend
  $("#legend").innerHTML = Object.entries(BRANCHES).map(([k, b]) => `<span><i style="background:${b.hex}"></i>${b.label}</span>`).join("") + `<span><i style="background:#fff;border:2px solid var(--gold)"></i>Notable</span>`;

  if (lastTreeFocus !== focus) {
    lastTreeFocus = focus;
    const svg = d3.select("#tree-svg"), el = svg.node();
    const w = el.clientWidth, h = el.clientHeight;
    const xs = all.map((d) => d.x), ys = all.map((d) => d.y);
    const x0 = Math.min(...xs) - CW / 2 - 20, x1 = Math.max(...xs) + CW / 2 + 20;
    const y0 = Math.min(...ys) - CH / 2 - 20, y1 = Math.max(...ys) + CH / 2 + 20;
    const top = 70, bot = 50;
    const k = Math.max(0.12, Math.min(0.95, w / (x1 - x0), (h - top - bot) / (y1 - y0)));
    const tx = w / 2 - k * (x0 + x1) / 2, ty = top + ((h - top - bot) - k * (y1 - y0)) / 2 - k * y0;
    svg.transition().duration(500).call(treeZoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  }
}
function trunc(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function placeShort(p) {
  const pl = p.birth?.place || p.death?.place || "";
  return pl.split(",").slice(0, 2).map((x) => x.trim()).filter((x) => x && x !== "USA").slice(0, 2).join(", ");
}

/* ---------------- fan chart ---------------- */
let fanZoom, fanG;
function initFan() {
  const svg = d3.select("#fan-svg");
  fanG = svg.append("g");
  fanZoom = d3.zoom().scaleExtent([0.2, 6]).on("zoom", (e) => fanG.attr("transform", e.transform));
  svg.call(fanZoom).on("dblclick.zoom", null);
}
function renderFan() {
  $("#fan-gens-val").textContent = S.fanGens;
  fanG.selectAll("*").remove();
  const G = S.fanGens, R0 = 70, RW = 62;
  const span = Math.PI * 1.5, start = -span / 2;
  const cells = [];
  (function walk(id, g, k) {
    if (g > G) return;
    if (g > 0) cells.push({ id, g, k });
    const p = id && get(id);
    walk(p?.father && get(p.father) ? p.father : null, g + 1, k * 2);
    walk(p?.mother && get(p.mother) ? p.mother : null, g + 1, k * 2 + 1);
  })(S.focus, 0, 0);
  const arc = d3.arc();
  const geo = (c) => {
    const n = 2 ** c.g, a0 = start + (span * c.k) / n, a1 = start + (span * (c.k + 1)) / n;
    const r0 = R0 + (c.g - 1) * RW * (c.g > 5 ? 0.9 : 1), r1 = r0 + RW * (c.g > 5 ? 0.9 : 1);
    return { startAngle: a0, endAngle: a1, innerRadius: r0, outerRadius: r1 };
  };
  const g = fanG.append("g");
  g.selectAll("path").data(cells).join("path")
    .attr("class", (c) => "fan-arc" + (c.id ? (get(c.id).notable ? " notable" : "") : " empty"))
    .attr("d", (c) => arc(geo(c)))
    .attr("fill", (c) => c.id ? d3.color(branchHex(c.id)).brighter(c.g * 0.18).formatHex() : null)
    .on("click", (e, c) => c.id && openPanel(c.id))
    .on("dblclick", (e, c) => c.id && focusOn(c.id, "fan"))
    .on("mouseenter", (e, c) => c.id && showTip(e, c.id)).on("mousemove", moveTip).on("mouseleave", hideTip);
  // labels
  for (const c of cells) {
    if (!c.id) continue;
    const gg = geo(c), mid = (gg.startAngle + gg.endAngle) / 2, rm = (gg.innerRadius + gg.outerRadius) / 2;
    const arcLen = (gg.endAngle - gg.startAngle) * rm, p = get(c.id);
    const x = Math.sin(mid) * rm, y = -Math.cos(mid) * rm;
    if (c.g <= 3) {
      // tangential text
      let rot = (mid * 180) / Math.PI; if (rot > 90 || rot < -90) rot += 180;
      const t = g.append("text").attr("class", "fan-label").attr("text-anchor", "middle").attr("transform", `translate(${x},${y}) rotate(${rot})`);
      const parts = splitName(displayName(p));
      t.append("tspan").attr("x", 0).attr("dy", "-0.3em").text(trunc(parts[0], Math.floor(arcLen / 6.5)));
      t.append("tspan").attr("x", 0).attr("dy", "1.15em").text(trunc(parts[1], Math.floor(arcLen / 6.5)));
      t.append("tspan").attr("x", 0).attr("dy", "1.15em").attr("opacity", 0.8).style("font-size", "9px").text(years(p));
    } else if (arcLen > 9) {
      let rot = (mid * 180) / Math.PI - 90; let anchor = "middle";
      if (mid > 0) {} else rot += 180;
      const fs = Math.min(11, arcLen * 0.8);
      g.append("text").attr("class", "fan-label").attr("text-anchor", anchor).style("font-size", fs + "px").attr("dy", "0.35em")
        .attr("transform", `translate(${x},${y}) rotate(${rot})`).text(trunc(displayName(p), Math.floor((gg.outerRadius - gg.innerRadius) / (fs * 0.55))));
    }
  }
  const fp = get(S.focus);
  g.append("circle").attr("r", R0 - 4).attr("fill", "var(--card)").attr("stroke", "var(--rule)").style("cursor", "pointer").on("click", () => openPanel(S.focus));
  g.append("text").attr("class", "fan-center").attr("text-anchor", "middle").attr("dy", "-0.2em").text(trunc(splitName(displayName(fp))[0], 14));
  g.append("text").attr("class", "fan-center").attr("text-anchor", "middle").attr("dy", "1.1em").style("font-size", "14px").text(trunc(splitName(displayName(fp))[1], 16));
  const svg = d3.select("#fan-svg"), el = svg.node();
  const Rmax = R0 + G * RW;
  const k = Math.min(el.clientWidth, el.clientHeight * 1.15) / (Rmax * 2.15);
  svg.call(fanZoom.transform, d3.zoomIdentity.translate(el.clientWidth / 2, el.clientHeight * 0.56).scale(k));
}
function splitName(n) {
  const w = n.split(" ");
  if (w.length <= 1) return [n, ""];
  const suffix = /^(Jr\.?|Sr\.?|II|III|IV)$/.test(w[w.length - 1]);
  const cut = suffix ? w.length - 2 : w.length - 1;
  return [w.slice(0, cut).join(" "), w.slice(cut).join(" ")];
}

/* ---------------- tooltip ---------------- */
function showTip(e, id) {
  const p = get(id), t = $("#tooltip");
  t.innerHTML = `<b>${esc(displayName(p))}</b><br>${esc(years(p))}${p.roles?.length ? "<br>" + esc(p.roles[0]) : p.occupation ? "<br>" + esc(p.occupation) : ""}<br><i>${esc(relationText(id))}</i>`;
  t.hidden = false; moveTip(e);
}
function moveTip(e) { const t = $("#tooltip"); t.style.left = e.clientX + 14 + "px"; t.style.top = e.clientY + 14 + "px"; }
function hideTip() { $("#tooltip").hidden = true; }

/* ---------------- profile panel ---------------- */
function plink(id, extra = "") {
  const p = get(id); if (!p) return "";
  return `<a class="plink" data-id="${esc(id)}">${esc(displayName(p))} <small>${esc(years(p))}${extra ? " · " + esc(extra) : ""}</small></a>`;
}
function openPanel(id, push = true) {
  const p = get(id); if (!p) return;
  if (push) setHash({ p: id });
  const panel = $("#panel"), b = BRANCHES[S.branchOf.get(id)];
  const rel = meChosen() ? relation(id) : null;
  const kids = S.kids.get(id) || [];
  const sibs = siblings(id);
  const fam = [];
  const fpar = [p.father, p.mother].filter((x) => get(x));
  if (fpar.length) fam.push(["Parents", fpar.map((x) => plink(x)).join("")]);
  if (p.spouses.length) fam.push(["Spouse" + (p.spouses.length > 1 ? "s" : ""), p.spouses.filter((s) => get(s.id)).map((s) => plink(s.id, s.married ? "m. " + fmtDate(s.married) : "")).join("")]);
  if (kids.length) fam.push(["Children", kids.map((x) => plink(x)).join("")]);
  if (sibs.length) fam.push(["Siblings", sibs.map((x) => plink(x)).join("")]);
  const vit = [];
  const evline = (ev) => [fmtDate(ev?.date), ev?.place].filter(Boolean).map(esc).join("<br><span style='color:var(--ink-2)'>") + (ev?.place && ev?.date ? "</span>" : "");
  if (p.birth && (p.birth.date || p.birth.place)) vit.push(["Born", evline(p.birth)]);
  if (p.death && (p.death.date || p.death.place)) vit.push(["Died", evline(p.death)]);
  if (p.death?.burial) vit.push(["Buried", esc(p.death.burial)]);
  if (p.occupation) vit.push(["Work", esc(p.occupation)]);
  const tags = (p.tags || []).map((t) => `<span class="badge">${esc(TAG_LABEL[t]?.replace(/s$/, "") || t)}</span>`).join("");
  const conf = p.confidence ? `<span class="badge conf-${esc(p.confidence)}" title="Confidence in identity and parentage">${esc(p.confidence.replace("-", " "))}</span>` : "";
  const events = [...(p.events || [])].sort((a, b) => yr(a) - yr(b));
  const srcs = p.sources || [];
  panel.hidden = false;
  $("#panel-body").innerHTML = `
    ${b ? `<div class="p-branch" style="color:${b.hex}">${esc(b.label)} line</div>` : ""}
    <div class="p-name">${esc(displayName(p))}</div>
    ${p.nickname ? `<div class="p-nick">“${esc(p.nickname)}”</div>` : ""}
    ${p.maidenName && !displayName(p).includes(p.maidenName) ? `<div class="p-nick">née ${esc(p.maidenName)}</div>` : ""}
    ${rel ? `<div class="p-rel">${rel.self ? "This is you" : rel.inlaw ? esc(rel.text.replace(/\(([^)]+)\)/, "(your $1)")) : "Your " + esc(rel.text.toLowerCase())}</div>` : ""}
    <div class="badges">${p.notable ? '<span class="badge notable">★ Notable</span>' : ""}${p.living ? '<span class="badge">Living</span>' : ""}${tags}${conf}</div>
    ${p.living && !S.unlocked ? `<p class="p-notes">Details of living people are private. Use <b>🔒 Living</b> to unlock with the family password.</p>` : ""}
    ${vit.length ? `<dl class="p-vitals">${vit.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : ""}
    <div class="p-actions"><button data-act="tree">Center tree here</button><button data-act="fan">Fan chart</button>${id !== ME || !meChosen() ? `<button data-me="${esc(id)}" title="Show every relationship relative to this person">This is me</button>` : ""}</div>
    ${p.roles?.length ? `<h3>Offices & roles</h3><ul class="p-roles">${p.roles.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
    ${p.bio ? `<h3>Biography</h3><div class="p-bio">${esc(p.bio).replace(/\n\n/g, "<br><br>")}</div>` : ""}
    ${events.length ? `<h3>Life events</h3><ul class="p-events">${events.map((e) => `<li><div class="ev-d">${esc(fmtDate(e.date))}${e.place ? " · " + esc(e.place) : ""}</div>${esc(e.text)}</li>`).join("")}</ul>` : ""}
    ${fam.length ? `<h3>Family</h3><dl class="p-fam">${fam.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : ""}
    ${srcs.length ? `<h3>Sources (${srcs.length})</h3><ul class="p-sources">${srcs.map((s) => `<li><span class="st" title="${esc(SRC_LABEL[s.type] || "")}">${SRC_ICON[s.type] || "🔗"}</span><div>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>` : esc(s.title)}${s.note ? `<div class="sn">${esc(s.note)}</div>` : ""}</div></li>`).join("")}</ul>` : ""}
    ${p.notes ? `<h3>Research notes</h3><div class="p-notes">${esc(p.notes)}</div>` : ""}
  `;
  $("#panel-body").scrollTop = 0; panel.scrollTop = 0;
}
function closePanel(push = true) { $("#panel").hidden = true; if (push) setHash({ p: null }); }

/* ---------------- notables ---------------- */
let notableTag = "all", notableDirect = false;
function renderNotables() {
  const list = S.people.filter((p) => p.notable && !(p.living && !S.unlocked && !p.name));
  const tags = [...new Set(list.flatMap((p) => p.tags || []))].sort();
  const shown = list
    .filter((p) => notableTag === "all" || (p.tags || []).includes(notableTag))
    .filter((p) => !notableDirect || relation(p.id)?.direct)
    .sort((a, b) => (yr(a.birth) || 9999) - (yr(b.birth) || 9999));
  $("#notables").innerHTML = `
    <h1>Notable relatives</h1>
    <p class="lede">Ancestors and kin who held public office, founded institutions, or otherwise left a mark on the public record. Click anyone to open their profile and sources.</p>
    <div class="chips">
      <button class="chip ${notableTag === "all" ? "on" : ""}" data-tag="all">All (${list.length})</button>
      ${tags.map((t) => `<button class="chip ${notableTag === t ? "on" : ""}" data-tag="${t}">${esc(TAG_LABEL[t] || t)} (${list.filter((p) => p.tags?.includes(t)).length})</button>`).join("")}
      <button class="chip ${notableDirect ? "on" : ""}" data-direct="1">Direct ancestors only</button>
    </div>
    <div class="grid">${shown.map((p) => `
      <div class="ncard" data-id="${esc(p.id)}" style="border-top-color:${branchHex(p.id)}">
        <h4>${esc(displayName(p))}</h4>
        <div class="yrs">${esc(years(p))}${p.birth?.place ? " · " + esc(placeShort(p)) : ""}</div>
        <div class="rel">${esc(meChosen() ? relationText(p.id) : (relation(p.id)?.direct ? `Direct ancestor · ${relation(p.id).d1 - 1} generations above Nina & Kent` : "Relative"))}</div>
        <ul>${(p.roles?.length ? p.roles : [p.occupation].filter(Boolean)).slice(0, 4).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>`).join("")}</div>`;
}

/* ---------------- timeline ---------------- */
let tlScope = "direct";
function renderTimeline() {
  const ra = ROOT_ANC();
  let ppl = S.people.filter((p) => !isNaN(yr(p.birth)) || !isNaN(yr(p.death)));
  if (tlScope === "direct") ppl = ppl.filter((p) => ra.has(p.id));
  if (tlScope === "notable") ppl = ppl.filter((p) => p.notable);
  ppl.sort((a, b) => (yr(a.birth) || yr(a.death) - 70) - (yr(b.birth) || yr(b.death) - 70));
  const NOW = new Date().getFullYear();
  const span = (p) => {
    const b = yr(p.birth), d = yr(p.death);
    return [isNaN(b) ? d - 60 : b, isNaN(d) ? (p.living ? NOW : b + 60) : d, isNaN(b), isNaN(d) && !p.living];
  };
  const minY = Math.floor((d3.min(ppl, (p) => span(p)[0]) || 1600) / 25) * 25;
  const rowH = 17, left = 210, W = Math.max(1100, (NOW - minY) * 3.2 + left + 40), H = ppl.length * rowH + 60;
  const x = d3.scaleLinear().domain([minY, NOW + 5]).range([left, W - 20]);
  const ERAS = [[1620, 1640, "Great Migration"], [1754, 1763, "French & Indian War"], [1775, 1783, "Revolution"], [1812, 1815, "War of 1812"], [1861, 1865, "Civil War"], [1914, 1918, "WWI"], [1939, 1945, "WWII"]].filter((e) => e[1] > minY);
  $("#timeline").innerHTML = `<h1>Lifespans</h1>
    <p class="lede">Every dated life on one axis, colored by family line. Shaded bands mark the wars and migrations these lives passed through.</p>
    <div class="chips">${[["direct", "Direct ancestors"], ["notable", "Notables"], ["all", "Everyone"]].map(([k, l]) => `<button class="chip ${tlScope === k ? "on" : ""}" data-tl="${k}">${l}</button>`).join("")}</div>
    <div class="tl-wrap"><svg id="tl-svg" width="${W}" height="${H}"></svg></div>`;
  const svg = d3.select("#tl-svg");
  const era = svg.append("g").attr("class", "tl-era");
  ERAS.forEach(([a, b, l], i) => {
    era.append("rect").attr("x", x(a)).attr("width", x(b) - x(a)).attr("y", 24).attr("height", H - 24);
    era.append("text").attr("x", x(a) + 3).attr("y", i % 2 ? 9 : 20).text(l);
  });
  svg.append("g").attr("class", "tl-axis").attr("transform", `translate(0,${H - 18})`).call(d3.axisBottom(x).ticks(Math.round((NOW - minY) / 25)).tickFormat(d3.format("d")));
  const rows = svg.append("g").attr("transform", "translate(0,30)").selectAll("g").data(ppl).join("g").attr("class", "tl-bar")
    .attr("transform", (p, i) => `translate(0,${i * rowH})`)
    .on("click", (e, p) => openPanel(p.id)).on("mouseenter", (e, p) => showTip(e, p.id)).on("mousemove", moveTip).on("mouseleave", hideTip);
  rows.append("text").attr("class", "tl-name").attr("x", left - 8).attr("y", 11).attr("text-anchor", "end").text((p) => trunc(displayName(p), 30) + (p.notable ? " ★" : ""));
  rows.append("rect").attr("x", (p) => x(span(p)[0])).attr("width", (p) => Math.max(3, x(span(p)[1]) - x(span(p)[0]))).attr("y", 3).attr("height", rowH - 6).attr("rx", 3)
    .attr("fill", (p) => branchHex(p.id)).attr("opacity", (p) => (span(p)[2] || span(p)[3] ? 0.45 : 0.9));
}

/* ---------------- archive (sources) ---------------- */
let srcQuery = "";
function renderSources() {
  const map = new Map();
  for (const p of S.people) for (const s of p.sources || []) {
    const key = s.url || s.title;
    if (!map.has(key)) map.set(key, { ...s, people: [] });
    map.get(key).people.push(p.id);
  }
  const all = [...map.values()];
  const q = srcQuery.toLowerCase();
  const shown = all.filter((s) => !q || (s.title + " " + (s.url || "") + " " + s.people.map((i) => displayName(get(i))).join(" ")).toLowerCase().includes(q));
  const groups = d3.group(shown, (s) => s.type || "other");
  const people = S.people.length, dated = S.people.map((p) => yr(p.birth)).filter((y) => !isNaN(y));
  const ra = HOME_ANC();
  $("#sources").innerHTML = `<h1>The archive</h1>
    <p class="lede">Every record, article, register and published genealogy cited in this tree, with the people each one documents.</p>
    <div class="stats">
      <div class="stat"><b>${people}</b><span>People</span></div>
      <div class="stat"><b>${ra.size - 3}</b><span>Ancestors of Nina &amp; Kent</span></div>
      <div class="stat"><b>${Math.max(...ra.values())}</b><span>Generations</span></div>
      <div class="stat"><b>${dated.length ? Math.min(...dated) : "—"}</b><span>Earliest birth</span></div>
      <div class="stat"><b>${all.length}</b><span>Sources</span></div>
      <div class="stat"><b>${S.people.filter((p) => p.notable).length}</b><span>Notables</span></div>
    </div>
    <div class="src-filter"><input id="src-q" placeholder="Filter sources or people…" value="${esc(srcQuery)}"></div>
    ${Object.keys(SRC_LABEL).filter((t) => groups.has(t)).map((t) => `
      <div class="src-group"><h2>${SRC_ICON[t]} ${SRC_LABEL[t]} <small style="color:var(--ink-3)">(${groups.get(t).length})</small></h2>
      <table class="src-table">${groups.get(t).sort((a, b) => (a.title || "").localeCompare(b.title || "")).map((s) => `<tr>
        <td>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>` : esc(s.title)}</td>
        <td>${s.people.slice(0, 8).map((i) => `<a class="plink" data-id="${esc(i)}">${esc(displayName(get(i)))}</a>`).join(", ")}${s.people.length > 8 ? ` +${s.people.length - 8} more` : ""}</td>
      </tr>`).join("")}</table></div>`).join("")}`;
  const inp = $("#src-q");
  inp.oninput = () => { srcQuery = inp.value; renderSources(); const i = $("#src-q"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

/* ---------------- research ---------------- */
function renderResearch() {
  const ra = HOME_ANC();
  const walls = [...ra.keys()].map(get).filter((p) => p && !p.living && (!p.father || !p.mother || !get(p.father) || !get(p.mother)))
    .sort((a, b) => ra.get(a.id) - ra.get(b.id));
  const shaky = S.people.filter((p) => p.confidence && !["confirmed"].includes(p.confidence)).sort((a, b) => (ra.get(a.id) ?? 99) - (ra.get(b.id) ?? 99));
  const noted = S.people.filter((p) => p.notes && p.confidence === "confirmed");
  const item = (p, text) => `<div class="rs-item">${plink(p.id)} ${relationText(p.id) ? `<span class="badge">${esc(relationText(p.id))}</span>` : ""}${p.confidence ? ` <span class="badge conf-${esc(p.confidence)}">${esc(p.confidence)}</span>` : ""}${text ? `<p>${esc(text)}</p>` : ""}</div>`;
  $("#research").innerHTML = `<h1>Open research</h1>
    <p class="lede">Where the record runs out. Brick walls are direct ancestors with a missing parent; below them are links that rest on weaker evidence and should be confirmed with original records.</p>
    <h2 class="src-group" style="font-family:var(--serif);font-weight:500">Brick walls (${walls.length})</h2>
    ${walls.map((p) => item(p, `Missing ${[!get(p.father) && "father", !get(p.mother) && "mother"].filter(Boolean).join(" and ")}. ${p.notes || ""}`)).join("")}
    <h2 style="font-family:var(--serif);font-weight:500">Needs confirmation (${shaky.length})</h2>
    ${shaky.map((p) => item(p, p.notes)).join("")}
    <h2 style="font-family:var(--serif);font-weight:500">Other notes (${noted.length})</h2>
    ${noted.map((p) => item(p, p.notes)).join("")}`;
}

/* ---------------- search ---------------- */
function initSearch() {
  const inp = $("#search"), ul = $("#search-results");
  let sel = 0, hits = [];
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  inp.addEventListener("input", () => {
    const q = norm(inp.value.trim());
    if (!q) { ul.hidden = true; return; }
    const terms = q.split(/\s+/);
    hits = S.people.filter((p) => {
      const hay = norm([p.name, p.nickname, p.maidenName, p.birth?.place, (p.roles || []).join(" ")].filter(Boolean).join(" "));
      return terms.every((t) => hay.includes(t));
    }).slice(0, 25);
    sel = 0;
    ul.innerHTML = hits.map((p, i) => `<li data-id="${esc(p.id)}" class="${i === 0 ? "sel" : ""}">${p.notable ? "★ " : ""}${esc(displayName(p))} <span class="sr-meta">${esc(years(p))} · ${esc(relationText(p.id))}</span></li>`).join("") || `<li class="sr-meta">No matches</li>`;
    ul.hidden = false;
  });
  inp.addEventListener("keydown", (e) => {
    if (ul.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
      ul.querySelectorAll("li").forEach((li, i) => li.classList.toggle("sel", i === sel)); e.preventDefault();
    } else if (e.key === "Enter" && hits[sel]) { pick(hits[sel].id); }
    else if (e.key === "Escape") ul.hidden = true;
  });
  ul.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-id]"); if (li) pick(li.dataset.id); });
  inp.addEventListener("blur", () => setTimeout(() => (ul.hidden = true), 150));
  function pick(id) { ul.hidden = true; inp.value = ""; inp.blur(); S.focus = id; setHash({ view: "tree", focus: id, p: id }); readHash(); }
}

/* ---------------- living-people encryption ---------------- */
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function unlock(pw) {
  const res = await fetch("data/living.enc", { cache: "no-cache" });
  if (!res.ok) throw new Error("No encrypted data");
  const { salt, iv, ct, iter } = await res.json();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(salt), iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(iv) }, key, b64(ct));
  const recs = JSON.parse(new TextDecoder().decode(plain));
  for (const r of recs) {
    const p = get(r.id);
    if (p) Object.assign(p, r); else S.people.push(r);
  }
  S.unlocked = true; S._rootAnc = null; S._homeAnc = null;
  index();
  sessionStorage.setItem("ft-pw", pw);
  const btn = $("#unlock"); btn.textContent = "🔓 Living"; btn.classList.add("open"); btn.title = "Living details unlocked (click to lock)";
}
function initUnlock() {
  const modal = $("#modal");
  $("#unlock").onclick = () => {
    if (S.unlocked) { sessionStorage.removeItem("ft-pw"); location.reload(); return; }
    modal.hidden = false; $("#pw-err").textContent = ""; $("#pw").value = ""; setTimeout(() => $("#pw").focus(), 30);
  };
  $("#pw-cancel").onclick = () => (modal.hidden = true);
  $("#unlock-form").onsubmit = async (e) => {
    e.preventDefault();
    try { await unlock($("#pw").value); modal.hidden = true; readHash(); }
    catch { $("#pw-err").textContent = "That password didn't work."; }
  };
}

/* ---------------- wiring ---------------- */
function wire() {
  $("#views").onclick = (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.view); };
  $("#panel-close").onclick = () => closePanel();
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#panel").hidden && document.activeElement.tagName !== "INPUT") closePanel(); });
  document.body.addEventListener("click", (e) => {
    const a = e.target.closest(".plink, .ncard"); if (a?.dataset.id) { e.preventDefault(); openPanel(a.dataset.id); return; }
    const act = e.target.closest("[data-act]");
    if (act) { const id = new URLSearchParams(location.hash.slice(1)).get("p"); if (id) { closePanel(false); focusOn(id, act.dataset.act); } return; }
    const me = e.target.closest("[data-me]"); if (me) { setMe(me.dataset.me); return; }
    if (e.target.closest("[data-clear-me]")) { e.preventDefault(); setMe(null); return; }
    const chip = e.target.closest(".chip");
    if (chip?.dataset.tag) { notableTag = chip.dataset.tag; renderNotables(); }
    if (chip?.dataset.direct) { notableDirect = !notableDirect; renderNotables(); }
    if (chip?.dataset.tl) { tlScope = chip.dataset.tl; renderTimeline(); }
  });
  $("#home").onclick = () => focusOn(ME, "tree");
  $("#fan-home").onclick = () => focusOn(ME, "fan");
  $("#gens").oninput = (e) => { S.gens = +e.target.value; lastTreeFocus = null; renderTree(); };
  $("#dgens").oninput = (e) => { S.dgens = +e.target.value; renderTree(); };
  $("#fan-gens").oninput = (e) => { S.fanGens = +e.target.value; renderFan(); };
  window.addEventListener("resize", () => { if (S.view === "fan") renderFan(); });
}

initTree(); initFan(); wire(); initSearch(); initUnlock();
load().then(() => { if (!get(ME)) ME = HOME; updateViewingAs(); readHash(); }).catch((e) => { document.body.insertAdjacentHTML("beforeend", `<p style="padding:20px">Could not load data: ${esc(e.message)}</p>`); });
})();
