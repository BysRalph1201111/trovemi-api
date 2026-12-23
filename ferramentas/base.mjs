// A nossa base completa: junta as obras, os textos e as novidades num só lugar (ferramentas/base/).
//   node ferramentas/base.mjs            novidades do dia e textos que faltam (rápido)
//   node ferramentas/base.mjs --crescer  procura obras que ainda não temos (uns 15 minutos)
// Depois, node ferramentas/api.mjs transforma isso nos arquivos públicos. Dá para parar e continuar:
// o que já foi buscado fica guardado e não é pedido de novo.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { toGenres } from "../js/genres.js";
import { brief } from "../js/releases.js";
import { parseWorks, norm } from "../js/library.js";
const at = (f) => new URL("./base/" + f, import.meta.url), GROW = process.argv.includes("--crescer");
const TODAY = new Date().toISOString().slice(0, 10);
mkdirSync(at("."), { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const UA = { "User-Agent": "works-catalog-script/1.0", Accept: "application/json" };

// cada site tem a própria fila, com poucas chamadas ao mesmo tempo e o intervalo que ele pede.
// A Wikipédia aceita uns 10 pedidos por minuto deste tipo, somando todos os idiomas.
const LANES = { "query.wikidata.org": [1, 300], "wikipedia": [1, 6000], "openlibrary.org": [1, 1050], "api.tvmaze.com": [2, 1050] };
const lanes = {};
function json(url, headers = {}, body) {
  const host = new URL(url).host.replace(/^\w\w\.(?=wikipedia)/, "").replace("wikipedia.org", "wikipedia"), [n, gap] = LANES[host], lane = (lanes[host] ||= { i: 0, q: Array(n).fill(Promise.resolve()) }), k = lane.i++ % n;
  const run = lane.q[k].then(async () => { const r = await ask(url, headers, body); await wait(gap); return r; });
  lane.q[k] = run.catch(() => {});
  return run;
}
async function ask(url, headers, body) {
  for (let i = 0; ; i++) {
    let pause = 3000 * (i + 1);
    try {
      const r = await fetch(url, { method: body ? "POST" : "GET", body, headers: { ...UA, ...headers }, signal: AbortSignal.timeout(58000) });
      if (r.status === 404) return null;
      if (!r.ok) log(new URL(url).host, "respondeu", r.status, "espera", r.headers.get("retry-after") || "-");
      if (r.status === 429) pause = Math.max(15, Number(r.headers.get("retry-after")) || 0) * 1000;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (e.name === "TimeoutError") log(new URL(url).host, "demorou demais");
      if (i >= 4 || pause > 300000) throw new Error(e.message + " " + url.slice(0, 80));
      await wait(pause);
    }
  }
}
const sparql = async (q) => (await json("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), { Accept: "application/sparql-results+json" })).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace("http://www.wikidata.org/entity/", "")])));

// ---------------- o que está guardado ----------------
// obra: { k: tipo de lista, t, pt, y, c, id, g, by, n, add, d: { pt, en }, ask: dia em que o texto foi procurado }
const TYPES = ["game", "movie", "tv", "anime", "animetv", "book", "music", "song", "soap", "manga", "novel"], base = {};
// --so=game,music cuida só destes (para dividir uma coleta grande entre duas máquinas)
const ONLY = process.argv.find((a) => a.startsWith("--so="))?.slice(5).split(",").filter(Boolean) || [];
for (const k of TYPES) base[k] = existsSync(at(k + ".json")) ? JSON.parse(readFileSync(at(k + ".json"), "utf8")) : {};
const save = (k) => { writeFileSync(at(k + ".tmp"), JSON.stringify(base[k]), { flush: true }); renameSync(at(k + ".tmp"), at(k + ".json")); };
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const BAD = /porn|hentai|eroge|\berotic/i;
// a base antiga entra primeiro; ela continua sendo a das recomendações
let old = 0;
const kindOfList = (w) => (w.source === "tvmaze" ? (w.type === "anime" ? "animetv" : "tv") : w.type);
parseWorks(JSON.parse(readFileSync(new URL("../api/obras.json", import.meta.url), "utf8")), (w) => {
  const k = kindOfList(w), o = (base[k][w.sourceId] ||= { add: "" });
  Object.assign(o, { t: w.en, pt: w.title !== w.en ? w.title : o.pt || "", y: w.year, c: w.cover, g: w.genres, by: w.by, f: w.fame, core: 1 });
  old++;
});

// Para cada lista: autoria, classe das novidades do dia e as buscas que fazem a base crescer.
// O número é em quantas línguas a obra tem página; o que é do Brasil entra com bem menos.
const cls = (...q) => `VALUES ?t { ${q.map((x) => "wd:" + x).join(" ")} } ?i wdt:P31 ?t`, inPt = "?a schema:about ?i ; schema:isPartOf <https://pt.wikipedia.org/>";
const FILMS = ["Q29168811", "Q202866", "Q24862", "Q506240", "Q18011172", "Q93204", "Q24869", "Q17517379", "Q220898", "Q226730", "Q31235", "Q24856"];
// francês, espanhol, alemão, russo, italiano, japonês, português, sueco, polonês, tcheco, grego antigo, latim, norueguês, dinamarquês, holandês, chinês, coreano
const LANGS = "Q150 Q1321 Q188 Q7737 Q652 Q5287 Q5146 Q750553 Q9027 Q809 Q9056 Q35497 Q397 Q9043 Q9035 Q7411 Q7850 Q9176".split(" "); // a lista inteira de uma vez estoura o tempo
const WD = {
  game: { by: "P178", day: "Q7889", grow: [["?i wdt:P31 wd:Q7889", 4], ["?t wdt:P279+ wd:Q7889 . ?i wdt:P31 ?t", 4]] },
  movie: { by: "P57", day: "Q11424", grow: [["?i wdt:P31 wd:Q11424", 12], [cls(...FILMS), 10], [`?i wdt:P495 wd:Q155 ; wdt:P31 wd:Q11424 . ${inPt}`, 2]] },
  anime: { by: "P57", day: "Q20650540", grow: [["?i wdt:P31 wd:Q20650540", 3]] },
  music: { by: "P175", day: "Q482994", grow: [["?i wdt:P31 wd:Q482994", 8], [`${cls("Q482994", "Q208569", "Q169930")} ; wdt:P175/wdt:P27 wd:Q155 . ${inPt}`, 1]] },
  song: { by: "P175", day: "Q134556", grow: [[cls("Q134556", "Q105543609", "Q7366"), 14], [`${cls("Q134556", "Q105543609", "Q7366")} ; wdt:P175/wdt:P27 wd:Q155 . ${inPt}`, 2]] },
  soap: { by: "P449", day: "Q15416", grow: [[`?i wdt:P495 wd:Q155 ; wdt:P31/wdt:P279* wd:Q15416 . ${inPt}`, 1]] },
  manga: { by: "P50", day: "Q21198342", grow: [["?i wdt:P31 wd:Q21198342", 6]] },
  // livros famosos que a Open Library não trouxe; quem é do Brasil entra com bem menos línguas
  novel: { by: "P50", day: "Q7725634", grow: [...["Q47461344", "Q277759", "Q1667921"].map((x) => [`?i wdt:P31 wd:${x}`, 12]), ...LANGS.map((x) => [`?i wdt:P31 wd:Q7725634 ; wdt:P407 wd:${x}`, 12]), ["?i wdt:P7937 wd:Q8261 ; wdt:P407 wd:Q1860", 14], [`${cls("Q7725634", "Q8261", "Q571", "Q47461344", "Q149537", "Q49084", "Q12106333", "Q1279564")} ; wdt:P50/wdt:P27 wd:Q155 . ${inPt}`, 1]] },
};
const clean = (t) => t?.replace(/ \([^)]*\)$/, "") || "";
async function fill(k, ids) {
  const by = WD[k].by, parts = chunk(ids, 150);
  await Promise.all(parts.map(async (c) => {
    const rows = await sparql(`SELECT ?i ?n (MIN(?d) AS ?y) (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (GROUP_CONCAT(DISTINCT ?bl;separator="|") AS ?b) (SAMPLE(?en) AS ?e) (SAMPLE(?pt) AS ?p) WHERE { VALUES ?i { ${c.map((x) => "wd:" + x).join(" ")} } ?i wikibase:sitelinks ?n . OPTIONAL { ?ea schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?en } OPTIONAL { ?pa schema:about ?i ; schema:isPartOf <https://pt.wikipedia.org/> ; schema:name ?pt } OPTIONAL { ?i wdt:P577|wdt:P580 ?d } OPTIONAL { ?i wdt:P136 ?gi . ?gi rdfs:label ?gl FILTER(LANG(?gl)="en") } OPTIONAL { ?i wdt:${by} ?bi . ?bi rdfs:label ?bl FILTER(LANG(?bl)="en"||LANG(?bl)="mul") } } GROUP BY ?i ?n`);
    for (const r of rows) {
      if (BAD.test(r.g) || (!r.e && !r.p)) continue; // sem página em inglês nem em português
      const pt = clean(r.p), en = clean(r.e);
      base[k][r.i] = { t: en || pt, pt: pt && en && pt !== en ? pt : "", y: r.y?.slice(0, 4) || "", c: "", g: toGenres((r.g || "").split("|"), { song: "music", soap: "movie", manga: "book", novel: "book" }[k] || k), by: [...new Set((r.b || "").split("|"))].filter(Boolean).slice(0, 2).join(", "), n: +r.n, add: TODAY, ...base[k][r.i], w: [r.e || "", r.p || ""] };
    }
  }).map((p) => p.catch((e) => log(k, "lote falhou:", e.message))));
  save(k);
}
async function wikidata(k) {
  if (GROW) {
    const l = [];
    for (const [q, min] of WD[k].grow) l.push(...(await sparql(`SELECT DISTINCT ?i WHERE { ${q} . ?i wikibase:sitelinks ?n . FILTER(?n>=${min}) }`).catch((e) => (log(k, "busca falhou:", e.message), []))));
    const need = [...new Set(l.map((x) => x.i))].filter((id) => /^Q\d+$/.test(id) && !base[k][id]);
    log(k, l.length, "conhecidas,", need.length, "novas para nós");
    await fill(k, need);
  } else {
    // do dia a dia: o que saiu há pouco ou está para sair e já tem páginas em algumas línguas
    const Y = +TODAY.slice(0, 4);
    const l = await sparql(`SELECT DISTINCT ?i WHERE { ?i wdt:P577 ?d . hint:Prior hint:rangeSafe true . FILTER(?d >= "${Y - 1}-07-01T00:00:00Z"^^xsd:dateTime && ?d <= "${Y + 2}-01-01T00:00:00Z"^^xsd:dateTime) ?i wdt:P31 wd:${WD[k].day} ; wikibase:sitelinks ?n . FILTER(?n>=3) }`);
    await fill(k, l.map((x) => x.i).filter((id) => /^Q\d+$/.test(id) && !base[k][id]));
  }
  // as antigas não têm o nome da página guardado
  const bare = Object.keys(base[k]).filter((id) => /^Q\d+$/.test(id) && !base[k][id].w);
  if (bare.length) await fill(k, bare);
  await covers(k);
}
// texto de abertura (20 páginas por pedido) ou capa (50 por pedido)
async function wiki(lang, titles, pics) {
  const p = new URLSearchParams({ action: "query", format: "json", formatversion: "2", titles: titles.join("|"), ...(pics ? { prop: "pageimages", piprop: "thumbnail", pithumbsize: "330", pilimit: "50", pilicense: "any" } : { prop: "extracts", exintro: "1", explaintext: "1", exlimit: "20" }) });
  const d = await json(`https://${lang}.wikipedia.org/w/api.php`, {}, p), back = new Map((d.query?.normalized || []).map((x) => [x.to, x.from]));
  return new Map((d.query?.pages || []).map((x) => [back.get(x.title) || x.title, x]));
}
// as capas vão antes dos textos: sem capa a obra não entra na busca
async function covers(k) {
  const all = Object.values(base[k]).filter((w) => w.w).sort((a, b) => (b.n || 0) - (a.n || 0));
  // primeiro a página em inglês; o que ficar sem capa tenta a página em português.
  // quem já não tinha capa nas duas só é procurado de novo depois de um mês
  const old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  for (const [lang, i, mark] of [["en", 0, "pic"], ["pt", 1, "picPt"]])
    await Promise.all(chunk(all.filter((w) => !w.c && w.w[i] && (w[mark] || "") < old), 50).map(async (c) => {
      try { const got = await wiki(lang, c.map((w) => w.w[i]), true); for (const w of c) { const x = got.get(w.w[i]); if (x?.thumbnail) w.c = x.thumbnail.source.split("?")[0]; w[mark] = TODAY; } save(k); } catch (e) { log(k, "capas falhou:", e.message); }
    }));
  for (const w of all) if (w.c) { delete w.pic; delete w.picPt; }
  save(k);
  log(k, "capas", all.filter((w) => w.c).length, "de", all.length);
}
// Os textos vão das obras mais conhecidas para as menos. No dia a dia, até 200 pedidos por vez.
async function abouts() {
  const todo = [];
  for (const k of TYPES) for (const [lang, i, mark] of [["en", 0, "ask"], ["pt", 1, "askPt"]])
    for (const core of [1, 0]) chunk(Object.values(base[k]).filter((w) => w.w?.[i] && w.c && !w[mark] && !w.d?.[lang] && !!w.core === !!core).sort((x, y) => (y.n || 0) - (x.n || 0)), 20).forEach((c, turn) => todo.push({ k, lang, i, mark, c, at: turn - core * 1000 }));
  todo.sort((x, y) => x.at - y.at);
  const now = GROW && !process.env.CI ? todo : todo.slice(0, 200); // no robô, sempre aos poucos
  log("textos:", now.length, "pedidos agora, de", todo.length);
  let n = 0;
  await Promise.all(now.map(async ({ k, lang, i, mark, c }) => {
    try {
      const got = await wiki(lang, c.map((w) => w.w[i]));
      for (const w of c) { const t = brief(got.get(w.w[i])?.extract); if (t) (w.d ||= {})[lang] = t; w[mark] = TODAY; }
      save(k);
      if (++n % 50 === 0) log("textos", n, "de", now.length);
    } catch (e) { log(k, lang, "falhou:", e.message); }
  }));
}

async function shows() {
  // no dia a dia bastam as últimas páginas do catálogo; para crescer, todas
  const known = Math.max(0, ...Object.keys(base.tv).map(Number), ...Object.keys(base.animetv).map(Number));
  // a volta completa leva uns 5 minutos: basta uma por semana
  const seen = existsSync(at("visto.json")) ? JSON.parse(readFileSync(at("visto.json"), "utf8")) : {}, full = GROW && Date.now() - (seen.tv || 0) > 6 * 864e5;
  let p = full ? 0 : Math.max(0, Math.floor(known / 250) - 1), got = 0;
  for (let end = false; !end && p < 600; p += 4) {
    const l = await Promise.all([0, 1, 2, 3].map((i) => json(`https://api.tvmaze.com/shows?page=${p + i}`)));
    end = l.some((x) => !x);
    for (const s of l.flat()) {
      if (!s?.image || !["Scripted", "Animation", "Documentary", "Reality", "Variety", "Talk Show", "Game Show"].includes(s.type) || BAD.test(s.genres.join() + s.summary) || s.genres.includes("Adult")) continue;
      const an = s.genres.includes("Anime"), k = an ? "animetv" : "tv", w = base[k][s.id];
      const good = an ? s.weight >= 55 : ["Scripted", "Animation"].includes(s.type) ? s.weight >= 82 : s.weight >= 95;
      if (!w && !good) continue;
      base[k][s.id] = { pt: "", add: TODAY, ...w, t: s.name, y: (s.premiered || "").slice(0, 4), c: w?.core ? w.c : s.image.medium, g: w?.core ? w.g : toGenres(s.genres, "movie"), by: s.network?.name || s.webChannel?.name || "", n: s.weight, d: { ...w?.d, ...(brief(s.summary) && { en: brief(s.summary) }) } };
      got++;
    }
  }
  save("tv"); save("animetv");
  if (full) writeFileSync(at("visto.json"), JSON.stringify({ tv: Date.now() }));
  log("séries lidas", got);
  // nome e texto em português, pela Wikipédia
  const rows = await sparql(`SELECT ?m ?p WHERE { ?i wdt:P8600 ?m . ?a schema:about ?i ; schema:isPartOf <https://pt.wikipedia.org/> ; schema:name ?p }`).catch((e) => (log("sem nomes em português:", e.message), []));
  const pt = new Map(rows.map((r) => [r.m, r.p]));
  for (const k of ["tv", "animetv"]) for (const [id, w] of Object.entries(base[k])) if (pt.has(id)) { const t = clean(pt.get(id)); if (!w.pt && t !== w.t) w.pt = t; w.w = ["", pt.get(id)]; }
  log("séries com página em português", rows.length);
  save("tv"); save("animetv");
}

// Outros nomes para a busca: "O Poderoso Chefão", "Um Sonho de Liberdade", "GTA 5". Ficam em `o`.
const plainName = (s) => norm(s).length > 1 && s.length < 70 && /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{Zs}]+$/u.test(s) && !/\((trilha|banda sonora|álbum|personagem)/i.test(s);
const giveNames = (w, l) => { const has = new Set([w.t, w.pt].map((x) => norm(x || ""))), o = []; for (const x of [...(w.o || []), ...l].map(clean)) if (plainName(x) && !has.has(norm(x)) && o.length < 10) { has.add(norm(x)); o.push(x); } if (o.length) w.o = o; };
async function names() {
  const due = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  for (const k of TYPES.filter((k) => k !== "music" && k !== "song" && (!ONLY.length || ONLY.includes(k) || (/^(tv|animetv)$/.test(k) && ONLY.includes("shows")) || (k === "book" && ONLY.includes("books"))))) {
    // séries e livros são ligados ao Wikidata pelo código do TVmaze e da Open Library
    const maze = k === "tv" || k === "animetv" ? "P8600" : k === "book" ? "P648" : "", need = Object.keys(base[k]).filter((id) => (maze || /^Q\d+$/.test(id)) && (base[k][id].nm || "") < due);
    await Promise.all(chunk(need, 200).map(async (c) => {
      try {
        const pick = maze ? `VALUES ?m { ${c.map((x) => `"${x.replace("/works/", "")}"`).join(" ")} } ?i wdt:${maze} ?m .` : `VALUES ?i { ${c.map((x) => "wd:" + x).join(" ")} }`;
        const rows = await sparql(`SELECT ${maze ? "(?m AS ?id)" : "(?i AS ?id)"} ?a (LANG(?a) AS ?l) ?main WHERE { ${pick} { ?i rdfs:label ?a . BIND(1 AS ?main) FILTER(LANG(?a) IN ("pt","pt-br")) } UNION { ?i skos:altLabel ?a . BIND(0 AS ?main) FILTER(LANG(?a) IN ("pt","pt-br","en","mul")) } }`);
        const by = new Map(c.map((id) => [id, []]));
        for (const r of rows) by.get(k === "book" ? "/works/" + r.id : r.id)?.push(r);
        for (const [id, l] of by) {
          const w = base[k][id], of = (lang, main) => l.filter((r) => r.l === lang && (main === undefined || r.main === main)).map((r) => clean(r.a)), other = (x) => plainName(x) && norm(x) !== norm(w.t);
          // no Brasil vale o nome brasileiro: o rótulo pt-br ou, se só houver um, o nome alternativo pt-br
          const br = of("pt-br", "1").find(other) || (!w.pt && of("pt-br", "0").filter(other).length === 1 && of("pt-br", "0").find(other)) || "", was = w.pt;
          if (br && !w.core) w.pt = br;
          giveNames(w, [...of("pt-br"), was || "", ...of("pt"), ...[...of("en"), ...of("mul")].sort((a, b) => a.length - b.length).slice(0, 7)]);
          w.nm = TODAY;
        }
      } catch (e) { log(k, "nomes falhou:", e.message); }
    }));
    save(k);
  }
  // quem tem página em português com o título original guarda o nome brasileiro nos redirecionamentos
  const rest = TYPES.filter((k) => /^(movie|anime|tv|animetv)$/.test(k)).flatMap((k) => Object.values(base[k]).filter((w) => w.w?.[1] && !w.pt && !w.rd && (!ONLY.length || ONLY.includes(k))).map((w) => [w, k])).sort((a, b) => (b[0].n || 0) - (a[0].n || 0));
  const now = chunk(rest, 50).slice(0, GROW && !process.env.CI ? 999 : 20);
  log("nomes pela Wikipédia:", now.length, "pedidos");
  await Promise.all(now.map(async (c, i) => {
    try {
      const p = new URLSearchParams({ action: "query", format: "json", formatversion: "2", prop: "redirects", rdlimit: "500", rdnamespace: "0", titles: c.map(([w]) => w.w[1]).join("|") });
      const d = await json("https://pt.wikipedia.org/w/api.php", {}, p), got = new Map((d.query?.pages || []).map((x) => [x.title, x.redirects || []]));
      for (const [w] of c) { giveNames(w, (got.get(w.w[1]) || []).map((r) => r.title)); w.rd = 1; }
      if (i % 10 === 9) for (const k of new Set(c.map((x) => x[1]))) save(k);
    } catch (e) { log("redirecionamentos falhou:", e.message); }
  }));
  for (const k of TYPES) save(k);
}

const SUB = ["fantasy", "science fiction", "horror", "thriller", "mystery", "romance", "classic literature", "historical fiction", "dystopias", "young adult fiction", "biography", "philosophy", "self-help", "poetry", "adventure", "brazilian literature", "crime", "war", "humor", "literary fiction", "children's fiction", "graphic novels", "manga", "psychology", "history", "business", "short stories", "magic", "detective", "vampires", "contemporary romance", "memoir", "science", "politics", "spanish literature", "french literature", "japanese literature", "russian literature", "portuguese literature", "feminism"];
async function books() {
  const Y = +TODAY.slice(0, 4), qs = GROW ? SUB.map((s) => [s, `subject:"${s}"`, 200]) : [["", `first_publish_year:${Y}`, 60], ["", `first_publish_year:${Y - 1}`, 60]];
  const by = new Map();
  await Promise.all(qs.map(async ([s, q, n]) => {
    const d = await json(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&sort=readinglog&limit=${n}&fields=key,title,author_name,first_publish_year,cover_i,subject,readinglog_count`).catch((e) => (log("livros", s, e.message), { docs: [] }));
    for (const b of d.docs) if (b.cover_i && b.author_name && (b.readinglog_count || 0) >= 8 && !BAD.test((b.subject || []).join()) && !/question bank|exam|workbook|study guide|summary of/i.test(b.title)) { const o = by.get(b.key) || { ...b, s: [] }; if (s) o.s.push(s); by.set(b.key, o); }
  }));
  for (const [id, b] of by) {
    const g = toGenres([...b.s, ...(b.subject || []).slice(0, 14)].filter((x) => x.length < 40 && !/^(brazilian|fiction)/i.test(x)), "book", 5);
    base.book[id] = { t: b.title, pt: "", y: String(b.first_publish_year || ""), c: `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, g, by: b.author_name[0], add: TODAY, ...base.book[id], n: b.readinglog_count };
  }
  save("book");
  // o texto dos livros é um pedido por obra: vai um punhado por dia, começando pelos mais lidos
  const need = Object.entries(base.book).filter(([, w]) => !w.ask).sort((a, b) => (b[1].core || 0) - (a[1].core || 0) || (b[1].n || 0) - (a[1].n || 0)).slice(0, GROW ? 700 : 120);
  await Promise.all(need.map(async ([id, w]) => {
    try {
      const x = (await json(`https://openlibrary.org${id}.json`))?.description;
      const text = brief((typeof x === "string" ? x : x?.value || "").split(/\n\s*-{4,}|\(\[source/i)[0].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_]{2,}/g, ""));
      if (text) (w.d ||= {})[/ (não|uma|com|para|dos?) .* (que|uma?|dos?) /.test(text) ? "pt" : "en"] = text;
      w.ask = TODAY;
    } catch {}
  }));
  save("book");
  log("livros", Object.keys(base.book).length);
}

const jobs = { game: () => wikidata("game"), movie: () => wikidata("movie"), anime: () => wikidata("anime"), music: () => wikidata("music"), song: () => wikidata("song"), soap: () => wikidata("soap"), manga: () => wikidata("manga"), novel: () => wikidata("novel"), shows, books };
if (ONLY.length) for (const n of Object.keys(jobs)) if (!ONLY.includes(n)) delete jobs[n];
// --nomes: só os outros nomes, sem procurar obras
if (process.argv.includes("--nomes")) for (const n of Object.keys(jobs)) delete jobs[n];
const bad = [];
await Promise.all(Object.entries(jobs).map(([n, f]) => f().catch((e) => { bad.push(n); log(n, "FALHOU:", e.message); })));
await names();
if (!ONLY.length && !process.argv.includes("--nomes")) await abouts();
for (const k of TYPES) { const l = Object.values(base[k]); console.log(k, l.length, "obras |", l.filter((w) => w.c).length, "com capa |", l.filter((w) => w.d?.pt).length, "texto pt |", l.filter((w) => w.d?.en).length, "texto en"); }
if (bad.length && bad.length === Object.keys(jobs).length) process.exit(1); // nada respondeu: melhor avisar do que publicar igual
