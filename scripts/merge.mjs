// Merge private/family.json + research/*.json -> private/master.json.
// Later files fill gaps in earlier ones; conflicts are reported, not overwritten.
import fs from "node:fs";
const files = ["private/family.json", ...fs.readdirSync("research").filter((f) => f.endsWith(".json")).map((f) => "research/" + f)];
const byId = new Map(); const log = [];
// Different researchers sometimes used different ids for the same person: map them to one.
const ALIASES = fs.existsSync("scripts/aliases.json") ? JSON.parse(fs.readFileSync("scripts/aliases.json", "utf8")) : {};
const A = (id) => (id && ALIASES[id]) || id;
function canon(p) {
  p.id = A(p.id); p.father = A(p.father); p.mother = A(p.mother);
  p.spouses = (p.spouses || []).map((s) => ({ ...s, id: A(s.id) }));
  return p;
}
const NOW = new Date().getFullYear();
for (const f of files) {
  let arr; try { arr = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { log.push(`PARSE ERROR ${f}: ${e.message}`); continue; }
  for (const p0 of arr) {
    if (!p0.id) continue;
    const p = canon(p0);
    const cur = byId.get(p.id);
    if (!cur) { byId.set(p.id, { ...p, _from: [f] }); continue; }
    cur._from.push(f);
    for (const [k, v] of Object.entries(p)) {
      if (v == null || v === "") continue;
      if (cur[k] == null || cur[k] === "" || (Array.isArray(cur[k]) && !cur[k].length)) cur[k] = v;
      else if (k === "sources" || k === "events" || k === "tags" || k === "roles") {
        const key = (x) => JSON.stringify(typeof x === "object" ? (x.url || x.title || x.text) : x);
        const seen = new Set(cur[k].map(key)); for (const x of v) if (!seen.has(key(x))) cur[k].push(x);
      } else if (k === "spouses") {
        for (const s of v) if (!cur.spouses.some((x) => x.id === s.id)) cur.spouses.push(s);
      } else if (k === "birth" || k === "death") {
        cur[k] = { ...v, ...cur[k] };
      } else if (k === "notes" && cur.notes !== v) cur.notes += "\n\n" + v;
      else if (k === "bio" && v.length > cur.bio.length && !["family.json"].some((x) => cur._from[0].endsWith(x))) cur.bio = v;
      else if (JSON.stringify(cur[k]) !== JSON.stringify(v) && !["bio", "confidence", "notable"].includes(k)) log.push(`conflict ${p.id}.${k}: ${JSON.stringify(cur[k])} vs ${JSON.stringify(v)} (${f})`);
    }
  }
}
const all = [...byId.values()];
// safety: anyone born < 110 years ago with no death is treated as living
for (const p of all) {
  const b = +(String(p.birth?.date || "").match(/\d{4}/) || [])[0];
  if (!p.death?.date && !p.living && b && NOW - b < 110) { p.living = true; log.push(`marked living (no death, b. ${b}): ${p.id}`); }
  delete p._from;
}
// undated people whose close family was born in the 1900s may still be alive: treat as living
{
  const by = new Map(all.map((p) => [p.id, p]));
  const Y = (p) => +(String(p?.birth?.date || "").match(/\d{4}/) || [])[0] || 0;
  const kidsOf = new Map();
  for (const p of all) for (const k of [p.father, p.mother]) if (k) (kidsOf.get(k) || kidsOf.set(k, []).get(k)).push(p);
  for (const p of all) {
    if (p.living || p.death?.date || Y(p)) continue;
    const near = [...(p.spouses || []).map((s) => by.get(s.id)), by.get(p.father), by.get(p.mother), ...(kidsOf.get(p.id) || [])].filter(Boolean);
    const kids = kidsOf.get(p.id) || [];
    const hint = near.some((q) => q.living || (Y(q) > 0 && Y(q) >= (kids.includes(q) ? 1940 : 1905)));
    if (hint) { p.living = true; log.push(`marked living (undated, recent family): ${p.id}`); }
  }
}
const ids = new Set(all.map((p) => p.id));
for (const p of all) for (const k of ["father", "mother"]) if (p[k] && !ids.has(p[k])) log.push(`dangling ${p.id}.${k} -> ${p[k]}`);
fs.writeFileSync("private/master.json", JSON.stringify(all, null, 2));
console.log(`Merged ${all.length} people from ${files.length} files.`);
console.log(log.join("\n"));
