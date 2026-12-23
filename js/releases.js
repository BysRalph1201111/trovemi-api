// Nossa base de lançamentos. Junta fontes abertas num formato só, igual ao da busca:
// { type, title, subtitle, year, cover, source, sourceId, link, date, note, desc, lang }
// Roda no navegador (Painel do perfil oficial) e no Node (ferramentas/lancamentos.mjs).
// Fontes: Wikidata + Wikipédia (filmes, jogos, discos), TVMaze (séries, animes),
// Open Library (livros) e ListenBrainz + Cover Art Archive (músicas).
import { dress, setNews, ourFile } from "./library.js";
const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const enc = encodeURIComponent;
const local = typeof document !== "undefined";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, opts = {}, tries = 2) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(50000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} em ${url.split("/")[2] || url}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await wait(1500);
    }
  }
}
// roda no máximo `n` pedidos ao mesmo tempo, para não abusar das fontes
async function pool(list, n, fn) {
  const out = [];
  let k = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (k < list.length) { const i = k++; out[i] = await fn(list[i], i).catch(() => null); } }));
  return out;
}
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
export const plain = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// corta no fim de uma frase
export function brief(text, max = 420) {
  const t = plain(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = cut.lastIndexOf(". ");
  return end > 120 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

// ---------------- Wikidata + Wikipédia ----------------
const sparql = async (q) => (await getJSON(`https://query.wikidata.org/sparql?format=json&query=${enc(q)}`, { headers: { Accept: "application/sparql-results+json" } })).results.bindings;
const qid = (x) => x.value.split("/").pop();
const CLS = {
  movie: "wd:Q11424 wd:Q202866 wd:Q24862 wd:Q29168811",
  anime: "wd:Q20650540",
  game: "wd:Q7889",
  music: "wd:Q482994 wd:Q208569",
};
const LABEL = { movie: "Filme", anime: "Filme de anime", game: "Jogo", music: "Álbum" };

async function wikiPages(lang, titles) {
  const out = new Map();
  await pool(chunk(titles, 20), 3, async (t) => {
    const p = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", titles: t.join("|"), redirects: "1", prop: "extracts|pageimages|description|pageprops", exintro: "1", explaintext: "1", exlimit: "20", piprop: "thumbnail", pithumbsize: "330", pilimit: "20", pilicense: "any", ppprop: "wikibase_item" });
    const d = await getJSON(`https://${lang}.wikipedia.org/w/api.php?${p}`);
    for (const x of d.query?.pages || []) if (x.pageprops?.wikibase_item) out.set(x.pageprops.wikibase_item, { ...x, lang });
  });
  return out;
}
const bare = (t) => t.replace(/ \((\d{4}|[^)]*(filme|film|jogo|game|anime|álbum|album|EP)[^)]*)\)$/i, "");

async function fromWiki(type, now) {
  const from = iso(now - 50 * DAY), to = iso(now + 170 * DAY);
  const rows = await sparql(`SELECT ?i ?links WHERE { ?i wdt:P577 ?d . hint:Prior hint:rangeSafe true . FILTER(?d >= "${from}T00:00:00Z"^^xsd:dateTime && ?d <= "${to}T00:00:00Z"^^xsd:dateTime) ?i wdt:P31 ?c . VALUES ?c { ${CLS[type]} } ?i wikibase:sitelinks ?links . FILTER(?links >= 2) } GROUP BY ?i ?links ORDER BY DESC(?links) LIMIT 110`);
  if (!rows.length) return [];
  const links = new Map(rows.map((r) => [qid(r.i), +r.links.value]));
  // só datas com dia certo, e a primeira do mundo: assim relançamento não conta como novidade
  const info = await sparql(`SELECT ?i (MIN(?d) AS ?date) (MIN(?any) AS ?first) (SAMPLE(?en) AS ?e) (SAMPLE(?pt) AS ?p) WHERE { VALUES ?i { ${[...links.keys()].map((k) => "wd:" + k).join(" ")} } ?i wdt:P577 ?any . ?i p:P577 ?st . ?st a wikibase:BestRank ; psv:P577 ?v . ?v wikibase:timePrecision 11 ; wikibase:timeValue ?d . OPTIONAL { ?a schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?en } OPTIONAL { ?b schema:about ?i ; schema:isPartOf <https://pt.wikipedia.org/> ; schema:name ?pt } } GROUP BY ?i`);
  const list = info
    .map((r) => ({ id: qid(r.i), date: r.date.value.slice(0, 10), first: r.first.value.slice(0, 4), en: r.e?.value, pt: r.p?.value }))
    .filter((x) => x.date >= from && x.date <= to && +x.first >= +from.slice(0, 4) - 1 && (x.en || x.pt))
    .sort((a, b) => links.get(b.id) - links.get(a.id))
    .slice(0, 60);
  const [en, pt] = await Promise.all([wikiPages("en", list.map((x) => x.en).filter(Boolean)), wikiPages("pt", list.map((x) => x.pt).filter(Boolean))]);
  return list.map((x) => {
    const E = en.get(x.id), P = pt.get(x.id), page = P?.extract ? P : E;
    const cover = (E?.thumbnail?.source || P?.thumbnail?.source || "").split("?")[0];
    const by = E?.description?.match(/\bby (.+)/i)?.[1];
    if (!page || !cover) return null;
    return {
      type, title: bare(P?.title || E.title), en: P && E && bare(E.title) !== bare(P.title) ? bare(E.title) : undefined,
      subtitle: LABEL[type] + (by ? (type === "music" ? ` · ${by}` : type === "game" ? "" : ` · dirigido por ${by.replace(/ and /g, " e ")}`) : ""),
      year: x.date.slice(0, 4), cover, source: "wikipedia", sourceId: x.id,
      link: `https://${page.lang}.wikipedia.org/?curid=${page.pageid}`,
      date: x.date, note: "", desc: brief(page.extract), lang: page.lang, rank: links.get(x.id),
    };
  }).filter(Boolean);
}

// ---------------- séries e animes ----------------
async function fromTV(now) {
  const today = iso(now), until = iso(now + 120 * DAY);
  const all = (await getJSON("https://api.tvmaze.com/schedule/full")).map((e) => ({ e, s: e._embedded?.show || e.show })).filter((x) => x.s?.image && x.e.airdate >= today);
  all.sort((a, b) => a.e.airdate.localeCompare(b.e.airdate));
  const seen = new Set(), list = [];
  for (const { e, s } of all) {
    if (seen.has(s.id)) continue;
    const anime = s.genres?.includes("Anime");
    const good = anime ? s.weight >= 84 : ["Scripted", "Animation"].includes(s.type) && ["English", "Portuguese", "Spanish", "Korean", "Japanese"].includes(s.language) && s.weight >= (e.number === 1 ? 93 : 98);
    if (!good || e.airdate > until || !e.number) continue;
    seen.add(s.id);
    const opens = e.number === 1;
    list.push({ s, date: e.airdate, rank: s.weight + (opens ? 4 : 0) + (e.season === 1 ? 2 : 0),
      type: anime ? "anime" : "movie", airing: !opens,
      note: opens ? (e.season > 1 && e.season < 60 ? `Volta com a ${e.season}ª temporada` : "Série estreia") : `Novo episódio: ${e.number}${e.season > 1 && e.season < 60 ? ` da ${e.season}ª temporada` : ""}` });
  }
  const top = ["anime", "movie"].flatMap((t) => list.filter((x) => x.type === t).sort((a, b) => b.rank - a.rank).slice(0, 44));
  // nome e texto em português, quando a Wikipédia tem
  const pt = new Map();
  try {
    const imdb = top.map((x) => x.s.externals?.imdb).filter((x) => /^tt\d+$/.test(x));
    const rows = await sparql(`SELECT ?m ?i ?pt WHERE { VALUES ?m { ${imdb.map((x) => `"${x}"`).join(" ")} } ?i wdt:P345 ?m . ?b schema:about ?i ; schema:isPartOf <https://pt.wikipedia.org/> ; schema:name ?pt }`);
    const pages = await wikiPages("pt", rows.map((r) => r.pt.value));
    for (const r of rows) if (pages.get(qid(r.i))?.extract) pt.set(r.m.value, pages.get(qid(r.i)));
  } catch {}
  return top.map(({ s, date, note, rank, type, airing }) => {
    const P = pt.get(s.externals?.imdb), net = s.network?.name || s.webChannel?.name;
    return { type, title: s.name, subtitle: "Série" + (net ? ` · ${net}` : ""), year: (s.premiered || date).slice(0, 4), cover: s.image.medium, source: "tvmaze", sourceId: String(s.id), link: s.url, date, note, airing, desc: brief(P ? P.extract : s.summary), lang: P ? "pt" : "en", rank };
  });
}

// ---------------- livros ----------------
const MON = "january february march april may june july august september october november december".split(" ");
function bookDate(list, year) {
  for (const t of list || []) {
    let m = t.match(/^(\d{4})-(\d\d)-(\d\d)$/);
    if (m && +m[1] === year) return t;
    const w = t.toLowerCase(), k = MON.findIndex((x) => w.includes(x) || new RegExp(`\\b${x.slice(0, 3)}\\b`).test(w));
    m = w.replace(String(year), "").match(/\b(\d{1,2})\b/);
    if (k >= 0 && m && w.includes(String(year)) && +m[1] < 32) return `${year}-${String(k + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return "";
}
async function fromBooks(now) {
  const Y = new Date(now).getUTCFullYear();
  const get = async (year, sort, n) => (await getJSON(`https://openlibrary.org/search.json?q=${enc(`first_publish_year:${year}`)}&sort=${sort}&limit=${n}&fields=key,title,author_name,cover_i,want_to_read_count,publish_date`)).docs.map((b) => ({ ...b, year }));
  const got = await Promise.allSettled([get(Y, "want_to_read", 50), get(Y, "trending", 30), get(Y + 1, "want_to_read", 20)]);
  if (got.every((x) => x.status === "rejected")) throw got[0].reason;
  const seen = new Set();
  const list = got.flatMap((x) => x.value || []).filter((b) => b.cover_i && b.author_name?.length && (b.want_to_read_count || 0) >= 5 && !/vanishing culture|question bank|exam|cbse|workbook|study guide|summary of/i.test(b.title) && !seen.has(b.key) && seen.add(b.key))
    .sort((a, b) => b.want_to_read_count - a.want_to_read_count).slice(0, 36);
  const works = await pool(list, 3, (b) => getJSON(`https://openlibrary.org${b.key}.json`, {}, 1));
  return list.map((b, i) => {
    const d = works[i]?.description, text = brief((typeof d === "string" ? d : d?.value || "").split(/\n\s*-{4,}|\(\[source/i)[0].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_]{2,}/g, ""));
    return { type: "book", title: b.title, subtitle: b.author_name.slice(0, 2).join(", "), year: String(b.year), cover: `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, source: "openlibrary", sourceId: b.key, link: `https://openlibrary.org${b.key}`, date: bookDate(b.publish_date, b.year), note: "", desc: text, lang: "en", rank: b.want_to_read_count };
  });
}

// ---------------- músicas ----------------
// Saem milhares de faixas por semana. O corte é pelo público do artista no ListenBrainz,
// tirando remix, ao vivo, coletânea e reedição, e com um lançamento por artista.
const NOISE = /remix|\bmix\b|mixtape|\blive\b|ao vivo|en vivo|version|versão|sped up|slowed|remaster|anniversary|deluxe|karaoke|instrumental|acoustic|demos?\b|best of|greatest|ultimate|holiday|collection|box set|bootleg|sessions?\b|soundtrack|vol\. ?\d|\b(19|20)\d\d\b/i;
async function fromMusic(now) {
  const d = await getJSON("https://api.listenbrainz.org/1/explore/fresh-releases/?days=21&past=true&future=true&sort=release_date");
  const kinds = { Album: "Álbum", EP: "EP", Single: "Música" };
  const list = d.payload.releases.filter((x) => kinds[x.release_group_primary_type] && !x.release_group_secondary_type && x.release_group_mbid && x.caa_id && x.artist_mbids?.length && !NOISE.test(x.release_name) && x.artist_credit_name !== "Various Artists");
  const fans = new Map();
  await pool(chunk([...new Set(list.map((x) => x.artist_mbids[0]))], 700), 4, async (ids) => {
    const l = await getJSON("https://api.listenbrainz.org/1/popularity/artist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artist_mbids: ids }) });
    l.forEach((a) => fans.set(a.artist_mbid, a.total_user_count || 0));
  });
  if (!fans.size) throw new Error("ListenBrainz não informou o público dos artistas");
  const score = (x) => (fans.get(x.artist_mbids[0]) || 0) * { Album: 1.6, EP: 1.1, Single: 1 }[x.release_group_primary_type];
  const seen = new Set();
  return list.sort((a, b) => score(b) - score(a)).filter((x) => !seen.has(x.artist_mbids[0]) && seen.add(x.artist_mbids[0])).slice(0, 44).map((x) => ({
    type: "music", title: x.release_name, subtitle: `${kinds[x.release_group_primary_type]} · ${x.artist_credit_name}`, year: x.release_date.slice(0, 4),
    cover: `https://coverartarchive.org/release-group/${x.release_group_mbid}/front-250`, source: "musicbrainz", sourceId: x.release_group_mbid,
    link: `https://musicbrainz.org/release-group/${x.release_group_mbid}`, date: x.release_date, note: "", desc: "", lang: "", rank: score(x),
  }));
}

// ---------------- leitura no site ----------------
// Fica com a mais nova entre o arquivo publicado e a que o perfil oficial atualizou.
const KEY = "trovemi-releases";
let ready = null;
export const REL = [];
const use = (d) => { REL.splice(0, REL.length, ...(d?.items || []).map((x) => dress({ ...x }))); REL.updatedAt = d?.updatedAt || 0; setNews(REL); return REL; };
export function loadReleases(backend) {
  if (!local) return Promise.resolve(REL);
  return (ready ||= (async () => {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (c && Date.now() - c.at < 3 * 36e5) return use(c.d);
    } catch {}
    const [a, b] = await Promise.allSettled([ourFile("lancamentos.json"), backend.getReleases()]);
    const d = [a.value, b.value].filter((x) => x?.items?.length).sort((x, y) => y.updatedAt - x.updatedAt)[0];
    if (!d) { ready = null; throw a.reason || new Error("Sem lançamentos"); }
    keep(d);
    return use(d);
  })());
}
export function keep(d) {
  use(d);
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), d })); } catch {}
}

// ---------------- tudo junto ----------------
// `old` é a base anterior: se uma fonte falhar, a parte dela continua como estava.
export async function buildReleases({ now = Date.now(), old = null, onStep = () => {} } = {}) {
  const jobs = {
    filmes: () => fromWiki("movie", now), "filmes de anime": () => fromWiki("anime", now), jogos: () => fromWiki("game", now),
    discos: () => fromWiki("music", now), "séries e animes": () => fromTV(now), livros: () => fromBooks(now), músicas: () => fromMusic(now),
  };
  const failed = [], items = [];
  const names = Object.keys(jobs);
  // o Wikidata aceita poucas consultas ao mesmo tempo: as dele vão em fila de duas
  const run = async (n) => {
    try {
      const l = await jobs[n]();
      items.push(...l.map((x) => ({ ...x, group: n })));
      onStep(n, l.length);
    } catch (e) {
      failed.push(n);
      items.push(...(old?.items || []).filter((x) => x.group === n));
      onStep(n, -1, e);
    }
  };
  await Promise.all([pool(names.slice(0, 4), 2, run), ...names.slice(4).map(run)]);
  // cada fonte mede fama de um jeito; aqui vira posição dentro do próprio grupo
  const out = [];
  for (const n of names) items.filter((x) => x.group === n).sort((a, b) => (b.rank || 0) - (a.rank || 0)).forEach((x, i) => out.push({ ...x, rank: undefined, pos: i }));
  const seen = new Set();
  return { updatedAt: now, failed, items: out.filter((x) => { const k = x.type + "|" + x.title.toLowerCase(); return !seen.has(k) && seen.add(k); }).map(({ rank, ...x }) => x) };
}
