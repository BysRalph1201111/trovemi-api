// ============================================================
//  CONFIGURAÇÃO — edite só este arquivo
// ============================================================
//
// 1) Firebase: cole aqui o objeto "firebaseConfig" do seu projeto
//    (Console do Firebase → ⚙ Configurações do projeto → Seus apps → Web).
//    Se apiKey for "COLE_AQUI", o site roda em MODO DEMO
//    (tudo salvo só neste navegador, login de mentira).
export const firebaseConfig = {
  apiKey: "AIzaSyBeaO2HqPlB2il9U8e4Le-4LkdjMFcUQOM",
  authDomain: "librio-listas.firebaseapp.com",
  projectId: "librio-listas",
  storageBucket: "librio-listas.firebasestorage.app",
  messagingSenderId: "194209467646",
  appId: "1:194209467646:web:1871371bbe41be9ae029af",
};

// 2) Chaves de API opcionais (todas grátis). Sem elas o site usa
//    fontes que não pedem chave:
//      filmes/séries → Wikipédia + TVMaze
//      jogos         → Wikipédia
//      animes        → TVMaze + Wikipédia
//      livros        → Open Library
//      músicas       → Wikipédia + MusicBrainz
//    Com elas, a busca fica melhor (títulos em português, capas melhores).
export const apiKeys = {
  // https://www.themoviedb.org/settings/api  → "Chave da API (v3)"
  tmdb: "",
  // https://rawg.io/apidocs  → "Get API Key"
  rawg: "",
};

// Abrir http://localhost:5173/?demo força o modo demo (só no seu computador).
const isLocal = ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname);
const localDemo = isLocal && new URLSearchParams(globalThis.location?.search).has("demo");
export const DEMO = localDemo || !firebaseConfig.apiKey || firebaseConfig.apiKey === "COLE_AQUI";

// O provedor Google está ligado no Firebase desde 23/12/2026. false esconde o botão.
export const googleLogin = true;

// http://localhost:5000/?emu usa o simulador do Firebase (testes, só no seu computador).
export const EMULATOR = isLocal && new URLSearchParams(globalThis.location?.search).has("emu");

// Conta oficial (Painel): o mesmo código está em isAdmin(), nas regras. É público e não dá acesso a nada.
export const adminUid = "NDFY3oUzrGNEnsMZYJ5gJOFwgg63";

// Endereço do APK do Android. Vazio = o site oferece a instalação pelo navegador.
// O Firebase grátis (Spark) não aceita APK, por isso ele fica no GitHub. O endereço sempre baixa a última versão publicada lá.
export const apk = "https://github.com/BysRalph1201111/trovemi-app/releases/latest/download/Trovemi.apk";

// Anúncios (Google AdSense). Vazio = nenhum anúncio no site.
// Antes de ligar, siga a parte "Anúncios" do LEIAME.md.
export const ads = { client: "", side: "", feed: "" };

// Busca só na nossa base (js/library.js), sem perguntar às outras fontes.
// Ligue quando o catálogo do Trovemi estiver completo.
export const onlyOurs = false;

// Onde ficam os arquivos da nossa API, em ordem de preferência
export const apiBase = ["https://bysralph1201111.github.io/trovemi-api/", "api/"];

// Quem responde pelo site, mostrado nos Termos e na Política de Privacidade.
// O e-mail fica público: use um só para o site.
// Para vender é preciso mostrar nome, CPF ou CNPJ e endereço (Decreto 7.962/2013): preencha name, doc e address antes de ligar o pagamento.
export const owner = { name: "", doc: "", address: "", email: "trovemicontato@gmail.com" };

// Assinatura do Premium pelo Stripe (pasta trovemi-pagamentos). Enquanto url estiver vazia, o site mostra "ainda não abriu".
// Os preços aqui são só o que aparece na tela; o que vale é o do Stripe. Mude nos dois lugares.
export const pay = { url: "", mes: { brl: 9.9, usd: 2.49 }, ano: { brl: 79.9, usd: 19.99 } };
// no computador do dono, abrir com ?pagar=ENDEREÇO usa o servidor de teste (nunca vai para o site publicado)
if (isLocal && !localDemo) {
  const t = new URLSearchParams(location.search).get("pagar");
  if (t !== null) localStorage.setItem("trovemi-pagar", t);
  pay.url = localStorage.getItem("trovemi-pagar") || pay.url;
}
// Notificações (pasta trovemi-avisos). O "node ligar.mjs" de lá preenche esta linha. Com url vazia, só o app do Android avisa os lançamentos.
// key é a chave pública: não é segredo.
export const pushTo = { url: "", key: "" };
if (localDemo) Object.assign(pushTo, { url: "demo", key: "demo" });
export const payOn = !!pay.url || localDemo;
// notícias e traduções mudam de hora em hora: lidas direto do repositório do robô
export const newsBase = ["https://raw.githubusercontent.com/BysRalph1201111/trovemi-api/main/api/", "https://bysralph1201111.github.io/trovemi-api/", "api/"];
