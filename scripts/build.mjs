// Build the public site data from private/master.json.
//   node scripts/build.mjs           -> data/people.json (living redacted), data/living.enc, data/master.enc
//   node scripts/build.mjs --restore -> recreate private/master.json from data/master.enc
// Password: private/.password, or FT_PASSWORD env var.
import fs from "node:fs";
import { encrypt, decrypt } from "./crypto.mjs";
import { createHash } from "node:crypto";
const pw = process.env.FT_PASSWORD || (fs.existsSync("private/.password") && fs.readFileSync("private/.password", "utf8").trim());
if (!pw) { console.error("Need private/.password or FT_PASSWORD"); process.exit(1); }

if (process.argv.includes("--restore")) {
  const master = await decrypt(JSON.parse(fs.readFileSync("data/master.enc", "utf8")), pw);
  fs.mkdirSync("private", { recursive: true });
  fs.writeFileSync("private/master.json", JSON.stringify(master, null, 2));
  console.log(`Restored ${master.length} people to private/master.json`);
  process.exit(0);
}

const master = JSON.parse(fs.readFileSync("private/master.json", "utf8"));
const ids = new Set(master.map((p) => p.id));
const problems = [];
for (const p of master) {
  for (const k of ["father", "mother"]) if (p[k] && !ids.has(p[k])) problems.push(`${p.id}.${k} -> missing ${p[k]}`);
  for (const s of p.spouses || []) if (!ids.has(s.id)) problems.push(`${p.id}.spouse -> missing ${s.id}`);
}
for (const p of master) p.spouses = (p.spouses || []).filter((s) => ids.has(s.id));
// Living people's ids contain their names, so publish them under opaque, salted ids.
const HOME = (master.find((p) => p.home) || master[0]).id; // the record flagged "home": true in private data
const opaque = new Map(master.filter((p) => p.living).map((p) => [p.id, "L" + createHash("sha256").update(pw + ":" + p.id).digest("hex").slice(0, 12)]));
const O = (id) => (id && opaque.get(id)) || id;
const recs = master.map((p) => ({ ...p, id: O(p.id), father: O(p.father), mother: O(p.mother), spouses: (p.spouses || []).map((s) => ({ ...s, id: O(s.id) })) }));
const pub = recs.map((p) => p.living
  ? { id: p.id, name: "Living", living: true, sex: p.sex, father: p.father ?? null, mother: p.mother ?? null, spouses: (p.spouses || []).map((s) => ({ id: s.id })) }
  : p);
// Redact living people's names (with common variants) inside public text of other records.
// Deceased people's full names are masked first so e.g. "Katharine Houghton Hepburn" is never touched.
const SUFFIX = /,?\s+(Jr\.?|Sr\.?|II|III|IV)$/;
function variants(p) {
  const out = new Set();
  if (!p.name) return [];
  const full = p.name.trim(), base = full.replace(SUFFIX, ""), t = base.split(/\s+/);
  if (t.length > 1) { out.add(full); out.add(base); out.add(`${t[0]} ${t.at(-1)}`); }
  if (p.maidenName && t.length > 2 && t.at(-1) !== p.maidenName) { const pre = t.slice(0, -1).join(" "); out.add(pre); out.add(`${t[0]} ${p.maidenName}`); }
  if (p.nickname && p.nickname.length >= 4) {
    out.add(p.nickname);
    for (const sn of [t.at(-1), p.maidenName].filter(Boolean)) out.add(`${p.nickname} ${sn}`);
    if (p.maidenName) out.add(`${p.nickname} ${p.maidenName} ${t.at(-1)}`);
  }
  return [...out].filter((v) => v.includes(" ") || v === p.nickname);
}
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const deadNames = [...new Set(master.filter((p) => !p.living && p.name && p.name.includes(" ")).map((p) => p.name))].sort((a, b) => b.length - a.length);
const deadKeys = new Set(master.filter((p) => !p.living).flatMap((p) => {
  const v = variants({ ...p, nickname: null }); const t = (p.name || "").replace(SUFFIX, "").split(/\s+/);
  if (t.length > 2) v.push(`${t[0]} ${t.slice(1, -1).map((m) => m[0] + ".").join(" ")} ${t.at(-1)}`);
  return v;
}));
const livingNames = [...new Set(master.filter((p) => p.living).flatMap((p) => {
  const t = (p.name || "").replace(SUFFIX, "").split(/\s+/);
  const v = variants(p);
  if (t.length > 2) v.push(`${t[0]} ${t.slice(1, -1).map((m) => m[0] + ".").join(" ")} ${t.at(-1)}`, `${t[0]} ${t.slice(1, -1).map((m) => m[0] + ".").join(" ")} ${t.at(-1)}${(p.name.match(SUFFIX) || [""])[0]}`);
  return v;
}))].filter((v) => !deadKeys.has(v)).sort((a, b) => b.length - a.length);
const B = (alts, nb) => new RegExp(`${nb ? "(?<![A-Z][a-z]+['’\"]? |[A-Z]\\. )" : ""}(?<![\\w])(${alts.map(reEsc).join("|")})(?![\\w])`, "g");
const DEAD_RE = deadNames.length ? B(deadNames) : null, LIVE_RE = livingNames.length ? B(livingNames, true) : null;
const redactStr = (v) => {
  if (typeof v !== "string" || !LIVE_RE) return v;
  const masks = [];
  let x = DEAD_RE ? v.replace(DEAD_RE, (m) => `\u0000${masks.push(m) - 1}\u0000`) : v;
  x = x.replace(LIVE_RE, "[living]");
  return x.replace(/\u0000(\d+)\u0000/g, (_, i) => masks[+i]);
};
const deep = (v) => Array.isArray(v) ? v.map(deep) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ["id", "father", "mother", "url"].includes(k) ? x : deep(x)])) : redactStr(v);
const redactedOriginals = [];
for (let i = 0; i < pub.length; i++) {
  if (pub[i].living) continue;
  const r = deep(pub[i]);
  if (JSON.stringify(r) !== JSON.stringify(pub[i])) { redactedOriginals.push(pub[i]); pub[i] = r; }
}
// the encrypted file carries full living records plus unredacted originals of edited public records
const living = [...recs.filter((p) => p.living), ...redactedOriginals];
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync("data/people.json", JSON.stringify({ home: O(HOME), people: pub }));
fs.writeFileSync("data/living.enc", JSON.stringify(await encrypt(living, pw)));
fs.writeFileSync("data/master.enc", JSON.stringify(await encrypt(master, pw)));
console.log(`Built: ${master.length} people (${recs.filter((p) => p.living).length} living, encrypted). Sources: ${master.reduce((n, p) => n + (p.sources?.length || 0), 0)}`);
const pubText = JSON.stringify(pub).toLowerCase();
console.log(`Redacted living names in ${redactedOriginals.length} public records.`);
const pubMasked = DEAD_RE ? JSON.stringify(pub).replace(DEAD_RE, "").toLowerCase() : pubText;
const leaks = livingNames.filter((n) => pubMasked.includes(n.toLowerCase()));
if (leaks.length) console.log("WARNING: living names appear in public text:\n  " + leaks.join("\n  "));
if (problems.length) console.log("Dangling references:\n  " + problems.join("\n  "));
