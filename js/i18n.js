// Idiomas. O texto original do código é português; js/lang/<idioma>.js traz as traduções,
// com o próprio português como chave. Sem tradução, aparece o original.
// - tr("texto {0}", valor) traduz uma frase solta.
// - H`<b>texto ${valor}</b>` traduz só o que está escrito no código: nome, post e título
//   que vêm de fora entram pelos ${} e nunca são mexidos.
// Depois de mudar textos: node ferramentas/idiomas.mjs (lista o que falta traduzir).
export const LANGS = { pt: ["Português", "pt-BR"], en: ["English", "en-US"], es: ["Español", "es"], fr: ["Français", "fr"], de: ["Deutsch", "de"] };
const web = typeof document !== "undefined";

function choose() {
  if (!web) return "pt";
  const saved = localStorage.getItem("trovemi-lang");
  if (LANGS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language || "en"]) if (LANGS[l.slice(0, 2)]) return l.slice(0, 2);
  return "en";
}
export const lang = choose();
export const locale = LANGS[lang][1];
if (web) document.documentElement.lang = locale;

let dict = {};
if (lang !== "pt") dict = await import(`./lang/${lang}.js`).then((m) => m.default, (e) => (console.error(e), {}));

export function setLang(l) {
  localStorage.setItem("trovemi-lang", l);
  location.reload();
}

const fill = (s, a) => s.replace(/\{(\d)\}/g, (_, i) => a[i] ?? "");
export const tr = (s, ...a) => fill(dict[s] ?? s, a);
// em alemão os substantivos levam maiúscula também no meio da frase
export const low = (s) => (lang === "de" ? s : s.toLowerCase());

// ---------------- textos dentro do HTML ----------------
const A = "\u0001", Z = "\u0002";
const MARK = /\u0001(\d+)\u0002/g;
const ATTR = /\b(placeholder|aria-label|title|alt)="([^"]*)"/g;
// "  2 itens\n na lista " -> chave "{0} itens na lista", com as marcas na ordem em que aparecem
export function keyFor(text) {
  const marks = [];
  const key = text.trim().replace(/\s+/g, " ").replace(MARK, (m) => `{${marks.push(m) - 1}}`);
  return /\p{L}{2}/u.test(key.replace(/\{\d\}|&\w+;/g, "")) ? { key, marks } : null;
}
// chama fn(chave) para cada texto visível do molde e devolve o molde com as trocas
export function eachText(src, fn) {
  const one = (text) => {
    const k = keyFor(text);
    const to = k && fn(k.key);
    if (to == null) return text;
    return text.match(/^\s*/)[0] + fill(to, k.marks) + text.match(/\s*$/)[0];
  };
  return src.replace(/(<[^>]*>)|([^<]+)/g, (_, tag, text) => (tag ? tag.replace(ATTR, (m, n, v) => `${n}="${one(v)}"`) : one(text)));
}
export const joinMarks = (strings) => strings.reduce((s, x, i) => s + (i ? A + (i - 1) + Z : "") + x, "");

const done = new WeakMap(); // cada molde é traduzido uma vez só
export function H(strings, ...vals) {
  let p = done.get(strings);
  if (!p) {
    p = [];
    const src = lang === "pt" ? joinMarks(strings) : eachText(joinMarks(strings), (k) => dict[k]);
    src.split(MARK).forEach((x, i) => p.push(i % 2 ? +x : x));
    done.set(strings, p);
  }
  let out = "";
  for (let i = 0; i < p.length; i++) out += i % 2 ? vals[p[i]] ?? "" : p[i];
  return out;
}

// ---------------- dados das obras ----------------
// O que fica guardado é sempre em português; a tradução acontece só ao mostrar.
const KIND = /^(Filme de anime|Filme|Série|Jogo|Álbum|Música)(?= ·|$)/;
export function sub(s) {
  if (lang === "pt" || !s) return s || "";
  return s.replace(KIND, (k) => tr(k)).replace(/ · dirigid[oa] (?:por|pelas?|pelos?) (.+)$/, (_, n) => " · " + tr("dirigido por {0}", n)).replace(/ · de (.+)$/, " · $1");
}
export function note(s) {
  if (lang === "pt" || !s) return s || "";
  let m;
  if ((m = s.match(/^Volta com a (\d+)ª/))) return tr("Volta com a {0}ª temporada", m[1]);
  if ((m = s.match(/^Novo episódio: (\d+) da (\d+)ª/))) return tr("Novo episódio: {0} da {1}ª temporada", m[1], m[2]);
  if ((m = s.match(/^Novo episódio: (\d+)/))) return tr("Novo episódio: {0}", m[1]);
  return tr(s);
}
// título em português do destaque -> título internacional
const NAMES = { "Homem-Aranha: Um Novo Dia": "Spider-Man: Brand New Day", "A Odisseia": "The Odyssey", "Super Mario Galaxy: O Filme": "The Super Mario Galaxy Movie", "Cidade de Deus": "City of God", "Ainda Estou Aqui": "I'm Still Here", "A Viagem de Chihiro": "Spirited Away", Matrix: "The Matrix", "Kimi no Na wa": "Your Name" };
export const named = (it) => (lang === "pt" ? it.title : it.en || NAMES[it.title] || it.title);
