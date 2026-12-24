// Catálogo do Trovemi: a nossa base de obras (api/obras.json) mais o que o perfil oficial edita.
// As edições moram no Firestore, em catalog/{categoria}, e valem no site todo sem mexer na lista
// de ninguém: dress() troca capa, nome e texto só na hora de mostrar, e plain() devolve o original
// na hora de salvar. O arquivo público da API sai de ferramentas/api.mjs.
import { lang } from "./i18n.js";
import { apiBase } from "./config.js";

export const norm = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const idOf = (i) => `${i.source}|${i.sourceId}`;
export const artId = (type, id) => `${type}_${id}`.replace(/[^\w-]+/g, "_").slice(0, 120);

// ---------------- tipo e autoria ----------------
export const KINDS = { game: ["Jogo"], movie: ["Filme", "Série"], anime: ["Filme de anime", "Série"], book: [], music: ["Álbum", "EP", "Música"] };
export const kindOf = (i) => (i.type === "book" ? "" : String(i.subtitle || "").match(/^(Filme de anime|Filme|Série|Jogo|Álbum|EP|Música)(?= ·|$)/)?.[1] || KINDS[i.type]?.[0] || "");
export const subFor = (type, kind, by) => (type === "book" ? by || "" : kind + (by ? (kind === "Jogo" ? " · de " : /^Filme/.test(kind) ? " · dirigido por " : " · ") + by : ""));
export const makerOf = (i) => i.by || (i.type === "book" ? i.subtitle : String(i.subtitle || "").split(" · ").slice(1).join(" · ").replace(/^(de|dirigid[oa] (por|pelas?|pelos?)) /, "")) || "";

// ---------------- edições ----------------
// { game: { "wikipedia|Q1": { title, en, year, kind, by, genres, cover, art, desc, descEn, hide, add, … } } }
const KEY = "trovemi-catalog", FRESH = 6e5;
const store = typeof document === "undefined" ? null : localStorage;
let data = {}, at = 0, edits = new Map(), changed = () => {};
const arts = new Map(); // "capa|versão" -> endereço pronto para usar
const take = (d) => { data = d || {}; edits = new Map(Object.values(data).flatMap((m) => Object.entries(m || {}))); };
try { const c = JSON.parse(store?.getItem(KEY) || "null"); if (c) { take(c.d); at = c.at; } } catch {}
export const editOf = (i) => edits.get(idOf(i));
export const allEdits = () => data;

function changes(it, e) {
  const o = {};
  const title = lang === "pt" ? e.title : e.en;
  if (title) o.title = title;
  if (e.en) o.en = e.en;
  if (e.year) o.year = e.year;
  if (e.by || e.kind) { o.by = e.by || makerOf(it); o.subtitle = subFor(it.type, e.kind || kindOf(it), o.by); }
  if (e.genres) o.genres = e.genres;
  const cover = e.art ? arts.get(`${artId(it.type, idOf(it))}|${e.art}`) : e.cover;
  if (cover) o.cover = cover;
  const desc = lang === "pt" ? e.desc : e.descEn;
  if (desc) Object.assign(o, { desc, lang: lang === "pt" ? "pt" : "en", ours: true });
  if (e.hide) o.hide = true;
  return o;
}
// aplica a edição na própria obra e guarda em `raw` o que havia antes
export function dress(it) {
  if (!it) return it;
  if (it.raw) { Object.assign(it, it.raw); delete it.raw; }
  const e = it.sourceId && edits.get(idOf(it));
  if (!e) return it;
  const o = changes(it, e);
  it.raw = Object.fromEntries(Object.keys(o).map((k) => [k, it[k]]));
  return Object.assign(it, o);
}
export function plain(it) {
  if (!it?.raw) return it;
  const { raw, ...rest } = it;
  return { ...rest, ...raw };
}

// ---------------- base de obras ----------------
export const works = []; // o número na lista identifica cada obra na tela, por isso nada sai dela
export const byId = new Map(), byTitle = new Map();
const BUCKET = { game: ["game", "Jogo"], movie: ["movie", "Filme"], tv: ["movie", "Série"], anime: ["anime", "Filme de anime"], animetv: ["anime", "Série"], book: ["book", ""], music: ["music", "Álbum"], song: ["music", "Música"], soap: ["movie", "Série"], manga: ["book", ""], novel: ["book", ""] };
const linkOf = (source, id) => (source === "tvmaze" ? "https://www.tvmaze.com/shows/" + id : source === "openlibrary" ? "https://openlibrary.org" + id : /^Q\d+$/.test(id) ? "https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/" + id : "");
export const coverUrl = (c) => (typeof c === "number" ? `https://covers.openlibrary.org/b/id/${c}-M.jpg` : c[0] === "~" ? "https://upload.wikimedia.org/wikipedia/" + c.slice(1) : c[0] === "^" ? "https://static.tvmaze.com/uploads/images/medium_portrait/" + c.slice(1) : c);
function put(w) {
  w.n = works.length;
  works.push(w);
  byId.set(idOf(w), w);
  for (const x of [w.title, w.en]) if (x) byTitle.set(`${w.type}|${norm(x)}`, w);
}
export function parseWorks(d, put) {
  for (const [k, [type, kind]] of Object.entries(BUCKET))
    for (const [t, pt, year, c, id, g, by, fame] of d[k] || []) {
      const source = k === "tv" || k === "animetv" ? "tvmaze" : k === "book" ? "openlibrary" : "wikipedia";
      put({ type, title: lang === "pt" && pt ? pt : t, en: t, alt: pt || "", year: String(year || ""), cover: coverUrl(c), subtitle: subFor(type, kind, by), source, sourceId: id, link: linkOf(source, id), genres: g.map((n) => d.genres[n]), by, fame });
    }
}
// ---------------- base completa ----------------
// São dezenas de milhares de obras: ficam repartidas em arquivos pequenos (api/v1/search e api/v1/text)
// e o site só baixa o pedaço que a busca ou a obra aberta pede.
const FROM = { tv: "tvmaze", animetv: "tvmaze", book: "openlibrary" };
const slim = (c) => { const m = String(c).match(/^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d+)-M\.jpg$/); return m ? +m[1] : c.replace("https://upload.wikimedia.org/wikipedia/", "~").replace("https://static.tvmaze.com/uploads/images/medium_portrait/", "^"); };
export const fromBase = (bucket, id, b, fame) => {
  const [type, kind] = BUCKET[bucket], source = FROM[bucket] || "wikipedia";
  return { type, title: lang === "pt" && b.pt ? b.pt : b.t, en: b.t, year: String(b.y || ""), cover: b.c ? coverUrl(b.c) : "", subtitle: subFor(type, kind, b.by), source, sourceId: id, alias: b.o, link: source === "wikipedia" && b.w && !b.w[0] ? "https://www.wikidata.org/wiki/Special:GoToLinkedPage/ptwiki/" + id : linkOf(source, id), genres: b.g || [], by: b.by || "", fame };
};
// [categoria, tipo, nome, nome em português, ano, capa, fonte, código, gêneros, autoria, fama, link quando não dá para deduzir, outros nomes]
const tail = (w) => { const link = w.link && w.link !== linkOf(w.source, w.sourceId) ? w.link : ""; return w.alias?.length ? [link, w.alias] : link ? [link] : []; };
export const packWork = (w) => [w.type, kindOf(w), w.en || w.pt || w.title, w.pt || "", w.year || "", w.cover ? slim(w.cover) : "", w.source, w.sourceId, w.genres || [], w.by || "", w.fame || 0, ...tail(w)];
const openWork = ([type, kind, t, pt, year, c, source, sourceId, genres, by, fame, link, alias]) => ({ alias, type, title: lang === "pt" && pt ? pt : t, en: t, alt: pt || "", year: String(year), cover: c ? coverUrl(c) : "", subtitle: subFor(type, kind, by), source, sourceId, link: link || linkOf(source, sourceId), genres, by, fame });
const DULL = new Set("a o e as os um uma de da do das dos em no na the of and an to in la le el los les der die das und et y il".split(" "));
const head = (w, n = 2) => (/^[a-z0-9]{2}/.test(w) ? w.slice(0, 2) + (n > 2 ? w.slice(2, n).match(/^[a-z0-9]*/)[0] : "") : /^[a-z0-9]$/.test(w) ? w : "_");
export const prefixes = (text, k) => { const l = norm(text).split(" ").filter(Boolean), m = l.filter((x) => !DULL.has(x)); return new Set((m.length ? m : l).map((x) => head(x, k))); };
export const shardOf = (id) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 100; };
// primeiro o endereço que se atualiza sozinho, se houver; depois a cópia que veio com o site
const down = new Map();
export async function ourFile(path) {
  for (const base of apiBase) {
    if (down.get(base) > Date.now()) continue;
    const r = await fetch(base + path).catch(() => null);
    if (!r || r.status >= 500) down.set(base, Date.now() + 3e5); // fora do ar: cinco minutos sem insistir
    if (r?.ok && /json/.test(r.headers.get("content-type") || "")) return r.json();
    if (r?.status === 404 && base !== apiBase.at(-1)) continue;
  }
  return null;
}
// quantas obras a base completa tem (o site só baixa um pedaço dela)
let summary = null;
export const baseInfo = () => (summary ||= ourFile("v1/index.json").catch(() => null).then((d) => { if (!d?.total) summary = null; return d?.total ? d : null; }));
const boxes = new Map(), drawers = new Map();
const once = (m, k, path) => { if (!m.has(k)) m.set(k, ourFile(path).catch(() => null).then((d) => { if (!d) setTimeout(() => m.delete(k), 60000); return d; })); return m.get(k); };
async function inBox(n) {
  const words = n.split(" "), pick = words.filter((x) => !DULL.has(x)).sort((a, b) => b.length - a.length)[0] || words[0];
  const get = (k) => once(boxes, k, `v1/search/${k}.json`);
  let d = await get(head(pick));
  // começo de palavra muito comum: o arquivo traz só as mais conhecidas e o resto fica um passo adiante
  if (d?.split && head(pick, 3) !== head(pick)) d = (await get(head(pick, 3))) || d;
  return (d?.works || []).map(openWork);
}
export async function ourText(it) {
  if (!it.sourceId) return null;
  const n = `${it.type}-${shardOf(idOf(it))}`, d = (await once(drawers, n, `v1/text/${n}.json`))?.[idOf(it)];
  return d ? { pt: d[0], en: d[1], es: d[2], fr: d[3], de: d[4] } : null;
}
// lançamentos do dia também aparecem na busca, antes mesmo de entrar na base
let news = [];
export const setNews = (l) => (news = l);

// obra que só existe porque o perfil oficial colocou
export const fromEdit = (type, id, e) => {
  const cut = id.indexOf("|"), source = id.slice(0, cut), sourceId = id.slice(cut + 1);
  return { type, title: (lang === "pt" ? e.title : e.en) || e.title || e.en || "", en: e.en || e.title || "", year: e.year || "", cover: e.cover || "", subtitle: subFor(type, e.kind || KINDS[type][0] || "", e.by || ""), source, sourceId, link: e.link || linkOf(source, sourceId), genres: e.genres || [], by: e.by || "", fame: 40, added: true };
};
let based = false, loading = null;
export const loadWorks = () =>
  (loading ||= fetch("api/obras.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))).then((d) => {
    parseWorks(d, put);
    based = true;
    sync();
  }).catch((e) => { loading = null; throw e; }));

// deixa a base igual às edições: entra o que foi criado, sai o que foi apagado, veste o resto
function sync() {
  if (!based) return;
  for (const [type, m] of Object.entries(data))
    for (const [id, e] of Object.entries(m || {})) {
      if (!e.add) continue;
      const w = byId.get(id);
      if (!w) put(fromEdit(type, id, e));
      else if (w.added) { if (w.raw) { Object.assign(w, w.raw); delete w.raw; } Object.assign(w, fromEdit(type, id, e), { gone: false }); }
    }
  for (const w of works) {
    if (w.added) w.gone = !edits.get(idOf(w))?.add;
    dress(w);
  }
}
export const open = (w) => !w.gone && !w.hide;

// ---------------- busca na nossa base ----------------
export async function findOurs(type, q, all) {
  const n = norm(q);
  if (n.length < 2) return [];
  const [more] = await Promise.all([inBox(n), loadWorks()]);
  // as obras que já vieram com o site ganham aqui os outros nomes
  for (const m of more) { const w = byId.get(idOf(m)); if (!w) continue; if (lang === "pt" && m.alt && !w.alt && !w.raw) w.title = m.alt; w.alt ||= m.alt; w.alias = m.alias; }
  const seen = new Set(works.map(idOf)), rest = [...more, ...news.map((x) => ({ fame: 45, by: "", ...x }))].filter((w) => !seen.has(idOf(w)) && seen.add(idOf(w))).map(dress);
  const words = n.split(" ");
  const score = (w) => {
    let s = 9;
    for (const t of new Set([w.title, w.en, w.alt, w.raw?.title, ...(w.alias || [])].filter(Boolean).map(norm))) s = Math.min(s, t === n ? 0 : t.startsWith(n) ? 1 : ` ${t}`.includes(" " + n) ? 2 : (all && t.includes(n)) || (words.length > 1 && words.every((x) => ` ${t}`.includes(" " + x))) ? 3 : 9);
    return s === 9 && n.length > 3 && ` ${norm(w.by)}`.includes(" " + n) ? 4 : s;
  };
  return [...works, ...rest].filter((w) => w.type === type && open(w)).map((w) => [score(w), w]).filter((x) => x[0] < 9)
    .sort((a, b) => a[0] - b[0] || b[1].fame - a[1].fame).slice(0, all ? 40 : 18).map((x) => x[1]);
}
// a nossa base já respondeu bem? Então não é preciso perguntar às outras fontes
export function enough(ours, q) {
  const n = norm(q), hit = (w) => [w.title, w.en, w.alt, w.by, ...(w.alias || [])].some((t) => t && norm(t).startsWith(n));
  return n.length > 2 && ours.length > 0 && hit(ours[0]) && (ours.length > 3 || [ours[0].title, ours[0].en, ours[0].alt, ...(ours[0].alias || [])].some((t) => t && norm(t) === n));
}
// junta o que veio das fontes, sem repetir o que já é nosso
export function merge(ours, list) {
  const has = new Set(ours.map(idOf)), same = new Set(ours.map((w) => `${norm(w.title)}|${w.year}`));
  return [...ours, ...list.map(dress).filter((x) => !x.hide && !has.has(idOf(x)) && !same.has(`${norm(x.title)}|${x.year}`))];
}

// ---------------- leitura e gravação ----------------
let backend = null;
export function connect(b, onChange) { backend = b; changed = onChange; loadArt(); }
const save = () => { try { store?.setItem(KEY, JSON.stringify({ at, d: data })); } catch {} };
const show = () => { sync(); changed(); };
export async function loadEdits(force) {
  if (!backend || (!force && Date.now() - at < FRESH)) return;
  const d = await backend.getCatalog(), same = JSON.stringify(d) === JSON.stringify(data);
  at = Date.now();
  if (!same) take(d);
  save();
  if (!same) { show(); loadArt(); }
}
// capa enviada pelo Painel: primeiro o arquivo já publicado, depois o guardado aqui, por fim o banco
let index = null;
const toBlob = (d) => { const [h, b] = d.split(","); return new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: h.slice(5, h.indexOf(";")) }); };
async function loadArt() {
  const need = Object.entries(data).flatMap(([type, m]) => Object.entries(m || {}).filter(([, e]) => e.art).map(([id, e]) => [artId(type, id), e.art])).filter(([a, v]) => !arts.has(`${a}|${v}`));
  if (!need.length || !backend) return;
  index ||= await fetch("api/capas/index.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const box = await globalThis.caches?.open("trovemi-capas").catch(() => null);
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let x; (x = need.pop()); ) {
      const [a, v] = x, url = `/capas/${a}/${v}`;
      try {
        if (index[a]?.v === v) { arts.set(`${a}|${v}`, new URL(`api/capas/${index[a].f}`, location.href).href); continue; }
        let blob = await (await box?.match(url))?.blob();
        if (!blob) {
          const d = await backend.getArt(a);
          if (d?.v !== v) continue;
          blob = toBlob(d.data);
          await box?.put(url, new Response(blob)).catch(() => {});
        }
        arts.set(`${a}|${v}`, URL.createObjectURL(blob));
      } catch (e) { console.warn("capa", a, e.message); }
    }
  }));
  show();
}
// e = null volta a obra ao original; photo é a imagem enviada, se houver
export async function saveEdit(type, id, e, photo) {
  const a = artId(type, id), had = data[type]?.[id]?.art;
  if (photo) {
    e.art = Date.now();
    await backend.saveArt(a, { data: photo, v: e.art });
    arts.set(`${a}|${e.art}`, URL.createObjectURL(toBlob(photo)));
  }
  await backend.saveEdit(type, id, e);
  if (had && !e?.art) await backend.saveArt(a, null).catch(console.warn);
  const m = { ...data[type] };
  if (e) m[id] = e; else delete m[id];
  take({ ...data, [type]: m });
  save();
  show();
}
