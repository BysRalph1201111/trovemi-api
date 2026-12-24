// Gêneros do Trovemi. Cada fonte escreve de um jeito; aqui tudo vira uma chave só.
// chave: [nome em português, como reconhecer nos nomes em inglês das fontes]
export const GENRES = {
  soulslike: ["Soulslike", /souls-?like/], metroidvania: ["Metroidvania", /metroidvania/], roguelike: ["Roguelike", /rogue-?li[kt]e/],
  mmo: ["MMO", /\bmmo|massively multiplayer/], moba: ["MOBA", /\bmoba\b|online battle arena/], battleroyale: ["Battle royale", /battle royale/],
  survivalhorror: ["Terror de sobrevivência", /survival horror/], survival: ["Sobrevivência", /^survival (game|video|film)|^survival$/], openworld: ["Mundo aberto", /open.world|sandbox|grand theft auto clone/],
  stealth: ["Furtivo", /stealth/], racing: ["Corrida", /racing|driving/], sports: ["Esporte", /sport|football|soccer|basketball|baseball|boxing/], fighting: ["Luta", /fighting|beat 'em up|hack and slash|martial arts/],
  strategy: ["Estratégia", /strategy|tactic|tower defense|4x/], simulation: ["Simulação", /simulat|city-?building|management|farm/], puzzle: ["Quebra-cabeça", /puzzle/],
  platform: ["Plataforma", /platform/], shooter: ["Tiro", /shooter|shoot 'em up|run and gun/], rpg: ["RPG", /role-?playing|\brpg\b|dungeon crawl/], rhythm: ["Ritmo", /rhythm|music video game/], visualnovel: ["Visual novel", /visual novel|interactive (drama|film|movie)|point.and.click|graphic adventure/],
  scifi: ["Ficção científica", /science.fiction|sci-fi|space opera|cyberpunk|alien|time.travel|mecha/], dystopia: ["Distopia", /dystop|post-?apocalyp|apocalyp/], fantasy: ["Fantasia", /fantasy|magic|fairy tale|sword.and.sorcery|isekai/], supernatural: ["Sobrenatural", /supernatural|vampire|ghost|paranormal|zombie|monster film/],
  horror: ["Terror", /horror|slasher/], thriller: ["Suspense", /thriller|suspense/], mystery: ["Mistério", /mystery|detective|whodunit|noir/], crime: ["Crime", /crime|gangster|heist|police|mafia|prison/], spy: ["Espionagem", /\bspy\b|espionage/],
  superhero: ["Super-herói", /superhero/], action: ["Ação", /action/], adventure: ["Aventura", /adventure|swashbuckler|pirate|treasure hunt/], comedy: ["Comédia", /comed|parody|satire|humor/], romance: ["Romance", /romance|romantic|love story/], drama: ["Drama", /drama/],
  comingofage: ["Amadurecimento", /coming.of.age|teen film|young adult|school life|school$/], war: ["Guerra", /\bwar\b|military/], history: ["De época", /histor|period (drama|film|piece)|sword-and-sandal|epic film/], biography: ["Biografia", /biograph|autobiograph|memoir/], western: ["Faroeste", /western/],
  musical: ["Musical", /musical/], animation: ["Animação", /animated|animation/], family: ["Família", /family|children|kids/], documentary: ["Documentário", /documentary|true crime/],
  classic: ["Clássico", /classic/], philosophy: ["Filosofia", /philosoph/], poetry: ["Poesia", /poetry|poems/], selfhelp: ["Desenvolvimento pessoal", /self-help|personal growth|success/], economics: ["Economia", /economi/], politics: ["Política", /politic|libertarian|government/],
  metal: ["Metal", /metal(?!lica)|djent|neue deutsche/], punk: ["Punk", /punk(?! film)(?!.*cyber)|emo\b/], grunge: ["Grunge", /grunge/], prog: ["Rock progressivo", /progressive rock|art rock|symphonic rock/], psychedelic: ["Psicodélico", /psychedel/], alternative: ["Alternativo", /alternative|indie|post-punk|shoegaze|britpop|dream pop/],
  rock: ["Rock", /\brock\b/], kpop: ["K-pop", /k-pop/], pop: ["Pop", /\bpop\b|europop/], hiphop: ["Hip-hop", /hip.hop|\brap\b|\btrap\b/], rnb: ["R&B", /r&b|rhythm and blues|neo soul/], soul: ["Soul", /\bsoul\b(?!s)|motown/], funk: ["Funk", /\bfunk\b/], disco: ["Disco", /disco\b/],
  electronic: ["Eletrônica", /electro|techno|house music|trance|dance music|edm|ambient|trip hop|synth/], jazz: ["Jazz", /jazz|bossa/], blues: ["Blues", /\bblues\b/], folk: ["Folk", /\bfolk\b|singer-songwriter|americana/], country: ["Country", /country/], reggae: ["Reggae", /reggae|\bska\b|dancehall/], latin: ["Latina", /latin|salsa|bachata|reggaeton/], brazil: ["Música brasileira", /samba|m[uú]sica popular brasileira|\bmpb\b|tropic[aá]lia|sertanejo|bossa/], classical: ["Clássica", /classical|opera\b|orchestra/],
};
const KEYS = Object.keys(GENRES);
const CYBER = /cyberpunk/;
// ["action role-playing video game", …] -> ["rpg", "action"]
// Cada categoria só aceita os gêneros que fazem sentido nela: um disco não é "Terror".
const at = (k) => KEYS.indexOf(k);
const ONLY_BOOK = new Set(["economics", "politics"]);
const fits = (k, type) => ONLY_BOOK.has(k) ? type === "book" : (type === "music" ? at(k) >= at("metal") : type === "game" ? at(k) < at("metal") : at(k) >= at("scifi") && at(k) < at("metal"));
export const genresFor = (type) => KEYS.filter((k) => fits(k, type));
export function toGenres(names, type, max = 6) {
  const l = names.map((n) => String(n).toLowerCase());
  return KEYS.filter((k) => fits(k, type) && l.some((n) => GENRES[k][1].test(n) && !(k === "punk" && CYBER.test(n)))).slice(0, max);
}
