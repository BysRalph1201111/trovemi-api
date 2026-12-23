# Traduz para os 5 idiomas do site as manchetes e o que o perfil oficial publica (posts, enquetes, aviso, frase e bio).
# Roda no robô, com um modelo aberto (MADLAD-400, licença Apache 2.0): sem chave e sem custo. Só lê o que já é público.
#   python traduzir.py --falta       diz se há algo novo (sem carregar o modelo)
#   python traduzir.py <pasta do modelo>    traduz o que falta -> api/traducoes.json
import json, os, re, sys, urllib.request
from pathlib import Path
import py3langid as langid
ROOT = Path(__file__).resolve().parent.parent / "api"
LANGS = ["pt", "en", "es", "fr", "de"]
BASE = "https://firestore.googleapis.com/v1/projects/librio-listas/databases/(default)/documents"
langid.set_languages(LANGS)

def ask(path, body=None):
    r = urllib.request.Request(BASE + path, json.dumps(body).encode() if body else None, {"Content-Type": "application/json", "User-Agent": "works-catalog-script/1.0"})
    return json.load(urllib.request.urlopen(r, timeout=30))
def read(f, v):
    p = ROOT / f
    return json.loads(p.read_text("utf8")) if p.exists() else v

news = read("noticias.json", {"items": []})["items"]
old = read("traducoes.json", {})
names = {x["title"]: [n for n in {x["work"].get(k) for k in ("title", "pt", "en")} if n] for x in news if x.get("title") and x.get("work")}
want = {x["title"]: x["lang"] for x in news if x.get("title")}  # texto -> idioma de origem
s = lambda f, k: f.get(k, {}).get("stringValue", "").strip()
try:
    site = ask("/site/config")["fields"]
    uid, texts = s(site, "official"), [s(site, "notice")]
    if uid:
        me = ask("/users/" + uid)["fields"]
        texts += [s(me, "phrase"), s(me, "bio")]
        eq = lambda k, v: {"fieldFilter": {"field": {"fieldPath": k}, "op": "EQUAL", "value": v}}
        got = ask(":runQuery", {"structuredQuery": {"from": [{"collectionId": "posts"}], "where": {"compositeFilter": {"op": "AND", "filters": [eq("uid", {"stringValue": uid}), eq("public", {"booleanValue": True})]}},
            "orderBy": [{"field": {"fieldPath": "createdAt"}, "direction": "DESCENDING"}], "limit": 20}})
        for d in got:
            f = d.get("document", {}).get("fields", {})
            texts.append(s(f, "text"))
            lang = langid.classify(s(f, "text"))[0] if s(f, "text") else "pt"
            for o in f.get("poll", {}).get("arrayValue", {}).get("values", []): want.setdefault(o["stringValue"], lang)
    for t in texts:
        if t: want.setdefault(t, langid.classify(re.sub(r"https?://\S+", "", t))[0])
except Exception as e:
    print("banco sem resposta:", e)
    want.update({t: v["l"] for t, v in old.items()})  # não perde o que já tinha
todo = {t: l for t, l in want.items() if t not in old}
print("textos:", len(want), "| faltam:", len(todo))
if "--falta" in sys.argv:
    if os.environ.get("GITHUB_OUTPUT"): open(os.environ["GITHUB_OUTPUT"], "a").write(f"falta={len(todo)}\n")
    sys.exit()

if todo:
    import ctranslate2, sentencepiece
    folder = Path(sys.argv[1])
    sp = sentencepiece.SentencePieceProcessor(str(next(folder.glob("*piece.model"))))
    model = ctranslate2.Translator(str(folder), device="cpu", compute_type="int8", inter_threads=1, intra_threads=os.cpu_count())
# o que não se traduz: endereço, @pessoa, marca de spoiler e ponto de lista
KEEP = re.compile(r"(https?://\S+|(?<!\w)@\w+|\|\||^\s*[•\-]\s+|\s\|\s)")
# manchete em inglês vem Com Todas Maiúsculas: estas palavras comuns voltam ao normal antes de traduzir
COMMON = set('''a an the and or of for with by in on at to from into after before until during as is are its his her their new first second third final finale last next main key
announced announces announce reveals reveal revealed unveils confirms confirmed launches launch launched debuts debut premieres premiere gets returns return turns celebrates delayed ends begins starts opens joins adds shows wins
season seasons episode episodes series trailer teaser visual visuals illustration opening ending theme song songs voice cast staff members member including release schedule date story arc part live-action movie movies film films
anime manga novel novels book books author authors creator game games spin-off adaptation remake sequel prequel anniversary special event exhibition collaboration limited-edition sales lottery guitar volume chapter chapters character characters
best most popular ranking more than year years month week winter spring summer autumn fall tv original sound soundtrack album tour director studio production project plans will be who how why what list ahead battle over committee draw draws production'''.split())
def calm(q):
    w = q.split(" ")
    caps = [x for x in w if x[:1].isalpha()]
    if len(caps) < 4 or sum(x[0].isupper() for x in caps) < 0.6 * len(caps): return q
    return " ".join(x if i == 0 or x.lower().strip(",.:;!?") not in COMMON or x.isupper() else x.lower() for i, x in enumerate(w))
TONGUE = {  # nome de idioma: o modelo às vezes troca pelo idioma de chegada
    "pt": r"portugu|portugie", "en": r"ingl[eê]s|english|anglais|englisch", "es": r"espa[nñ]|spanish|espagnol|spanisch", "fr": r"franc[eê]s|french|fran[cç]ais|franz", "de": r"alem[aãá]|german|allemand|deutsch"}
fold = lambda t: re.sub(r"[^\w]+", " ", t.lower()).strip()
def sane(src, out, about):
    if len(out) > 2.2 * len(src) + 20 or len(out) < 0.35 * len(src): return False
    if sorted(re.findall(r"\d+", src)) != sorted(re.findall(r"\d+", out)): return False
    if any(bool(re.search(r, src, re.I)) != bool(re.search(r, out, re.I)) for r in TONGUE.values()): return False
    if any(re.escape(n) and n + ":" in out and n + ":" not in src for n in about): return False  # subtítulo inventado
    return not about or any(f" {fold(n)} " in f" {fold(out)} " for n in about) or not any(f" {fold(n)} " in f" {fold(src)} " for n in about)
def pieces(text, about=()):
    out = []
    for line in re.split(r"(\n+)", text):
        if line.lstrip().startswith("•"): out.append((line, False)); continue  # lista de obras: fica como está
        for part in KEEP.split(line):
            if not re.search(r"[^\W\d_]{2}", part) or KEEP.fullmatch(part) or fold(part) in map(fold, about) or (" | " in line and part != line and len(part.split()) < 7): out.append((part, False)); continue
            for q in re.split(r"(?<=[.!?…])(\s+)", part): out.append((q, bool(re.search(r"[^\W\d_]{2}", q))))
    return out
def translate(jobs):  # [(texto, idioma)] -> [texto]
    parts = [pieces(t, names.get(t, ())) for t, _ in jobs]
    flat = [(i, j, q.strip(), lang) for i, (_, lang) in enumerate(jobs) for j, (q, do) in enumerate(parts[i]) if do]
    res = model.translate_batch([sp.encode(f"<2{lang}> {calm(q)}", out_type=str) for _, _, q, lang in flat], beam_size=4, no_repeat_ngram_size=3, max_batch_size=8, max_decoding_length=200)
    ok = [True] * len(jobs)
    for (i, j, q, _), r in zip(flat, res):
        t = sp.decode(r.hypotheses[0]).strip()
        t = re.split(r"(?<=[^\d][.!?…])\s+(?=\S)", t)[0] if not re.search(r"[.!?…]\s+\S", q) else t  # cada pedaço é uma frase só: o resto é repetição
        if t.endswith(".") and not q.endswith("."): t = t[:-1]
        if not sane(q, t, names.get(jobs[i][0], ())): ok[i] = False; print("recusada:", q, "->", t)  # fica o original
        orig = parts[i][j][0]
        parts[i][j] = (orig[:len(orig) - len(orig.lstrip())] + t + orig[len(orig.rstrip()):], False)
    return ["".join(p for p, _ in x) if good else None for x, good in zip(parts, ok)]

new = {t: v for t, v in old.items() if t in want}
jobs = [(t, l) for t, src in todo.items() for l in LANGS if l != src]
for (t, l), r in zip(jobs, translate(jobs) if jobs else []):
    new.setdefault(t, {"l": todo[t]})
    if r: new[t][l] = r
if new != old: (ROOT / "traducoes.json").write_text(json.dumps(new, ensure_ascii=False, separators=(",", ":")), "utf8")
for t in list(todo)[:12]: print(json.dumps({t: new.get(t)}, ensure_ascii=False))
