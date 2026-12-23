// Notícias do perfil oficial. De hora em hora o robô chama este arquivo; a cada 3 horas ele escolhe até duas manchetes
// e um lançamento do dia, misturando Brasil e fora. O site mostra tudo como post do Trovemi (js/noticias.js).
// Guarda só manchete, fonte e link (nada de texto nem foto da matéria). A tradução vem depois, em traduzir.py.
//   node ferramentas/noticias.mjs [--ja]   → api/noticias.json     (--ja não espera as 3 horas)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fromBase, norm } from "../js/library.js";
const DAYS = 3, KEEP = 60, PER_DAY = 8, now = Date.now(), at = (f) => new URL(f, import.meta.url);
// [idioma, fonte, endereço, categoria de quem não citar obra ("" = só entra se citar), categorias possíveis]
const old = existsSync(at("../api/noticias.json")) ? JSON.parse(readFileSync(at("../api/noticias.json"), "utf8")).items || [] : [];
if (!process.argv.includes("--ja") && old[0] && now - Date.parse(old[0].at) < 2.8 * 36e5) { console.log("ainda não é hora"); process.exit(); }
// Só entram sites cujos termos não proíbem este uso. Ficaram de fora, pelos termos: IGN e Eurogamer (Ziff Davis),
// Variety (PMC), Pitchfork (Condé Nast), Tenho Mais Discos Que Amigos!, PlayStation, Xbox/Microsoft e Guardian (só uso pessoal).
// Confira os termos e o robots.txt antes de acrescentar outro. Categoria "" = só entra se citar obra ou autor do catálogo.
const FEEDS = [
  ["pt", "Cinema com Rapadura", "https://www.cinemacomrapadura.com.br/feed/", "movie", ["movie", "anime"]],
  ["pt", "JBox", "https://jbox.com.br/feed/", "anime", ["anime", "book", "movie"]],
  ["pt", "PublishNews", "https://www.publishnews.com.br/rss", "", ["book"]],
  ["pt", "Agência Brasil", "https://agenciabrasil.ebc.com.br/rss/cultura/feed.xml", "", ["book", "music", "movie"]],
  ["en", "Anime Corner", "https://animecorner.me/feed/", "anime", ["anime", "book"]],
  ["en", "Literary Hub", "https://lithub.com/feed/", "", ["book"]],
];
// o perfil oficial fala de obras: fora crime, morte, política, processo, fofoca, aposta e promoção
const SKIP = /\b(mort[eo]s?|morre\w*|assassin\w*|homic\w*|estupr\w*|abus\w*|ass[eé]di\w*|agred\w*|agress\w*|acusad\w*|pris[aã]o|pres[oa]|pol[ií]cia|process[oa]\w*|trump|lula|bolsonaro|elei[cç]\w*|guerra na|israel|gaza|r[uú]ssia|nude\w*|sex\w*|porn\w*|er[oó]tic\w*|aposta\w*|cassino|cupom|promo[cç]\w*|desconto\w*|oferta\w*|black friday|die[sd]?|dead at|death of|obituar\w*|killed|murder\w*|rape\w*|assault\w*|arrest\w*|accus\w*|alleg\w*|abuse\w*|predat\w*|lawsuit\w*|su(?:es|ed|ing)|court|police|charged|convicted|election\w*|palestin\w*|racis\w*|suicid\w*|deals?|discount\w*|sale|coupon|hentai|bet(?:ting)?|casino|layoffs?|demiss\w*)\b/i;
// galeria, podcast e nota de atualização não são notícia
// nem o que só interessa a um idioma (dublagem, legenda)
const DULL = /em portugu[eê]s|dubla[dg]|legendad|english dub|simuldub|review|cr[ií]tica \||screenshots?|cast \d|podcast|patch notes|\(version |wallpaper|quiz|wordle|crossword/i;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (s) => { for (let i = 0; i < 2; i++) s = s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, c) => (c[0] === "#" ? String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1)) : NAMED[c.toLowerCase()] ?? m)); return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim(); };
const pick = (x, tag) => { const m = x.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i")); return m ? m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "") : ""; };

// ---------------- nomes do nosso catálogo ----------------
const nameIn = new Map(), artists = new Map(), books = new Map(); // nome -> obras com esse nome
const add = (name, w, n) => { const k = norm(name || ""); if (k.length > 2) (books.get(k) || books.set(k, []).get(k)).push([w, n]); };
for (const k of ["game", "movie", "tv", "anime", "animetv", "book", "music", "manga", "novel"]) {
  if (!existsSync(at(`./base/${k}.json`))) continue;
  for (const [id, b] of Object.entries(JSON.parse(readFileSync(at(`./base/${k}.json`), "utf8")))) {
    if (/^(music|book|novel)$/.test(k) && (k === "book" || b.n >= 10)) for (const a of String(b.by || "").split(", ")) if (norm(a).includes(" ") && norm(a).length > 7) artists.set(norm(a), k === "music" ? "music" : "book");
    if (b.t) nameIn.set(id, [b.t, b.pt || ""]);
    if (!b.t || !b.c) continue;
    const w = { ...fromBase(k, id, b, 0), pt: b.pt || "" }, n = /^(tv|animetv)$/.test(k) ? (b.n || 0) / 3 : k === "book" ? 12 : b.n || 0;
    for (const t of new Set([b.t, b.pt])) add(t, w, n);
  }
}
const rel = existsSync(at("../api/lancamentos.json")) ? JSON.parse(readFileSync(at("../api/lancamentos.json"), "utf8")) : {};
for (const w of (Array.isArray(rel) ? rel : Object.values(rel).find(Array.isArray)) || []) if (w.cover) for (const t of new Set([w.title, w.pt, w.en])) add(t, w, 30);

// a obra citada: vence o nome mais comprido. Palavra solta só vale entre aspas ou se a obra for muito conhecida
function workIn(title, types) {
  // "filme de Zelda" fala do filme, não do jogo
  if (types.includes("movie") && /\b(filmes?|cinemas?|trailer do filme|s[eé]rie da|movie|film)\b/i.test(title)) types = ["movie", ...types.filter((t) => t !== "movie")];
  const quoted = [...title.matchAll(/[“"‘'«]([^”"’»]{2,60})[”"’'»]/g)].map((m) => norm(m[1]));
  const words = title.split(/\s+/).filter((w) => norm(w)), best = [];
  for (let i = 0; i < words.length; i++) {
    if (!/^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(words[i])) continue;
    for (let j = Math.min(words.length, i + 9); j > i; j--) {
      if (/^\d+\W*$/.test(words[j] || "") && !/[:,–—|]$/.test(words[j - 1])) continue; // "The Witcher 3" não é o primeiro
      const k = norm(words.slice(i, j).join(" ").replace(/['’]s\b/g, "")), size = k.split(" ").length, inQuotes = quoted.includes(k);
      if (/donghua|manhua/i.test(words[j] || "")) continue; // outra obra com nome parecido
      const hit = (books.get(k) || []).filter(([w, n]) => types.includes(w.type) && (inQuotes || (size > 2 && n >= 6) || (size === 2 && n >= 14 && k.length > 7) || (size === 1 && n >= 45 && k.length > 5 && (i > 0 || /[:|]$/.test(words[0]) || words[1] === "|"))))
        .sort((a, b) => types.indexOf(a[0].type) - types.indexOf(b[0].type) || b[1] - a[1]);
      if (hit.length) { best.push([k.length + (inQuotes ? 20 : 0) - (i && /:$/.test(words[i - 1]) ? 30 : 0), hit[0][0]]); break; }
    }
  }
  const w = best.sort((a, b) => b[0] - a[0])[0]?.[1];
  return w && { type: w.type, title: w.title, ...(w.pt && w.pt !== w.title && { pt: w.pt }), subtitle: w.subtitle || "", year: String(w.year || ""), cover: w.cover, source: w.source, sourceId: w.sourceId, link: w.link || "" };
}

const id = (s) => createHash("sha1").update(s).digest("hex").slice(0, 8);
const found = [], bad = [];
await Promise.all(FEEDS.map(async ([lang, from, url, type, types]) => {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "works-catalog-script/1.0" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    for (const x of (await r.text()).match(/<item[\s>][\s\S]*?<\/item>/gi) || []) {
      const title = plain(pick(x, "title")), link = plain(pick(x, "link")).split(/[?#]/)[0], day = Date.parse(plain(pick(x, "pubDate"))) || 0;
      if (title.length < 20 || title.length > 180 || !/^https:\/\//.test(link) || !new URL(link).hostname.endsWith(new URL(url).hostname.replace(/^www\./, ""))) continue;
      if (day < now - DAYS * 864e5 || day > now + 36e5 || SKIP.test(title) || DULL.test(title)) continue;
      const work = workIn(title, types), who = [...artists].find(([a, t]) => types.includes(t) && ` ${norm(title)} `.includes(` ${a} `));
      const kind = work?.type || who?.[1] || type;
      if (kind) found.push({ id: id(link), title, lang, link, from, date: new Date(day).toISOString(), type: kind, ...(work && { work }) });
    }
  } catch (e) { bad.push(`${from}: ${e.message}`); }
}));

// ---------------- escolha ----------------
const seen = new Set(old.map((x) => x.id)), today = new Date(now).toISOString().slice(0, 10), items = [...old];
let room = PER_DAY - old.filter((x) => x.at.slice(0, 10) === today).length, order = 0;
const publish = (x) => { items.unshift({ ...x, at: new Date(now + order++ * 1000).toISOString() }); seen.add(x.id); room--; };
const words = (t) => new Set(norm(t).split(" ").filter((w) => w.length > 3));
// o mesmo assunto não volta em quatro dias: nem a mesma obra, nem manchete muito parecida
const repeated = (x) => items.some((o) => now - Date.parse(o.at) < 4 * 864e5 && ((x.work && o.work?.sourceId === x.work.sourceId) || (x.work && o.work && norm(o.work.title) === norm(x.work.title))
  || (o.title && x.title && [...words(x.title)].filter((w) => words(o.title).has(w)).length >= 3)));
const score = (x) => (x.work ? 3 : 0) - (now - Date.parse(x.date)) / 864e5 - items.slice(0, 5).reduce((n, o) => n + (o.type === x.type ? 0.8 : 0) + (o.from === x.from ? 0.8 : 0) + (o.lang === x.lang ? 0.3 : 0), 0);
// o lançamento do dia sai dos nossos próprios dados: é daqui que vêm jogos e músicas
// sem nome em inglês garantido, um título brasileiro ("O Filme") não entra: ele vai para todos os idiomas
const born = (Array.isArray(rel) ? rel : rel.items || []).map((w) => { const [en, pt] = nameIn.get(w.sourceId) || []; return { ...w, en: w.en || en, pt: w.pt || pt || (en && w.title !== en ? w.title : "") }; })
  .filter((w) => w.date === today && w.cover && !w.airing && (w.en || !/\b(o|a|os|as|do|da|de|e|filme|temporada)\b/i.test(w.title))).map((w) => ({ id: id(w.source + w.sourceId), type: w.type, own: true, date: w.date, work: { type: w.type, title: w.title, ...(w.pt && { pt: w.pt }), ...(w.en && { en: w.en }), subtitle: w.subtitle || "", year: String(w.year || ""), cover: w.cover, source: w.source, sourceId: w.sourceId, link: w.link || "" } }));
for (const [list, n] of [[born, 1], [found, 2]]) for (let k = 0; k < n && room > 0; k++) {
  const next = list.filter((x) => !seen.has(x.id) && !repeated(x)).sort((a, b) => score(b) - score(a))[0];
  if (next) publish(next);
}
if (bad.length) console.log("sem resposta:", bad.join(" | "));
console.log("candidatas:", found.length, "+", born.length, "lançamentos | entraram:", items.length - old.length, "| no ar:", Math.min(KEEP, items.length));
if (items.length > old.length) writeFileSync(at("../api/noticias.json"), JSON.stringify({ updatedAt: new Date(now).toISOString(), items: items.slice(0, KEEP) }));
