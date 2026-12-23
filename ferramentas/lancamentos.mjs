// Gera api/lancamentos.json, a nossa base de lançamentos. Uso: node ferramentas/lancamentos.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { buildReleases } from "../js/releases.js";
const file = new URL("../api/lancamentos.json", import.meta.url);
// a Wikipédia e o Wikidata pedem que programas se identifiquem
const real = globalThis.fetch;
globalThis.fetch = (u, o = {}) => real(u, { ...o, headers: { "User-Agent": "TrovemiReleases/1.0 (https://trovemi.web.app)", ...o.headers } });
let old = null;
try { old = JSON.parse(readFileSync(file, "utf8")); } catch {}
const t = Date.now();
const d = await buildReleases({ old, onStep: (n, c, e) => console.log(((Date.now() - t) / 1000).toFixed(1) + "s", n, c < 0 ? "FALHOU: " + e.message : c) });
if (!d.items.length) throw new Error("Nada veio das fontes; o arquivo antigo ficou como estava");
writeFileSync(file, JSON.stringify(d));
console.log(d.items.length, "itens,", Math.round(JSON.stringify(d).length / 1024), "KB", d.failed.length ? "| falhou: " + d.failed : "");
