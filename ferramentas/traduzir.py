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
def pieces(text):
    out = []
    for line in re.split(r"(\n+)", text):
        for part in KEEP.split(line):
            if not re.search(r"[^\W\d_]{2}", part) or KEEP.fullmatch(part): out.append((part, False)); continue
            for q in re.split(r"(?<=[.!?…])(\s+)", part): out.append((q, bool(re.search(r"[^\W\d_]{2}", q))))
    return out
def translate(jobs):  # [(texto, idioma)] -> [texto]
    parts = [pieces(t) for t, _ in jobs]
    flat = [(i, j, q.strip(), lang) for i, (_, lang) in enumerate(jobs) for j, (q, do) in enumerate(parts[i]) if do]
    res = model.translate_batch([sp.encode(f"<2{lang}> {q}", out_type=str) for _, _, q, lang in flat], beam_size=4, max_batch_size=8, max_decoding_length=200)
    ok = [True] * len(jobs)
    for (i, j, q, _), r in zip(flat, res):
        t = sp.decode(r.hypotheses[0]).strip()
        if not t or len(t) > 3 * len(q) + 20: ok[i] = False  # saiu estranho: fica o original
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
