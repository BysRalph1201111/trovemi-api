// Notícias do perfil oficial: lê os feeds públicos de alguns sites e guarda só a manchete, a fonte e o
// link (nada de texto nem foto da matéria). Quando a manchete cita uma obra do nosso catálogo, liga as duas.
//   node ferramentas/noticias.mjs   → api/noticias.json
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fromBase, norm } from "../js/library.js";
const DAYS = 8, MAX = 30, now = Date.now(), at = (f) => new URL(f, import.meta.url);
// [idioma, fonte, endereço, categoria de quem não citar obra ("" = só entra se citar), categorias possíveis]
// Só entram sites cujos termos não proíbem este uso. Ficaram de fora, pelos termos: IGN e Eurogamer (Ziff Davis),
// Variety (PMC), Pitchfork (Condé Nast), Tenho Mais Discos Que Amigos! e Guardian (só uso pessoal). Confira os termos antes de acrescentar outro.
const FEEDS = [
  ["pt", "Cinema com Rapadura", "https://www.cinemacomrapadura.com.br/feed/", "movie", ["movie", "anime"]],
  ["pt", "JBox", "https://jbox.com.br/feed/", "anime", ["anime", "book", "movie"]],
  ["pt", "PublishNews", "https://www.publishnews.com.br/rss", "book", ["book"]],
  ["pt", "PlayStation.Blog", "https://blog.br.playstation.com/feed/", "game", ["game"]],
  ["pt", "Xbox Wire", "https://news.xbox.com/pt-br/feed/", "game", ["game"]],
  ["en", "PlayStation.Blog", "https://blog.playstation.com/feed/", "game", ["game"]],
  ["en", "Xbox Wire", "https://news.xbox.com/en-us/feed/", "game", ["game"]],
  ["en", "Anime Corner", "https://animecorner.me/feed/", "anime", ["anime", "book", "movie"]],
  ["en", "Literary Hub", "https://lithub.com/feed/", "", ["book"]],
];
// o perfil oficial fala de obras: fora crime, morte, política, processo, fofoca, aposta e promoção
const SKIP = /\b(mort[eo]s?|morre\w*|assassin\w*|homic\w*|estupr\w*|abus\w*|ass[eé]di\w*|agred\w*|agress\w*|acusad\w*|pris[aã]o|pres[oa]|pol[ií]cia|process[oa]\w*|trump|lula|bolsonaro|elei[cç]\w*|guerra na|israel|gaza|r[uú]ssia|nude\w*|sex\w*|porn\w*|er[oó]tic\w*|aposta\w*|cassino|cupom|promo[cç]\w*|desconto\w*|oferta\w*|black friday|die[sd]?|dead at|death of|obituar\w*|killed|murder\w*|rape\w*|assault\w*|arrest\w*|accus\w*|alleg\w*|abuse\w*|predat\w*|lawsuit\w*|su(?:es|ed|ing)|court|police|charged|convicted|election\w*|palestin\w*|racis\w*|suicid\w*|deals?|discount\w*|sale|coupon|hentai|bet(?:ting)?|casino|layoffs?|demiss\w*)\b/i;
// galeria, podcast e nota de atualização não são notícia
const DULL = /screenshots?|cast \d|podcast|patch notes|\(version |wallpaper|quiz|wordle|crossword/i;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (s) => { for (let i = 0; i < 2; i++) s = s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, c) => (c[0] === "#" ? String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1)) : NAMED[c.toLowerCase()] ?? m)); return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim(); };
const pick = (x, tag) => { const m = x.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i")); return m ? m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "") : ""; };

// ---------------- nomes do nosso catálogo ----------------
const artists = new Set(), books = new Map(); // nome -> obras com esse nome
const add = (name, w, n) => { const k = norm(name || ""); if (k.length > 2) (books.get(k) || books.set(k, []).get(k)).push([w, n]); };
for (const k of ["game", "movie", "tv", "anime", "animetv", "book", "music", "manga", "novel"]) {
  if (!existsSync(at(`./base/${k}.json`))) continue;
  for (const [id, b] of Object.entries(JSON.parse(readFileSync(at(`./base/${k}.json`), "utf8")))) {
    if (k === "music" && b.n >= 10) for (const a of String(b.by || "").split(", ")) if (norm(a).length > 4) artists.add(norm(a));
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
      const hit = (books.get(k) || []).filter(([w, n]) => types.includes(w.type) && (inQuotes || (size > 2 && n >= 6) || (size === 2 && n >= 14 && k.length > 7) || (size === 1 && n >= 45 && k.length > 5 && (i > 0 || /[:|]$/.test(words[0]) || words[1] === "|"))))
        .sort((a, b) => types.indexOf(a[0].type) - types.indexOf(b[0].type) || b[1] - a[1]);
      if (hit.length) { best.push([k.length + (inQuotes ? 20 : 0) - (i && /:$/.test(words[i - 1]) ? 30 : 0), hit[0][0]]); break; }
    }
  }
  const w = best.sort((a, b) => b[0] - a[0])[0]?.[1];
  return w && { type: w.type, title: w.title, ...(w.pt && w.pt !== w.title && { pt: w.pt }), subtitle: w.subtitle || "", year: String(w.year || ""), cover: w.cover, source: w.source, sourceId: w.sourceId, link: w.link || "" };
}

const out = { pt: [], en: [] }, bad = [];
await Promise.all(FEEDS.map(async ([lang, from, url, type, types]) => {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "works-catalog-script/1.0" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    for (const x of (await r.text()).match(/<item[\s>][\s\S]*?<\/item>/gi) || []) {
      const title = plain(pick(x, "title")), link = plain(pick(x, "link")).split(/[?#]/)[0], day = Date.parse(plain(pick(x, "pubDate"))) || 0;
      if (title.length < 20 || title.length > 180 || !/^https:\/\//.test(link) || new URL(link).hostname.split(".").slice(-3).join(".").indexOf(new URL(url).hostname.split(".").slice(-2)[0]) < 0) continue;
      if (day < now - DAYS * 864e5 || day > now + 36e5 || SKIP.test(title) || DULL.test(title)) continue;
      const work = workIn(title, types);
      const known = type !== "music" || work || [...artists].some((a) => ` ${norm(title)} `.includes(` ${a} `)); // música: só de quem está no catálogo
      if ((work || type) && known) out[lang].push({ title, link, from, date: new Date(day).toISOString(), type: work?.type || type, ...(work && { work }) });
    }
  } catch (e) { bad.push(`${from}: ${e.message}`); }
}));
for (const lang of Object.keys(out)) {
  // as que falam de uma obra nossa vêm antes entre as do mesmo dia; no máximo duas por obra e oito por fonte
  const n = {}, seen = new Set(), day = (x) => x.date.slice(0, 10);
  out[lang] = out[lang].sort((a, b) => day(b).localeCompare(day(a)) || !!b.work - !!a.work || b.date.localeCompare(a.date)).filter((x) => {
    const k = x.work && "o|" + x.work.sourceId, t = norm(x.title);
    if (seen.has(t) || (n[x.from] || 0) >= 8 || (k && (n[k] || 0) >= 2)) return false;
    seen.add(t); n[x.from] = (n[x.from] || 0) + 1; if (k) n[k] = (n[k] || 0) + 1;
    return true;
  }).slice(0, MAX);
}
if (bad.length) console.log("sem resposta:", bad.join(" | "));
console.log("notícias:", out.pt.length, "em português,", out.en.length, "em inglês | com obra:", [...out.pt, ...out.en].filter((x) => x.work).length);
if (out.pt.length + out.en.length) writeFileSync(at("../api/noticias.json"), JSON.stringify({ updatedAt: new Date().toISOString(), ...out }));
