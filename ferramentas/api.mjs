// Gera a API pública do Trovemi em api/v1/: a base (api/obras.json), os lançamentos e as edições
// feitas pelo perfil oficial no Catálogo, mais a base completa (ferramentas/base/). Rode antes de publicar: node ferramentas/api.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "node:fs";
import { parseWorks, fromEdit, kindOf, artId, fromBase, prefixes, shardOf, packWork, norm } from "../js/library.js";
const at = (f) => new URL("../api/" + f, import.meta.url);
const read = (f, d) => (existsSync(at(f)) ? JSON.parse(readFileSync(at(f), "utf8")) : d);
const SITE = "https://trovemi.web.app/", DB = (process.env.TROVEMI_DB || "https://firestore.googleapis.com") + "/v1/projects/librio-listas/databases/(default)/documents/";
// o Firestore devolve cada valor embrulhado no tipo dele
const val = (v) => ("mapValue" in v ? obj(v.mapValue.fields) : "arrayValue" in v ? (v.arrayValue.values || []).map(val) : "integerValue" in v ? +v.integerValue : Object.values(v)[0]);
const obj = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
async function get(path) {
  const r = await fetch(DB + path, { signal: AbortSignal.timeout(20000) });
  if (r.status === 404) return {};
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${path}`);
  return r.json();
}
const edits = Object.fromEntries(((await get("catalog")).documents || []).map((d) => [d.name.split("/").pop(), obj(d.fields).w || {}]));

const all = new Map(), key = (w) => `${w.source}|${w.sourceId}`;
parseWorks(read("obras.json", {}), (w) => {
  // em português o título vem separado: parseWorks já entrega na língua do computador
  all.set(key(w), { ...w, pt: w.title !== w.en ? w.title : "" });
});
// base completa: obras que não cabem no arquivo das recomendações, e os textos de todas
const texts = new Map(), added = new Map();
const books = new Map(), shows = new Set(); // novela que já veio do catálogo de séries não entra duas vezes
for (const bucket of ["game", "movie", "tv", "anime", "animetv", "book", "music", "song", "soap", "manga", "novel"]) {
  const file = new URL(`./base/${bucket}.json`, import.meta.url);
  if (!existsSync(file)) continue;
  // sem capa só entra obra conhecida: o site desenha uma capa com o nome, e o Painel pode pôr outra
  const list = Object.entries(JSON.parse(readFileSync(file, "utf8"))).filter(([, w]) => w.t && (w.c || (w.w && w.n >= 8))).sort((a, b) => (b[1].n || 0) - (a[1].n || 0));
  list.forEach(([id, b], i) => {
    const same = [b.t, b.pt].filter(Boolean).map((t) => `${norm(t)}|${b.y}`);
    if (bucket === "tv") same.forEach((x) => shows.add(x));
    // o mesmo livro pode vir da Open Library, com outro título ou ano: basta um nome igual
    // e o mesmo autor; o que fica herda o nome em português e os outros nomes
    const tags = bucket === "book" || bucket === "novel" ? [b.t, b.pt, ...(b.o || [])].filter(Boolean).map((t) => `${norm(t)}|${norm(b.by || "").split(" ").at(-1)}`) : [];
    if (bucket === "novel") {
      if (/^(série|livro) /i.test(b.pt)) b.pt = "";
      const twin = tags.map((x) => all.get(books.get(x))).find(Boolean);
      if (twin) { twin.pt ||= norm(b.pt) !== norm(twin.en || "") ? b.pt : ""; twin.alias = [...new Set([...(twin.alias || []), b.t, b.pt, ...(b.o || [])])].filter((t) => t && norm(t) !== norm(twin.en || "")).slice(0, 14); return; }
    }
    if (bucket === "soap" && same.some((x) => shows.has(x))) return;
    const w = fromBase(bucket, id, b, Math.round(30 * (1 - i / list.length))), k = key(w);
    if (bucket === "book") for (const x of tags) if (!books.has(x)) books.set(x, k);
    if (!all.has(k)) all.set(k, { ...w, pt: b.pt || "" });
    else Object.assign(all.get(k), b.pt && !all.get(k).pt && { pt: b.pt }, b.o && { alias: b.o });
    if (b.d?.pt || b.d?.en) texts.set(k, b.d);
    if (b.add) added.set(k, b.add);
  });
}
for (const [k, w] of all) { const d = texts.get(k); if (d) Object.assign(w, d.pt && { desc: d.pt }, d.en && { descEn: d.en }); }
// livros escolhidos a dedo: a ficha e os textos são nossos, nos cinco idiomas, e valem mais que os das fontes
const shelf = [];
{
  const file = new URL("./escolhidos.txt", import.meta.url), LANGS = ["pt", "en", "es", "fr", "de"];
  let w = null;
  for (const line of existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : []) {
    if (!line.trim() || line[0] === "#") continue;
    const at = line.indexOf("|"), head = line.slice(0, at);
    if (LANGS.includes(head)) { const t = line.slice(at + 1); if (head === "pt") w.desc = t; else if (head === "en") w.descEn = t; else (w.more ||= {})[head] = t; continue; }
    const [id, t, pt, y, c, by, g, o = ""] = line.split("|"), own = id.startsWith("trovemi:"), wiki = /^Q\d+$/.test(id);
    const b = { t, pt, y, c: c ? `https://covers.openlibrary.org/b/id/${c}-M.jpg` : "", g: g.split(","), by, o: o.split(";").filter(Boolean) };
    const made = fromBase(wiki ? "novel" : "book", wiki || own ? id.replace("trovemi:", "") : "/works/" + id, b, 30);
    if (own) Object.assign(made, { source: "trovemi", link: "" });
    const was = all.get(key(made));
    w = Object.assign(was || made, { en: t, pt, year: y, by, subtitle: by, genres: b.g, checked: true, fame: Math.max(30, was?.fame || 0) }, b.c && { cover: b.c });
    w.alias = [...new Set([...b.o, ...(was?.alias || [])])].slice(0, 14);
    all.set(key(w), w);
    if (!was) added.set(key(w), "2026-12-24");
    shelf.push(w);
  }
  // a mesma obra com outro código (edição repetida nas fontes) sai da busca
  const names = new Map(shelf.flatMap((w) => [w.en, w.pt].filter(Boolean).map((t) => [`${norm(t)}|${norm(w.by).split(" ").at(-1)}`, w])));
  for (const [k, w] of all) if (w.type === "book" && !shelf.includes(w) && [w.en, w.pt].some((t) => t && names.has(`${norm(t)}|${norm(w.by || "").split(" ").at(-1)}`))) all.delete(k);
}
for (const r of read("lancamentos.json", { items: [] }).items) {
  const w = all.get(key(r)), text = r.desc ? { [r.lang === "pt" ? "desc" : "descEn"]: r.desc } : {};
  if (w) Object.assign(w, text, { date: r.airing ? "" : r.date });
  else all.set(key(r), { ...r, en: r.en || (r.lang === "pt" ? "" : r.title), pt: r.lang === "pt" ? r.title : "", genres: [], fame: 30, by: "", ...text, date: r.airing ? "" : r.date });
}
// capas enviadas pelo Painel viram arquivo
mkdirSync(at("capas/"), { recursive: true });
mkdirSync(at("v1/"), { recursive: true });
const before = read("capas/index.json", {}), arts = {};
for (const [type, m] of Object.entries(edits))
  for (const [id, e] of Object.entries(m)) {
    if (e.art) {
      const a = artId(type, id);
      if (before[a]?.v === e.art && existsSync(at("capas/" + before[a].f))) arts[a] = before[a];
      else {
        const d = obj((await get("art/" + a)).fields), t = String(d.data || "").match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
        if (!t || d.v !== e.art) { console.log("sem a capa enviada:", id); }
        else {
          arts[a] = { v: e.art, f: `${a}-${e.art}.${t[1] === "jpeg" ? "jpg" : t[1]}` };
          writeFileSync(at("capas/" + arts[a].f), Buffer.from(t[2], "base64"));
        }
      }
      if (arts[a]) e.cover = (process.env.TROVEMI_API || SITE + "api/") + "capas/" + arts[a].f;
    }
    if (!all.has(id)) { if (!e.add) continue; all.set(id, { ...fromEdit(type, id, e), added: true }); }
    const w = all.get(id);
    for (const [from, to] of [["title", "pt"], ["en", "en"], ["year", "year"], ["by", "by"], ["kind", "kind"], ["genres", "genres"], ["cover", "cover"], ["desc", "desc"], ["descEn", "descEn"], ["hide", "hide"]]) if (e[from]) w[to] = e[from];
    w.checked = true;
  }
writeFileSync(at("capas/index.json"), JSON.stringify(arts));
for (const [a, o] of Object.entries(before)) if (arts[a]?.f !== o.f && existsSync(at("capas/" + o.f))) rmSync(at("capas/" + o.f)); // versões antigas que este programa mesmo gerou

// mangá e anime da mesma história dividem os outros nomes ("Ataque dos Titãs" vale para os dois)
const twins = new Map();
for (const w of all.values()) if (w.source !== "openlibrary" && (w.type === "anime" || w.type === "book")) { const k = norm(w.en || w.title); (twins.get(k) || twins.set(k, []).get(k)).push(w); }
for (const l of twins.values()) if (l.length > 1) { const names = [...new Set(l.flatMap((w) => [...(w.alias || []), w.pt]).filter(Boolean))].slice(0, 14); if (names.length) for (const w of l) w.alias = names; }
const NAMES = { game: "Games", movie: "Movies and TV", anime: "Anime", book: "Books", music: "Music" };
const KIND = { Jogo: "game", Filme: "movie", "Filme de anime": "movie", Série: "series", Álbum: "album", EP: "ep", Música: "song", "": "book" };
const updatedAt = new Date().toISOString(), index = { name: "Trovemi API", version: 1, updatedAt, docs: SITE + "api/", collections: {} };
const pub = (w) => {
  const pt = w.pt || "", en = w.en || "";
  return {
    id: `${w.type}:${w.source}:${w.sourceId}`, type: w.type, kind: KIND[w.kind || kindOf(w)] || w.type,
    title: en || pt || w.title, titlePt: pt && pt !== (en || pt) ? pt : undefined, year: +w.year || undefined, releaseDate: w.date || undefined, by: w.by || undefined,
    genres: w.genres?.length ? w.genres : undefined, cover: w.cover || undefined,
    description: w.desc || w.descEn ? { pt: w.desc || undefined, en: w.descEn || undefined, ...w.more } : undefined,
    popularity: w.fame, addedAt: added.get(key(w)) || undefined, reviewed: w.checked || undefined, source: w.source, link: w.link || undefined,
  };
};
const live = [...all.values()].filter((w) => !w.hide && NAMES[w.type]).sort((a, b) => (b.fame || 0) - (a.fame || 0));
// recomeça as pastas que este programa mesmo gera, para não sobrar arquivo de obra que saiu
for (const d of ["v1/search/", "v1/text/"]) { rmSync(at(d), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); mkdirSync(at(d), { recursive: true }); }
for (const f of readdirSync(at("v1/"))) if (/^[a-z]+-\d+\.json$/.test(f)) rmSync(at("v1/" + f));
const PAGE = 1000;
for (const type of Object.keys(NAMES)) {
  const items = live.filter((w) => w.type === type).map(pub), pages = Math.max(1, Math.ceil(items.length / PAGE)), name = (n) => `${type}${n > 1 ? "-" + n : ""}.json`;
  for (let n = 1; n <= pages; n++) writeFileSync(at("v1/" + name(n)), JSON.stringify({ updatedAt, type, count: items.length, page: n, pages, next: n < pages ? SITE + "api/v1/" + name(n + 1) : undefined, license: SITE + "api/#license", items: items.slice((n - 1) * PAGE, n * PAGE) }));
  index.collections[type] = { name: NAMES[type], count: items.length, pages, url: `${SITE}api/v1/${type}.json`, withDescription: items.filter((x) => x.description).length, withCover: items.filter((x) => x.cover).length };
}
// busca: um arquivo pequeno para cada começo de palavra; textos: cem gavetas por categoria
const boxes = {}, third = {}, drawers = {}, HEAVY = 500;
for (const w of live) {
  const name = [w.en, w.pt, w.title, ...(w.alias || []), kindOf(w) === "Série" ? "" : w.by].join(" "), pack = packWork(w);
  for (const p of prefixes(name)) (boxes[p] ||= []).push(pack);
  for (const p of prefixes(name, 3)) if (p.length === 3) (third[p] ||= []).push(pack);
  if (w.desc || w.descEn) (drawers[`${w.type}-${shardOf(key(w))}`] ||= {})[key(w)] = [w.desc || "", w.descEn || "", ...(w.more ? [w.more.es, w.more.fr, w.more.de] : [])];
}
const put = (p, d) => writeFileSync(at(`v1/search/${p}.json`), JSON.stringify(d));
let files = 0, top = ["", 0];
const count = (p, l) => { files++; if (l.length > top[1]) top = [p, l.length]; };
for (const [p, l] of Object.entries(boxes)) { const split = l.length > HEAVY && p !== "_"; put(p, split ? { split, works: l.slice(0, 150) } : { works: l }); count(p, split ? l.slice(0, 150) : l); }
for (const [p, l] of Object.entries(third)) if (boxes[p.slice(0, 2)]?.length > HEAVY) { put(p, { works: l }); count(p, l); }
for (const [p, l] of Object.entries(drawers)) writeFileSync(at(`v1/text/${p}.json`), JSON.stringify(l));
// o que entrou ou saiu por último
const today = updatedAt.slice(0, 10), when = (w) => (w.date && w.date <= today ? w.date : added.get(key(w)) || "");
const fresh = live.filter(when).sort((a, b) => when(b).localeCompare(when(a)) || b.fame - a.fame).slice(0, 200).map(pub);
writeFileSync(at("v1/new.json"), JSON.stringify({ updatedAt, count: fresh.length, items: fresh }));
index.total = live.length;
index.search = { url: SITE + "api/v1/search/{first two letters}.json", files };
index.new = SITE + "api/v1/new.json";
index.releases = SITE + "api/lancamentos.json";
writeFileSync(at("v1/index.json"), JSON.stringify(index, null, 1));
console.log(Object.entries(index.collections).map(([k, c]) => `${k}: ${c.count} obras, ${c.withDescription} com descrição`).join("\n"));
console.log("total:", live.length, "| busca:", files, "arquivos, o maior com", top[1], `obras (${top[0]})`, "| textos:", Object.keys(drawers).length, "arquivos");
console.log("escolhidos:", shelf.length, "| com capa:", shelf.filter((w) => w.cover).length);
console.log("edições:", Object.values(edits).reduce((n, m) => n + Object.keys(m).length, 0), "| capas nossas:", Object.keys(arts).length);
