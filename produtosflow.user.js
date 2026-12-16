// ==UserScript==
// @name         Produtos Flow — marcar produtos no YouTube Studio
// @namespace    produtos-flow.cortes
// @version      1.24.2
// @description  Escolhe produtos ligados ao convidado e ao assunto do corte, marca no Studio, distribui os tempos e PARA para conferência humana. Não salva nada sozinho. Sem IA.
// @match        https://studio.youtube.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_openInTab
// @grant        unsafeWindow
// @connect      www.youtube.com
// @connect      pt.wikipedia.org
// @connect      raw.githubusercontent.com
// @connect      api.github.com
// @run-at       document-idle
// @noframes
// @homepageURL  https://github.com/erikbrasil/produtos-flow
// @updateURL    https://raw.githubusercontent.com/erikbrasil/produtos-flow/main/produtos-flow.user.js
// @downloadURL  https://raw.githubusercontent.com/erikbrasil/produtos-flow/main/produtos-flow.user.js
// ==/UserScript==
//
// COMO FUNCIONA (resumo para quem for mexer depois):
// 1. Lê título, descrição e tags do vídeo aberto no Studio.
// 2. Pega o link "ASSISTA COMPLETO" da descrição e descobre o título do episódio inteiro
//    (pela página pública do YouTube, oEmbed) — é assim que acha o convidado quando o
//    nome dele não está no título do corte.
// 3. Procura convidados (lista CONVIDADOS) e assuntos (lista TEMAS) por palavras-chave.
// 4. Faz as buscas na janela "Marcar produtos" e só aceita produto cujo nome tenha as
//    palavras exigidas (campo "exige"). Pula esgotados/indisponíveis.
// 5. PARADA 1: mostra quantos e quais produtos marcou. Você confere, tira ou põe à mão.
// 6. Marca os tempos (a partir de 0:30, espalhados até o fim do vídeo).
// 7. PARADA 2: você confere os tempos e clica em "Pronto" (e "Salvar", em vídeo publicado).
//    O script NUNCA clica em Pronto, Salvar ou Publicar.

(function () {
  'use strict';
  const VERSAO = '1.24.2';

  // ====================================================================================
  //  LISTAS — para acrescentar convidado ou tema, copie um bloco e troque os textos.
  //  Palavras sem acento e em minúsculas. Um * no fim quer dizer "começa com"
  //  (ex.: "geopolitic*" pega geopolítica, geopolítico, geopolíticos...).
  // ====================================================================================

  // Apresentadores do Flow: aparecem em quase todo corte, então NÃO contam como convidado.
  const APRESENTADORES = ['igor', 'igor 3k', 'monark', 'flow', 'flow podcast'];

  // Pessoas famosas que aparecem no TÍTULO DO CORTE (não são convidados): viram livros/itens sobre elas.
  const CITADOS = [
    { nome: 'Alexandre de Moraes', apelidos: ['alexandre de moraes', 'moraes', 'xandao'], buscas: ['Alexandre de Moraes livro', 'Alexandre de Moraes Direito Constitucional'], exige: ['moraes'] },
    { nome: 'Gilmar Mendes', apelidos: ['gilmar mendes', 'gilmar'], buscas: ['Gilmar Mendes livro'], exige: ['gilmar mendes'] },
    { nome: 'Luís Roberto Barroso', apelidos: ['luis roberto barroso', 'barroso'], buscas: ['Luís Roberto Barroso livro'], exige: ['barroso'] },
    // 15/12 (Erik: "ta mt ruim esses produtos"): no corte "Is Daniel Vorcaro OUR Elon Musk? … BANCO MASTER" (c7FMUCRrEWc) o time
    // marcou caneca e camiseta meme do Vorcaro (6 produtos, nenhum livro); o script só sabia "livro banco master".
    { nome: 'Daniel Vorcaro', apelidos: ['daniel vorcaro', 'vorcaro'], buscas: ['Camiseta Vorcaro', 'Caneca Daniel Vorcaro'], exige: ['vorcaro'] },
    { nome: 'Flávio Dino', apelidos: ['flavio dino'], buscas: ['Flávio Dino livro'], exige: ['flavio dino'] },
    // POLÍTICOS (eleições 2026): livro e camiseta (e o filme, quando existe). Contam se estão no título OU se são
    // falados 2+ vezes no corte. Nome curto ("Flávio", "Eduardo", "Michelle") só conta se "Bolsonaro" também for falado
    // (antes "Flávio" sozinho virava "livro flavio" e trazia "Guerra dos Judeus - Flávio Josefo").
    { nome: 'Bolsonaro', apelidos: ['bolsonaro', 'jair bolsonaro'], buscas: ['Bolsonaro livro', 'Camiseta Bolsonaro', 'Caneca Bolsonaro'], exige: ['bolsonaro'] },
    { nome: 'Lula', apelidos: ['lula'], buscas: ['Lula livro biografia', 'Camiseta Lula', 'Boné Lula', 'Lula o filho do Brasil filme'], exige: ['lula'] },
    { nome: 'Flávio Bolsonaro', apelidos: ['flavio bolsonaro'], curtos: ['flavio'], junto: ['bolsonaro'], buscas: ['Flávio Bolsonaro livro', 'Camiseta Flávio Bolsonaro', 'Boné Flávio Bolsonaro'], exige: ['bolsonaro'] },
    { nome: 'Eduardo Bolsonaro', apelidos: ['eduardo bolsonaro'], curtos: ['eduardo'], junto: ['bolsonaro'], buscas: ['Eduardo Bolsonaro livro', 'Camiseta Eduardo Bolsonaro'], exige: ['bolsonaro'] },
    { nome: 'Michelle Bolsonaro', apelidos: ['michelle bolsonaro'], curtos: ['michelle'], junto: ['bolsonaro'], buscas: ['Michelle Bolsonaro livro', 'Camiseta Michelle Bolsonaro'], exige: ['bolsonaro'] },
    { nome: 'Tarcísio de Freitas', apelidos: ['tarcisio de freitas', 'tarcisio'], buscas: ['Tarcísio de Freitas livro', 'Camiseta Tarcísio'], exige: ['tarcisio'] },
    { nome: 'Ciro Gomes', apelidos: ['ciro gomes', 'ciro'], buscas: ['Ciro Gomes livro', 'Camiseta Ciro Gomes'], exige: ['ciro gomes'] },
    { nome: 'Ronaldo Caiado', apelidos: ['ronaldo caiado', 'caiado'], buscas: ['Ronaldo Caiado livro', 'Camiseta Caiado'], exige: ['caiado'] },
    { nome: 'Romeu Zema', apelidos: ['romeu zema', 'zema'], buscas: ['Romeu Zema livro', 'Camiseta Zema'], exige: ['zema'] },
    { nome: 'Ratinho Júnior', apelidos: ['ratinho junior', 'ratinho jr'], buscas: ['Camiseta Ratinho Junior'], exige: ['ratinho'] },
    { nome: 'Fernando Haddad', apelidos: ['fernando haddad', 'haddad'], buscas: ['Fernando Haddad livro', 'Camiseta Haddad'], exige: ['haddad'] },
    { nome: 'Marina Silva', apelidos: ['marina silva'], buscas: ['Marina Silva livro'], exige: ['marina silva'] },
    { nome: 'Simone Tebet', apelidos: ['simone tebet', 'tebet'], buscas: ['Simone Tebet livro'], exige: ['tebet'] },
    { nome: 'Pablo Marçal', apelidos: ['pablo marcal', 'marcal'], buscas: ['Pablo Marçal livro', 'Camiseta Pablo Marçal'], exige: ['marcal'] },
    { nome: 'Guilherme Boulos', apelidos: ['guilherme boulos', 'boulos'], buscas: ['Guilherme Boulos livro', 'Camiseta Boulos'], exige: ['boulos'] },
    { nome: 'Sergio Moro', apelidos: ['sergio moro'], buscas: ['Sergio Moro livro'], exige: ['sergio moro'] },
    { nome: 'Nikolas Ferreira', apelidos: ['nikolas ferreira', 'nikolas'], buscas: ['Nikolas Ferreira livro', 'Camiseta Nikolas Ferreira'], exige: ['nikolas'] },
    { nome: 'Kim Kataguiri', apelidos: ['kim kataguiri', 'kataguiri'], buscas: ['Kim Kataguiri livro'], exige: ['kataguiri'] },
    { nome: 'Dilma Rousseff', apelidos: ['dilma rousseff', 'dilma'], buscas: ['Dilma Rousseff livro'], exige: ['dilma'] },
    { nome: 'Geraldo Alckmin', apelidos: ['geraldo alckmin', 'alckmin'], buscas: ['Geraldo Alckmin livro'], exige: ['alckmin'] },
    { nome: 'Fernando Henrique Cardoso', apelidos: ['fernando henrique cardoso', 'fernando henrique', 'fhc'], buscas: ['Fernando Henrique Cardoso livro'], exige: ['fernando henrique'] },
    { nome: 'Donald Trump', apelidos: ['donald trump', 'trump'], buscas: ['Donald Trump livro', 'Boné Trump', 'Camiseta Trump'], exige: ['trump'] },
    { nome: 'Elon Musk', apelidos: ['elon musk', 'musk'], buscas: ['Elon Musk biografia livro'], exige: ['musk'] },
    { nome: 'Vladimir Putin', apelidos: ['vladimir putin', 'putin'], buscas: ['Putin livro'], exige: ['putin'] },
    { nome: 'Olavo de Carvalho', apelidos: ['olavo de carvalho', 'olavo'], buscas: ['Olavo de Carvalho livro'], exige: ['olavo'] },
    { nome: 'Javier Milei', apelidos: ['javier milei', 'milei'], buscas: ['Milei livro', 'Camiseta Milei'], exige: ['milei'] },
    { nome: 'Xi Jinping', apelidos: ['xi jinping', 'jinping'], buscas: ['Xi Jinping livro'], exige: ['jinping'] },
    { nome: 'Napoleão', apelidos: ['napoleao'], buscas: ['Napoleão livro'], exige: ['napoleao'] },
    { nome: 'Steve Jobs', apelidos: ['steve jobs'], buscas: ['Steve Jobs biografia'], exige: ['steve jobs'] },
    { nome: 'Ayrton Senna', apelidos: ['ayrton senna', 'senna'], buscas: ['Ayrton Senna livro', 'Ayrton Senna miniatura'], exige: ['senna'] },
    { nome: 'Neymar', apelidos: ['neymar'], buscas: ['Neymar livro', 'Neymar camisa'], exige: ['neymar'] },
    // 1.23.7: falados nos cortes do Balestrin (caneca/camiseta meme do Cariani já foram marcadas pelo Cortes do Flow)
    { nome: 'Renato Cariani', apelidos: ['renato cariani', 'cariani'], buscas: ['Camiseta Renato Cariani', 'Caneca Renato Cariani'], exige: ['cariani'] },
    // Richard Rasmussen (biólogo, amigo do Balestrin, ensina a criar galinha): "Richard" sozinho virava "livro richard"
    { nome: 'Richard Rasmussen', apelidos: ['richard rasmussen', 'rasmussen'], curtos: ['richard'], junto: ['galinha', 'galinhas', 'sitio', 'biologo', 'animais', 'bicho', 'bichos', 'selvagem', 'julio', 'balestrin', 'ovos'], buscas: ['Richard Rasmussen livro'], exige: ['rasmussen'] },
    { nome: 'Arnold Schwarzenegger', apelidos: ['arnold schwarzenegger', 'schwarzenegger'], curtos: ['arnold'], junto: ['academia', 'treino', 'treinar', 'treinando', 'fisiculturismo', 'fisiculturista', 'olympia', 'shape', 'musculacao', 'musculo', 'musculos', 'exterminador', 'conan', 'california'], buscas: ['Seja Útil Arnold Schwarzenegger', 'Camiseta Arnold Schwarzenegger'], exige: ['schwarzenegger', 'arnold'] },
  ];

  // nome: como aparece no painel | apelidos: como pode vir no título/descrição
  // buscas: o que digitar na busca de produtos | exige: o nome do produto precisa ter
  // pelo menos UMA destas palavras | temas: assuntos ligados (ajudam a completar)
  const CONVIDADOS = [
    // convidados cujo produto é o que eles fazem (não livro com o nome deles): produtos = buscas genéricas,
    // entram logo depois dos livros citados e podem ocupar até 4 vagas
    { nome: 'Vinheteiro', apelidos: ['lord vinheteiro', 'vinheteiro'], buscas: ['Teclado Yamaha', 'Piano digital', 'Teclado Casio', 'Suporte para teclado', 'Banco para piano', 'Partituras piano'], exige: ['vinheteiro'], exigePorBusca: true, produtoProprio: true, temas: ['musica'] },
    // Regis Tadeu, crítico musical (a legenda automática às vezes escreve "registrador")
    { nome: 'Regis Tadeu', apelidos: ['regis tadeu', 'registrador', 'regis'], buscas: ['Regis Tadeu livro', 'Livro história do rock', 'Disco de vinil rock', 'Toca-discos vitrola', 'Livro biografia rock', 'Fone de ouvido'], exige: ['regis tadeu'], exigePorBusca: true, produtoProprio: true, temas: ['musica'] },
    { nome: 'Edu Falaschi', apelidos: ['edu falaschi', 'falaschi'], buscas: ['Edu Falaschi', 'Edu Falaschi CD', 'Edu Falaschi vinil', 'Angra CD', 'Angra vinil', 'Angra camiseta'], exige: ['edu falaschi', 'falaschi', 'angra'], temas: ['musica'] },
    { nome: 'Professor HOC', apelidos: ['professor hoc', 'prof hoc', 'hoc'], buscas: ['Professor HOC livro', 'Professor HOC'], exige: ['hoc'], temas: ['geopolitica', 'historia'] },
    { nome: 'Dilera', apelidos: ['dilera'], buscas: ['Dilera'], exige: ['dilera'], temas: ['saude-mental', 'comedia'] },
    { nome: 'Samuca', apelidos: ['samuca'], buscas: ['Samuca'], exige: ['samuca'], temas: ['saude-mental', 'comedia'] },
    { nome: 'Fiuk', apelidos: ['fiuk'], buscas: ['Fiuk', 'Fiuk CD'], exige: ['fiuk'], temas: ['carros', 'japao'] },
    // só vale com o nome COMPLETO: "Renan" sozinho é nome comum (o Dr. Renan Botelho, do emagrecimento, puxava as camisetas do Renan Santos)
    { nome: 'Renan Santos', apelidos: ['renan santos'], buscas: ['Renan Santos livro', 'Renan Santos'], exige: ['renan santos'], temas: ['politica'] },
    { nome: 'Felipe Moura Brasil', apelidos: ['felipe moura brasil', 'moura brasil'], buscas: ['Felipe Moura Brasil livro', 'Felipe Moura Brasil'], exige: ['moura brasil'], temas: ['politica'] },
    { nome: 'Pablo Marçal', apelidos: ['pablo marcal', 'marcal'], buscas: ['Pablo Marçal livro', 'Pablo Marçal'], exige: ['pablo marcal', 'marcal'], temas: ['empreendedorismo', 'politica'] },
    // 1.23.7 (semana de 08/12): o que ELES vendem e o que vende quando eles aparecem (produtos marcados nos vídeos
    // públicos com cada um), no lugar de "Nome livro". legenda = como a legenda automática escreve o nome.
    // Oliver Stuenkel (prof. de Relações Internacionais da FGV): os 2 livros dele + globo/atlas/mapa
    { nome: 'Oliver Stuenkel', apelidos: ['oliver stuenkel', 'stuenkel'], legenda: ['stunkel', 'oliver'], buscas: ['O Mundo Pós-Ocidental', 'BRICS e o futuro da ordem global', 'Globo terrestre', 'Atlas geográfico', 'Mapa mundi'], exige: ['stuenkel'], exigePorBusca: true, produtoProprio: true, temas: ['geopolitica'] },
    // Daniel Lopez (Vide Editorial): os livros dele; o Flow Podcast marcou Bíblias e globo terrestre nos episódios dele
    { nome: 'Daniel Lopez', apelidos: ['daniel lopez'], legenda: ['lopez', 'lopes'], buscas: ['90 segundos para o Apocalipse', 'À beira do abismo Daniel Lopez', 'A jogada final Daniel Lopez', 'Manual de sobrevivência do conservador', 'Kit livros Daniel Lopez', 'Bíblia Sagrada letra grande'], exige: ['daniel lopez', 'lopez'], exigePorBusca: true, produtoProprio: true, temas: ['misterio', 'religiao', 'geopolitica'] },
    // Young Mascka: ex-rapper que virou fazendeiro (sítio, galinha, roça): produto de roça, não "Mascka livro"
    { nome: 'Young Mascka', apelidos: ['young mascka', 'mascka'], legenda: ['masca', 'mascara', 'mascar'], buscas: ['Chocadeira de ovos', 'Botina de couro', 'Chapéu country', 'Miniatura trator', 'Rede de descanso', 'Kit ferramentas de jardinagem'], exige: ['mascka'], exigePorBusca: true, produtoProprio: true, temas: ['roca'] },
    // Júlio Balestrin (fisiculturista, patrocinado pela Max Titanium): o Cortes do Flow já marcou caneca/camiseta maromba
    { nome: 'Júlio Balestrin', apelidos: ['julio balestrin', 'balestrin', 'juliao'], legenda: ['balestrini'], buscas: ['Caneca maromba', 'Camiseta maromba', 'Kit whey protein creatina', 'Pré-treino Max Titanium', 'Camiseta dry fit'], exige: ['balestrin'], exigePorBusca: true, produtoProprio: true, temas: ['fitness', 'roca'] },
    { nome: 'Renato Cariani', apelidos: ['renato cariani', 'cariani'], legenda: ['cariane'], buscas: ['Caneca Renato Cariani', 'Camiseta Renato Cariani', 'Caneca maromba', 'Kit whey protein creatina'], exige: ['cariani'], exigePorBusca: true, produtoProprio: true, temas: ['fitness'] },
    // 1.24.2 (agenda de 14–18/12, Erik: "deixa engatilhado antes de rolar"). Estudo de 16/12 com o Agent Reach: 248 vídeos de OUTROS
    // canais citando Boris, Greenwald, El Gato e Xaxá e 26 do próprio Flow: NENHUM tem produto marcado (só 2 de canais gringos, merch
    // deles). Ou seja, não há venda dessas pessoas para copiar. O que existe (conferido na Amazon BR): os livros do Greenwald e do Boris.
    // Glenn Greenwald: os 2 livros dele em português (Sem Lugar para se Esconder, Em Defesa da Democracia)
    { nome: 'Glenn Greenwald', apelidos: ['glenn greenwald', 'greenwald'], legenda: ['glen', 'greenwood', 'grinwald'], buscas: ['Sem lugar para se esconder', 'Em Defesa da Democracia Glenn Greenwald', 'Glenn Greenwald livro'], exige: ['greenwald'], exigePorBusca: true, produtoProprio: true, temas: ['politica', 'justica'] },
    { nome: 'Boris Casoy', apelidos: ['boris casoy', 'casoy'], legenda: ['casoi', 'casoe'], buscas: ['Boris Casoy livro', 'Boris Casoy'], exige: ['casoy'], temas: ['politica'] },
    // El Gato (Free Fire, jogo feito com IA, "Craude") e El Rato: SEM "El Gato livro" (a busca traz Elgato Stream Deck e livro de gato).
    // Sem prova de venda: são produtos do que eles fazem (game, streaming, IA), só valem na live de games/IA deles.
    { nome: 'El Gato', apelidos: ['el gato', 'elgato'], legenda: ['gato'], buscas: ['Headset gamer', 'Teclado mecânico gamer', 'Mouse gamer', 'Livro inteligência artificial', 'Livro programação Python'], exige: ['gamer'], exigePorBusca: true, produtoProprio: true, temas: ['games', 'tecnologia'] },
    { nome: 'El Rato', apelidos: ['el rato', 'elrato'], legenda: ['rato'], buscas: ['Headset gamer', 'Teclado mecânico gamer', 'Mouse gamer', 'Livro inteligência artificial', 'Livro programação Python'], exige: ['gamer'], exigePorBusca: true, produtoProprio: true, temas: ['games', 'tecnologia'] },
  ];

  // chaves: palavras que indicam o assunto | buscas: [texto da busca, palavras exigidas]
  // "exige" é uma lista de grupos: o nome do produto precisa ter UMA palavra de CADA grupo.
  // "recusa": se o nome tiver uma destas palavras, o produto é descartado.
  const TEMAS = {
    'justica': {
      nome: 'STF / Justiça',
      chaves: ['stf', 'supremo', 'moraes', 'xandao', 'gilmar', 'toffoli', 'barroso', 'fachin', 'zanin', 'flavio dino', 'juiz*', 'juiza*', 'tribunal*', 'justica', 'constituic*', 'inquerito*', 'censura', 'julgamento*', 'condenad*', 'magistrad*', 'pgr', 'tse', 'stj'],
      buscas: [
        ['Alexandre de Moraes livro', [['moraes']]],
        ['Livro STF Supremo Tribunal Federal', [['livro', 'box'], ['stf', 'supremo']]],
        // 15/12: o time marcou "Caneca STF Barroso e Gilmar Mendes" (corte do Gilmar, pCXV-jRMYLc) e "Camiseta Meme STF Vorcaro" (c7FMUCRrEWc)
        ['Caneca STF', [['caneca'], ['stf', 'supremo']]],
        ['Camiseta meme STF', [['camiseta', 'camisa'], ['stf', 'supremo']]],
        ['Constituição Federal', [['constituicao']]],
        ['Livro Direito Constitucional', [['livro', 'manual', 'curso'], ['constitucional']]],
        ['Vade Mecum', [['vade mecum']]],
        ['Livro liberdade de expressão', [['livro'], ['liberdade', 'expressao', 'censura']]],
      ],
    },
    'politica': {
      nome: 'Política',
      chaves: ['eleicao*', 'eleitor*', 'eleitora*', 'campanha*', 'voto*', 'votar', 'candidat*', 'bolsonar*', 'lula', 'congresso', 'deputad*', 'senador*', 'senado', 'prefeit*', 'governador*', 'presidente', 'direita', 'esquerda', 'polariza*', 'narrativa*', 'fundao', 'partido*', 'mbl', 'politic*', 'ministro*', 'impeachment', '6x1', '6 por 1', '6 por1', 'escala 6', 'prorrogacao', 'vereador*', 'ativista*'],
      buscas: [
        ['Livro política brasileira', [['livro'], ['politic*', 'eleic*', 'democracia', 'brasil']]],
        ['Constituição Federal', [['constituicao']]],
        ['Livro O Príncipe Maquiavel', [['maquiavel', 'principe']]],
        ['Livro ciência política', [['livro'], ['politic*']]],
        ['Livro democracia', [['livro'], ['democracia', 'democrac*']]],
      ],
    },
    'geopolitica': {
      nome: 'Geopolítica',
      // 1.23.7: + Mercosul/BRICS/acordo comercial (Oliver Stuenkel 08/12: "O Mercosul está rachando?") e mapa-múndi
      chaves: ['geopolitic*', 'guerra*', 'europa', 'europeu*', 'europeia*', 'china', 'chines*', 'russia', 'russo*', 'eua', 'estados unidos', 'otan', 'nato', 'israel', 'ira', 'ucrania', 'imigra*', 'imigrante*', 'oriente medio', 'crise mundial', 'continente', 'trump', 'putin', 'palestina', 'gaza', 'venezuela', 'militar*', 'marinha', 'exercito', 'forcas armadas', 'defesa', 'nuclear', 'missil*', 'misseis',
        'mercosul', 'brics', 'acordo comercial', 'acordos comerciais', 'uniao europeia', 'tarifa*', 'tarifaco', 'diplomac*', 'diplomat*', 'relacoes internacionais', 'itamaraty', 'argentina', 'paraguai', 'uruguai', 'america latina', 'globalis*'],
      buscas: [
        ['Livro geopolítica', [['livro', 'box'], ['geopolitic*']]],
        ['Atlas geográfico', [['atlas']]],
        ['Livro guerra fria', [['livro'], ['guerra*']]],
        ['Livro história da Europa', [['livro'], ['europa', 'europeu*', 'europeia*']]],
        ['Livro China', [['livro'], ['china', 'chines*']]],
        ['Globo terrestre', [['globo']], ['tv', 'televisao']],
        ['Mapa mundi', [['mapa'], ['mundi', 'mundo']], ['adesivo de parede']],
        // "Livro diplomacia" (e não "relações internacionais": "relações" é falado em qualquer papo e passava como assunto falado)
        ['Livro diplomacia', [['livro'], ['diplomac*', 'relacoes internacionais', 'kissinger']]],
      ],
    },
    'historia': {
      nome: 'História',
      chaves: ['historia', 'historiador*', 'historic*', 'imperio*', 'idade media', 'roma', 'romano*', 'nazis*', 'segunda guerra', 'primeira guerra', 'revolucao', 'civiliza*', 'medieval'],
      buscas: [
        ['Livro história do Brasil', [['livro'], ['historia']]],
        ['Livro segunda guerra mundial', [['livro'], ['guerra']]],
        ['Livro Roma antiga', [['livro'], ['roma', 'romano*', 'imperio']]],
        ['Box livros história', [['livro*', 'box'], ['historia']]],
      ],
    },
    'economia': {
      nome: 'Economia',
      chaves: ['economi*', 'inflacao', 'juros', 'bolsa', 'investi*', 'dinheiro', 'dolar', 'imposto*', 'selic', 'banco central', 'mercado financeiro', 'salario*', 'financ*', 'cripto*', 'bitcoin', 'recessao', 'pib'],
      buscas: [
        ['Livro economia', [['livro'], ['economi*']]],
        ['Livro educação financeira', [['livro'], ['financ*', 'dinheiro', 'investi*', 'rico*', 'riqueza']]],
        ['Pai Rico Pai Pobre', [['pai rico']]],
        ['Livro investimentos', [['livro'], ['investi*', 'bolsa', 'acoes']]],
        ['Calculadora financeira HP 12c', [['calculadora']]],
      ],
    },
    'saude-mental': {
      nome: 'Saúde mental / Tourette',
      chaves: ['tourette', 'tique*', 'caps', 'transtorno*', 'ansiedade', 'depressao', 'tdah', 'autis*', 'pcd', 'psiquiatr*', 'psicolog*', 'terapia', 'saude mental', 'bipolar', 'neurodiver*'],
      buscas: [
        ['Livro síndrome de Tourette', [['livro'], ['tourette']]],
        ['Livro saúde mental', [['livro'], ['mental', 'ansiedade', 'mente', 'emoc*', 'psic*']]],
        ['Livro TDAH', [['livro'], ['tdah', 'deficit']]],
        ['Livro autismo', [['livro'], ['autis*']]],
        ['Fidget toy', [['fidget', 'anti estresse', 'antiestresse']]],
      ],
    },
    'comportamento': {
      nome: 'Comportamento / Autoajuda',
      chaves: ['vicio*', 'viciad*', 'dopamina', 'felicidade', 'feliz', 'infeliz', 'habito*', 'disciplina', 'motivacao', 'produtividade', 'proposito', 'autoestima', 'relacionamento*', 'namoro', 'casamento', 'solidao', 'celular', 'redes sociais', 'pornografia', 'procrastina*', 'mentalidade', 'comportamento*', 'cerebro'],
      buscas: [
        ['Livro Nação Dopamina', [['dopamina']]],
        ['Hábitos Atômicos', [['habitos atomicos']]],
        ['O Poder do Hábito', [['poder do habito']]],
        ['Livro felicidade', [['livro'], ['felicidade', 'feliz']]],
        ['Livro disciplina', [['livro'], ['disciplina', 'autodisciplina']]],
        ['Livro inteligência emocional', [['inteligencia emocional']]],
      ],
    },
    'comedia': {
      nome: 'Comédia',
      chaves: ['comedia', 'humor*', 'humorista*', 'stand up', 'standup', 'piada*', 'comediante*'],
      buscas: [
        ['Livro de piadas', [['livro'], ['piada*', 'humor', 'comedia', 'riso', 'rir']]],
        ['Livro stand up comedy', [['livro'], ['stand up', 'comedia', 'humor']]],
      ],
    },
    // 1.23.2: antes era só drift/JDM. Corte sobre COMPRAR carro (Tiago TCAR, 07/12) só achou "Miniatura carro":
    // agora tem marca falada (miniatura/livro) e acessório de carro que todo mundo compra. Só entra o que foi FALADO
    // (as buscas de acessório têm "carro" no nome de propósito: valem quando o corte fala de carro).
    'carros': {
      nome: 'Carros',
      chaves: ['carro*', 'drift*', 'jdm', 'motor*', 'turbo', 'tuning', 'corrida*', 'pista', 'piloto*', 'f1', 'formula 1', 'automobil*', 'drifter*', 'racha', 'transito', 'kart', 'nissan', 'toyota', 'honda', 'supra', 'skyline',
        'ferrari', 'porsche', 'lamborghini', 'mercedes', 'bmw', 'audi', 'mclaren', 'bugatti', 'veiculo*', 'concessionaria*', 'automove*', 'automotiv*', 'suv', 'picape*', 'caminhonete*'],
      buscas: [
        ['Hot Wheels JDM', [['hot wheels'], ['jdm', 'nissan', 'toyota', 'honda', 'mazda', 'subaru', 'mitsubishi', 'skyline', 'supra', 'japan*']]],
        ['Hot Wheels Nissan Skyline', [['hot wheels', 'miniatura'], ['skyline', 'nissan', 'gtr', 'gt r']]],
        ['Miniatura Toyota Supra', [['miniatura', 'hot wheels', 'escala'], ['supra', 'toyota']]],
        ['Miniatura Ferrari', [['miniatura', 'hot wheels', 'escala', 'bburago', 'burago', 'maisto'], ['ferrari']], ['adesivo', 'chaveiro']],
        ['Miniatura Porsche', [['miniatura', 'hot wheels', 'escala', 'bburago', 'burago', 'maisto'], ['porsche']], ['adesivo', 'chaveiro']],
        ['Miniatura Lamborghini', [['miniatura', 'hot wheels', 'escala', 'bburago', 'burago', 'maisto'], ['lamborghini']], ['adesivo', 'chaveiro']],
        ['Miniatura Mercedes', [['miniatura', 'hot wheels', 'escala', 'bburago', 'burago', 'maisto'], ['mercedes']], ['adesivo', 'chaveiro']],
        ['Miniatura BMW', [['miniatura', 'hot wheels', 'escala', 'bburago', 'burago', 'maisto'], ['bmw']], ['adesivo', 'chaveiro']],
        ['Livro Ferrari', [['livro'], ['ferrari']]],
        ['Miniatura carro escala 1/24', [['miniatura'], ['carro*', 'escala']]],
        ['Aspirador de pó portátil para carro', [['aspirador'], ['carro*', 'automotiv*', 'veicular', 'portatil']]],
        ['Suporte de celular para carro', [['suporte'], ['carro*', 'veicular', 'automotiv*']], ['moto', 'bicicleta', 'bike']],
        ['Câmera veicular para carro', [['camera', 'dashcam'], ['veicular', 'carro*', 'automotiv*']]],
        ['Compressor de ar portátil para carro', [['compressor', 'calibrador', 'enchedor'], ['pneu*', 'carro*', 'automotiv*', 'portatil']]],
        ['Kit limpeza automotiva para carro', [['limpeza', 'lavagem', 'cera', 'shampoo', 'polimento'], ['automotiv*', 'carro*', 'veicular']]],
        ['Carregador veicular para carro', [['carregador'], ['veicular', 'carro*', 'automotiv*']]],
        ['Lego Speed Champions', [['lego'], ['speed', 'carro*']]],
        ['Volante gamer', [['volante'], ['gamer', 'ps5', 'pc', 'xbox', 'logitech', 'thrustmaster']]],
      ],
    },
    'japao': {
      nome: 'Japão',
      chaves: ['japao', 'japones*', 'japonesa*', 'tokyo', 'tokio', 'toquio', 'anime*', 'samurai*'],
      buscas: [
        ['Livro Japão', [['livro'], ['japao', 'japones*', 'japonesa*']]],
        ['Kit hashi', [['hashi']]],
        ['Faca japonesa', [['faca'], ['japones*', 'japonesa*']]],
      ],
    },
    'games': {
      nome: 'Games',
      chaves: ['game*', 'gamer*', 'videogame*', 'playstation', 'ps5', 'xbox', 'nintendo', 'gta', 'minecraft', 'fortnite', 'valorant', 'steam', 'esports'],
      buscas: [
        ['Playstation 5', [['ps5', 'playstation 5', 'play station 5']], ['capa', 'skin', 'adesivo', 'pelicula', 'case']],
        ['Controle DualSense', [['dualsense']], ['capa', 'skin', 'adesivo', 'case']],
        ['Headset gamer', [['headset', 'fone'], ['gamer']]],
        ['Mouse gamer', [['mouse'], ['gamer']], ['mousepad', 'mouse pad']],
        ['Teclado mecânico', [['teclado'], ['mecanico', 'gamer']]],
      ],
    },
    'musica': {
      nome: 'Música',
      // 1.23.2: sem "show" ("show de bola") e "disco" inteiro (o "disco*" pegava "discordo"): num papo de carro viravam "assunto música"
      chaves: ['musica*', 'musico*', 'banda*', 'rock', 'metal', 'heavy metal', 'guitarra*', 'guitarrista*', 'violao', 'cantor*', 'cantora*', 'disco', 'discos', 'album', 'turne', 'angra', 'vocalista', 'compositor*', 'baterista*', 'baixista*'],
      buscas: [
        ['Corda guitarra', [['corda*', 'encordoamento'], ['guitarra']]],
        ['Corda violão', [['corda*', 'encordoamento'], ['violao']]],
        ['Palheta guitarra', [['palheta*']]],
        ['Disco de vinil', [['vinil', 'lp']], ['adesivo', 'papel de parede']],
        ['Fone de ouvido estúdio', [['fone', 'headphone'], ['estudio', 'monitor*', 'retorno', 'profissional']]],
        ['Afinador', [['afinador']]],
      ],
    },
    'futebol': {
      nome: 'Futebol',
      chaves: ['futebol', 'gol', 'gols', 'copa do mundo', 'selecao', 'campeonato', 'brasileirao', 'flamengo', 'corinthians', 'palmeiras', 'vasco', 'jogador*', 'futebolista*', 'neymar'],
      buscas: [
        ['Camisa Seleção Brasileira 2026', [['camisa', 'camiseta'], ['selecao', 'brasil', 'cbf']], ['feminina', 'feminino', 'baby look', 'babylook', 'infantil']],
        ['Bola de futebol', [['bola'], ['futebol', 'campo', 'society', 'futsal']]],
        ['Chuteira', [['chuteira']]],
        ['Álbum Copa do Mundo 2026', [['album', 'figurinha*'], ['copa']]],
      ],
    },
    'religiao': {
      nome: 'Religião',
      chaves: ['deus', 'igreja*', 'biblia', 'pastor*', 'padre*', 'religi*', 'jesus', 'evangelic*', 'catolic*', 'espirit*'],
      buscas: [
        ['Bíblia', [['biblia']]],
        ['Livro cristão', [['livro'], ['cristao', 'crista', 'deus', 'jesus', 'biblia', 'evangel*', 'fe']]],
        ['Terço', [['terco']]],
      ],
    },
    'ciencia': {
      nome: 'Ciência / Espaço',
      chaves: ['universo', 'espaco sideral', 'nasa', 'fisica', 'astronom*', 'ciencia*', 'cientista*', 'ufo', 'ovni*', 'alien*', 'extraterrestre*', 'buraco negro', 'quantica', 'planeta*'],
      buscas: [
        ['Telescópio', [['telescopio']]],
        ['Livro astronomia', [['livro'], ['astronom*', 'universo', 'cosmos', 'espaco']]],
        ['Cosmos Carl Sagan', [['sagan', 'cosmos']]],
        ['Luminária lua 3D', [['lua'], ['luminaria', 'abajur']]],
      ],
    },
    'crime': {
      nome: 'Crime / Investigação',
      chaves: ['crime*', 'criminos*', 'policia*', 'policial*', 'investiga*', 'serial killer', 'assassin*', 'preso*', 'prisao', 'presidio*', 'faccao', 'trafic*'],
      buscas: [
        ['Livro true crime', [['livro'], ['crime*', 'criminal', 'assassin*', 'serial', 'investiga*']]],
        ['Livro investigação criminal', [['livro'], ['investiga*', 'criminal', 'pericia', 'detetive']]],
      ],
    },
    'fitness': {
      nome: 'Treino / Academia',
      // 1.23.7: mais produto (corte do Balestrin): só 3 buscas repetiam o mesmo produto em todos os cortes do episódio
      chaves: ['academia', 'treino*', 'musculacao', 'dieta*', 'suplement*', 'whey', 'creatina', 'fisiculturis*', 'hipertrofia', 'maromba', 'marombeir*', 'shape', 'bodybuild*', 'supino', 'agachamento*', 'anabolizant*', 'olympia'],
      buscas: [
        ['Creatina', [['creatina']]],
        ['Whey protein', [['whey']]],
        ['Coqueteleira', [['coqueteleira']]],
        ['Pré-treino', [['pre treino', 'pretreino']]],
        ['Caneca maromba', [['caneca'], ['maromba', 'academia', 'fitness', 'musculacao', 'treino']]],
        ['Camiseta maromba', [['camiseta*'], ['maromba', 'academia', 'fitness', 'dry', 'treino']]],
        ['Cinto de musculação', [['cinto'], ['musculacao', 'academia', 'lombar', 'levantamento', 'agachamento']]],
        ['Kit halteres', [['halter*', 'dumbbell*']]],
        ['Livro musculação', [['livro'], ['musculacao', 'hipertrofia', 'treino*', 'fisiculturis*']]],
      ],
    },
    'nutricao': {
      nome: 'Nutrição / Saúde',
      chaves: ['nutric*', 'nutricionist*', 'gordura*', 'carboidrat*', 'insulina', 'jejum', 'acucar', 'low carb', 'cetogenic*', 'keto', 'emagrec*', 'obesidade', 'obeso*', 'glicose', 'diabet*', 'colesterol', 'trigo', 'gluten', 'proteina*', 'caloria*', 'alimentac*', 'ultraprocessad*', 'vitamina*', 'medico*', 'saude', 'cortisol', 'hormoni*', 'exame*', 'ozempic', 'mounjaro', 'caneta*', 'canetinha*', 'semaglutida', 'tirzepatida'],
      buscas: [
        ['Livro nutrição', [['livro'], ['nutric*', 'alimenta*', 'dieta*']]],
        ['Livro low carb', [['livro'], ['low carb', 'cetogenic*', 'carboidrat*']]],
        ['Livro jejum intermitente', [['livro'], ['jejum']]],
        ['Barriga de Trigo William Davis', [['barriga de trigo']]],
        ['Balança de bioimpedância', [['balanca'], ['bioimpedancia', 'corporal']]],
        ['Medidor de glicose', [['glicose', 'glicosimetro']]],
      ],
    },
    'tecnologia': {
      nome: 'Tecnologia',
      chaves: ['inteligencia artificial', 'ia', 'tecnologia*', 'celular*', 'iphone', 'computador*', 'programacao', 'chatgpt', 'claude', 'craude', 'grok', 'gemini', 'robo*', 'algoritmo*', 'internet', 'redes sociais', 'rede social'],
      buscas: [
        ['Livro inteligência artificial', [['livro'], ['inteligencia artificial', 'ia', 'algoritmo*', 'tecnologia']]],
        ['Fone bluetooth', [['fone'], ['bluetooth', 'sem fio']]],
        ['Carregador portátil', [['carregador portatil', 'power bank', 'powerbank']]],
        ['Smartwatch', [['smartwatch', 'relogio inteligente']]],
      ],
    },
    'empreendedorismo': {
      nome: 'Empreendedorismo',
      chaves: ['empreend*', 'empresa*', 'empresario*', 'investidor*', 'negocio*', 'vendas', 'marketing', 'startup*', 'lideranca', 'ceo', 'milionario*', 'bilionario*'],
      buscas: [
        ['Livro empreendedorismo', [['livro'], ['empreend*', 'negocio*', 'empresa*', 'lideranca', 'vendas', 'sucesso']]],
        ['Livro vendas', [['livro'], ['vendas', 'vender', 'negocia*']]],
        ['Hábitos Atômicos', [['habitos atomicos']]],
        ['Livro mindset', [['mindset']]],
      ],
    },
    'comida': {
      nome: 'Comida',
      chaves: ['comida*', 'receita*', 'cozinha*', 'culinari*', 'chef', 'churrasco*', 'restaurante*', 'gastronom*'],
      buscas: [
        ['Kit churrasco', [['churrasco']]],
        ['Livro de receitas', [['livro'], ['receita*', 'culinaria', 'cozinha']]],
        ['Faca de chef', [['faca'], ['chef', 'cozinha']]],
      ],
    },
    // 1.23.7: SÍTIO / ROÇA (Mascka e Balestrin, 08/12: cortes do Talk Flow só falam de sítio, galinha, pavão, horta).
    // As buscas usam palavras que eles FALAM ("galinha", "ovos", "bota", "trator"): só entra o que foi falado.
    'roca': {
      nome: 'Sítio / Roça',
      chaves: ['sitio', 'sitios', 'fazenda*', 'fazendeir*', 'roca', 'rocas', 'chacara*', 'galinha*', 'galinheiro*', 'pintinho*', 'ovos caipira', 'pato', 'patos', 'ganso*', 'pavao', 'pavoes', 'vaca', 'vacas', 'boi', 'bois', 'boiada', 'gado', 'bezerr*', 'cavalo*', 'egua', 'eguas', 'trator*', 'plantac*', 'plantio', 'colheita*', 'lavoura*', 'horta', 'hortas', 'pomar', 'pasto', 'curral', 'agro', 'agronegocio', 'agropecuari*', 'pecuari*', 'hectare*', 'alqueire*', 'racao', 'granja*'],
      buscas: [
        ['Chocadeira de ovos', [['chocadeira']]],
        ['Comedouro para galinha', [['comedouro', 'bebedouro'], ['galinha*', 'ave', 'aves', 'frango*', 'pintinho*']]],
        ['Miniatura trator', [['miniatura', 'brinquedo', 'escala', 'carrinho'], ['trator*']]],
        ['Botina de couro', [['botina', 'bota'], ['couro', 'country', 'rodeio', 'campo', 'trabalho']], ['feminina', 'feminino', 'infantil']],
        // (sem "Bota de borracha" e "Rede de descanso": "bota aí" e "rede social" contavam como falado)
        ['Chapéu country', [['chapeu'], ['country', 'cowboy', 'boiadeiro', 'rodeio', 'palha']], ['infantil', 'fantasia']],
        ['Kit sementes de horta', [['semente*'], ['horta*', 'hortalica*', 'legume*', 'verdura*']]],
        ['Kit ferramentas de jardinagem', [['jardinagem', 'jardim'], ['kit', 'ferramenta*', 'jogo']]],
        ['Repelente de insetos', [['repelente']]],
      ],
    },
    // 1.23.7: MISTÉRIO / OCULTO / CONSPIRAÇÃO (Daniel Lopez 10/12: "Quais maluquices tão rolando no mundo?")
    'misterio': {
      nome: 'Mistério / Oculto',
      chaves: ['conspirac*', 'sociedade secreta', 'sociedades secretas', 'maconaria', 'macom', 'macons', 'maconic*', 'illuminati', 'iluminati', 'ocult*', 'esoteric*', 'nova ordem mundial', 'apocalipse', 'profecia*', 'anticristo', 'fim do mundo', 'fim dos tempos', 'demonio*', 'exorcis*', 'satan*', 'bruxaria', 'nefilim', 'nephilim', 'enoque', 'templari*', 'operac* psicologic*', 'guerra psicologica', 'controle mental', 'mk ultra', 'mkultra', 'psicografia'],
      buscas: [
        ['Livro sociedade secreta', [['livro'], ['sociedade* secreta*', 'maconaria', 'illuminati', 'templari*']]],
        ['Livro maçonaria', [['livro'], ['maconaria', 'macon*']]],
        ['Livro de Enoque', [['enoque']]],
        ['Livro Apocalipse', [['livro'], ['apocalipse']]],
        ['Livro teoria da conspiração', [['livro'], ['conspirac*']]],
        ['1984 George Orwell', [['1984'], ['orwell']]],
      ],
    },
  };

  // ITENS CORINGA: completam a quantidade quando não acha produto do convidado/assunto.
  // Dá para trocar pelo painel ("Itens coringa"), uma busca por linha. O produto precisa
  // ter todas as palavras principais da busca.
  // coringas: coisas do mundo do podcast, que combinam com qualquer corte (sem livro de autoajuda aleatório)
  const CORINGAS_PADRAO = ['Microfone podcast', 'Fone de ouvido bluetooth', 'Cadeira gamer', 'Kindle', 'Webcam full hd', 'Ring light'];
  const CORINGAS_ANTIGOS = ['Hábitos Atômicos', 'A Psicologia Financeira', 'Mais Esperto que o Diabo', 'Microfone podcast', 'Fone de ouvido bluetooth', 'Kindle'].join('\n');

  // ASSUNTOS DA FALA: o que a legenda do corte repete vira busca, cada uma com o momento em que é falado.
  // chaves = palavras que contam na fala (com * = começa com); buscas = [texto, palavras exigidas no produto].
  // Só entra o que for falado pelo menos 2 vezes; o mais falado vem primeiro.
  const MAPA_FALA = [
    // 15/12: caso Banco Master / Vorcaro (notícia do mês): camiseta meme com a marca, como o Cortes do Flow marcou (c7FMUCRrEWc)
    { chaves: ['banco master', 'vorcaro'], buscas: [['Camiseta Banco Master', [['camiseta', 'camisa'], ['master']]]] },
    // 16/12: brincadeiras do PCD Show (Jenga, Nerf aparecem nos títulos dos episódios do Flow Podcast). Só entram se forem FALADAS no corte.
    { chaves: ['jenga'], buscas: [['Jogo Jenga', [['jenga']]]] },
    { chaves: ['nerf'], buscas: [['Lançador Nerf', [['nerf']]]] },
    { chaves: ['impost*', 'tribut*', 'carga tributaria', 'receita federal', 'sonega*'], buscas: [['Livro sistema tributário brasileiro', [['livro'], ['tribut*', 'imposto*']]], ['Livro planejamento tributário', [['livro'], ['tribut*']]]] },
    { chaves: ['divida*', 'endivid*', 'calote*', 'credito', 'juros', 'emprestimo*'], buscas: [['Livro como sair das dívidas', [['livro'], ['divida*', 'endivid*', 'financ*']]], ['Livro finanças pessoais', [['livro'], ['financ*']]]] },
    { chaves: ['empresari*', 'microempres*', 'pequena* empresa*', 'pme', 'empreend*', 'padaria*'], buscas: [['Livro gestão de pequenas empresas', [['livro'], ['empresa*', 'gestao', 'negocio*']]], ['Livro empreendedorismo', [['livro'], ['empreend*', 'negocio*', 'empresa*']]]] },
    { chaves: ['fluxo de caixa', 'caixa da empresa', 'contabil*', 'contador*', 'balanco'], buscas: [['Livro fluxo de caixa', [['livro'], ['caixa', 'financ*', 'contab*']]]] },
    { chaves: ['mercado de capita*', 'equity', 'acoes da bolsa', 'acoes na bolsa', 'bolsa de valores', 'investiment*', 'investidor*'], buscas: [['Livro mercado de capitais', [['livro'], ['capitais', 'investiment*', 'acoes', 'bolsa']]], ['O Investidor Inteligente', [['investidor inteligente']]]] },
    { chaves: ['recuperacao judicial', 'falencia', 'falir', 'quebrando', 'quebrou', 'faliu'], buscas: [['Livro recuperação judicial e falência', [['livro', 'manual', 'curso'], ['recuperacao', 'falencia']]]] },
    { chaves: ['projeto* de lei', 'legisla*', 'deputad*', 'senado', 'senador*', 'camara dos deputados', 'congresso', 'votacao'], buscas: [['Livro processo legislativo', [['livro'], ['legislativ*', 'congresso', 'parlament*']]], ['Livro como funciona o Congresso', [['livro'], ['congresso', 'parlament*', 'legislativ*']]]] },
    { chaves: ['6x1', '6 por 1', '6 por1', 'seis por um', 'escala 6*', 'escala seis', 'jornada de trabalho', 'clt', 'carteira assinada', 'direito* trabalhista*', 'reforma trabalhista'], buscas: [['CLT Consolidação das Leis do Trabalho', [['clt', 'consolidacao das leis do trabalho']]], ['Livro direito do trabalho', [['livro', 'manual', 'curso'], ['trabalh*']]]] },
    { chaves: ['luta de classes', 'marx*', 'comunis*', 'socialis*', 'proletari*', 'burgues*', 'mais-valia', 'mais valia'], buscas: [['O Capital Karl Marx', [['capital'], ['marx']]], ['Manifesto Comunista', [['manifesto'], ['comunista']]]] },
    { chaves: ['liberal*', 'libertari*', 'livre mercado', 'capitalis*', 'mises', 'hayek', 'privatiza*'], buscas: [['As Seis Lições Mises', [['seis licoes', 'mises']]], ['O Caminho da Servidão', [['caminho da servidao']]]] },
    { chaves: ['estado brasileiro', 'burocra*', 'funcionalismo', 'concursad*', 'estatal', 'estatais', 'servidor* publico*'], buscas: [['Os Donos do Poder Raymundo Faoro', [['donos do poder']]], ['Livro burocracia no Brasil', [['livro'], ['burocra*', 'estado']]]] },
    { chaves: ['corrup*', 'licitac*', 'propina*', 'desvio*', 'lava jato', 'mensalao'], buscas: [['Livro corrupção no Brasil', [['livro'], ['corrup*', 'lava jato', 'propina']]]] },
    { chaves: ['regular a internet', 'regular as redes', 'regulacao das redes', 'regulacao da internet', 'censura*', 'liberdade de expressao', 'fake news', 'pl 2630'], buscas: [['Livro liberdade de expressão', [['livro'], ['liberdade', 'expressao', 'censura']]]] },
    { chaves: ['mobilidade', 'mobilidade urbana', 'transporte publico', 'urbanism*'], buscas: [['Livro mobilidade urbana', [['livro'], ['mobilidade', 'urban*', 'cidade*', 'transito']]]] },
    { chaves: ['populis*', 'demagog*', 'totalitar*', 'propaganda politica'], buscas: [['Livro A Revolução dos Bichos', [['revolucao dos bichos']]], ['Livro 1984 George Orwell', [['1984'], ['orwell']]]] },
    { chaves: ['democracia', 'ditadura', 'autoritar*', 'golpe*', 'eleic*'], buscas: [['Como as Democracias Morrem', [['democracias morrem']]]] },
    { chaves: ['inflacao', 'banco central', 'taxa selic', 'selic', 'pib', 'recessao', 'economia brasileira'], buscas: [['Livro economia brasileira', [['livro'], ['economia', 'economic*']]], ['Economia Numa Única Lição', [['unica licao']]]] },
    { chaves: ['keynes', 'keynesian*'], buscas: [['Teoria Geral do Emprego do Juro e da Moeda Keynes', [['keynes']]]] },
    { chaves: ['industrializ*', 'desindustrializ*', 'desenvolvimentis*', 'politica industrial', 'protecionis*'], buscas: [['Chutando a Escada Ha-Joon Chang', [['chutando a escada']]], ['Livro desenvolvimento econômico', [['livro'], ['desenvolviment*', 'industrializ*']]]] },
    { chaves: ['terapia de choque', 'isabella weber', 'isabela weber'], buscas: [['Como a China Escapou da Terapia de Choque', [['terapia de choque']]]] },
    { chaves: ['bitcoin', 'cripto*', 'blockchain'], buscas: [['Livro bitcoin', [['bitcoin', 'cripto*']]]] },
    { chaves: ['china', 'chines*', 'xi jinping'], buscas: [['Livro China', [['livro'], ['china', 'chines*']]]] },
    { chaves: ['russia', 'putin', 'ucrania'], buscas: [['Livro Rússia Putin', [['livro'], ['russia', 'putin']]]] },
    { chaves: ['judeu*', 'judia*', 'judaismo', 'judaic*', 'sionis*', 'holocausto', 'antissemit*', 'antisemit*'], buscas: [['Livro história do povo judeu', [['livro'], ['judeu*', 'judaismo', 'judaic*', 'judia*']]], ['Livro sionismo', [['livro'], ['sionis*']]], ['O Diário de Anne Frank', [['anne frank']]]] },
    { chaves: ['israel', 'palestin*', 'gaza', 'hamas', 'oriente medio'], buscas: [['Livro Oriente Médio', [['livro'], ['oriente medio', 'israel', 'palestin*']]], ['Livro Palestina', [['livro'], ['palestin*', 'gaza']]]] },
    { chaves: ['estados unidos', 'eua', 'trump', 'americano*'], buscas: [['Livro Estados Unidos história', [['livro'], ['estados unidos', 'america*']]]] },
    { chaves: ['escola*', 'educacao', 'ensino', 'universidade*', 'faculdade*'], buscas: [['Livro educação no Brasil', [['livro'], ['educac*', 'ensino', 'escola']]]] },
    { chaves: ['ansiedade', 'depressao', 'fazer terapia', 'faco terapia', 'terapeuta*', 'psicolog*', 'saude mental', 'burnout'], buscas: [['Livro ansiedade', [['livro'], ['ansiedade', 'mente', 'emoc*']]]] },
    { chaves: ['filosof*', 'nietzsche', 'platao', 'aristoteles', 'socrates', 'estoic*', 'seneca'], buscas: [['Livro filosofia', [['livro'], ['filosof*', 'estoic*']]], ['Meditações Marco Aurélio', [['meditacoes'], ['marco aurelio']]]] },
    { chaves: ['biblia', 'igreja*', 'jesus', 'fe crista'], buscas: [['Bíblia Sagrada', [['biblia']]]] },
    { chaves: ['impressora 3d', 'impressoras 3d', 'impressao 3d', 'filamento*'], buscas: [['Impressora 3D', [['impressora'], ['3d']], ['caneta']], ['Filamento PLA', [['filamento']]]] },
    { chaves: ['redes sociais', 'rede social', 'tiktok', 'vicio em tela', 'vicio no celular', 'dopamina'], buscas: [['Livro Nação Dopamina', [['dopamina']]], ['Livro vício em redes sociais', [['livro'], ['redes sociais', 'digital', 'celular']]]] },
    // 16/12: o corte do El Gato fala "Craude"/Claude/Grok (live "Usuários de Craude", 17/12)
    { chaves: ['inteligencia artificial', 'chatgpt', 'claude', 'craude', 'grok', 'robo*', 'automacao'], buscas: [['Livro inteligência artificial', [['livro'], ['inteligencia artificial', 'ia']]]] },
    { chaves: ['videogame*', 'playstation', 'xbox', 'nintendo', 'ps5'], buscas: [['Controle PS5 DualSense', [['dualsense', 'controle']]], ['Headset gamer', [['headset']]]] },
    { chaves: ['nutric*', 'nutricionist*', 'gordura*', 'carboidrat*', 'insulina', 'jejum', 'acucar', 'low carb', 'cetogenic*', 'keto', 'emagrec*', 'obesidade', 'glicose', 'diabet*', 'colesterol', 'trigo', 'gluten'], buscas: [['Livro nutrição', [['livro'], ['nutric*', 'alimenta*', 'dieta*']]], ['Livro low carb', [['livro'], ['low carb', 'cetogenic*', 'carboidrat*']]], ['Livro jejum intermitente', [['livro'], ['jejum']]], ['Barriga de Trigo William Davis', [['barriga de trigo']]]] },
    { chaves: ['cortisol', 'hormoni*', 'testosteron*', 'estrogeni*', 'tireoide', 'endocrin*', 'menopausa', 'reposicao hormonal'], buscas: [['Livro hormônios', [['livro'], ['hormoni*', 'endocrin*', 'cortisol', 'tireoide']]], ['Livro saúde hormonal', [['livro'], ['hormon*', 'saude']]]] },
    { chaves: ['exame* de sangue', 'exames', 'check-up', 'checkup', 'hemograma', 'laboratori*'], buscas: [['Livro exames laboratoriais', [['livro', 'manual', 'guia'], ['exame*', 'laboratori*']]], ['Medidor de pressão digital', [['medidor', 'aparelho', 'monitor'], ['pressao']]]] },
    { chaves: ['caneta* emagrec*', 'caneta* de emagrec*', 'canetinha* emagrec*', 'ozempic', 'mounjaro', 'semaglutida', 'tirzepatida', 'wegovy', 'emagrec*', 'obesidade'], buscas: [['Livro emagrecimento', [['livro'], ['emagrec*', 'obesidade', 'peso']]], ['Balança de bioimpedância', [['balanca'], ['bioimpedancia', 'corporal']]]] },
    { chaves: ['vitamina*', 'suplement*', 'magnesio', 'omega 3', 'zinco'], buscas: [['Vitamina D3', [['vitamina d']]], ['Magnésio suplemento', [['magnesio']]], ['Ômega 3', [['omega']]]] },
    { chaves: ['academia', 'treino*', 'musculacao', 'dieta*', 'whey', 'creatina'], buscas: [['Creatina', [['creatina']]], ['Whey protein', [['whey']]]] },
    // 1.23.7: criação de galinha no sítio (Mascka/Balestrin: "galinha" 70× num corte só)
    { chaves: ['galinha*', 'galinheiro*', 'pintinho*', 'ovos caipira', 'chocar', 'granja*', 'codorna*'], buscas: [['Chocadeira de ovos', [['chocadeira']]], ['Comedouro para galinha', [['comedouro', 'bebedouro'], ['galinha*', 'ave', 'aves', 'frango*', 'pintinho*']]]] },
    { chaves: ['guerra mundial', 'nazis*', 'hitler', 'segunda guerra'], buscas: [['Livro Segunda Guerra Mundial', [['livro'], ['segunda guerra', 'guerra mundial']]]] },
    { chaves: ['crime*', 'faccao', 'faccoes', 'pcc', 'comando vermelho', 'trafic*', 'seguranca publica'], buscas: [['Livro crime organizado', [['livro'], ['crime', 'faccao', 'pcc', 'trafico']]]] },
  ];
  // AUTORES FAMOSOS: basta o nome ser falado UMA vez no corte para o livro principal entrar na lista.
  // (nome inteiro ou sobrenome que não confunde; "Hamilton" sozinho seria o piloto, por isso "alexander hamilton")
  const AUTORES = [
    { nome: 'Keynes', chaves: ['keynes'], busca: 'Teoria Geral do Emprego do Juro e da Moeda Keynes', exige: [['keynes']] },
    { nome: 'Karl Marx', chaves: ['karl marx', 'marx'], busca: 'O Capital Karl Marx', exige: [['marx']] },
    { nome: 'Adam Smith', chaves: ['adam smith'], busca: 'A Riqueza das Nações Adam Smith', exige: [['riqueza das nacoes', 'adam smith']] },
    { nome: 'Celso Furtado', chaves: ['celso furtado'], busca: 'Formação Econômica do Brasil Celso Furtado', exige: [['furtado']] },
    { nome: 'Piketty', chaves: ['piketty', 'pikety', 'picket'], busca: 'O Capital no Século XXI Piketty', exige: [['piketty']] },
    { nome: 'Hayek', chaves: ['hayek'], busca: 'O Caminho da Servidão Hayek', exige: [['caminho da servidao', 'hayek']] },
    { nome: 'Mises', chaves: ['mises', 'von mises'], busca: 'As Seis Lições Mises', exige: [['mises']] },
    { nome: 'Milton Friedman', chaves: ['milton friedman', 'friedman'], busca: 'Capitalismo e Liberdade Milton Friedman', exige: [['friedman']] },
    { nome: 'Ha-Joon Chang', chaves: ['ha joon chang', 'joon chang'], busca: 'Chutando a Escada Ha-Joon Chang', exige: [['chutando a escada', 'ha joon', 'chang']] },
    { nome: 'Alexander Hamilton', chaves: ['alexander hamilton'], busca: 'O Federalista Hamilton', exige: [['federalista']] },
    { nome: 'Giovanni Arrighi', chaves: ['arrighi', 'giovanni arrigo'], busca: 'O Longo Século XX Arrighi', exige: [['longo seculo']] },
    { nome: 'Maquiavel', chaves: ['maquiavel'], busca: 'O Príncipe Maquiavel', exige: [['principe'], ['maquiavel']] },
    { nome: 'Sun Tzu', chaves: ['sun tzu'], busca: 'A Arte da Guerra Sun Tzu', exige: [['arte da guerra']] },
    { nome: 'Nietzsche', chaves: ['nietzsche', 'nietzche', 'nitche'], busca: 'Assim Falou Zaratustra Nietzsche', exige: [['nietzsche', 'zaratustra']] },
    { nome: 'Platão', chaves: ['platao'], busca: 'A República Platão', exige: [['platao']] },
    { nome: 'Aristóteles', chaves: ['aristoteles'], busca: 'Ética a Nicômaco Aristóteles', exige: [['aristoteles']] },
    { nome: 'Marco Aurélio', chaves: ['marco aurelio'], busca: 'Meditações Marco Aurélio', exige: [['meditacoes']] },
    { nome: 'Sêneca', chaves: ['seneca'], busca: 'Sobre a Brevidade da Vida Sêneca', exige: [['seneca']] },
    { nome: 'Dostoiévski', chaves: ['dostoievski', 'dostoiewski', 'dostoyevsky'], busca: 'Crime e Castigo Dostoiévski', exige: [['crime e castigo']] },
    { nome: 'George Orwell', chaves: ['orwell'], busca: '1984 George Orwell', exige: [['orwell']] },
    { nome: 'Yuval Harari', chaves: ['harari'], busca: 'Sapiens Yuval Noah Harari', exige: [['sapiens']] },
    { nome: 'Olavo de Carvalho', chaves: ['olavo de carvalho'], busca: 'O Mínimo que Você Precisa Saber para Não Ser um Idiota', exige: [['olavo']] },
    { nome: 'Gilberto Freyre', chaves: ['gilberto freyre', 'freyre'], busca: 'Casa-Grande e Senzala Gilberto Freyre', exige: [['casa grande', 'casa-grande']] },
    { nome: 'Sérgio Buarque', chaves: ['sergio buarque'], busca: 'Raízes do Brasil Sérgio Buarque de Holanda', exige: [['raizes do brasil']] },
    { nome: 'Darcy Ribeiro', chaves: ['darcy ribeiro'], busca: 'O Povo Brasileiro Darcy Ribeiro', exige: [['povo brasileiro']] },
    { nome: 'Raymundo Faoro', chaves: ['faoro'], busca: 'Os Donos do Poder Raymundo Faoro', exige: [['donos do poder']] },
    { nome: 'Thomas Sowell', chaves: ['sowell'], busca: 'Thomas Sowell livro', exige: [['sowell']] },
    { nome: 'Jordan Peterson', chaves: ['jordan peterson'], busca: '12 Regras para a Vida Jordan Peterson', exige: [['regras para a vida']] },
    { nome: 'Napoleon Hill', chaves: ['napoleon hill'], busca: 'Mais Esperto que o Diabo Napoleon Hill', exige: [['napoleon hill', 'esperto que o diabo']] },
    { nome: 'Kiyosaki', chaves: ['kiyosaki', 'pai rico'], busca: 'Pai Rico Pai Pobre', exige: [['pai rico']] },
    { nome: 'Freud', chaves: ['freud'], busca: 'A Interpretação dos Sonhos Freud', exige: [['freud']] },
    { nome: 'Carl Jung', chaves: ['carl jung'], busca: 'O Homem e Seus Símbolos Jung', exige: [['jung']] },
    { nome: 'Bauman', chaves: ['bauman'], busca: 'Modernidade Líquida Bauman', exige: [['modernidade liquida']] },
    { nome: 'Foucault', chaves: ['foucault', 'foucalt'], busca: 'Vigiar e Punir Foucault', exige: [['vigiar e punir']] },
    { nome: 'Paulo Freire', chaves: ['paulo freire'], busca: 'Pedagogia do Oprimido Paulo Freire', exige: [['pedagogia do oprimido']] },
    { nome: 'Machado de Assis', chaves: ['machado de assis'], busca: 'Dom Casmurro Machado de Assis', exige: [['dom casmurro']] },
    { nome: 'Kafka', chaves: ['kafka'], busca: 'A Metamorfose Kafka', exige: [['metamorfose']] },
    { nome: 'Tolkien', chaves: ['tolkien'], busca: 'O Senhor dos Anéis Tolkien', exige: [['senhor dos aneis']] },
    { nome: 'Stephen Hawking', chaves: ['hawking'], busca: 'Uma Breve História do Tempo Hawking', exige: [['breve historia do tempo']] },
    { nome: 'Carl Sagan', chaves: ['carl sagan', 'sagan'], busca: 'Cosmos Carl Sagan', exige: [['sagan']] },
    { nome: 'Darwin', chaves: ['darwin'], busca: 'A Origem das Espécies Darwin', exige: [['origem das especies']] },
  ];
  // JOGOS E CONSOLES falados no corte (ou no título): o próprio jogo/console vira produto, sem exigir "livro".
  // (04/12: corte "IGOR cobra GTA 6 no PC" falou GTA 15 vezes e Zelda 4, e não saiu nenhum produto de jogo)
  // Em jogo de sucesso, camiseta, quadro e cartão da PlayStation Store também vendem (visto nos canais de games).
  const RECUSA_JOGO = ['capa', 'capinha', 'adesivo', 'skin', 'pelicula', 'case', 'chaveiro', 'caneca', 'bolsa', 'protetor', 'suporte'];
  const CARTAO_PSN = ['Cartão PlayStation Store', [['playstation store', 'psn', 'playstation network'], ['cartao', 'gift', 'credito', 'presente', 'recarga']]];
  const JOGOS = [
    { nome: 'GTA 6', chaves: ['gta', 'gta 6', 'gta vi', 'gta seis', 'grand theft auto'], personagens: ['jason', 'lucia', 'leonida'], buscas: [['GTA VI PS5', [['gta', 'grand theft auto'], ['vi', '6']], [...RECUSA_JOGO, 'camiseta', 'camisa', 'quadro', 'poster']], ['Camiseta GTA VI', [['gta', 'grand theft auto'], ['camiseta', 'camisa']]], ['Quadro GTA 6', [['gta', 'grand theft auto'], ['quadro', 'poster', 'placa']]], CARTAO_PSN] },
    { nome: 'GTA 5', chaves: ['gta 5', 'gta v', 'gta cinco'], buscas: [['GTA V', [['gta', 'grand theft auto'], ['v', '5']], RECUSA_JOGO]] },
    { nome: 'Zelda', chaves: ['zelda', 'ocarina of time', 'tears of the kingdom', 'breath of the wild'], buscas: [['Zelda Nintendo Switch', [['zelda']], RECUSA_JOGO]] },
    { nome: 'Nintendo Switch', chaves: ['nintendo switch', 'switch 2', 'switch dois'], buscas: [['Nintendo Switch 2', [['nintendo'], ['switch']], [...RECUSA_JOGO, 'controle', 'carregador', 'cartao de memoria']]] },
    { nome: 'Super Mario', chaves: ['super mario', 'mario kart', 'mario bros', 'mario odyssey'], buscas: [['Super Mario Nintendo Switch', [['mario']], RECUSA_JOGO]] },
    { nome: 'Pokémon', chaves: ['pokemon'], buscas: [['Pokémon Nintendo Switch', [['pokemon']], RECUSA_JOGO]] },
    { nome: 'Minecraft', chaves: ['minecraft'], buscas: [['Minecraft', [['minecraft']], ['adesivo', 'capinha', 'pelicula']]] },
    { nome: 'Fortnite', chaves: ['fortnite'], buscas: [['Fortnite', [['fortnite']], ['adesivo', 'capinha', 'pelicula']]] },
    { nome: 'Red Dead Redemption', chaves: ['red dead', 'redemption'], buscas: [['Red Dead Redemption 2', [['red dead']], RECUSA_JOGO]] },
    { nome: 'God of War', chaves: ['god of war', 'kratos'], buscas: [['God of War PS5', [['god of war']], RECUSA_JOGO]] },
    { nome: 'The Last of Us', chaves: ['the last of us', 'last of us'], buscas: [['The Last of Us', [['last of us']], RECUSA_JOGO]] },
    { nome: 'Call of Duty', chaves: ['call of duty'], buscas: [['Call of Duty', [['call of duty']], RECUSA_JOGO]] },
    { nome: 'EA FC', chaves: ['ea fc', 'fc 26', 'fc 25', 'ea sports fc'], buscas: [['EA Sports FC 26', [['ea sports', 'fc 26', 'fc26']], RECUSA_JOGO]] },
    { nome: 'Elden Ring', chaves: ['elden ring'], buscas: [['Elden Ring', [['elden ring']], RECUSA_JOGO]] },
    { nome: 'Resident Evil', chaves: ['resident evil'], buscas: [['Resident Evil', [['resident evil']], RECUSA_JOGO]] },
    { nome: 'Cyberpunk', chaves: ['cyberpunk'], buscas: [['Cyberpunk 2077', [['cyberpunk']], RECUSA_JOGO]] },
    { nome: 'Hollow Knight', chaves: ['hollow knight', 'silksong'], buscas: [['Hollow Knight', [['hollow knight']], RECUSA_JOGO]] },
    { nome: 'Mortal Kombat', chaves: ['mortal kombat'], buscas: [['Mortal Kombat', [['mortal kombat']], RECUSA_JOGO]] },
    { nome: 'Street Fighter', chaves: ['street fighter'], buscas: [['Street Fighter 6', [['street fighter']], RECUSA_JOGO]] },
    { nome: 'Gran Turismo', chaves: ['gran turismo'], buscas: [['Gran Turismo 7', [['gran turismo']], RECUSA_JOGO]] },
    { nome: 'Assassin\'s Creed', chaves: ['assassins creed', 'assassin s creed'], buscas: [['Assassin\'s Creed', [['assassin*'], ['creed']], RECUSA_JOGO]] },
    { nome: 'Hogwarts Legacy', chaves: ['hogwarts legacy'], buscas: [['Hogwarts Legacy', [['hogwarts']], RECUSA_JOGO]] },
    { nome: 'Tetris', chaves: ['tetris'], buscas: [['Tetris', [['tetris']], ['adesivo', 'capinha']]] },
    { nome: 'PS5 Pro', chaves: ['ps5 pro', 'playstation 5 pro', 'play 5 pro'], buscas: [['PS5 Pro', [['ps5', 'playstation 5'], ['pro']], [...RECUSA_JOGO, 'controle', 'headset']]] },
    { nome: 'Xbox', chaves: ['xbox'], buscas: [['Console Xbox Series', [['xbox'], ['series', 'console']], [...RECUSA_JOGO, 'controle', 'headset', 'cartao']]] },
    { nome: 'Steam Deck', chaves: ['steam deck'], buscas: [['Steam Deck', [['steam deck']], RECUSA_JOGO]] },
  ];
  // até 5 jogos, o mais falado primeiro. Precisa estar no TÍTULO ou ser falado pelo menos 2 vezes
  // (um "tá no GTA 6?" de passagem num corte sobre música não vira produto de GTA).
  function jogosDaFala(titulo, fala, segs) {
    if (!titulo && !fala) return [];
    // conta cada vez uma só: "gta 6" já conta como "gta" (senão um "GTA 6" valia por dois)
    const contar = (texto, chaves) => frequencia(texto, chaves.filter(k => !chaves.some(k2 => k2 !== k && (k + ' ').startsWith(k2 + ' '))));
    return JOGOS.map(j => ({ ...j, n: contar(fala || '', j.chaves), noTitulo: contar(titulo || '', j.chaves) > 0 }))
      .filter(j => j.noTitulo || j.n >= 2)
      .sort((x, y) => (y.noTitulo - x.noTitulo) || (y.n - x.n)).slice(0, 5).map(j => ({ ...j, tempo: momentoNaFala(segs || [], j.chaves) }));
  }
  function autoresDaFala(texto, segs) {
    if (!texto) return [];
    return AUTORES.map(a => ({ ...a, n: frequencia(texto, a.chaves) })).filter(a => a.n > 0)
      .sort((x, y) => y.n - x.n).slice(0, 5).map(a => ({ ...a, tempo: momentoNaFala(segs || [], a.chaves) }));
  }
  // PROPAGANDA não conta como assunto (a cadeira gamer do patrocinador virava produto, "Black Friday do grupão" virava busca).
  // Fim do corte: corta 2 trechos antes da primeira chamada (últimos 25%). Meio do corte: tira a chamada e 2 trechos de cada lado.
  const PROPAGANDA_FIM = /\b(qr ?code|cupom|cupons|link na descri|patrocin|parceir[oa]s? do (canal|flow|programa)|acesse|acessa esse|use o c[oó]digo|black friday|desconto|frete gr[aá]tis)/i;
  const PROPAGANDA_MEIO = /\b(qr ?code|cupom|cupons|link na descri|patrocin|use o c[oó]digo|black friday|grup[aã]o do flow)/i;
  function semPropaganda(segs) {
    if (!segs || !segs.length) return segs || [];
    const fim = segs[segs.length - 1].ini || 0;
    const corte = segs.findIndex(sg => sg.ini >= fim * 0.75 && PROPAGANDA_FIM.test(sg.texto));
    const out = corte > 0 ? segs.slice(0, Math.max(1, corte - 2)) : segs.slice();
    const tirar = new Set();
    out.forEach((sg, i) => { if (PROPAGANDA_MEIO.test(sg.texto)) for (let k = i - 2; k <= i + 2; k++) tirar.add(k); });
    const limpo = tirar.size ? out.filter((_, i) => !tirar.has(i)) : out;
    return limpo.length ? limpo : out;
  }
  const FRASE_VAZIAS = new Set(('pela pelo pelas pelos modo geral area dela dele deles delas toda todo vez vezes jeito forma fala falar ' +
    'sobre assim aqui isso essa esse cara caras irmao velho mano galera tipo onde quando porque entao mesmo mesma deus ceu').split(' '));
  // palavrão e xingamento não viram busca ("livro segue de otário")
  const PALAVROES = new Set('otario otarios otaria idiota idiotas burro burros burra imbecil imbecis babaca babacas merda merdas porra caralho foda fodase foder puta putas cacete bosta'.split(' '));
  // Frase de enchimento: tem número, tempo, verbo comum ou propaganda ("dois minutos", "consegue parar", "black friday")
  const PALAVRAS_ENCHIMENTO = new Set(('um uma dois duas tres quatro cinco seis sete oito nove dez onze doze vinte trinta cem mil milhao milhoes bilhao ' +
    'minuto minutos segundo segundos hora horas dia dias ano anos mes meses semana semanas vez vezes ponto vista ' +
    'consegue conseguir consegui parar fazer falar ficar dizer pegar botar colocar comprar pagar ganhar perder chegar passar deixar querer ' +
    'gostar achar pensar saber entender olhar vamos vai vou pode posso tava estava ta tem tinha pras pros black friday cupom desconto codigo link').split(' '));
  const ehFraseVazia = frase => norm(frase).split(' ').some(w => PALAVRAS_ENCHIMENTO.has(w) || /^\d+$/.test(w));
  // Expressões repetidas na fala ("mercado de capitais", "recuperação judicial"), sem dicionário.
  function expressoesDaFala(texto) {
    const ws = norm(texto).split(' ');
    const cont = new Map();
    const forte = w => w && w.length >= 4 && !/\d/.test(w) && !VAZIAS.has(w) && !FALA_VAZIAS.has(w) && !FRASE_VAZIAS.has(w) && !PALAVROES.has(w);
    const liga = w => /^(de|da|do|dos|das)$/.test(w);
    const soma = k => cont.set(k, (cont.get(k) || 0) + 1);
    for (let i = 0; i < ws.length - 1; i++) {
      if (!forte(ws[i])) continue;
      // "a b", "a de b", "a de b de c" ("criação do estado de israel")
      let j = i + 1, partes = [ws[i]];
      for (let n = 0; n < 2 && j < ws.length; n++) {
        if (forte(ws[j])) { partes = [...partes, ws[j]]; j += 1; }
        else if (liga(ws[j]) && forte(ws[j + 1])) { partes = [...partes, ws[j], ws[j + 1]]; j += 2; }
        else break;
        if (new Set(partes.filter(w => !liga(w))).size === partes.filter(w => !liga(w)).length) soma(partes.join(' '));
      }
    }
    let lista = [...cont].filter(([, n]) => n >= 2).map(([k, n]) => ({ frase: k, n }));
    // expressão curta dentro de uma maior que aparece quase o mesmo tanto: fica só a maior
    lista = lista.filter(x => !lista.some(y => y !== x && y.frase.length > x.frase.length && (' ' + y.frase + ' ').includes(' ' + x.frase + ' ') && y.n >= x.n * 0.6));
    return lista.sort((x, y) => (y.n * y.frase.split(' ').length) - (x.n * x.frase.split(' ').length));
  }
  function assuntosDaFala(segs, titulo) {
    const limpos = semPropaganda(segs);
    if (!limpos.length) return [];
    const texto = limpos.map(x => x.texto).join(' ');
    // VÍDEO LONGO (episódio inteiro, live depois de terminar): em 1 hora, falar "China" 2 vezes é conversa de
    // passagem, não assunto (12/12: o vídeo de carro do Akita sugeriu livro sobre a China, história dos EUA e
    // controle de tração). Passou de 20 min, o assunto tem de aparecer na proporção: 1 vez a cada 4 minutos.
    const minutos = ((limpos[limpos.length - 1].ini || 0) - (limpos[0].ini || 0)) / 60;
    const minimo = minutos > 20 ? Math.ceil(minutos / 4) : 0;
    const out = [];
    for (const e of MAPA_FALA) {
      const n = frequencia(texto, e.chaves);
      // assunto só vale com 2 palavras-chave DIFERENTES ou falado 3 vezes ("meu Deus" 2× não é corte de Bíblia)
      const distintas = n >= 2 ? e.chaves.filter(k => frequencia(texto, [k]) > 0).length : 0;
      if ((n >= 3 || (n >= 2 && distintas >= 2)) && n >= minimo && !soDePassagem(limpos, e.chaves, minutos, titulo)) out.push({ n, buscas: e.buscas, chaves: e.chaves, tempo: momentoNaFala(limpos, e.chaves) });
    }
    out.sort((a, b) => b.n - a.n);
    const cobertas = out.flatMap(o => o.chaves);
    // expressões repetidas (3+ vezes) que o dicionário não cobre viram "livro <expressão>" — sempre com "livro" exigido
    // e com as palavras INTEIRAS; frase de enchimento ("dois minutos", "consegue parar", "ponto de vista") fica de fora
    // 16/12: nome completo de pessoa comum ("Paulo Henrique Costa", ex-presidente do BRB) não tem livro: "livro paulo henrique costa"
    // dava "Nenhum resultado" no Studio e deixava o painel com "faltam 1". Dois primeiros nomes seguidos + sobrenome = pessoa.
    const nomeDePessoa = f => { const w = f.split(' '); return w.length >= 3 && PRIMEIROS_NOMES.has(w[0]) && PRIMEIROS_NOMES.has(w[1]); };
    const extras = expressoesDaFala(texto).filter(x => x.n >= Math.max(3, minimo) && !ehFraseVazia(x.frase) && !nomeDePessoa(x.frase) && !cobertas.some(c => norm(c.replace(/\*/g, '')) === x.frase) && !soDePassagem(limpos, [x.frase], minutos, titulo)).slice(0, 3).map(x => {
      const fortes = palavrasFortes(x.frase);
      return { n: x.n, expressao: true, chaves: [x.frase], tempo: momentoNaFala(limpos, [x.frase]), buscas: [[(/^livros? /.test(x.frase) ? '' : 'livro ') + x.frase, [['livro', 'livros'], ...fortes.map(w => [w, w + 's'])]]] };
    });
    return [...extras, ...out.slice(0, 8)];
  }

  // ====================================================================================
  //  LÓGICA (sem IA: só comparação de palavras)
  // ====================================================================================

  const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

  // termo com * = "palavra que começa com". Vale em qualquer palavra da expressão: 'caneta* emagrec*' acha
  // "canetas emagrecedoras" (antes o * do meio era ignorado e 'pequena* empresa*' nunca achava nada).
  const _reTermo = new Map();
  function reTermo(termo) {
    if (_reTermo.has(termo)) return _reTermo.get(termo);
    const partes = String(termo || '').trim().split(/\s+/).map(tk => {
      const pref = tk.endsWith('*'), b = norm(pref ? tk.slice(0, -1) : tk);
      return b ? b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (pref ? '[a-z0-9]*' : '') : '';
    }).filter(Boolean);
    const re = partes.length ? new RegExp(' ' + partes.join(' ') + '(?= )', 'g') : null;
    _reTermo.set(termo, re);
    return re;
  }
  function tem(texto, termo) {
    const re = reTermo(termo);
    if (!re) return false;
    re.lastIndex = 0;
    return re.test(' ' + norm(texto) + ' ');
  }
  const temAlgum = (texto, termos) => termos.some(x => tem(texto, x));
  const contar = (texto, termos) => termos.reduce((n, x) => n + (tem(texto, x) ? 1 : 0), 0);

  // Tira da descrição as linhas fixas do canal ("VIRE MEMBRO", links etc.)
  function limparDescricao(desc) {
    return String(desc || '').split(/\r?\n/)
      .filter(l => !/vire membro|assista completo|https?:\/\/|~{3,}|@flowpodcast/i.test(l))
      .join('\n');
  }

  function linkEpisodio(desc) {
    const texto = String(desc || '');
    const depois = texto.split(/assista completo/i)[1] || '';
    const achar = s => {
      const m = s.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:live\/|watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      return m ? m[1] : null;
    };
    return achar(depois) || achar(texto.replace(/youtube\.com\/@[^\s]+/g, ''));
  }

  // Títulos reais do episódio inteiro no canal do Flow:
  //   "PROFESSOR HOC - Flow #669"
  //   "DRIFT NO JAPÃO [com Gui AvantGarde + Igor BRclub + Fiuk] - Flow #667"
  //   "DR. TONTURA + DILERA + REPÓRTER TOURETTE - Special Talks"
  // Daqui saem os nomes dos convidados, seja quem for.
  function nomesDoEpisodio(tituloEp) {
    const t = String(tituloEp || '').trim();
    if (!t) return { nomes: [], tema: '', apelidos: {} };
    let parte = '', tema = '';
    const apelidos = {};
    const col = t.match(/[\[(]\s*(?:com|c\/|feat\.?|ft\.?)\s+([^\])]+)[\])]/i);
    if (col) { parte = col[1]; tema = t.slice(0, col.index).trim(); }
    else if (/^([^\[(]{3,40})\s*[\[(]([^\])]{3,40})[\])]\s*[-–|]/.test(t)) {
      // "RAUL SENA [INVESTIDOR SARDINHA] - Flow #673": nome + apelido
      const m = t.match(/^([^\[(]{3,40})\s*[\[(]([^\])]{3,40})[\])]/);
      parte = m[1].trim(); apelidos[norm(m[1])] = m[2].trim();
    }
    else {
      const corte = t.search(/\s[-–|]\s(?=[^-–|]*$)/); // último " - " ou " | "
      parte = corte > 0 ? t.slice(0, corte) : t;
      const pedacos = parte.split(/\s*(?:\+|&|,|\se\s)\s*/i);
      const pareceNomes = pedacos.length > 1 ? pedacos.every(x => x.trim().split(/\s+/).length <= 4) : parte.split(/\s+/).length <= 4;
      if (!pareceNomes) { tema = parte; parte = ''; }
    }
    const nomes = parte.split(/\s*(?:\+|&|,|\se\s)\s*/i).map(n => n.replace(/[\[\]()]/g, '').trim())
      .filter(n => n.length >= 2 && n.split(/\s+/).length <= 5 && !APRESENTADORES.includes(norm(n)) && !/^flow\b/i.test(n) && !/^(jornal especial|jornal|especial|pcd show|pcd|special talks)$/.test(norm(n)));
    return { nomes: [...new Set(nomes)].slice(0, 4), tema, apelidos };
  }
  const nomeDoEpisodio = t => nomesDoEpisodio(t).nomes[0] || null;
  // título de EPISÓDIO inteiro, não de corte ("DANIEL LOPEZ - Flow #622", "X + Y - Special Talks"): é o caso da live
  // depois de terminar (pós-live), que não tem o "ASSISTA COMPLETO" na descrição
  const pareceEpisodio = t => { const s = String(t || '').trim(); return /\s[-–|]\s*[^-–|]*#\s*\d{1,4}\s*$/.test(s) || /\s[-–|]\s*special talks\s*$/i.test(s); };

  // "EDU FALASCHI" -> "Edu Falaschi" (para procurar na Wikipédia)
  const titulo1 = n => n.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, m => m.toLowerCase());

  function lerExtras(textoExtras) {
    // Formato, uma linha por convidado:  Nome = busca 1; busca 2; busca 3
    return String(textoExtras || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && l.includes('=')).map(l => {
      const [nome, resto] = l.split('=');
      const buscas = resto.split(';').map(s => s.trim()).filter(Boolean);
      const n = norm(nome);
      return { nome: nome.trim(), apelidos: [n], buscas: buscas.length ? buscas : [nome.trim()], exige: [n], temas: [], extra: true, exigePorBusca: true };
    }).filter(c => c.apelidos[0]);
  }

  function detectar({ titulo, descricao, tags, tituloEpisodio, extras, wiki, transcricao, segs }) {
    const desc = limparDescricao(descricao);
    // a fala SEM a propaganda é o que conta para assunto, palavras mais faladas, autores e aprovados
    const segsLimpos = segs ? semPropaganda(segs) : [];
    const falaLimpa = segsLimpos.length ? segsLimpos.map(s => s.texto).join(' ') : (transcricao || '');
    // convidado extra com o mesmo nome de um da lista: junta as buscas dos dois
    const todos = CONVIDADOS.map(c => ({ ...c }));
    for (const x of lerExtras(extras)) {
      const igual = todos.find(c => norm(c.nome) === norm(x.nome));
      if (igual) igual.extrasBuscas = x.buscas; else todos.unshift(x);
    }
    const textoWiki = Object.values(wiki || {}).join(' \n ');
    const fontesNomes = [[titulo, 3], [tituloEpisodio, 3], [desc, 1], [(tags || []).join(' , '), 1]];
    // a descrição do Flow é quase toda patrocínio ("Aprenda IA…", "Black Friday"), então não conta para o assunto
    // o assunto do CORTE manda; o episódio inteiro só ajuda quando o corte não diz nada
    const fontes = [[titulo, 4], [tituloEpisodio, 1], [(tags || []).join(' , '), 1]];
    const convidados = [];
    // nomes do episódio sem "Dr.", "Prof." etc. ("DR. RENAN BOTELHO" → "Renan Botelho")
    const semTitulo = n => String(n || '').replace(/^\s*(dr|dra|doutor|doutora|prof|profa|professor|professora|general|coronel|pastor|padre)\.?\s+/i, '').trim();
    const nomesEp = nomesDoEpisodio(tituloEpisodio).nomes.map(n => norm(semTitulo(n)));
    for (const c of todos) {
      // apelido de UMA palavra ("renan") não vale se o episódio é de outra pessoa com esse nome ("Renan Botelho")
      const outroComMesmoNome = w => nomesEp.some(ne => ne.split(' ').includes(w) && !c.apelidos.some(a => a.includes(' ') && tem(ne, a)) && ne.split(' ').length > 1);
      const apelidosOk = c.apelidos.filter(a => a.includes(' ') || !outroComMesmoNome(a));
      if (!apelidosOk.length) continue;
      let pontos = 0;
      for (const [txt, peso] of fontesNomes) if (txt && temAlgum(txt, apelidosOk)) pontos += peso;
      if (pontos > 0 && !convidados.some(x => x.nome === c.nome)) convidados.push({ ...c, pontos });
    }
    // QUALQUER convidado: nomes tirados do título do episódio, mesmo que não estejam na lista
    const ep = nomesDoEpisodio(tituloEpisodio);
    for (const nomeEp of ep.nomes.map(semTitulo)) {
      if (convidados.some(c => temAlgum(nomeEp, c.apelidos) || tem(c.nome, norm(nomeEp)))) continue;
      const n = norm(nomeEp);
      const apelido = ep.apelidos[n];
      const noCorte = tem(titulo, n) || n.split(' ').some(w => w.length >= 3 && !FRACAS.includes(w) && !['dr', 'dra', 'professor', 'prof', 'reporter'].includes(w) && tem(titulo, w)) || (apelido && tem(titulo, norm(apelido)));
      const buscas = [titulo1(nomeEp) + ' livro', titulo1(nomeEp)];
      if (apelido) buscas.push(titulo1(apelido) + ' livro', titulo1(apelido));
      convidados.push({ nome: titulo1(nomeEp) + (apelido ? ' (' + titulo1(apelido) + ')' : ''), apelidos: [n, ...(apelido ? [norm(apelido)] : [])], buscas, exige: [n, ...(apelido ? [norm(apelido)] : [])], temas: [], pontos: noCorte ? 3 : 1, desconhecido: true });
    }
    // convidado tirado do PRÓPRIO CORTE: "NOME SOBRENOME: ..." no título e/ou "vou conversar com o Fulano de Tal" na fala
    for (const nomeCorte of nomesNoCorte(titulo, transcricao)) {
      const n = norm(nomeCorte.nome);
      if (convidados.some(c => temAlgum(n, c.apelidos) || temAlgum(c.nome, [n]))) continue;
      const apelidos = [...new Set([n, ...nomeCorte.outros.map(norm)])];
      convidados.push({ nome: nomeCorte.nome, apelidos, buscas: [nomeCorte.nome + ' livro', nomeCorte.nome], exige: apelidos, temas: [], pontos: 4, desconhecido: true });
    }
    // pessoas famosas citadas no TÍTULO do corte, ou FALADAS 2+ vezes no corte (até 3 pela fala, as mais faladas primeiro).
    // Nome curto ("Flávio") só conta se a palavra de "junto" ("Bolsonaro") também for falada.
    // Conta cada vez que o nome é falado UMA vez só: "Ciro Gomes" não vale 2 (por "ciro gomes" e "ciro"),
    // e "Flávio Bolsonaro" não conta como o Bolsonaro pai (tira os nomes maiores de OUTRA pessoa que contêm o apelido).
    const vezesNaFala = c => {
      if (!falaLimpa) return 0;
      const nomes = [...c.apelidos];
      if (c.curtos && (!c.junto || frequencia(falaLimpa, c.junto) > 0)) nomes.push(...c.curtos);
      const deOutros = CITADOS.filter(o => o !== c).flatMap(o => o.apelidos);
      let n = 0;
      for (const a of nomes) {
        const maiores = deOutros.filter(b => b !== a && !nomes.includes(b) && temAlgum(b, [a]));
        n = Math.max(n, frequencia(falaLimpa, [a]) - frequencia(falaLimpa, maiores));
      }
      return n;
    };
    const naoEConvidado = c => !convidados.some(g => temAlgum(g.nome, c.apelidos));
    const citadosTitulo = CITADOS.filter(c => temAlgum(titulo, c.apelidos) && naoEConvidado(c));
    // (15/12) citado só numa conversa de passagem (Trump 3× em 30 s no começo do corte) não vale
    const minutosCorte = minutosDaFala(segsLimpos);
    const citadosFala = CITADOS.filter(c => !citadosTitulo.includes(c) && naoEConvidado(c)).map(c => ({ c, n: vezesNaFala(c) }))
      .filter(x => x.n >= 2 && !soDePassagem(segsLimpos, x.c.apelidos, minutosCorte, titulo)).sort((a, b) => b.n - a.n).slice(0, 3).map(x => x.c);
    const citados = [...citadosTitulo, ...citadosFala];
    convidados.sort((a, b) => b.pontos - a.pontos);
    const temas = [];
    for (const [id, t] of Object.entries(TEMAS)) {
      let pontos = 0;
      for (const [txt, peso] of fontes) if (txt) pontos += Math.min(2, contar(txt, t.chaves)) * peso;
      if (textoWiki) pontos += Math.min(2, contar(textoWiki, t.chaves)); // profissão do convidado (Wikipédia)
      for (const c of convidados) if ((c.temas || []).includes(id)) pontos += 2; // assunto típico do convidado
      // a fala do corte (legenda automática) conta como assunto DO CORTE
      const noTitulo = contar(titulo || '', t.chaves) > 0;
      let naFala = falaLimpa ? frequencia(falaLimpa, t.chaves) : 0;
      if (naFala && !noTitulo && soDePassagem(segsLimpos, t.chaves, minutosCorte, titulo)) naFala = 0; // papo de passagem (15/12)
      pontos += Math.min(6, naFala);
      const doCorte = noTitulo || naFala >= 3;
      // fora = pontos que NÃO vêm da fala (título, episódio, tags, Wikipédia, convidado)
      if (pontos >= 1) temas.push({ id, nome: t.nome, pontos: pontos + (doCorte ? 10 : 0), doCorte, naFala, noTitulo, fora: pontos - Math.min(6, naFala) });
    }
    // com a fala do corte: assunto que aparece bem menos que o principal não é assunto do corte
    // (um papo de nutrição que fala "governo" 3 vezes não vira corte de política)
    if (transcricao) {
      const topo = Math.max(0, ...temas.map(t => t.naFala));
      for (const t of temas) if (!t.noTitulo && t.doCorte && t.naFala < Math.max(3, topo * 0.4)) { t.doCorte = false; t.pontos -= 10 + Math.min(6, t.naFala); }
    }
    temas.sort((a, b) => b.pontos - a.pontos);
    // se o corte tem assunto claro, os assuntos fracos (só do episódio) ficam de fora
    temas.forEach(t => { if (t.doCorte) t.pontos -= 10; });
    // assunto que NÃO é do corte só vale se vier do episódio (título, tags, convidado…), não de 1–2 palavras soltas
    // na fala: "show" + "discordo" viraram "música" (→ "Ricardinho Acf vinil") e "mundo" + "bola" viraram
    // "futebol" (→ "Álbum Copa do Mundo") num corte sobre comprar carro (07/12)
    const forte = temas.filter(t => t.doCorte || t.fora >= 2);
    if (!forte.length) for (const t of temas) if (t.fora >= 1) forte.push(t);
    // 1.23.7: "legenda" = como a legenda automática escreve o nome ("Mascka" sai "masca"/"máscara"): não vira "livro mascara"
    const nomesConv = convidados.flatMap(c => [...(c.apelidos || []), norm(c.nome), ...(c.legenda || [])]).join(' ').split(' ');
    const nomesCit = citados.flatMap(c => [...c.apelidos, ...(c.curtos || [])]).join(' ').split(' ');
    const temasFinais = forte.slice(0, 3);
    const jaNoAssunto = w => temasFinais.some(t => temAlgum(w, TEMAS[t.id].chaves));
    // com legenda, as palavras mais faladas valem sozinhas (judeu, judaísmo, israel), mesmo que já sejam de um assunto
    const fala = falaLimpa ? palavrasDaFala(falaLimpa, [...nomesConv, ...nomesCit]) : [];
    const doTitulo = palavrasDoTitulo(titulo, [...nomesConv, ...nomesCit]).filter(w => !jaNoAssunto(w));
    // palavras que aparecem no título E na fala vêm primeiro; depois as mais faladas; depois as do título
    const ambos = doTitulo.filter(w => fala.some(f => f.startsWith(w.slice(0, 5))));
    // com legenda: só palavras FALADAS (as do título que ninguém fala, tipo "conflitos", "poderia", ficam de fora)
    const palavras = transcricao && fala.length ? [...new Set([...fala.slice(0, 4), ...ambos])].slice(0, 4) : [...new Set([...ambos, ...fala.slice(0, 3), ...doTitulo])].slice(0, 4);
    return { citados, convidados: convidados.slice(0, 4), temas: temasFinais, palavras, fala, livros: segs ? livrosCitados(semPropaganda(segs)) : [], assuntos: segs ? assuntosDaFala(segs, titulo) : [], falaTexto: falaLimpa, segsFala: segsLimpos, jogos: jogosDaFala(titulo, falaLimpa, segsLimpos) };
  }

  // Transcrição de ARQUIVO (Premiere, programa de transcrição, etc.): .srt, .vtt ou .txt.
  // Com horários ("00:01:02,345 --> 00:01:05,000" ou "00;01;02;10 - 00;01;05;00") cada trecho já vem com o segundo
  // em que é falado; texto puro vira frases com posição proporcional (igual à legenda do YouTube).
  function lerArquivoTranscricao(texto) {
    const r = lerArquivoTranscricao0(texto);
    if (!r) return r;
    // duração do vídeo escrita no arquivo ("Duração: 11:47", do programa de transcrição) e o último segundo falado
    const d = /^\s*Dura[çc][ãa]o\s*:\s*(\d{1,2}(?::\d{2}){1,2})\s*$/im.exec(String(texto || ''));
    if (d) r.duracao = d[1].split(':').map(Number).reduce((n, x) => n * 60 + x, 0);
    if (r.comTempo && r.segs.length) r.ultimaFala = Math.max(...r.segs.map(s => (Number.isFinite(s.fim) && s.fim - s.ini < 60 ? s.fim : s.ini)));
    return r;
  }
  // A transcrição é deste vídeo? Compara com a duração do vídeo aberto no Studio.
  // ok: true (bate), false (é de outro vídeo), null (não dá para saber)
  function conferirDuracao(dados, durVideo) {
    if (!dados || !Number.isFinite(durVideo) || durVideo < 20) return { ok: null };
    const mm = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    if (Number.isFinite(dados.duracao)) {
      return Math.abs(dados.duracao - durVideo) <= 3 ? { ok: true, exata: true } : { ok: false, exata: true, motivo: 'a transcrição é de um vídeo de ' + mm(dados.duracao) + ', e este vídeo tem ' + mm(durVideo) };
    }
    if (Number.isFinite(dados.ultimaFala)) {
      if (dados.ultimaFala > durVideo + 3) return { ok: false, motivo: 'a transcrição vai até ' + mm(dados.ultimaFala) + ', e este vídeo tem só ' + mm(durVideo) };
      if (durVideo - dados.ultimaFala <= 10) return { ok: true };
    }
    return { ok: null };
  }
  function lerArquivoTranscricao0(texto) {
    let bruto = String(texto || '').replace(/\r/g, '');
    // pedido pronto pro ChatGPT (programa de transcrição): pula as instruções e fica só com a TRANSCRIÇÃO
    // (só a linha "TRANSCRIÇÃO" em maiúsculas, sozinha; antes qualquer linha começando com "transcrição" cortava o texto)
    const cab = /^\s*TRANSCRI[ÇC][ÃA]O\s*:?\s*$/m.exec(bruto);
    if (cab) bruto = bruto.slice(cab.index + cab[0].length);
    // "[1:02] fala…" (minutagem real entre colchetes)
    const comColchete = [...bruto.matchAll(/^\s*\[(\d{1,2}(?::\d{2}){1,2})\]\s*(.+)$/gm)];
    if (comColchete.length >= 3) {
      const seg = t => t.split(':').map(Number).reduce((n, x) => n * 60 + x, 0);
      const segs = comColchete.map(m => ({ ini: seg(m[1]), texto: m[2].trim() }));
      segs.forEach((x, i) => { x.fim = segs[i + 1] ? segs[i + 1].ini : x.ini + 3; });
      return { comTempo: true, segs };
    }
    const linhas = bruto.split('\n');
    const tc = '(\\d{1,2}[:;.]\\d{2}[:;.]\\d{2}(?:[,.:;]\\d{1,3})?|\\d{1,2}[:;]\\d{2}(?:[,.]\\d{1,3})?)';
    const reTempo = new RegExp('^\\s*' + tc + '\\s*(?:-->|–|-)\\s*' + tc);
    const seg = t => { const p = t.split(/[:;.,]/).map(Number); const [h, m, x] = p.length >= 4 ? [p[0], p[1], p[2]] : p.length === 3 && /[,.]\d{3}$/.test(t) ? [0, p[0], p[1]] : p.length === 3 ? [p[0], p[1], p[2]] : [0, p[0], p[1]]; return h * 3600 + m * 60 + x; };
    const segs = [];
    for (let i = 0; i < linhas.length; i++) {
      const m = reTempo.exec(linhas[i]);
      if (!m) continue;
      const partes = [];
      for (let j = i + 1; j < linhas.length && linhas[j].trim() && !reTempo.test(linhas[j]); j++) {
        const l = linhas[j].trim();
        if (/^\d+$/.test(l) && (!linhas[j + 1] || reTempo.test(linhas[j + 1]))) continue;      // número do trecho (.srt)
        if (/^(falante|speaker|locutor|desconhecido|unknown)\s*\d*$/i.test(l)) continue;          // rótulo do Premiere
        partes.push(l.replace(/<[^>]+>/g, ''));
      }
      if (partes.length) segs.push({ ini: seg(m[1]), fim: seg(m[2]), texto: partes.join(' ') });
    }
    if (segs.length >= 3) return { comTempo: true, segs };
    const corpo = linhas.join(' ').replace(/\s+/g, ' ').trim();
    if (corpo.length < 200) return null;
    const frases = corpo.split(/(?<=[.!?…])\s+/).filter(Boolean);
    const out = []; let pos = 0;
    for (const f of frases) { out.push({ p: pos / corpo.length, texto: f }); pos += f.length + 1; }
    return { comTempo: false, segs: out };
  }
  // ===== ChatGPT: pedido pronto e leitura da resposta =====
  function pedidoChatGPT(titulo, segs, extras) {
    const linhas = []; let bloco = [], ini = null;
    for (const sg of segs || []) {
      const t = Number.isFinite(sg.ini) ? sg.ini : 0;
      if (ini === null) ini = t;
      bloco.push(sg.texto);
      if (t - ini >= 25) { linhas.push('[' + mmss(ini) + '] ' + bloco.join(' ')); bloco = []; ini = null; }
    }
    if (bloco.length) linhas.push('[' + mmss(ini || 0) + '] ' + bloco.join(' '));
    let transcricao = linhas.join('\n');
    if (transcricao.length > 24000) transcricao = transcricao.slice(0, 24000) + '\n[…]';
    return [
      'Você vai escolher produtos para marcar no YouTube Shopping de um corte do Flow Podcast.',
      'Título do corte: ' + (titulo || '(sem título)') + (extras ? '\n' + extras : ''),
      '',
      'Leia a transcrição e sugira de 10 a 15 produtos que combinem com o que é FALADO no corte:',
      '- livros citados na conversa ou sobre o assunto principal;',
      '- produtos e objetos mencionados;',
      '- coisas do universo do convidado (discos, instrumentos, equipamentos, jogos, suplementos etc.).',
      'Regras:',
      '- precisa ser algo vendido em lojas como Amazon, Shopee ou Mercado Livre;',
      '- escreva um termo de busca curto (2 a 6 palavras), do jeito que se procura na loja (ex.: livro O Capital Karl Marx; teclado Yamaha; balança de bioimpedância);',
      '- nada genérico sem ligação com a conversa; não repita produtos;',
      '- use o minuto em que o assunto aparece na transcrição.',
      'Responda SÓ com as linhas, sem comentários e sem numeração, neste formato exato:',
      'm:ss | termo de busca | motivo curto',
      '',
      'TRANSCRIÇÃO',
      transcricao,
    ].join('\n');
  }
  function lerRespostaChatGPT(texto) {
    const out = [];
    const seg = t => t.split(':').map(Number).reduce((n, x) => n * 60 + x, 0);
    const limpo = String(texto || '').replace(/\r/g, '').replace(/\*\*/g, '');
    for (const m of limpo.matchAll(/(?:^|\n|\s)(?:\d+[.)]\s*)?\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[|\-–—]\s*([^|\n]{2,80}?)\s*(?:\|[^\n]*)?(?=\n|$)/g)) {
      const busca = m[2].split(/\s+[–—-]\s+/)[0].replace(/^["“'`]+|["”'`.]+$/g, '').trim();
      if (busca && !out.some(o => norm(o.busca) === norm(busca))) out.push({ tempo: seg(m[1]), busca });
    }
    if (!out.length) for (const l of limpo.split('\n')) {
      const partes = l.split('|').map(x => x.trim()).filter(Boolean);
      if (partes.length >= 2 && partes[0].length < 80 && !/termo de busca/i.test(partes[0])) out.push({ tempo: null, busca: partes[0].replace(/^\d+[.)]\s*/, '') });
    }
    return out.slice(0, 20);
  }
  // Nome do convidado dentro do corte. Título no formato "BRENO ALTMAN: um judeu diferente" (aceito só se o
  // nome aparecer com letra maiúscula na fala, para não confundir com "GUERRA NUCLEAR:") e a apresentação
  // na fala ("hoje eu vou conversar com o Breno Altman"). A grafia da fala vale mais que a do título.
  const MAIUSC = 'A-ZÀ-ÖØ-Þ', MINUSC = 'a-zß-öø-ÿ';
  function nomesNoCorte(titulo, fala) {
    const out = [];
    const palavraNome = w => w.length >= 3 && !VAZIAS.has(norm(w)) && !FALA_VAZIAS.has(norm(w)) && !FRACAS.includes(norm(w));
    let doTitulo = null;
    const mt = new RegExp('^\\s*([' + MAIUSC + '][' + MAIUSC + MINUSC + ']+(?:\\s+[' + MAIUSC + '][' + MAIUSC + MINUSC + ']+){1,2})\\s*[:|–-]').exec(titulo || '');
    if (mt && mt[1].split(/\s+/).every(palavraNome)) doTitulo = titulo1(mt[1]);
    let daFala = null;
    if (fala) {
      const inicio = fala.slice(0, Math.max(1500, Math.floor(fala.length * 0.25)));
      const nome = '([' + MAIUSC + '][' + MINUSC + ']+(?:\\s+(?:de |da |do |dos |das )?[' + MAIUSC + '][' + MINUSC + ']+){1,3})';
      // 16/12: + "hoje comigo (aqui/remotamente) Felipe Moura Brasil": o corte do Ibaneis/BRB não tem o nome dele no título
      const mf = new RegExp('\\b(?:comigo(?: hoje| aqui| agora| remotamente| por video| por chamada)*|conversar com|conversando com|conversa com|recebendo|receber|entrevistar|entrevistando|papo com|nosso convidado(?: de hoje)?(?: é)?|minha convidada(?: de hoje)?(?: é)?|meu convidado(?: de hoje)?(?: é)?)\\s+(?:o |a |os |as )?' + nome).exec(inicio);
      if (mf && mf[1].split(/\s+/).filter(w => !/^(de|da|do|dos|das)$/.test(w)).every(palavraNome)) daFala = mf[1];
      // nome do título só vale se o primeiro nome aparecer com maiúscula na fala
      if (doTitulo && !new RegExp('\\b' + doTitulo.split(' ')[0] + '\\b').test(fala)) doTitulo = null;
    }
    if (daFala && doTitulo && norm(daFala).split(' ')[0] === norm(doTitulo).split(' ')[0]) out.push({ nome: daFala, outros: norm(daFala) === norm(doTitulo) ? [] : [doTitulo] });
    else { if (daFala) out.push({ nome: daFala, outros: [] }); if (doTitulo) out.push({ nome: doTitulo, outros: [] }); }
    return out;
  }
  // quantas vezes os termos aparecem no texto (termo com * = começa com)
  // (o texto normalizado fica guardado: num episódio inteiro de 3 h o mesmo texto era normalizado centenas de vezes, ~5 s travado)
  let _freqTexto = null, _freqNorm = '';
  function frequencia(texto, termos) {
    if (texto !== _freqTexto) { _freqTexto = texto; _freqNorm = ' ' + norm(texto) + ' '; }
    const t = _freqNorm;
    let n = 0;
    for (const termo of termos) { const re = reTermo(termo); if (re) n += (t.match(re) || []).length; }
    return n;
  }

  // Assuntos centrais da FALA: as palavras com conteúdo mais repetidas na legenda (sem IA, só contagem).
  const FALA_VAZIAS = new Set(('pergunta perguntas resposta respostas quilo quilos kilo kilos erro erros errado errada certinho exatamente ' +
    'visao diferente diferentes normal normais verdade questao situacao problema problemas lugar parte partes ' +
    'conversa conversar conversando ideia ideias exemplo certo certa errado claro outra outro outras outros mesma mesmo mesmos ' +
    'grande grandes pequeno maior menor melhor pior primeiro primeira ultimo ultima todos todas cada qualquer tanto tanta ' +
    'entao tipo assim cara mano velho ne nao sim tipo aham uhum olha olhar ouvir escuta entendeu entende ' +
    'sabe saber sei sabia acho acha achar acredito pensar penso pensando falar falei falou falando dizer disse dizendo fazer faz fazendo feito ' +
    'estar estou esta estava estavam estao estamos ficar fica ficou ter tenho tinha tinham temos teve tiveram poder pode podia posso podem ' +
    'querer quero queria quer precisa precisar preciso vamos vou vai ia iam fui foram sendo sido seria seriam isso aquilo essa esse esses essas ' +
    'aquela aquele aqueles daquela daquele dessa desse disso nisso naquela naquele pessoal pessoa pessoas gente galera mundo ninguem alguem ' +
    'alguma algum algumas alguns muito muita muitos muitas pouco pouca bastante demais coisa coisas negocio negocios parada jeito forma maneira ' +
    'tempo tempos hora horas vezes momento momentos agora hoje ontem amanha depois antes sempre nunca ainda tambem inclusive exatamente ' +
    'realmente basicamente simplesmente justamente obviamente literalmente verdade certo certa errado claro tranquilo beleza pronto enfim ' +
    'porque porem embora entretanto todavia contudo quando onde como qual quais quanto quanta quantos quantas quem cujo outro outra outros ' +
    'outras mesmo mesma mesmos mesmas proprio propria tanto tanta tantos tantas todo toda todos todas cada qualquer quaisquer nenhum nenhuma ' +
    'lugar parte lado frente atras dentro fora cima baixo perto longe ano anos mes meses semana semanas primeiro primeira segundo segunda ' +
    'terceiro ultimo ultima grande grandes pequeno pequena maior menor melhor pior bom boa bons boas mal mau legal bacana doido doida louco ' +
    'louca historia historias exemplo caso casos ideia ideias problema problemas questao situacao sentido nivel tipos vida vidas cabeca ' +
    'dinheiro trabalho casa familia filho filha amigo amiga obrigado obrigada podcast flow igor monark episodio programa video videos canal ' +
    'chegar chegou chega voltar voltou volta passar passou passa entrar entrou sair saiu deixar deixou deixa colocar colocou botar botou ' +
    'pegar pegou pega levar levou leva achei ficando tava tavam tinha teria terao seja sejam fosse fossem estivesse tivesse houve haver').split(' '));
  function palavrasDaFala(texto, ignorar = []) {
    const fora = new Set(ignorar.filter(Boolean));
    const cont = new Map();
    for (const w of norm(texto).split(' ')) {
      if (w.length < 5 || /\d/.test(w) || VAZIAS.has(w) || FALA_VAZIAS.has(w) || PALAVROES.has(w) || fora.has(w)) continue;
      cont.set(w, (cont.get(w) || 0) + 1);
    }
    // junta plural/singular simples ("bancos" + "banco")
    for (const [w, n] of [...cont]) if (w.endsWith('s') && cont.has(w.slice(0, -1))) { cont.set(w.slice(0, -1), cont.get(w.slice(0, -1)) + n); cont.delete(w); }
    return [...cont].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w);
  }

  // Palavra da fala que é NOME PRÓPRIO: aparece com letra maiúscula no MEIO da frase (começo de frase não conta).
  function ehNomeProprio(w, segs) {
    const alvo = norm(w);
    let maius = 0, total = 0;
    for (const s of segs || []) {
      const txt = String(s.texto || '').normalize('NFD').replace(/\p{M}/gu, '');
      for (const m of txt.matchAll(/[\p{L}\p{N}]+/gu)) {
        if (m[0].toLowerCase() !== alvo) continue;
        const antes = txt.slice(0, m.index);
        if (!antes.trim() || /[.!?…:]\s*["'”]?\s*$/.test(antes)) continue; // começo de frase: sempre maiúscula
        total++;
        if (/^\p{Lu}/u.test(m[0])) maius++;
      }
    }
    return maius >= 2 && maius / Math.max(1, total) >= 0.6;
  }
  // LIVROS CITADOS na fala: o que vem depois de "o livro", "livro chamado", "o livro do professor Fulano"… até a pontuação.
  // (o fim "(?=\s|$)" no lugar de \b é de propósito: \b não funciona depois de letra com acento, e "é escrava" passava)
  // 1.23.7: + "mais/muito/ser/interessante/nessa…" ("o livro mais antigo da Bíblia" virava a busca "livro mais antigo da")
  const INICIO_RUIM = /^(que|e|é|foi|um|uma|isso|esse|essa|dele|dela|meu|minha|seu|sua|novo|nova|inteiro|todo|toda|aqui|ali|lá|né|tá|pra|para|de|do|da|dos|das|no|na|em|nos|nas|ele|ela|eu|você|vc|aí|então|mas|só|também|tem|teve|era|está|ser|mais|menos|muito|muita|bem|bom|boa|ótimo|otimo|excelente|incrível|incrivel|interessante|importante|famoso|famosa|aparece|apareceu|nessa|nesse|naquele|naquela|assim|daquele|daquela|sagrado|sagrados|canônico|canonico|apócrifo|apocrifo|[a-zà-ú]+mente)(?=\s|$)/i;
  const AUTOR_ANTES = /^(?:d[oae]s?\s+)(?:(?:professor|professora|prof|economista|autor|autora|escritor|escritora|filósofo|filosofo|historiador|historiadora|jornalista|doutor|doutora|dr|dra)\.?\s+)?((?:[A-ZÁÉÍÓÚÂÊÔÃÕ][\wÀ-ú'’-]+)(?:\s+(?:d[aeo]s?\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕ][\wÀ-ú'’-]+){0,3})/;
  // nome de autor pela raiz, para aguentar erro da transcrição ("Fiore" acha "Fiori", "Arrigo" acha "Arrighi")
  const raizNome = w => (w.length >= 5 ? w.slice(0, Math.max(4, Math.min(5, w.length - 1))) + '*' : w);
  function livrosCitados(segs) {
    const out = [], vistos = new Set();
    // m[1] = palavra-chave, m[2] = "chamado/intitulado" (se houver), m[3] = aspas (se houver), m[4] = o resto
    const re = /\b(?:o |um |seu |meu |esse |nesse |no )?(livro|obra|best[- ]?seller)\s+((?:[a-zà-ú]+\s+){0,2}?(?:chamad[oa]|que se chama|intitulad[oa])\s+)?(["“'‘])?([^,.;:!?"”’\n]{3,60})/gi;
    for (const sg of segs) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(sg.texto))) {
        const chave = m[1].toLowerCase(), comNome = !!m[2], comAspas = !!m[3];
        const antes = sg.texto.slice(0, m.index + m[0].toLowerCase().indexOf(chave));
        // "mão de obra", "obra do metrô": "obra" só vale como livro com "chamada"/"intitulada" ou entre aspas
        if (chave === 'obra' && (/m[ãa]os?\s+de\s*$/i.test(antes) || (!comNome && !comAspas))) continue;
        const resto = m[4].trim();
        // "o livro da Isabela Weber", "o livro do professor Fiore": vira busca pelo AUTOR
        const autor = !comNome && !comAspas ? AUTOR_ANTES.exec(resto) : null;
        if (autor) {
          const nome = autor[1].trim();
          const fortes = palavrasFortes(nome).filter(w => !/^d[aeo]s?$/.test(w));
          const k = norm(nome);
          if (!fortes.length || k.length < 4 || vistos.has(k)) continue;
          vistos.add(k); out.push({ titulo: nome, tempo: Math.floor(sg.ini), autor: true, exige: fortes.slice(0, 3).map(w => [raizNome(w)]) });
          // "…do Giovanni Arrigo que chama O Longo Século XX": o título também vira busca
          const tm = /^\s*,?\s*(?:que\s+(?:se\s+)?chama|chamad[oa]|intitulad[oa])\s+(.{3,60})$/i.exec(resto.slice(autor.index + autor[0].length));
          if (tm) {
            const tt = tm[1].trim().split(/\s+(?:e|que|mas|porque|aí|então|né|tá|foi|é|era|onde|quando|pra|para|ele|ela)\s+/i)[0].split(/\s+/).slice(0, 6).join(' ');
            const ft = palavrasFortes(tt).filter(w => !VAZIAS.has(w) && !FALA_VAZIAS.has(w));
            if (ft.length && !INICIO_RUIM.test(tt) && !vistos.has(norm(tt))) { vistos.add(norm(tt)); out.push({ titulo: tt, tempo: Math.floor(sg.ini), exige: ft.slice(0, 2).map(w => [w.length > 4 ? w.slice(0, w.length - 1) + '*' : w]) }); }
          }
          continue;
        }
        let t = resto.split(/\s+(?:e|que|mas|porque|aí|então|né|tá|foi|é|era|onde|quando|pra|para|ele|ela)\s+/i)[0].split(/\s+/).slice(0, 6).join(' ');
        if (INICIO_RUIM.test(t)) continue;
        const fortes = palavrasFortes(t).filter(w => !VAZIAS.has(w) && !FALA_VAZIAS.has(w));
        if (!fortes.length || fortes.every(w => /^\d+$/.test(w))) continue; // "livro em 1896": só número não é título
        const k = norm(t);
        if (k.length < 4 || vistos.has(k)) continue;
        // título: as 2 primeiras palavras fortes precisam estar no nome do produto
        vistos.add(k); out.push({ titulo: t, tempo: Math.floor(sg.ini), exige: fortes.slice(0, 2).map(w => [w.length > 4 ? w.slice(0, w.length - 1) + '*' : w]) });
      }
    }
    return out.slice(0, 6);
  }
  // Momento em que as palavras do produto mais aparecem na fala (janela de 60 s).
  // Papo de ABERTURA: corte de 5+ min que COMEÇA no cumprimento do programa ("Salve, salve, família! Bem-vindos a mais
  // um Flow News") tem um papo de abertura antes do assunto. Assunto que só é falado nos primeiros 2 min desse papo,
  // não está no título e nunca volta, não é assunto do corte.
  // 15/12: "Ibaneis, o esquema do Vorcaro e o sonho do BRB" (8:41) sugeriu Trump, Rússia e Estados Unidos por causa da
  // conversa do G20 nos primeiros 1:48 (11 palavras de geopolítica, do 0:28 ao 1:34); depois o corte é só Banco Master/BRB/STF.
  // Corte que começa direto no assunto (sem cumprimento) NÃO entra aqui: lá o começo é o assunto (a regra mais larga,
  // "só nos primeiros 25%", tirou "Terapia de Choque" do corte da China e foi descartada).
  // Sem horário na fala, não dá para saber: não corta.
  function soDePassagem(segs, chaves, minutos, titulo) {
    const MIN_MINUTOS = 5, ABERTURA_S = 120, CUMPRIMENTO_S = 20;
    if (!(minutos >= MIN_MINUTOS) || !segs || !segs.length) return false;
    if (titulo && temAlgum(titulo, chaves)) return false;
    const t0 = segs.find(sg => Number.isFinite(sg.ini));
    if (!t0) return false;
    const comeco = norm(segs.filter(sg => Number.isFinite(sg.ini) && sg.ini - t0.ini < CUMPRIMENTO_S).map(sg => sg.texto).join(' '));
    if (!/\b(bem vindos?|salve salve|boa noite|boa tarde|bom dia|sejam bem)\b/.test(comeco)) return false;
    let fim = null;
    for (const sg of segs) if (Number.isFinite(sg.ini) && frequencia(sg.texto, chaves)) fim = sg.ini;
    if (fim === null) return false;
    return fim - t0.ini < ABERTURA_S;
  }
  function minutosDaFala(segs) {
    const v = (segs || []).filter(s => Number.isFinite(s.ini));
    return v.length ? (v[v.length - 1].ini - v[0].ini) / 60 : 0;
  }
  function momentoNaFala(segs, chaves) {
    if (!segs || !segs.length || !chaves || !chaves.length) return null;
    const hits = segs.map(sg => ({ t: sg.ini, n: frequencia(sg.texto, chaves) })).filter(h => h.n > 0);
    if (!hits.length) return null;
    let melhor = null;
    for (const h of hits) {
      const soma = hits.filter(x => x.t >= h.t && x.t < h.t + 60).reduce((a, x) => a + x.n, 0);
      if (!melhor || soma > melhor.soma) melhor = { t: h.t, soma };
    }
    return Math.floor(melhor.t);
  }
  // Põe cada produto no trecho mais perto do momento em que ele é falado; os sem momento
  // (coringas etc.) ficam com os trechos que sobrarem, sem empurrar os outros.
  function atribuirTrechos(plano, prefs) {
    const livres = new Set(plano.map((_, i) => i));
    const linhaDoTrecho = new Array(plano.length).fill(null);
    const comMomento = prefs.map((t, linha) => ({ t, linha })).filter(x => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
    for (const { t, linha } of comMomento) {
      let melhor = null;
      for (const i of livres) {
        const meio = plano[i].inicio + (plano[i].fim - plano[i].inicio) / 2;
        const d = Math.abs(meio - t);
        if (melhor === null || d < melhor.d) melhor = { i, d };
      }
      if (melhor) { linhaDoTrecho[melhor.i] = linha; livres.delete(melhor.i); }
    }
    const semMomento = prefs.map((t, linha) => ({ t, linha })).filter(x => !Number.isFinite(x.t)).map(x => x.linha);
    for (const i of [...livres].sort((a, b) => a - b)) linhaDoTrecho[i] = semMomento.shift();
    return linhaDoTrecho;
  }

  // Palavras "de assunto" do título do corte: tira artigos, verbos de chamada ("revela", "quebrou"),
  // adjetivos de clique ("obscura", "bizarro"), risadas e nomes de pessoas. O que sobra vira busca.
  const VAZIAS = new Set(('diferente diferentes normal normais a o os as e e de da do das dos em no na nos nas num numa um uma uns umas que com sem por para pra pro pros sobre vivo live jogando ' +
    'ser foi era sao tem ter vai vao ja muito muita mais menos como quando onde porque qual quais quem esse essa esses essas isso este esta isto ' +
    'aquele aquela ele ela eles elas voce voces vc seu sua seus suas meu minha nosso nossa nao sim so tudo nada todo toda todos todas aqui ali la ' +
    'agora hoje ontem depois antes ate entre contra desde cada outro outra mesmo mesma ainda tambem sempre nunca vez vezes coisa coisas gente cara ' +
    'verdade verdadeiro verdadeira obscura obscuro obscuras obscuros real reais realmente sincero sincera sinceridade quebrou quebra quebrado ' +
    'perdeu perdendo perde cabeca paciencia bizarro bizarra bizarros pior piores melhor melhores maior maiores menor grande grandes pequeno ' +
    'incrivel absurdo absurda louco louca loucura chocante momento acontecendo aconteceu acontece explica explicou explicando fala falou falando ' +
    'conta contou contando revela revelou desabafa desabafo analisa analise reflexao aula polemica polemico treta tretas vergonha medo comemorando ' +
    'solta verbo abre jogo fim inicio regra regras velada segredo segredos ninguem alguem sabe saber sabia queria quer pode poder deve ' +
    'acha acho fez faz fazer dizer disse diz pensa pensar ver viu olha historia historias caso casos tipo jeito parte vida novo nova noite dia ' +
    'esclarece tudo sobre igor flow podcast monark convidado convidada episodio corte cortes ao aos esta estao seria sera eram foram ' +
    'tras partir pouca pouco poucos poucas conhece conhecem conhecer fica ficou ficar deu dar vem veio vira virou sai saiu chega chegou manda mandou ' +
    'entra entrou mostra mostrou mudou muda mudar acabou acaba cuidado atencao urgente exclusivo completo inteiro sabe sabem quanto quanta ' +
    'assim entao enquanto lugar forma maneira certo errado errou acertou erraram acertaram ficaram mundo pessoas pessoa parece parecer pais ' +
    'estranho estranha estranhos simples facil dificil unico unica deixa deixou deixar perigoso perigosa importante serio seria assustador triste engracado').split(' '));
  const CURTAS_VALEM = new Set(['6x1', 'stf', 'pcc', 'eua', 'ufc', 'gta', 'ps5', 'f1', 'ia', 'pix', 'mbl', 'tse', 'clt', 'inss', 'sus', 'otan']);
  function palavrasDoTitulo(titulo, ignorar = []) {
    const fora = new Set(ignorar.filter(Boolean));
    const vistas = new Set(), out = [];
    for (let w of norm(titulo).split(' ')) {
      w = w.replace(/(k)\1{2,}$/, '$1').replace(/k{2,}$/, ''); // "FIUKKKKK" -> "fiuk"
      if (!w || vistas.has(w) || VAZIAS.has(w) || FALA_VAZIAS.has(w) || fora.has(w) || APRESENTADORES.includes(w)) continue;
      if (/^k{2,}$|^(ha)+$|^(rs)+$/.test(w)) continue;
      if (w.length < 4 && !CURTAS_VALEM.has(w)) continue;
      if (/^\d+$/.test(w)) continue;
      vistas.add(w); out.push(w);
    }
    return out.slice(0, 3);
  }

  // Monta a fila de buscas: convidado primeiro, depois assuntos, depois o padrão.
  // Lojas muitas vezes não escrevem "Livro" no nome ("Geografia Política e Geopolítica").
  // Então o grupo "livro" não é exigido; em troca, recusa brinde/roupa nas buscas de livro.
  const PALAVRAS_LIVRO = ['livro', 'livros', 'livro*', 'box', 'manual', 'curso'];
  const RECUSA_LIVRO = ['camiseta', 'camisa', 'caneca', 'adesivo', 'quadro', 'poster', 'chaveiro', 'pelucia', 'fantoche', 'boneco', 'moletom', 'bone', 'capinha', 'case', 'mousepad'];
  function semLivro(exige) {
    const resto = exige.filter(g => !g.every(w => PALAVRAS_LIVRO.includes(w)));
    return resto.length ? resto : exige;
  }
  const ehPessoa = t => /\([^)]*\b(1[89]\d\d|20[0-2]\d)\b[^)]*\)/.test(t) || /\b[ée] (um|uma) [^.]{0,60}\b(brasileir[oa]|portugu[eê]s[a]?)\b/i.test(t);
  const ehBuscaDeLivro = b => /^(livro|box)\b/i.test(norm(b));
  // nome de uma palavra só ("Rubão") tem muito xará: o produto precisa ter também palavra do assunto
  const umaPalavra = c => !c.extra && c.desconhecido && norm(c.nome.replace(/\(.*\)/, '')).split(' ').length === 1;

  const GENERICAS = new Set(('estado estados governo governos pais paises sistema mercado politica politicas politico politicos sociedade economia populacao regra regras lei leis empresa empresas pessoa pessoas mundo publico publica segundos minuto minutos dias ' +
    'brasil brasileiro brasileira brasileiros natal supremo republica congresso senado camara deus igreja flow podcast igor monark').split(' '));
  const PRIMEIROS_NOMES = new Set(('flavio eduardo carlos joao jose maria ana paulo pedro lucas marcos rafael felipe gabriel bruno andre ricardo fernando rodrigo daniel ' +
    'marcelo gustavo tiago thiago mateus matheus michelle marina luiz luis antonio francisco roberto sergio jorge julio julia juliana camila amanda leticia beatriz ' +
    'vitor victor diego leonardo leandro henrique guilherme vinicius alexandre fabio caio renato renata patricia fernanda mariana larissa').split(' '));
  function planoDeBuscas(det, coringas) {
    const fila = [];
    // o que a pessoa digitou em "Assunto do corte" vem antes de tudo, e é buscado DO JEITO QUE ESTÁ:
    // "palmilha ortopédica" não vira "livro palmilha ortopédica". Quem quer livro escreve "livro ..." na caixa.
    for (const d of det.dicas || []) {
      const fortes = palavrasFortes(d); // "livro" já sai daqui (FRACAS)
      if (!fortes.length) continue;
      const pedeLivro = /^livros?\b/.test(norm(d));
      const ex = fortes.map(w => [w.length > 4 ? w.slice(0, w.length - 1) + '*' : w]);
      fila.push({ busca: d, exige: ex, recusa: pedeLivro ? RECUSA_LIVRO : ['adesivo', 'capinha', 'case', 'pelicula'], origem: 'citado', rotulo: 'assunto digitado', chaves: fortes });
    }
    // produtos que vocês já aprovaram neste episódio / convidado / assunto
    for (const a of det.aprovados || []) {
      // nome sem "Livro -"/"Livro:" na frente, cortado só em " - ", ": ", "|" ou "(" ("Casa-Grande" não vira "Casa");
      // "Dvd"/"Cd" sozinho não é busca: o produto precisa ter as palavras do NOME, não só ser um DVD
      const busca = buscaDoNome(a.nome);
      const fortes = palavrasDoProduto(busca).slice(0, 3);
      if (!fortes.length) continue;
      fila.push({ busca, exige: fortes.map(w => [w]), recusa: [], origem: 'aprovado', rotulo: 'aprovado antes', chaves: fortes, igual: a.nome });
    }
    // produtos que JÁ VENDERAM (ou tiveram muito clique) neste canal e têm a ver com este corte (botão "📈 Vendas")
    for (const v of det.vendidos || []) {
      const busca = buscaDoNome(v.nome);
      const fortes = palavrasDoProduto(busca).slice(0, 3);
      if (!fortes.length) continue;
      fila.push({ busca, exige: fortes.map(w => [w]), recusa: [], origem: 'vendeu', rotulo: 'já vendeu no canal', chaves: fortes });
    }
    // livros citados na fala (legenda do Studio)
    for (const l of det.livros || []) {
      const fortes = palavrasFortes(l.titulo).slice(0, 4);
      if (fortes.length < 1) continue;
      const exige = l.exige && l.exige.length ? l.exige : [[fortes[0].length > 4 ? fortes[0].slice(0, fortes[0].length - 1) + '*' : fortes[0]]];
      fila.push({ busca: 'livro ' + l.titulo, exige, recusa: RECUSA_LIVRO, origem: 'citado', rotulo: l.autor ? 'livro do autor citado' : 'livro citado na fala', chaves: fortes, tempo: l.tempo });
    }
    // autores famosos falados no corte (Keynes, Marx, Maquiavel…): o livro principal de cada um
    for (const a of autoresDaFala(det.falaTexto, det.segsFala)) {
      fila.push({ busca: a.busca, exige: a.exige, recusa: RECUSA_LIVRO, origem: 'citado', rotulo: 'livro do autor citado', chaves: a.chaves, tempo: a.tempo });
    }
    // jogos e consoles falados no corte (GTA 6, Zelda, Minecraft…): o próprio jogo, sem "livro"
    const jogos = det.jogos || [];
    for (const j of jogos) {
      for (const [b, exige, recusa] of j.buscas) fila.push({ busca: b, exige, recusa: recusa || [], origem: 'citado', rotulo: 'jogo citado no corte', chaves: j.chaves, tempo: j.tempo });
    }
    const ehDeJogo = a => jogos.some(j => j.chaves.some(k => k.includes(' ') && tem(a.buscas[0][0], k)));
    // ASSUNTOS DA FALA: o que o corte mais repete, cada um com o momento em que é falado
    // 1.23.7: expressão com o nome do convidado ("estilo masca", legenda do "Mascka") não vira "livro estilo masca"
    const nomesDosConv = new Set((det.convidados || []).flatMap(c => [...(c.apelidos || []), norm(c.nome), ...(c.legenda || [])]).join(' ').split(' ').filter(w => w.length >= 4));
    for (const a of det.assuntos || []) {
      if (a.expressao && ehDeJogo(a)) continue; // "livro nintendo switch": o jogo/console já entrou acima
      if (a.expressao && norm(a.chaves[0]).split(' ').some(w => nomesDosConv.has(w))) continue;
      for (const [b, exige, recusa] of a.buscas.slice(0, a.n >= 10 ? 2 : 1)) {
        // expressão solta (sem dicionário) continua exigindo "livro" no nome do produto ("hello kitty" virava mochila)
        fila.push({ busca: b, exige: a.expressao ? exige : semLivro(exige), recusa: [...(recusa || []), ...(ehBuscaDeLivro(b) || exige.some(g => g.includes('livro')) ? RECUSA_LIVRO : [])], origem: 'fala', rotulo: 'assunto da fala', chaves: a.chaves, tempo: a.tempo });
      }
    }
    // palavras mais faladas no corte: busca direta ("livro judeu", "judaísmo"…), logo depois dos assuntos
    // (palavra que já está numa expressão buscada, tipo "estado" em "criação do estado de israel", não repete)
    const expr = det.falaTexto ? expressoesDaFala(det.falaTexto).filter(x => x.n >= 3).map(x => x.frase.split(' ')) : [];
    const emExpressao = w => expr.some(ws => ws.includes(w));
    if (det.falaTexto && (det.fala || []).length) {
      // palavra sozinha só vira busca se for NOME PRÓPRIO (Fachin, Moraes); palavra comum ("conduta", "ministro")
      // trazia "Kit de conduíte", brinco de aço e livro de UTI (Erik 02/12). E vale a palavra INTEIRA, sem raiz solta.
      // personagem do jogo citado (Jason e Lucia do GTA 6) não vira "livro jason"/"livro lucia"
      const personagem = w => jogos.some(j => (j.personagens || []).includes(w));
      // 1.23.7: nome de convidado conhecido (mesmo sem ser deste episódio) não vira "livro masca"/"livro balestrin":
      // quando ele é convidado, os produtos dele já entram pela lista CONVIDADOS
      const nomeDeConvidado = w => CONVIDADOS.some(c => [...c.apelidos, ...(c.legenda || [])].some(a => a.split(' ').includes(w)));
      // primeiro nome sozinho ("Flávio", "Eduardo") é de muita gente: "livro flavio" trouxe "Guerra dos Judeus - Flávio Josefo"
      for (const w of (det.fala || []).filter(w => !emExpressao(w) && !GENERICAS.has(w) && !PRIMEIROS_NOMES.has(w) && !personagem(w) && !nomeDeConvidado(w) && ehNomeProprio(w, det.segsFala)).slice(0, 3)) {
        // só a busca "livro <nome>" (a busca solta pelo nome trazia "Camisa Seleção Brasil", "Árvore de Natal")
        const ex = [[w, w + 's']];
        fila.push({ busca: 'livro ' + w, exige: ex, recusa: RECUSA_LIVRO, origem: 'fala', rotulo: 'palavra mais falada', chaves: [w], tempo: momentoNaFala(det.segsFala || [], [w]) });
      }
    }
    const chavesAssunto = det.temas.flatMap(t => TEMAS[t.id].chaves);
    // a lista fixa de cada assunto gira conforme o corte, para não sair sempre a mesma ordem
    const girar = lista => { const k = lista.length ? (det.semente || 0) % lista.length : 0; return [...lista.slice(k), ...lista.slice(0, k)]; };
    const chavesDaBusca = b => palavrasFortes(b).map(w => w.length > 4 ? w.slice(0, w.length - 1) + '*' : w);
    // com a fala do corte em mãos, da lista fixa do assunto só entra o que foi falado (nada de "Terço" num papo sobre judaísmo)
    // palavra INTEIRA (e plural): "príncipe" tem de ser falado; "principal" não conta
    const falada = b => !det.falaTexto || palavrasFortes(b).some(w => frequencia(det.falaTexto, [w, w + 's', w.replace(/ao$/, 'oes')]) > 0);
    // pessoas citadas: alternadas (1ª busca de cada pessoa, depois a 2ª…), para não gastar as vagas numa pessoa só
    const citadosDet = det.citados || [];
    const maxBuscasCit = Math.max(0, ...citadosDet.map(c => c.buscas.length));
    for (let i = 0; i < maxBuscasCit; i++) for (const c of citadosDet) {
      const b = c.buscas[i];
      if (b) fila.push({ busca: b, exige: [c.exige], recusa: [], origem: 'citado', rotulo: c.nome, chaves: [...c.apelidos, ...(c.curtos || [])] });
    }
    // o ASSUNTO DO CORTE vem antes do convidado
    for (const t of det.temas.filter(t => t.doCorte)) {
      for (const [b, exige, recusa] of girar(TEMAS[t.id].buscas).filter(([b]) => falada(b))) {
        fila.push({ busca: b, exige: semLivro(exige), recusa: [...(recusa || []), ...(ehBuscaDeLivro(b) || exige.some(g => g.includes('livro')) ? RECUSA_LIVRO : [])], origem: 'tema', rotulo: t.nome, chaves: chavesDaBusca(b), principal: t.id === det.temas[0].id });
      }
    }
    // palavras do título do corte (ex.: "trânsito", "lasanha", "6x1") — o assunto do corte manda
    // (palavra que a pessoa digitou já foi buscada lá em cima do jeito que ela escreveu: não vira "livro mochila" aqui)
    const digitadas = new Set((det.dicas || []).flatMap(d => palavrasFortes(d)));
    for (const w of ((det.falaTexto && (det.fala || []).length) ? [] : (det.palavras || [])).filter(w => !digitadas.has(norm(w)))) {
      const ex = [[w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) + '*' : w]];
      fila.push({ busca: 'livro ' + w, exige: ex, recusa: RECUSA_LIVRO, origem: 'titulo', rotulo: 'título do corte', chaves: [w] });
      fila.push({ busca: w, exige: ex, recusa: ['adesivo', 'capinha', 'case', 'pelicula'], origem: 'titulo', rotulo: 'título do corte', chaves: [w] });
    }
    for (const t of det.temas.filter(t => !t.doCorte)) {
      for (const [b, exige, recusa] of girar(TEMAS[t.id].buscas).filter(([b]) => falada(b))) {
        fila.push({ busca: b, exige: semLivro(exige), recusa: [...(recusa || []), ...(ehBuscaDeLivro(b) || exige.some(g => g.includes('livro')) ? RECUSA_LIVRO : [])], origem: 'tema-ep', rotulo: t.nome, chaves: chavesDaBusca(b) });
      }
    }
    // convidado por último (antes dos coringas): no máximo 2 produtos
    for (const c of det.convidados) {
      for (const b of c.extrasBuscas || []) {
        const exige = tem(b, c.apelidos[0]) ? [c.exige] : palavrasFortes(b).map(w => [w + '*']);
        fila.push({ busca: b, exige: exige.length ? exige : [c.exige], recusa: [], origem: 'convidado', rotulo: c.nome, chaves: c.apelidos });
      }
      const buscasConv = [...c.buscas];
      // CD/vinil do convidado só quando o CORTE é de música (corte de carro buscou "Ricardinho Acf vinil", 07/12)
      if (c.desconhecido && det.temas.some(t => t.id === 'musica' && t.doCorte)) buscasConv.push(c.nome + ' CD', c.nome + ' vinil');
      if (umaPalavra(c) && !chavesAssunto.length && !c.produtoProprio) continue; // sem assunto não dá para separar dos xarás
      for (const b of buscasConv) {
        // convidado extra: o produto precisa ter o nome dele OU todas as palavras da busca
        let exige = c.exigePorBusca && !tem(b, c.apelidos[0]) ? palavrasFortes(b).map(w => [w + '*']) : [c.exige];
        if (!exige.length) exige = [c.exige];
        if (umaPalavra(c) && !c.produtoProprio) exige = [...exige, chavesAssunto];
        fila.push({ busca: b, exige, recusa: umaPalavra(c) && !c.produtoProprio ? RECUSA_LIVRO : ['capa', 'case', 'adesivo', 'capinha'], origem: c.produtoProprio ? 'convidado-produto' : 'convidado', rotulo: c.nome, chaves: c.apelidos });
      }
    }
    const listaCoringa = (coringas && coringas.length ? coringas : CORINGAS_PADRAO);
    for (const b of listaCoringa) {
      const ex = palavrasFortes(b).map(w => [w + '*']);
      if (ex.length) fila.push({ busca: b, exige: ex, recusa: ['capa', 'case', 'pelicula', 'adesivo'], origem: 'coringa', rotulo: 'Coringa' });
    }
    const vistos = new Set();
    return fila.filter(q => { const k = norm(q.busca); if (vistos.has(k)) return false; vistos.add(k); return true; });
  }

  const FRACAS = ['livro', 'livros', 'para', 'com', 'kit', 'box', 'de', 'da', 'do', 'das', 'dos', 'e', 'o', 'a', 'os', 'as', 'um', 'uma', 'que', 'cd', 'lp'];
  const palavrasFortes = b => norm(b).split(' ').filter(w => w.length >= 3 && !FRACAS.includes(w));

  function aceita(nomeProduto, q) {
    if (!nomeProduto) return false;
    if ((q.recusa || []).some(r => tem(nomeProduto, r))) return false;
    // "aprovado antes": só vale o MESMO produto (12/12: a busca "Winshare" trazia um livro de copywriting e
    // "Give Me Liberty!" trazia uma camiseta)
    if (q.igual && !repetido(nomeProduto, q.igual)) return false;
    return q.exige.every(grupo => temAlgum(nomeProduto, grupo));
  }

  const INDISPONIVEL = /\b(?:esgotad[oa]s?|indispon[ií]ve(?:l|is)|sem estoque|fora de estoque|n[aã]o dispon[ií]ve(?:l|is)|out of stock|sold out|unavailable)\b/i;

  // Dois anúncios do mesmo produto (ex.: "Pai Rico Pai Pobre" de lojas diferentes) contam como repetidos:
  // compara as 3 primeiras palavras principais do nome.
  const SEM_PESO = ['edicao', 'atualizada', 'ampliada', 'nova', 'novo', 'capa', 'comum', 'dura', 'versao', 'original', 'lacrado', 'black', 'friday', 'oferta', 'promocao', 'frete', 'gratis'];
  function chaveProduto(nome) {
    return palavrasFortes(nome).filter(w => !SEM_PESO.includes(w) && !/^\d+$/.test(w));
  }
  // Revisão 02/12: "O Capital - Livro 1" × "O Capital no Século XXI" eram tidos como o mesmo; "Hábitos Atômicos" de
  // duas lojas não. Agora: nome de 1 palavra só repete se for igual; com 2+, repete se as 2 primeiras batem ou se
  // 75% das palavras do menor estão no outro.
  function repetido(a, b) {
    const x = chaveProduto(a), y = chaveProduto(b);
    if (!x.length || !y.length) return norm(a) === norm(b);
    if (x.length === 1 || y.length === 1) return x.join(' ') === y.join(' ');
    if (x.slice(0, 2).join(' ') === y.slice(0, 2).join(' ')) return true;
    const sy = new Set(y), comum = x.filter(w => sy.has(w)).length;
    return comum / Math.min(x.length, y.length) >= 0.75;
  }
  // "Aprovado antes" só volta se tiver ligação com ESTE corte: alguma palavra do produto é falada
  // (ou está no título). Sem isso, um jogo aprovado num corte de economia voltava em todos os outros.
  // Sem transcrição, só vale o que foi aprovado no MESMO episódio.
  // Revisão 02/12: 1 palavra em comum (ou começo de 5 letras) era pouco — "Jogo Mortal Kombat 1 PS5 Mídia Física"
  // voltava em 21 de 42 cortes (por "jogo", "física"). Agora: 2 palavras MARCANTES do produto, inteiras (ou plural),
  // faladas no corte SEM a propaganda; produto com 1 palavra marcante só volta se ela for falada 2 vezes ou mais.
  const PALAVRAS_DE_LOJA = new Set(('jogo jogos midia fisica digital livro livros edicao volume vol kit capa dura brochura box original novo nova ' +
    'unidade unidades pecas peca tamanho cor preto preta branco branca azul vermelho controle produto oficial versao completo completa').split(' '));
  function aprovadosQueValem(lista, textoCorte, temFala) {
    const texto = ' ' + norm(textoCorte) + ' ';
    const vezes = w => (texto.match(new RegExp(' ' + w + 's? ', 'g')) || []).length;
    return (lista || []).filter(a => {
      const ws = [...new Set([...palavrasFortes(a.nome || ''), ...palavrasFortes(a.busca || '')])]
        .filter(w => w.length >= 4 && !VAZIAS.has(w) && !FALA_VAZIAS.has(w) && !SEM_PESO.includes(w) && !PALAVRAS_DE_LOJA.has(w) && !GENERICAS.has(w) && !/\d/.test(w));
      // (15/12) GENERICAS ("estado", "politica", "governo"…) também não ligam produto a corte: "Teoria Geral do Estado e
      // Ciência Política" voltou no corte do Ibaneis/BRB só por "estado" e "política" falados de passagem.
      const faladas = ws.filter(w => vezes(w) > 0);
      if (faladas.length >= 2) return true;
      if (ws.length === 1 && faladas.length === 1 && vezes(faladas[0]) >= 2) return true;
      return !temFala && String(a.chave || '').startsWith('ep:');
    });
  }

  // Ordem: assunto digitado → livro citado na fala → assuntos da fala → pessoa citada (até 3) → assunto do corte
  // → palavras do título → assunto do episódio → convidado (até 2) → coringa.
  // Máximo 1 produto por busca (2 para o convidado) e nunca dois iguais.
  // Produtos usados nos cortes recentes ficam para o fim: só entram se faltar produto.
  // Com as vendas do canal (botão "📈 Vendas"): entre os resultados da MESMA busca, o que já vendeu vem primeiro.
  function escolher(achados, alvo, recentes = [], vendas = null) {
    const out = [], porBusca = new Map();
    if (vendas && vendas.length) {
      const ordemBusca = new Map(); achados.forEach((p, i) => { if (!ordemBusca.has(p.busca)) ordemBusca.set(p.busca, i); });
      // o MESMO anúncio que vendeu (nome igual) vem antes de outro anúncio do mesmo produto
      const pontos = p => { const v = vendaDoProduto(p.nome, vendas); return !v ? 0 : pontosVenda(v) + (norm(v.nome) === norm(p.nome) ? 1e6 : 0); };
      achados = achados.map((p, i) => ({ p, i, s: pontos(p) }))
        .sort((a, b) => (ordemBusca.get(a.p.busca) - ordemBusca.get(b.p.busca)) || (b.s - a.s) || (a.i - b.i)).map(x => x.p);
    }
    const usado = p => recentes.some(r => repetido(r, p.nome));
    const rodada = (aceitaRecente) => {
      const pega = (lista, teto) => {
        for (const p of lista) {
          if (out.length >= teto) break;
          if (!aceitaRecente && usado(p)) continue;
          if (out.some(o => repetido(o.nome, p.nome))) continue;
          if ((porBusca.get(p.busca) || 0) >= (p.origem === 'convidado' ? 2 : 1)) continue;
          out.push(p); porBusca.set(p.busca, (porBusca.get(p.busca) || 0) + 1);
        }
      };
      pega(achados.filter(p => p.origem === 'citado' && p.rotulo === 'assunto digitado'), alvo);
      pega(achados.filter(p => p.origem === 'citado' && /^livro (citado na fala|do autor citado)$/.test(p.rotulo)), alvo);
      pega(achados.filter(p => p.origem === 'citado' && p.rotulo === 'jogo citado no corte'), alvo);
      pega(achados.filter(p => p.principal), Math.min(alvo, out.length + 4)); // vídeo longo: até 4 vagas do assunto principal
      pega(achados.filter(p => p.origem === 'aprovado'), Math.min(alvo, out.length + 4)); // já aprovados por vocês
      pega(achados.filter(p => p.origem === 'vendeu'), Math.min(alvo, out.length + 3));   // já venderam no canal
      // convidado que É o produto (Vinheteiro → teclado/piano): até 4 vagas, logo no começo
      pega(achados.filter(p => p.origem === 'convidado-produto'), Math.min(alvo, out.length + 4));
      pega(achados.filter(p => p.origem === 'fala'), alvo);      // o que o corte mais fala
      pega(achados.filter(p => p.origem === 'citado'), Math.min(alvo, out.length + 4)); // pessoas citadas (livro, camiseta…)
      pega(achados.filter(p => p.origem === 'tema'), alvo);
      pega(achados.filter(p => p.origem === 'titulo'), alvo);
      pega(achados.filter(p => p.origem === 'tema-ep'), alvo);
      pega(achados.filter(p => p.origem === 'convidado'), Math.min(alvo, out.length + 2));
      pega(achados.filter(p => p.origem === 'coringa'), alvo);
    };
    rodada(false);
    if (out.length < alvo && recentes.length) rodada(true);
    for (const p of out) { p.recente = usado(p); if (vendas && vendas.length) p.venda = vendaDoProduto(p.nome, vendas) || undefined; }
    return out;
  }

  // "＋ Mais sugestões" sem busca nova: o 2º, 3º… resultado das buscas JÁ feitas. O botão só dava 1 produto por busca e
  // acabava logo (Vitão, 11/12: "só adicionava um e, se clicava de novo, não procurava mais").
  // Uma volta por busca, na ordem do plano (o que o corte mais fala vem antes); nunca repete o que já está na lista.
  function maisDasBuscas(alternativas, mostrados, max = 5) {
    const listas = alternativas && typeof alternativas.values === 'function' ? [...alternativas.values()] : [];
    const out = [];
    const ja = nome => (mostrados || []).some(m => repetido(m, nome)) || out.some(o => repetido(o.nome, nome));
    while (out.length < max) {
      let andou = false;
      for (const lista of listas) {
        if (out.length >= max) break;
        const p = (lista || []).find(x => !ja(x.nome));
        if (p) { out.push(p); andou = true; }
      }
      if (!andou) break;
    }
    return out;
  }

  // Tempos. Regras do Studio: cada produto tem UM trecho, de 15 a 60 segundos, e o primeiro
  // começa em 0:30 ou depois. Para não sobrar buraco, os trechos ficam COLADOS um no outro
  // (cada um termina onde começa o próximo). Se os produtos não bastarem para cobrir o vídeo
  // todo (cada um cobre no máximo 60 s), os buracos que sobram ficam iguais entre si.
  const TEMPO_MAX = 60, TEMPO_MIN = 16;
  // O Studio aceita no máximo 30 produtos por vídeo. Episódio inteiro (live depois de terminar, 2–3 h) nunca fica
  // todo coberto: o "faltam" para no limite (antes pedia 150+ produtos num vídeo de 3 h).
  const LIMITE_STUDIO = 30;
  const produtosSemLimite = duracao => Math.max(1, Math.ceil((Math.floor(duracao) - 1 - 30) / TEMPO_MAX));
  function produtosParaCobrir(duracao) { return Math.min(LIMITE_STUDIO, produtosSemLimite(duracao)); }
  const videoLongo = duracao => Number.isFinite(duracao) && produtosSemLimite(duracao) > LIMITE_STUDIO;
  // texto do "faltam": vídeo normal = para cobrir tudo; vídeo longo = até o limite do Studio
  const textoFaltam = (n, duracao) => (videoLongo(duracao)
    ? 'Vídeo longo: dá para pôr mais ' + n + ' produto(s) (o Studio aceita até ' + LIMITE_STUDIO + ').'
    : 'Faltam ' + n + ' produto(s) para cobrir o vídeo todo sem buraco.');
  function planoDeTempos(duracao, n) {
    if (!Number.isFinite(duracao) || n < 1) throw Error('Duração do vídeo não encontrada.');
    const fim = Math.floor(duracao) - 1; // o Studio corta no último segundo inteiro
    const disponivel = fim - 30;
    if (disponivel < TEMPO_MIN) throw Error('Vídeo curto demais para marcar tempos.');
    let inicios;
    if (n * TEMPO_MAX >= disponivel) {
      const passo = disponivel / n; // cobre tudo, sem buraco
      if (passo < TEMPO_MIN) throw Error('Não cabem ' + n + ' tempos de pelo menos ' + TEMPO_MIN + ' segundos neste vídeo.');
      inicios = Array.from({ length: n }, (_, i) => Math.floor(30 + i * passo));
    } else {
      inicios = Array.from({ length: n }, (_, i) => 30 + i * TEMPO_MAX); // produtos de menos: colados a partir de 0:30
    }
    return inicios.map((ini, i) => ({ indice: i, inicio: ini, fim: Math.min(ini + TEMPO_MAX, inicios[i + 1] ?? fim, fim) }));
  }
  // Tempos PELA FALA: cada produto falado começa no segundo em que é falado; os outros (coringas etc.)
  // tapam os maiores buracos que sobrarem. Volta um trecho por linha: { linha, inicio, fim }.
  function planoPorFala(duracao, prefs) {
    if (!Number.isFinite(duracao)) throw Error('Duração do vídeo não encontrada.');
    const fim = Math.floor(duracao) - 1, n = prefs.length;
    const util = fim - 30;
    if (util < TEMPO_MIN) throw Error('Vídeo curto demais para marcar tempos.');
    if (n * TEMPO_MIN > util) throw Error('Não cabem ' + n + ' tempos de pelo menos ' + TEMPO_MIN + ' segundos neste vídeo.');
    // 1) momento desejado de cada produto: o falado; os sem momento vão para o meio dos maiores vãos entre os falados
    const desejo = prefs.map(t => (Number.isFinite(t) ? Math.max(30, Math.min(fim, t)) : null));
    const sem = desejo.map((d, i) => (d === null ? i : -1)).filter(i => i >= 0);
    for (const i of sem) {
      const marcos = [30, ...desejo.filter(d => d !== null).sort((x, y) => x - y), fim];
      let melhor = 0;
      for (let k = 1; k < marcos.length; k++) if (marcos[k] - marcos[k - 1] > marcos[melhor + 1] - marcos[melhor]) melhor = k - 1;
      desejo[i] = (marcos[melhor] + marcos[melhor + 1]) / 2;
    }
    const ordem = desejo.map((d, linha) => ({ d, linha })).sort((x, y) => x.d - y.d);
    // 2) posições
    let inicios;
    if (n * TEMPO_MAX >= util) {
      // produtos suficientes: vídeo todo coberto, sem buraco, na ordem em que as coisas são faladas
      const L = util / n;
      inicios = ordem.map((_, i) => Math.round(30 + i * L));
    } else {
      // poucos produtos: todos COLADOS, um atrás do outro, a partir de 0:30, 1 minuto cada, na ordem em que são
      // falados (Erik 01/12: "tem que ser coladinho sempre" — nada de vão entre um produto e outro)
      inicios = ordem.map((_, i) => 30 + i * TEMPO_MAX);
    }
    return ordem.map((o, i) => ({ indice: i, linha: o.linha, inicio: inicios[i], fim: Math.min(inicios[i] + TEMPO_MAX, i + 1 < n ? inicios[i + 1] : fim, fim) }));
  }
  // Vídeo curto com produtos demais: põe tempo só nos que cabem (16 s cada, no mínimo), na ordem em que são
  // falados; os outros ficam marcados, mas sem tempo (antes dava erro depois de já ter marcado tudo).
  function planoQueCabe(duracao, prefs) {
    if (!Number.isFinite(duracao)) throw Error('Duração do vídeo não encontrada.');
    const cabem = Math.max(0, Math.floor((Math.floor(duracao) - 1 - 30) / TEMPO_MIN));
    if (!cabem) return [];
    if (prefs.length <= cabem) return planoPorFala(duracao, prefs);
    const ordem = prefs.map((t, linha) => ({ t: Number.isFinite(t) ? t : Infinity, linha })).sort((a, b) => a.t - b.t).slice(0, cabem);
    return planoPorFala(duracao, ordem.map(o => prefs[o.linha])).map(p => ({ ...p, linha: ordem[p.linha].linha }));
  }
  // Vídeo que JÁ tinha produtos com tempo: os novos entram nos espaços livres (colados, a partir de 0:30),
  // sem passar por cima dos trechos que já existem. prefs = momento falado de cada produto novo.
  function planoNosLivres(duracao, prefs, ocupados) {
    if (!Number.isFinite(duracao)) throw Error('Duração do vídeo não encontrada.');
    const fim = Math.floor(duracao) - 1;
    const oc = ocupados.filter(o => o && Number.isFinite(o.inicio) && Number.isFinite(o.fim)).sort((a, b) => a.inicio - b.inicio);
    const livres = []; let cur = 30;
    for (const o of oc) { if (o.inicio - cur >= TEMPO_MIN) livres.push({ ini: cur, fim: o.inicio }); cur = Math.max(cur, o.fim); }
    if (fim - cur >= TEMPO_MIN) livres.push({ ini: cur, fim });
    const ordem = prefs.map((t, linha) => ({ t: Number.isFinite(t) ? t : Infinity, linha })).sort((a, b) => a.t - b.t);
    const out = []; let k = 0;
    for (const o of ordem) {
      while (k < livres.length && livres[k].fim - livres[k].ini < TEMPO_MIN) k++;
      if (k >= livres.length) break;
      const ini = Math.round(livres[k].ini), f = Math.min(ini + TEMPO_MAX, livres[k].fim);
      out.push({ indice: out.length, linha: o.linha, inicio: ini, fim: f });
      livres[k].ini = f;
    }
    return out;
  }
  function cobertura(plano, duracao) {
    const coberto = plano.reduce((t, p) => t + (p.fim - p.inicio), 0);
    return { coberto, total: Math.max(0, Math.floor(duracao) - 1 - 30), duracao, faltaProdutos: Math.max(0, produtosParaCobrir(duracao) - plano.length) };
  }

  const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  // Texto do campo de horário do editor de tempos: m:ss:quadro (ou h:mm:ss:quadro em vídeo de 1 hora ou mais).
  // 1.23.7: em 0:30 vai "0:30:15" (meio segundo depois): com "0:30:00" o Studio às vezes arredondava para 0:29,9 e
  // recusava ("Não é possível adicionar nos primeiros 30 segundos") — Erik 08/12: "tem vez que entra e tem vez que não".
  // horas = o campo do Studio está em h:mm:ss:quadro, o que acontece em VÍDEO de 1 hora ou mais, mesmo para um
  // tempo antes de 1 h (12/12: num vídeo de 65 min, "4:30:00" era lido como 4 h 30 e o cursor não ia)
  function valorDoCursor(seg, quadro, horas) {
    const ini = Math.round(seg);
    const q = String(quadro ?? (ini <= 30 ? 15 : 0)).padStart(2, '0');
    return horas || ini >= 3600
      ? Math.floor(ini / 3600) + ':' + String(Math.floor(ini % 3600 / 60)).padStart(2, '0') + ':' + String(ini % 60).padStart(2, '0') + ':' + q
      : Math.floor(ini / 60) + ':' + String(ini % 60).padStart(2, '0') + ':' + q;
  }

  // MODO AUTOMÁTICO: o vídeo foi aberto por uma lista com "?pf-auto=1"? Devolve o id do vídeo (ou null).
  // O Studio APAGA o "?pf-auto=1" do endereço logo ao abrir (e um "#" vira outra página, "Ops! Algo deu errado"),
  // por isso olha também o endereço ORIGINAL da abertura (performance → navigation). F5 / voltar não contam.
  function pedidoDaLista(atual, original, tipoNav) {
    const idDe = u => (String(u || '').match(/\/video\/([A-Za-z0-9_-]{11})\/edit/) || [])[1] || null;
    const temPedido = u => /[?#&]pf-auto\b/.test(String(u || ''));
    if (temPedido(atual) && idDe(atual)) return idDe(atual);
    if (tipoNav && tipoNav !== 'navigate') return null;
    if (temPedido(original) && idDe(original) && (!idDe(atual) || idDe(atual) === idDe(original))) return idDe(original);
    return null;
  }
  // 1.23.5: link do "Atualizar" com a versão no fim: o GitHub e o navegador guardam o link puro por até 5 min
  // (o Tampermonkey instalava a versão de antes). Continua terminando o caminho em ".user.js": o Tampermonkey reconhece.
  function linkDeAtualizacao(base, versao, agora = Date.now()) {
    const v = /^\d+(\.\d+){1,3}$/.test(String(versao || '')) ? String(versao) : String(agora);
    return String(base).split('?')[0] + '?v=' + v;
  }
  // 1.23.6: o "?v=" NÃO bastou (o GitHub ignora o "?" e entrega a cópia guardada). O link pelo CÓDIGO da publicação
  // (commit) é sempre o arquivo certo, na hora. A API diz qual é o último código.
  const URL_ULTIMO_COMMIT = 'https://api.github.com/repos/erikbrasil/produtos-flow/commits/main';
  function linkDoCommit(sha) {
    return /^[0-9a-f]{40}$/.test(String(sha || '')) ? 'https://raw.githubusercontent.com/erikbrasil/produtos-flow/' + sha + '/produtos-flow.user.js' : null;
  }

  // ===================== APRENDER COM AS VENDAS (1.23.0) =====================
  // O botão "📈 Vendas" do painel abre as Análises do Studio (Shopping, por produto) e lê a tabela:
  // pedidos, comissão, cliques. Depois, produto que JÁ VENDEU (ou teve muito clique) neste canal:
  //  • entra na busca quando tem a ver com o corte (2 palavras marcantes dele faladas, igual aos aprovados);
  //  • ganha a vez entre resultados da MESMA busca;
  //  • os 3 melhores viram os primeiros coringas (antes de microfone, fone…).
  const CANAL_FLOW = 'UC3uYvpJ3J6oNoNYRXfZXjEw';
  // número do jeito que o Studio mostra: "1.234", "12,34", "US$ 1.234,56", "1,2 mil", "—"
  function numeroBR(txt) {
    let s = String(txt == null ? '' : txt).trim().toLowerCase();
    if (!s || /^[-–—]+$/.test(s)) return 0;
    const mult = /\bmil\b/.test(s) ? 1e3 : /\b(?:mi|milh[õo]es|milh[aã]o)\b/.test(s) ? 1e6 : 1;
    s = s.replace(/[^\d.,-]/g, '');
    if (!/\d/.test(s)) return NaN;
    if (s.includes(',') && s.includes('.')) {
      const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
      s = s.split(dec === ',' ? '.' : ',').join('').replace(dec, '.');
    } else if (s.includes(',')) s = s.replace(/,/g, '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n * mult : NaN;
  }
  const LINHA_NUMERO = /^(?:[-–—]+|(?:US\$|R\$|\$|€|£)?\s*\d[\d.,]*\s*(?:mil|mi)?)$/i;
  // Uma linha da tabela (innerText) = nome do produto e depois, na ordem do endereço: vendas, pedidos,
  // comissão, cliques, impressões (cada um pode vir com um "12,3%" do lado, que é ignorado).
  function lerLinhasVendas(textos) {
    const out = [];
    for (const t of textos || []) {
      const linhas = String(t || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
      if (linhas.length < 6) continue;
      const nome = linhas[0];
      if (/^total\b/i.test(nome) || LINHA_NUMERO.test(nome)) continue;
      const nums = linhas.slice(1).filter(l => !/%$/.test(l) && LINHA_NUMERO.test(l)).map(numeroBR);
      if (nums.length < 5 || nums.slice(0, 5).some(n => !Number.isFinite(n))) continue;
      const [vendas, pedidos, comissao, cliques, impressoes] = nums;
      out.push({ nome, vendas, pedidos, comissao, cliques, impressoes });
    }
    return out;
  }
  function juntarVendas(...listas) {
    const m = new Map();
    for (const v of listas.flat()) {
      if (!v || !v.nome) continue;
      const k = norm(v.nome), a = m.get(k);
      if (!a) { m.set(k, { ...v }); continue; }
      for (const c of ['vendas', 'pedidos', 'comissao', 'cliques', 'impressoes']) a[c] = Math.max(a[c] || 0, v[c] || 0);
    }
    return [...m.values()];
  }
  // pedido vale muito mais que clique (clique sem pedido ainda puxa venda de outra coisa)
  const pontosVenda = v => !v ? 0 : (v.pedidos || 0) * 30 + (v.cliques || 0);
  const vendeuOuClicou = v => (v.pedidos || 0) >= 1 || (v.cliques || 0) >= 10;
  function vendaDoProduto(nome, vendas) {
    let melhor = null;
    for (const v of vendas || []) if ((norm(v.nome) === norm(nome) || repetido(v.nome, nome)) && pontosVenda(v) > pontosVenda(melhor)) melhor = v;
    return melhor;
  }
  // nome do produto → busca curta ("Livro - Pai Rico, Pai Pobre: edição..." → "Pai Rico, Pai Pobre")
  // 08/12: "Dvd - Lula - O Filho Do Brasil" virava a busca "Dvd" e trazia qualquer DVD ("Dvd Explosão Black")
  // em todo corte de política. Agora junta os pedaços do nome até ter 2 palavras que dizem O QUE é o produto
  // (tipo de mídia não conta): "Dvd Lula O Filho Do Brasil", "Brasil Uma Biografia", "Combo Coleção De Manuais Da Nutrição".
  const TIPO_MIDIA = ['dvd', 'dvds', 'vinil', 'bluray', 'blu', 'ray', 'combo', 'filme', 'colecao'];
  const palavrasDoProduto = b => palavrasFortes(b).filter(w => !TIPO_MIDIA.includes(w));
  const buscaDoNome = nome => {
    const s = String(nome || '').replace(/^\s*livro\s*[-–:]?\s*/i, '');
    // o que vem depois de "(" é idioma/edição ("1984 (Português)", "Livro da Filosofia (O)"): fica de fora
    const semParenteses = s.split('(')[0].replace(/[\s\-–:|]+$/, '').trim() || s;
    const pedacos = semParenteses.split(/\s[-–]\s|:\s|\||\(/).map(p => p.trim()).filter(Boolean);
    let busca = '';
    for (const p of pedacos) {
      if (busca && !palavrasFortes(p).length) continue; // pedaço sem palavra nenhuma não acrescenta nada
      const junto = busca ? busca + ' ' + p : p;
      if (busca && junto.length > 60) break;
      busca = junto;
      if (palavrasDoProduto(busca).length >= 2) break;
    }
    return busca.slice(0, 60).trim();
  };
  // os que venderam E têm a ver com este corte (mesma régua dos "aprovados antes")
  function vendidosQueValem(vendas, textoCorte, temFala, max = 4) {
    const cand = (vendas || []).filter(vendeuOuClicou).sort((a, b) => pontosVenda(b) - pontosVenda(a));
    return aprovadosQueValem(cand, textoCorte, temFala).slice(0, max);
  }
  // os melhores do canal viram os primeiros coringas (só quem teve pedido ou 20+ cliques)
  function coringasDeVenda(vendas, n = 3) {
    return (vendas || []).filter(v => (v.pedidos || 0) >= 1 || (v.cliques || 0) >= 20)
      .sort((a, b) => pontosVenda(b) - pontosVenda(a)).map(v => buscaDoNome(v.nome)).filter(b => palavrasDoProduto(b).length).slice(0, n);
  }
  // endereço das Análises do Studio: tabela por produto, do canal inteiro, desde sempre (só 50 linhas carregam:
  // por isso lê 2 vezes, ordenado por cliques e por pedidos)
  function urlVendas(canal, coluna) {
    return 'https://studio.youtube.com/channel/' + canal + '/analytics/tab-overview/period-default/explore?entity_type=CHANNEL&entity_id=' + canal +
      '&time_period=lifetime&explore_type=TABLE_AND_CHART&metric=TOTAL_SALES&t_metrics=TOTAL_SALES&t_metrics=ORDERS_COUNT&t_metrics=EARNED_COMMISSION' +
      '&t_metrics=OFFER_CLICKS&t_metrics=PRODUCT_TRANSACTION_IMPRESSIONS&dimension=SHOPPING_ITEM&o_column=' + coluna + '&o_direction=ANALYTICS_ORDER_DIRECTION_DESC';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { pareceEpisodio, videoLongo, textoFaltam, LIMITE_STUDIO, valorDoCursor, linkDoCommit, linkDeAtualizacao, nomesDoTeste, semOsDoTeste, pedidoDaLista, numeroBR, lerLinhasVendas, juntarVendas, vendaDoProduto, buscaDoNome, vendidosQueValem, coringasDeVenda, urlVendas, pontosVenda, planoQueCabe, planoNosLivres, ehNomeProprio,pastaDoEndereco, itensDaListagem, urlDoEndereco, versaoMaior, aprovadosQueValem, maisDasBuscas, acharTranscricaoNaPasta, conferirDuracao, pedidoChatGPT, lerRespostaChatGPT, lerArquivoTranscricao, nomesNoCorte, planoPorFala, assuntosDaFala, expressoesDaFala, semPropaganda, MAPA_FALA, livrosCitados, momentoNaFala, atribuirTrechos, palavrasDaFala, frequencia, palavrasDoTitulo, produtosParaCobrir, cobertura, ehPessoa, repetido, CITADOS, CORINGAS_PADRAO, norm, tem, detectar, planoDeBuscas, aceita, escolher, planoDeTempos, linkEpisodio, nomeDoEpisodio, nomesDoEpisodio, titulo1, limparDescricao, lerExtras, CONVIDADOS, TEMAS, INDISPONIVEL };
    return;
  }

  // ====================================================================================
  //  PARTE QUE MEXE NA TELA DO STUDIO
  // ====================================================================================

  const cfg = {
    alvo: Number(GM_getValue('alvo', 10)) || 10,
    auto: GM_getValue('auto', true) !== false,
    // 1.23.4: vídeo aberto pela lista começa sozinho? (Erik 07/12: desliga para mostrar o INICIAR numa apresentação)
    autoLista: GM_getValue('auto-lista', true) !== false,
    maximo: Number(GM_getValue('maximo', 15)) || 15,
    minimo: Number(GM_getValue('minimo', 5)) || 5,
    extras: String(GM_getValue('extras', '')),
    dica: '',
    coringas: (v => v.trim() === CORINGAS_ANTIGOS ? CORINGAS_PADRAO.join('\n') : v)(String(GM_getValue('coringas', CORINGAS_PADRAO.join('\n')))),
  };
  const listaCoringas = () => cfg.coringas.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const log = [];
  let ocupado = false, parar = false, etapa = 'inicio', ultimaDeteccao = null, ultimosEscolhidos = [], ultimosCandidatos = [], ultimaCobertura = null, ultimasFrases = null;
  let soPalavras = null; // vídeo em que a pessoa mandou seguir sem transcrição (só título + palavras digitadas)
  // estado da prévia: todos os achados, buscas puladas, alternativas por busca, duração e chaves de aprendizado
  let previa = { achados: [], pulados: [], alternativas: new Map(), duracao: NaN, faltam: 0, jaTem: 0, recentes: [], chaves: [], segs: null };

  const espera = ms => new Promise(r => setTimeout(r, ms));
  const humano = () => espera(450 + Math.random() * 500);
  function registrar(msg, extra) {
    log.push({ t: new Date().toISOString().slice(11, 19), msg, ...(extra ? { extra } : {}) });
    if (log.length > 400) log.shift();
    status(msg);
  }

  // Studio usa "shadow DOM": é preciso entrar em cada sombra para achar os botões.
  function raizes(root = document) {
    const out = [root];
    if (root.shadowRoot) out.push(root.shadowRoot);
    for (let i = 0; i < out.length; i++) for (const el of out[i].querySelectorAll('*')) if (el.shadowRoot) out.push(el.shadowRoot);
    return out;
  }
  const todos = (sel, root = document) => raizes(root).flatMap(r => [...r.querySelectorAll(sel)]);
  const visivel = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const habilitado = el => !!el && el.disabled !== true && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true';
  const pai = el => el.parentElement || el.getRootNode()?.host || null;
  const dentro = (painel, el) => { for (let p = el; p; p = pai(p)) if (p === painel) return true; return false; };
  const umVisivel = lista => { const v = [...new Set(lista)].filter(visivel); return v.length ? v[0] : null; };

  function campo(tipo) {
    const sel = { titulo: ['#title-textarea #textbox', '#title-textarea textarea'], descricao: ['#description-textarea #textbox', '#description-textarea textarea'] }[tipo];
    for (const s of sel) { const el = umVisivel(todos(s)); if (el) return el; }
    const rot = tipo === 'titulo' ? /^(Título|Title)/i : /^(Descrição|Description)/i;
    return umVisivel(todos('textarea,[contenteditable="true"]').filter(el => rot.test(el.getAttribute('aria-label') || '')));
  }
  const textoDe = el => !el ? '' : (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') ? el.value : el.innerText;

  // Título com TESTE A/B: o campo normal pode sumir ou virar vários títulos (A, B, C).
  // Junta todos os títulos que achar; se não achar nenhum campo, usa o nome do vídeo
  // na barra da esquerda e, por último, o título público do vídeo (oEmbed).
  // Título provisório do rascunho ("INSIRA UM TÍTULO ⬇ PREENCHER DESCRIÇÃO", "Sem título"…) não serve para buscar
  // produto ("insira"): aí o título vem do NOME DO ARQUIVO do vídeo, que é o título de verdade.
  const TITULO_PROVISORIO = /insira um t[ií]tulo|preencher descri[cç][aã]o|^\s*(sem t[ií]tulo|untitled|novo v[ií]deo)\s*$/i;
  async function lerTitulo() {
    const t = await lerTitulo0();
    if (t && !t.split(' | ').every(x => TITULO_PROVISORIO.test(x))) return t.split(' | ').filter(x => !TITULO_PROVISORIO.test(x)).join(' | ');
    const arq = nomeArquivoDoVideo();
    if (arq) { registrar('Título provisório no Studio: usando o nome do arquivo como título — ' + arq); return arq; }
    return TITULO_PROVISORIO.test(t || '') ? '' : (t || '');
  }
  async function lerTitulo0() {
    const visto = new Set(), titulos = [];
    const add = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t && t.length > 3 && !visto.has(t)) { visto.add(t); titulos.push(t); } };
    add(textoDe(campo('titulo')));
    // campos de título do teste A/B ("Título 1", "Título 2", "Title A"…)
    for (const el of todos('textarea,[contenteditable="true"],input[type="text"]')) {
      const rot = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || '');
      if (/^(T[ií]tulo|Title)\b/i.test(rot) && visivel(el)) add(textoDe(el));
    }
    // cartões do teste A/B que mostram os títulos como texto
    for (const el of todos('[id*="title" i], [class*="title" i]')) {
      const host = el.closest && el.closest('[class*="test" i], [id*="test" i], [class*="experiment" i], [id*="experiment" i]');
      if (host && visivel(el) && !el.children.length) add(el.textContent);
    }
    if (titulos.length) return titulos.join(' | ');
    // barra da esquerda: "Seu vídeo" + nome do vídeo
    const nome = umVisivel(todos('ytcp-navigation-drawer #entity-name, ytcp-navigation-drawer .entity-name, #entity-name, .entity-name, ytcp-video-info #video-title'));
    if (nome) { add(nome.textContent); if (titulos.length) return titulos[0]; }
    // título público
    const id = (location.pathname.match(/\/video\/([A-Za-z0-9_-]{11})/) || [])[1];
    if (id) { try { const t = await tituloOEmbed(id); if (t) return t; } catch {} }
    return '';
  }
  function lerTags() {
    return [...new Set(todos('ytcp-video-tags ytcp-chip, ytcp-chip-bar ytcp-chip, #chip-bar ytcp-chip').map(c => (c.innerText || c.textContent || '').trim()).filter(Boolean))].slice(0, 60);
  }

  // Painel da frente (diálogo "Marcar produtos" ou "Adicionar marcações de tempo")
  function painelProdutos() {
    const dialogos = [...new Set(todos('ytcp-dialog, tp-yt-paper-dialog, [role="dialog"]').filter(visivel))];
    const comTitulo = re => dialogos.filter(d => re.test((d.innerText || '').trim()));
    // o menor diálogo que começa com o título é o certo
    const ordenar = l => l.sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
    const marcar = ordenar(comTitulo(/^Marcar produtos\b/));
    if (marcar.length) return { tipo: 'seletor', el: marcar[0] };
    const tempos = ordenar(comTitulo(/^Adicionar marcações de tempo\b/));
    if (tempos.length) return { tipo: 'tempos', el: tempos[0] };
    return null;
  }

  function contagemMarcados(painel) {
    const txt = painel.innerText || '';
    if (/Nenhum produto marcado/.test(txt)) return 0;
    const n = [...new Set([...txt.matchAll(/\b(\d+) produtos? marcados?\b/g)].map(m => Number(m[1])))];
    if (n.length !== 1) return null;
    return n[0];
  }

  function linhasDeProduto(painel) {
    return todos('ytshopping-product', painel).map(el => {
      const nomeEl = todos('div[role="button"]', el).find(b => (b.textContent || '').trim());
      const nome = nomeEl ? nomeEl.textContent.trim() : '';
      for (let escopo = el; escopo && escopo !== painel && dentro(painel, escopo); escopo = pai(escopo)) {
        const qtd = todos('ytshopping-product', escopo).length + (escopo === el ? 1 : 0);
        if (qtd > 1) break;
        const botoes = todos('ytcp-icon-button', escopo).filter(b => ['Marcar', 'Excluir marcação'].includes((b.getAttribute('aria-label') || b.getAttribute('title') || '').trim()));
        if (botoes.length === 1 && nome) {
          const marcado = (botoes[0].getAttribute('aria-label') || botoes[0].getAttribute('title') || '').trim() === 'Excluir marcação';
          const texto = raizes(escopo).map(r => r.textContent || '').join(' ');
          const img = raizes(escopo).flatMap(r => [...r.querySelectorAll('img')]).map(i => i.currentSrc || i.src || '').find(u => /^(https?:|data:image)/.test(u)) || '';
          const loja = (texto.match(/Amazon(?: Brazil| Brasil)?|Shopee|Mercado Livre|Magalu|Magazine Luiza|Americanas|Submarino|Kabum|KaBuM!?|Netshoes|AliExpress|Casas Bahia|Centauro|Shein|Temu/i) || [''])[0];
          return { el, nome, botao: botoes[0], marcado, indisponivel: INDISPONIVEL.test(texto) || !habilitado(botoes[0]), img, loja };
        }
      }
      return { el, nome, botao: null };
    }).filter(r => r.nome && r.botao);
  }

  async function abrirSeletor() {
    let p = painelProdutos();
    if (p?.tipo === 'seletor') return p.el;
    if (p?.tipo === 'tempos') {
      const voltar = umVisivel(todos('#timestamp-editor-back-button', p.el));
      if (!habilitado(voltar)) throw Error('Não achei o botão Voltar do editor de tempos.');
      voltar.click();
    } else {
      // Aba Detalhes > botão Produtos > Editar produtos
      const aba = umVisivel(todos('[role="tab"]').filter(t => /^Detalhes$/.test((t.textContent || '').trim())));
      if (aba && aba.getAttribute('aria-selected') !== 'true') { aba.click(); await espera(800); }
      let editar = umVisivel(todos('#shopping-toolbar-edit'));
      const acharEntrada = () => umVisivel(todos('#products-description-button')) ||
        umVisivel(todos('button, ytcp-button').filter(b => /^(Produtos|Products)$/.test((b.textContent || '').trim())));
      // a página acabou de abrir (ex.: volta da página de Idiomas): o botão "Produtos" aparece uns segundos depois do título
      for (let i = 0; i < 60 && !habilitado(editar) && !habilitado(acharEntrada()) && !parar; i++) {
        if (i === 3) status('Esperando o Studio mostrar o botão "Produtos"…');
        await espera(250);
        editar = umVisivel(todos('#shopping-toolbar-edit'));
      }
      if (parar) throw Error('Parado por você.');
      if (!habilitado(editar)) {
        const entrada = acharEntrada();
        if (!habilitado(entrada)) throw Error('Não achei o botão "Produtos" na aba Detalhes (esperei 15 s). O canal está com o YouTube Shopping ativo?');
        entrada.scrollIntoView({ block: 'center' }); entrada.click();
        for (let i = 0; i < 50 && !habilitado(editar = umVisivel(todos('#shopping-toolbar-edit'))); i++) await espera(150);
      }
      if (habilitado(editar)) { editar.scrollIntoView({ block: 'center' }); editar.click(); }
    }
    for (let i = 0; i < 60; i++) { p = painelProdutos(); if (p?.tipo === 'seletor') return p.el; await espera(200); }
    throw Error('O Studio não abriu a janela "Marcar produtos".');
  }

  function escreverCampo(input, valor) {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, valor);
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    for (const tipo of ['keydown', 'keypress', 'keyup']) input.dispatchEvent(new KeyboardEvent(tipo, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true, cancelable: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function buscar(painel, texto) {
    const campoBusca = umVisivel(todos('input#search-input', painel)) || umVisivel(todos('input[role="searchbox"], input[type="search"]', painel));
    if (!campoBusca) throw Error('Não achei o campo de busca da janela "Marcar produtos".');
    const antes = JSON.stringify(linhasDeProduto(painel).map(r => r.nome));
    escreverCampo(campoBusca, texto);
    const inicio = Date.now(); let anterior = '', estavel = 0;
    while (Date.now() - inicio < 15000) {
      await espera(500);
      if (parar) throw Error('Parado por você.');
      const txt = painel.innerText || '';
      const vazio = /Nenhum produto encontrado|Nenhum resultado|Não encontramos|Nada encontrado|Não há produtos|Sem resultados/i.test(txt);
      const agora = JSON.stringify(linhasDeProduto(painel).map(r => r.nome));
      estavel = agora === anterior ? estavel + 1 : 0; anterior = agora;
      if (vazio && Date.now() - inicio > 1200) return [];
      if (estavel >= 2 && (agora !== antes || Date.now() - inicio > 4000)) break;
    }
    return linhasDeProduto(painel);
  }

  // Busca com memória de 1 dia: cortes do mesmo episódio repetem muita busca. A marcação sempre busca de verdade.
  const VALIDADE_BUSCA = 24 * 3600 * 1000;
  async function buscarComCache(painel, q) {
    const chave = 'busca:' + norm(q.busca);
    let linhas = null, guardada = false;
    // "🧹 Do zero" (1.23.3) apaga a memória de buscas: o que foi guardado antes dele não vale mais
    const zeradas = Number(GM_getValue('pf-buscas-zeradas', '') || 0);
    try { const g = JSON.parse(GM_getValue(chave, '') || 'null'); if (g && Date.now() - g.t < VALIDADE_BUSCA && g.t > zeradas) { linhas = g.linhas; guardada = true; } } catch {}
    if (!linhas) {
      registrar('Buscando: ' + q.busca);
      const vivas = await buscar(painel, q.busca);
      linhas = vivas.filter(l => !l.indisponivel).map(l => ({ nome: l.nome, img: l.img || '', loja: l.loja || '', marcado: !!l.marcado }));
      // busca sem resultado não fica guardada (pode ter sido o Studio demorando)
      if (linhas.length) try { GM_setValue(chave, JSON.stringify({ t: Date.now(), linhas: linhas.map(({ marcado, ...x }) => x) })); } catch {}
      await humano();
    } else registrar('Busca guardada: ' + q.busca);
    const aceitos = [];
    for (const l of linhas) {
      if (l.marcado || !aceita(l.nome, q)) continue;
      aceitos.push({ nome: l.nome, img: l.img, loja: l.loja, busca: q.busca, origem: q.origem, rotulo: q.rotulo, chaves: q.chaves || [], tempo: q.tempo, ...(q.principal ? { principal: true } : {}) });
    }
    previa.alternativas.set(q.busca, aceitos);
    registrar('  ' + q.busca + ': ' + linhas.length + ' resultado(s), ' + aceitos.length + ' servem' + (guardada ? ' (guardada)' : ''));
    return { total: linhas.length, aceitos, guardada };
  }
  // Aprendizado: o que vocês aprovam fica guardado por episódio, convidado e assunto (neste navegador)
  function chavesDeAprendizado(det, idEpisodio) {
    const c = [];
    if (idEpisodio) c.push('ep:' + idEpisodio);
    for (const g of (det.convidados || []).slice(0, 2)) c.push('conv:' + norm(g.nome));
    for (const a of (det.assuntos || []).slice(0, 3)) c.push('assunto:' + norm(a.buscas[0][0]));
    for (const t of (det.temas || []).filter(t => t.doCorte).slice(0, 2)) c.push('tema:' + t.id);
    return c;
  }
  function lerAprovados(chaves) {
    let banco = {}; try { banco = JSON.parse(GM_getValue('aprovados2', '{}')); } catch {}
    const out = [];
    for (const k of chaves) for (const x of (banco[k] || [])) if (!out.some(o => repetido(o.nome, x.nome))) out.push({ ...x, chave: k });
    return out.slice(0, 8);
  }
  function guardarAprovados(chaves, produtos) {
    if (!chaves.length || !produtos.length) return;
    let banco = {}; try { banco = JSON.parse(GM_getValue('aprovados2', '{}')); } catch {}
    for (const k of chaves) {
      const lista = banco[k] || [];
      for (const p of produtos) { const i = lista.findIndex(x => repetido(x.nome, p.nome)); if (i >= 0) lista.splice(i, 1); lista.unshift({ nome: p.nome, busca: p.busca, t: Date.now() }); }
      banco[k] = lista.slice(0, 12);
    }
    const ks = Object.keys(banco); if (ks.length > 300) for (const k of ks.slice(0, ks.length - 300)) delete banco[k];
    GM_setValue('aprovados2', JSON.stringify(banco));
  }
  async function marcarUm(painel, linha) {
    const antes = contagemMarcados(painel);
    linha.botao.scrollIntoView({ block: 'center' });
    await humano();
    linha.botao.click();
    for (let i = 0; i < 35; i++) {
      await espera(100);
      const agora = contagemMarcados(painel);
      if (antes !== null && agora === antes + 1) return true;
      // contador ilegível: confere pela própria linha do produto (virou "marcado")
      if (antes === null) { const l = linhasDeProduto(painel).find(x => x.nome === linha.nome); if (l && l.marcado) return true; }
    }
    return false;
  }

  // ---------- etapa 1: escolher e marcar ----------
  async function etapaProdutos() {
    // aberto na página "Idiomas/Legendas": lê a legenda daqui mesmo, guarda e volta para Detalhes
    const naLegenda = location.pathname.match(/\/video\/([A-Za-z0-9_-]{11})\/translations/);
    if (naLegenda) {
      const id = naLegenda[1];
      const veioDeDetalhes = GM_getValue('pf-ir-legenda', '') === id;
      const voltar = async () => {
        GM_setValue('pf-ir-legenda', ''); GM_setValue('pf-continuar', id);
        try { document.querySelectorAll('ytve-captions-editor-modal, tp-yt-paper-dialog').forEach(d => d.style && (d.style.display = 'none')); } catch {}
        await espera(800);
        semAvisoDeSaida(); // sem o "Sair do site? As alterações podem não ser salvas" (aqui nada foi alterado)
        await irPara('/video/' + id + '/edit');
      };
      registrar('Página de Idiomas: lendo a legenda do corte (não salvo nada)…');
      try {
        const r = await lerLegendaNoQuadro(document, window);
        GM_setValue('legenda:' + id, JSON.stringify({ ...r, t: Date.now() }));
        status('Legenda guardada (' + r.segs.length + ' frases). Voltando para Detalhes…');
        return await voltar();
      } catch (e) {
        if (e.naoTrocou) throw e; // a legenda foi lida; só a volta para Detalhes que não aconteceu
        if (parar) { GM_setValue('pf-ir-legenda', ''); throw Error('Parado por você.'); }
        if (e.gerando) {
          // YouTube ainda gerando: pergunta uma vez se espera; depois tenta de novo a cada 30 s recarregando a página
          const t0 = Number(GM_getValue('pf-ir-legenda-t0', 0)) || Date.now();
          // sem caixa de "OK/Cancelar" (ela travava a página inteira): espera sozinho; para sair, clique em ■ Parar
          const esperar = true;
          if (GM_getValue('pf-ir-legenda-espera', '') !== '1') { GM_setValue('pf-ir-legenda-espera', '1'); GM_setValue('pf-ir-legenda', id); GM_setValue('pf-ir-legenda-t0', t0); }
          if (esperar && Date.now() - t0 < 15 * 60000) {
            // episódio inteiro logo depois da live: a legenda pode levar horas. Dá para seguir sem ela (título + palavras
            // digitadas) em vez de esperar os 15 min (antes o ■ Parar deixava a pessoa presa na página de Idiomas)
            let semEsperar = false;
            acoes(btn('Seguir sem a legenda', () => { semEsperar = true; status('Seguindo sem a legenda…'); }, 'sec'), btn('■ Parar', () => { parar = true; status('Parando…'); }, 'perigo'));
            for (let i = 30; i > 0 && !semEsperar; i--) { if (parar) { GM_setValue('pf-ir-legenda', ''); throw Error('Parado por você.'); } status('Esperando a legenda do YouTube… nova tentativa em ' + i + ' s (' + mmss((Date.now() - t0) / 1000) + ' esperando). Para não esperar, clique em "Seguir sem a legenda".'); await espera(1000); }
            if (!semEsperar) { await irPara(null); return; } // recarrega
            e.message = 'você mandou seguir sem esperar a legenda';
          } else e.message = esperar ? 'a legenda não ficou pronta em 15 minutos' : 'o YouTube ainda estava gerando a legenda';
        }
        GM_setValue('pf-legenda-falhou', JSON.stringify({ id, motivo: e.message, t: Date.now() }));
        if (veioDeDetalhes || GM_getValue('pf-ir-legenda-espera', '') === '1') { status('Legenda: ' + e.message + '. Voltando para Detalhes para seguir pelo título…'); return await voltar(); }
        throw e;
      }
    }
    const titulo = (await lerTitulo()).trim();
    const descricao = textoDe(campo('descricao'));
    if (!titulo) throw Error('Abra a página de detalhes do vídeo (ou o rascunho) antes de começar — não achei o título (nem no teste A/B).');
    if (titulo.includes(' | ')) registrar('Teste A/B: usando todos os títulos — ' + titulo.slice(0, 160));
    const tags = lerTags();
    const idEp = linkEpisodio(descricao);
    let tituloEpisodio = '';
    if (idEp) {
      tituloEpisodio = await tituloDoEpisodio(idEp).catch(e => { registrar('Não consegui ler o episódio completo: ' + e.message); return ''; });
    }
    // o vídeo É o episódio inteiro (ex.: a live, depois de terminar): o próprio título diz quem são os convidados
    if (!tituloEpisodio && pareceEpisodio(titulo)) { tituloEpisodio = titulo; registrar('Este vídeo é o episódio inteiro: uso o título para achar os convidados.'); }
    // convidado que não está na lista: procura a profissão dele na Wikipédia (sem IA)
    // fala do corte (legenda automática) → assuntos centrais
    let transcricao = '', segs = null, motivoLegenda = '';
    const idVideo = idDoVideo();
    // a página recarregou (ida à página de Idiomas, F5): traz de volta as palavras digitadas para este vídeo
    if (!cfg.dica) { const g = dicaGuardada(); if (g) { cfg.dica = g; const d = document.getElementById('pf-dica'); if (d) d.value = g; registrar('Palavras digitadas antes, guardadas: ' + g); } }
    if (transcricaoArquivo && transcricaoArquivo.id !== (idVideo || location.pathname)) transcricaoArquivo = null; // era de outro vídeo
    // achada na pasta antes de o vídeo carregar (sem conferir a duração): procura de novo, agora com a duração
    if (transcricaoArquivo && transcricaoArquivo.daPasta && !transcricaoArquivo.durConferida && Number.isFinite(duracaoDoVideo())) transcricaoArquivo = null;
    let erroLeitura = null;
    if (!transcricaoArquivo) { try { await carregarDaPasta(false); } catch (e) { erroLeitura = e; registrar('Pasta das transcrições: ' + e.message); } }
    // Tem pasta escolhida mas a transcrição deste vídeo não está lá: NÃO vai sozinho para a legenda do YouTube
    // (sair da página faz perder a pasta). Avisa, continua procurando a cada minuto e deixa você escolher.
    // (se a legenda do YouTube já falhou para este vídeo, não para de novo aqui: segue e mostra o motivo)
    // a legenda do YouTube já falhou neste vídeo (há menos de 30 min): não para de novo pedindo a legenda
    // (antes o aviso valia uma vez só e o INICIAR seguinte caía no mesmo beco: ia e voltava sem legenda)
    const legendaJaFalhou = !!legendaFalhou(idVideo);
    // "Legenda YT" escolhida no painel (lote de vídeos antigos): não para aqui, vai direto à legenda do YouTube
    const direto = ytFixa() || autoDoVideo(idVideo);
    if (!transcricaoArquivo && idVideo && direto) registrar((ytFixa() ? 'Legenda YT escolhida' : 'Modo automático') + ': a transcrição não está na pasta, vou direto à legenda do YouTube.');
    if (!transcricaoArquivo && idVideo && !direto && soPalavras !== idVideo && !legendaJaFalhou && GM_getValue('pf-forcar-legenda', '') !== idVideo && !GM_getValue('legenda:' + idVideo, '')) {
      const hp = await lerPasta().catch(() => null);
      if (hp) {
        const base = nomeArquivoDoVideo();
        const quem = base ? '“' + (base.length > 42 ? base.slice(0, 40) + '…' : base) + '”' : 'deste vídeo';
        // sem permissão de ler o disco ≠ "não tem a transcrição": diz qual chave ligar
        const msg = erroLeitura && erroLeitura.semAcesso
          ? 'O Tampermonkey não deixou ler a pasta "' + hp.name + '". Na página de extensões do navegador, Tampermonkey → Detalhes: ligue "Permitir acesso aos URLs de arquivo" e ponha "Acesso ao site" em "Em todos os sites". Depois aperte F5.'
          : 'Não achei a transcrição de ' + quem + ' na pasta "' + hp.name + '" (nem nas subpastas). Confiro de novo a cada minuto; quando achar, clique em INICIAR.';
        registrar('Pasta "' + hp.name + '": sem transcrição de ' + quem + '. Não fui para a legenda do YouTube sozinho.');
        atualizarFonte(msg);
        // sem transcrição (ex.: live sem legenda ainda): dá para seguir só pelo título + palavras digitadas
        const temPalavras = !!cfg.dica.trim();
        status(msg + (temPalavras ? ' Ou clique em "Seguir só com as palavras".' : ' Ou escreva o assunto na caixa (ex.: GTA 6, PlayStation 5) e clique em "Seguir só com as palavras".') +
          (erroLeitura && erroLeitura.semAcesso ? '' : ' Vídeo antigo? Clique no quadrado "Legenda YT" e eu não paro mais aqui por 12 h.'));
        agendarNovaProcura(idVideo || location.pathname);
        acoes(btn('▶ INICIAR', () => rodar(etapaProdutos), 'pf-brilho'),
          btn('Seguir só com as palavras', () => { soPalavras = idVideo; rodar(etapaProdutos); }, 'sec'),
          btn('Usar a legenda do YouTube', () => { GM_setValue('pf-legenda-falhou', ''); GM_setValue('pf-forcar-legenda', idVideo); rodar(etapaProdutos); }, 'sec'));
        return;
      }
    }
    if (GM_getValue('pf-forcar-legenda', '') === idVideo) GM_setValue('pf-forcar-legenda', '');
    // transcrição de outro vídeo (outro tamanho) deixa todos os tempos errados: não usa
    if (transcricaoArquivo) {
      const conf = conferirDuracao(transcricaoArquivo.dados, duracaoDoVideo());
      if (conf.ok === false) {
        const nome = transcricaoArquivo.nome;
        transcricaoArquivo = null; try { atualizarFonte(); } catch {}
        throw Error('"' + nome + '" não é deste vídeo: ' + conf.motivo + '. Escolha a transcrição certa (Pasta ou Arquivo) ou clique em Legenda YT.');
      }
    }
    if (transcricaoArquivo) {
      const durs0 = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0);
      const dur = durs0.length ? Math.max(...durs0) : 0;
      const t = transcricaoArquivo.dados;
      segs = t.comTempo ? t.segs.map(x => ({ ...x })) : t.segs.map((x, i, arr) => ({ ini: x.p * dur, fim: (arr[i + 1] ? arr[i + 1].p : 1) * dur, texto: x.texto }));
      transcricao = segs.map(x => x.texto).join(' ');
      registrar('Transcrição do arquivo "' + transcricaoArquivo.nome + '": ' + segs.length + ' trechos' + (t.comTempo ? ' com horário' : ' (sem horário: tempo estimado)') + '. Não preciso da legenda do YouTube.');
    } else if (idVideo && soPalavras === idVideo) {
      motivoLegenda = 'sem transcrição: segui pelo título' + (cfg.dica.trim() ? ' e pelas palavras digitadas' : '');
      registrar('Sem transcrição: sigo pelo título' + (cfg.dica.trim() ? ' e pelas palavras digitadas (' + cfg.dica.trim() + ')' : '') + '. Não fui à página de Idiomas.');
    } else if (idVideo) {
      // legenda: já guardada (lida na página de Idiomas) → usa; senão vai até a página de Idiomas NESTA aba,
      // lê e volta sozinho (funciona em qualquer navegador, porque é a tela de verdade)
      let leg = null;
      try { const g = JSON.parse(GM_getValue('legenda:' + idVideo, '') || 'null'); if (g && g.ok && g.segs && g.segs.length) leg = g; } catch {}
      const falhou = legendaFalhou(idVideo); // vale 30 min; "Usar a legenda do YouTube" apaga e tenta de novo
      if (leg) {
        const durs0 = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0);
        const dur = durs0.length ? Math.max(...durs0) : (leg.dur || 0);
        segs = leg.segs.map((x, i, arr) => ({ ini: x.p * dur, fim: (arr[i + 1] ? arr[i + 1].p : 1) * dur, texto: x.texto }));
        transcricao = segs.map(x => x.texto).join(' ');
        registrar('Legenda do corte: ' + segs.length + ' frases, ' + transcricao.split(' ').length + ' palavras.');
      } else if (falhou) {
        motivoLegenda = falhou.motivo;
        registrar('Legenda: ' + falhou.motivo + '. Sigo pelo título' + (cfg.dica.trim() ? ' e pelas palavras digitadas (' + cfg.dica.trim() + ')' : '') + '.');
      } else {
        registrar('Vou até a página de Idiomas ler a legenda do corte e já volto sozinho (não salvo nada).');
        GM_setValue('pf-ir-legenda', idVideo); GM_setValue('pf-ir-legenda-t0', Date.now()); GM_setValue('pf-ir-legenda-espera', '');
        status('Indo ler a legenda na página de Idiomas… volto sozinho para Detalhes.');
        await espera(600);
        await irPara('/video/' + idVideo + '/translations');
        return;
      }
    } else { motivoLegenda = 'não achei o código do vídeo'; registrar('Não achei o código do vídeo para ler a legenda.'); }
    ultimasFrases = segs;
    // INICIAR já abre a janela de produtos do Studio (antes de pensar nas sugestões)
    status('Abrindo a janela de produtos do Studio…');
    await abrirSeletor();
    const det0 = detectar({ titulo, descricao, tags, tituloEpisodio, extras: cfg.extras, transcricao });
    const wiki = {};
    for (const c of det0.convidados.filter(c => c.desconhecido).slice(0, 2)) {
      const resumo = await resumoWikipedia(c.nome).catch(e => { registrar('Wikipédia sem resposta para ' + c.nome + ': ' + e.message); return ''; });
      if (resumo) { wiki[c.nome] = resumo; registrar('Wikipédia: ' + c.nome + ' — ' + resumo.slice(0, 110) + '…'); }
    }
    const dicas = cfg.dica.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
    const tituloComDica = dicas.length ? titulo + ' | ' + dicas.join(' ') : titulo;
    if (dicas.length) registrar('Assunto digitado: ' + dicas.join(', '));
    const det = detectar({ titulo: tituloComDica, descricao, tags, tituloEpisodio, extras: cfg.extras, wiki, transcricao, segs });
    if (det.livros && det.livros.length) registrar('Livros citados na fala: ' + det.livros.map(l => l.titulo + ' (' + mmss(l.tempo) + ')').join('; '));
    det.dicas = dicas;
    if (det.fala && det.fala.length) registrar('Mais falado no corte: ' + det.fala.join(', '));
    ultimaDeteccao = { legenda: transcricaoArquivo ? 'arquivo "' + transcricaoArquivo.nome + '" (' + (segs ? segs.length : 0) + ' trechos)' : segs ? 'lida (' + segs.length + ' frases)' : (motivoLegenda ? 'não lida — ' + motivoLegenda : ''), assuntos: (det.assuntos || []).map(a => a.buscas[0][0].replace(/^Livro /i, '') + (Number.isFinite(a.tempo) ? ' (' + mmss(a.tempo) + ')' : '')), livros: (det.livros || []).map(l => l.titulo), fala: det.fala || [], palavras: det.palavras || [], titulo, tituloEpisodio, idEpisodio: idEp, tags: tags.slice(0, 15), citados: (det.citados || []).map(c => c.nome), convidados: det.convidados.map(c => c.nome + (c.desconhecido ? ' (do episódio)' : '')), temas: det.temas.map(t => t.nome + ' (' + t.pontos + ')'), wiki: Object.fromEntries(Object.entries(wiki).map(([k, v]) => [k, v.slice(0, 160)])) };
    registrar('Citado no corte: ' + ((det.citados || []).map(c => c.nome).join(', ') || '—') + ' | Convidado: ' + (det.convidados.map(c => c.nome).join(', ') || 'não identificado') + ' | Assunto: ' + (det.temas.map(t => t.nome).join(', ') || 'não identificado'));
    mostrarDeteccao();

    det.semente = [...(idVideo || titulo)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
    previa.chaves = chavesDeAprendizado(det, idEp || '');
    const aprovadosTodos = lerAprovados(previa.chaves);
    det.aprovados = aprovadosQueValem(aprovadosTodos, titulo + ' ' + (det.falaTexto || ''), !!transcricao);
    if (aprovadosTodos.length > det.aprovados.length) registrar('Aprovados antes que não têm nada a ver com este corte (ficaram de fora): ' + aprovadosTodos.filter(a => !det.aprovados.includes(a)).map(a => a.nome.slice(0, 40)).join('; '));
    if (det.aprovados.length) registrar('Aprovados antes (episódio/convidado/assunto): ' + det.aprovados.map(a => a.nome.slice(0, 40)).join('; '));
    // o que já vendeu no canal (botão "📈 Vendas"): entra se tiver a ver com o corte; os melhores viram coringa
    const vendas = lerVendas();
    if (vendas.length) {
      det.vendidos = vendidosQueValem(vendas, titulo + ' ' + (det.falaTexto || ''), !!transcricao).filter(v => !det.aprovados.some(a => repetido(a.nome, v.nome)));
      registrar('Vendas do canal: ' + vendas.length + ' produto(s), lidas ' + idadeVendas() + '.' + (det.vendidos.length ? ' Já venderam e têm a ver com este corte: ' + det.vendidos.map(v => v.nome.slice(0, 40) + ' (' + v.pedidos + ' pedido(s), ' + v.cliques + ' clique(s))').join('; ') : ''));
    } else registrar('Dica: clique em "📈 Vendas" (embaixo do painel) uma vez por semana: eu leio o que vende no canal e dou preferência a esses produtos.');
    if (det.assuntos && det.assuntos.length) registrar('Assuntos da fala: ' + det.assuntos.map(a => palavrasFortes(a.buscas[0][0]).slice(0, 3).join(' ') + (Number.isFinite(a.tempo) ? ' (' + mmss(a.tempo) + ')' : '')).join('; '));
    const recentes = lerRecentes();
    if (recentes.length) registrar('Produtos dos últimos cortes ficam por último (' + recentes.length + ' na lista).');
    const plano = planoDeBuscas(det, [...coringasDeVenda(vendas, 3), ...listaCoringas()]);
    const painel = await abrirSeletor();
    await espera(1200);
    const ja = contagemMarcados(painel);
    if (ja === null) registrar('Aviso: não consegui ler o contador de produtos marcados.');
    const jaTem = ja || 0;
    if (jaTem > 0) registrar('Este vídeo já tem ' + jaTem + ' produto(s). Vou manter e só completar.');
    // quantidade: no automático, o suficiente para cobrir o vídeo inteiro (cada produto cobre até 1 min)
    const durs = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0);
    const duracaoVideo = durs.length ? Math.max(...durs) : NaN;
    let alvo = cfg.alvo;
    if (cfg.auto && Number.isFinite(duracaoVideo)) {
      alvo = Math.min(cfg.maximo, Math.max(cfg.minimo, produtosParaCobrir(duracaoVideo)));
      registrar('Vídeo de ' + mmss(duracaoVideo) + (videoLongo(duracaoVideo) ? ': vídeo longo, o Studio aceita até ' + LIMITE_STUDIO + ' produtos' : ': para cobrir tudo precisa de ' + produtosParaCobrir(duracaoVideo) + ' produto(s)') + '; vou buscar ' + alvo + '.');
    }
    // vídeo curto: não sugere mais produtos do que cabem com tempo (cada tempo precisa de pelo menos 16 s depois de 0:30)
    if (Number.isFinite(duracaoVideo)) {
      const cabem = Math.max(1, Math.floor((Math.floor(duracaoVideo) - 1 - 30) / TEMPO_MIN));
      if (alvo > cabem) { alvo = cabem; registrar('Vídeo curto: só cabem ' + cabem + ' produto(s) com tempo.'); }
    }
    const faltam = Math.max(0, alvo - jaTem);

    const achados = []; const resumoBuscas = []; const pulados = [];
    previa.alternativas = new Map();
    previa.consultas = new Map(); // busca → regra, para trocar um produto que sumir na hora de marcar
    // VÍDEO LONGO (mais de 20 min): metade das vagas é do assunto principal (12/12: o de carro do Akita encheu as
    // vagas com aprovados e assunto de passagem e nem chegou a buscar miniatura de carro)
    if (!(duracaoVideo > 1200)) for (const q of plano) delete q.principal;
    const doPrincipal = Math.ceil(faltam / 2);
    for (const q of plano) {
      previa.consultas.set(q.busca, q);
      if (parar) throw Error('Parado por você.');
      // para quando já há candidatos de sobra
      // já tem candidato de sobra: pula as listas fixas (assunto, convidado, coringa), mas sempre
      // busca o que veio da fala, do que foi citado e do título do corte
      const faltaPrincipal = q.principal && new Set(achados.filter(a => a.principal).map(a => a.busca)).size <= doPrincipal;
      if (!faltaPrincipal && !['fala', 'citado', 'titulo', 'convidado-produto', 'aprovado', 'vendeu'].includes(q.origem) && escolher(achados, faltam, recentes).length >= faltam && achados.length >= faltam + 3) { pulados.push(q); continue; }
      const r = await buscarComCache(painel, q);
      for (const a of r.aceitos) achados.push(a);
      resumoBuscas.push({ busca: q.busca, resultados: r.total, aceitos: r.aceitos.length, guardada: r.guardada || undefined });
    }
    ultimaDeteccao.buscas = resumoBuscas;
    // PRÉVIA: mostra as sugestões (as primeiras já marcadas) e espera você escolher
    const candidatos = escolher(achados, faltam + 6, recentes, vendas);
    for (const c of candidatos) if (!Number.isFinite(c.tempo)) c.tempo = momentoNaFala(segs, c.chaves);
    Object.assign(previa, { achados, pulados, duracao: duracaoVideo, faltam, jaTem, recentes, vendas, segs, idVideo: chaveDoVideo() });
    ultimosCandidatos = candidatos;
    etapa = 'previa';
    registrar('PRÉVIA: ' + candidatos.length + ' sugestão(ões). Escolha quais marcar.');
    mostrarSugestoes(candidatos, faltam, jaTem);
    if (autoDoVideo(idVideo)) status('Confira os produtos e clique em Marcar: depois eu já ponho os tempos sozinho.');
  }

  async function etapaMarcar(escolhidos, jaTem) {
    // a prévia é de UM vídeo: se você abriu outro no Studio (sem recarregar), não marca os produtos dele no vídeo novo
    conferirMesmoVideo();
    const painel = await abrirSeletor();
    await espera(600);
    registrar('Marcando ' + escolhidos.length + ' produto(s)…');
    const marcados = [];
    previa.marcadosAgora = marcados; // se der erro no meio, a prévia volta sem os que já foram marcados
    // agrupa por busca para buscar cada termo uma vez só
    const porBusca = new Map();
    for (const p of escolhidos) { if (!porBusca.has(p.busca)) porBusca.set(p.busca, []); porBusca.get(p.busca).push(p); }
    let travou = false;
    for (const [busca, lista] of porBusca) {
      if (parar) throw Error('Parado por você.');
      if (travou) break;
      const linhas = await buscar(painel, busca);
      try { GM_setValue('busca:' + norm(busca), ''); } catch {} // o que estava guardado pode estar velho
      for (let p of lista) {
        if (parar) throw Error('Parado por você.');
        // lê a linha de NOVO logo antes do clique (o Studio redesenha a lista depois de cada marcação)
        const achar = ls => ls.find(l => l.nome === p.nome && !l.marcado && !l.indisponivel);
        let linha = achar(linhasDeProduto(painel)) || achar(linhas);
        if (!linha) {
          // 12/12: a lista guardada era velha e 3 de 8 sumiam ("abaixo do mínimo"): marca outro da MESMA busca
          const q = previa.consultas && previa.consultas.get(busca);
          const jaVai = nome => [...escolhidos, ...marcados].some(x => repetido(x.nome, nome));
          linha = q ? linhasDeProduto(painel).find(l => !l.marcado && !l.indisponivel && aceita(l.nome, q) && !jaVai(l.nome)) : null;
          if (!linha) { registrar('Sumiu da busca, pulei: ' + p.nome); continue; }
          registrar('Sumiu da busca: ' + p.nome.slice(0, 40) + ' — marquei no lugar: ' + linha.nome.slice(0, 60));
          p = { ...p, nome: linha.nome };
        }
        const ok = await marcarUm(painel, linha);
        if (ok) { marcados.push(p); registrar('Marcado ' + (jaTem + marcados.length) + ': ' + p.nome); }
        else { registrar('O Studio não confirmou a marcação de: ' + p.nome + ' (pode ter chegado ao limite). Parei de marcar.'); travou = true; break; }
      }
    }
    ultimosEscolhidos = marcados;
    guardarMarcadosDoVideo(idDoVideo() || chaveDoVideo(), marcados.map(p => p.nome)); // para o "🧹 Do zero" saber o que tirar
    guardarRecentes(marcados.map(p => p.nome));
    // coringa não é "aprovado para este assunto": não entra no aprendizado
    try { guardarAprovados(previa.chaves, marcados.filter(p => p.origem !== 'coringa')); } catch {}
    const total = contagemMarcados(painel);
    etapa = 'conferir-produtos';
    const pouco = (total ?? 0) < cfg.minimo;
    // modo automático: o "OK" da pessoa foi o Marcar; já põe os tempos sem a Parada 1
    // (se o Studio recusou algum produto, ou nada foi marcado, para na Parada 1 para ela ver)
    if (autoDoVideo(idDoVideo()) && !travou && marcados.length) {
      registrar('Modo automático: ' + (total ?? '?') + ' produto(s) marcado(s); já vou pôr os tempos (sem a Parada 1).');
      status('Produtos marcados. Pondo os tempos…');
      await espera(700);
      return await etapaTempos();
    }
    registrar('PARADA PARA CONFERÊNCIA: ' + (total ?? '?') + ' produto(s) marcado(s).' + (pouco ? ' Ficou abaixo do mínimo (' + cfg.minimo + ').' : ''));
    mostrarConferencia(total, marcados, pouco);
  }

  // ---------- etapa 2: tempos ----------
  // Linhas do editor de tempos. No Studio de verdade, depois de adicionar um tempo o botão "+"
  // fica desativado com o texto "Marcação de tempo já adicionada", e o horário nem sempre aparece
  // escrito na linha — por isso "marcado" olha as três coisas.
  function linhasDeTempo(painel) {
    const botoes = [...new Set(todos('#add-timestamp-button', painel))].filter(b => b.isConnected);
    const seg = s => s.split(':').reduce((n, p) => n * 60 + Number(p), 0);
    return botoes.map((add, i) => {
      let escopo = null;
      for (let s = pai(add); s && s !== painel && dentro(painel, s); s = pai(s)) {
        if (todos('#add-timestamp-button', s).length !== 1) break;
        escopo = s;
      }
      const bruto = ((escopo || add).innerText || (escopo || add).textContent || '');
      const linhasTxt = bruto.split(/\n+/).map(x => x.trim()).filter(Boolean);
      const nome = (linhasTxt.find(x => !/^\+$/.test(x) && !/^\d+:\d{2}/.test(x)) || '').replace(/\s*\+$/, '').slice(0, 140);
      const texto = bruto.replace(/\s+/g, ' ');
      const m = [...texto.matchAll(/(\d+:\d{2}(?::\d{2})?)\s*[-–]\s*(\d+:\d{2}(?::\d{2})?)/g)];
      const rotulo = (add.getAttribute('aria-label') || add.getAttribute('title') || '');
      const intervalo = m.length ? { inicio: seg(m[0][1]), fim: seg(m[0][2]) } : null;
      const marcado = !!intervalo || /j[aá] adicionad/i.test(rotulo) || !habilitado(add);
      return { i, add, escopo, nome, intervalo, marcado };
    });
  }

  // transcrição disponível agora (arquivo/pasta, legenda já lida ou a da última rodada)
  function segsDisponiveis() {
    const id = idDoVideo();
    if (transcricaoArquivo && (!id || transcricaoArquivo.id === id) && transcricaoArquivo.dados.comTempo) return transcricaoArquivo.dados.segs;
    const durs = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0);
    const dur = durs.length ? Math.max(...durs) : 0;
    if (transcricaoArquivo && (!id || transcricaoArquivo.id === id)) return transcricaoArquivo.dados.segs.map(x => ({ ini: x.p * dur, texto: x.texto }));
    if (id) { try { const g = JSON.parse(GM_getValue('legenda:' + id, '') || 'null'); if (g && g.segs && g.segs.length) return g.segs.map(x => ({ ini: x.p * (dur || g.dur || 0), texto: x.texto })); } catch {} }
    // a transcrição da última prévia só vale se for DESTE vídeo (antes ia o texto do vídeo anterior pro ChatGPT)
    if (previa.segs && previa.segs.length && (!previa.idVideo || previa.idVideo === chaveDoVideo())) return previa.segs;
    return null;
  }
  async function copiarPedidoGPT() {
    const segs = segsDisponiveis();
    if (!segs) { status('Ainda não tenho a transcrição: escolha Pasta ou Arquivo, ou clique em INICIAR uma vez para ler a legenda.'); return; }
    const titulo = await lerTitulo().catch(() => '');
    const conv = ultimaDeteccao && ultimaDeteccao.convidados && ultimaDeteccao.convidados.length ? 'Convidado: ' + ultimaDeteccao.convidados.join(', ').replace(/ \(do episódio\)/g, '') : '';
    GM_setClipboard(pedidoChatGPT(titulo, segs, conv), 'text');
    status('Pedido copiado (' + segs.length + ' trechos). Cole no ChatGPT (Ctrl+V e Enter), copie a resposta e clique em "Colar resposta".');
    try { GM_openInTab('https://chatgpt.com/', { active: true }); } catch {}
  }
  async function colarRespostaGPT() {
    let texto = '';
    try { texto = await navigator.clipboard.readText(); } catch {}
    let itens = lerRespostaChatGPT(texto);
    if (!itens.length) { texto = window.prompt('Cole aqui a resposta do ChatGPT (as linhas "m:ss | termo | motivo"):', '') || ''; itens = lerRespostaChatGPT(texto); }
    if (!itens.length) { status('Não reconheci a resposta. Ela precisa ter linhas assim: 3:12 | livro O Capital | motivo'); return; }
    rodar(() => etapaGPT(itens));
  }
  async function etapaGPT(itens) {
    registrar('ChatGPT sugeriu ' + itens.length + ' produto(s): ' + itens.map(i => i.busca).join('; '));
    const painel = await abrirSeletor();
    await espera(1000);
    const jaTem = contagemMarcados(painel) || 0;
    const durs = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0);
    const duracaoVideo = durs.length ? Math.max(...durs) : NaN;
    let alvo = cfg.alvo;
    if (cfg.auto && Number.isFinite(duracaoVideo)) alvo = Math.min(cfg.maximo, Math.max(cfg.minimo, produtosParaCobrir(duracaoVideo)));
    const faltam = Math.max(0, alvo - jaTem);
    previa.alternativas = new Map();
    const achados = [], candidatos = [];
    for (const it of itens) {
      if (parar) throw Error('Parado por você.');
      const fortes = palavrasFortes(it.busca).filter(w => w !== 'livro');
      const exige = fortes.length >= 2 ? [[fortes[0]], fortes.slice(1)] : fortes.length ? [[fortes[0]]] : [];
      const q = { busca: it.busca, exige, recusa: /^livro\b/i.test(it.busca) ? RECUSA_LIVRO : ['adesivo', 'capinha', 'pelicula'], origem: 'gpt', rotulo: 'sugestão do ChatGPT', chaves: fortes, tempo: Number.isFinite(it.tempo) ? it.tempo : null };
      const r = await buscarComCache(painel, q);
      achados.push(...r.aceitos);
      const primeiro = r.aceitos.find(a => !candidatos.some(c => repetido(c.nome, a.nome)));
      if (primeiro) candidatos.push(primeiro); else registrar('  nada na loja para: ' + it.busca);
    }
    Object.assign(previa, { achados, pulados: [], duracao: duracaoVideo, faltam, jaTem, recentes: [], segs: segsDisponiveis(), idVideo: chaveDoVideo() });
    etapa = 'previa';
    registrar('PRÉVIA (ChatGPT): ' + candidatos.length + ' produto(s) achados na loja.');
    status(candidatos.length ? 'Sugestões do ChatGPT encontradas no Studio. Escolha e clique em Marcar.' : 'Nenhum produto do ChatGPT foi achado nas lojas do Studio.');
    mostrarSugestoes(candidatos, Math.min(candidatos.length, Math.max(faltam, 1)), jaTem);
  }
  async function etapaTempos() {
    let p = painelProdutos();
    if (!p) throw Error('A janela de produtos fechou. Abra de novo e clique em "INICIAR".');
    if (p.tipo === 'seletor') {
      const total = contagemMarcados(p.el);
      if (!total) throw Error('Nenhum produto marcado para pôr tempo.');
      const avancar = umVisivel(todos('#picker-next-button', p.el));
      if (!habilitado(avancar)) throw Error('O botão "Avançar" não está disponível.');
      avancar.click();
      for (let i = 0; i < 60; i++) { await espera(250); p = painelProdutos(); if (p?.tipo === 'tempos') break; }
      if (p?.tipo !== 'tempos') throw Error('O Studio não abriu "Adicionar marcações de tempo".');
    }
    const painel = p.el;
    // espera carregar linhas, cursor e vídeo
    let linhas = [], cursor = null, cabeca = null, duracao = NaN;
    for (let i = 0; i < 75; i++) {
      linhas = linhasDeTempo(painel);
      cursor = umVisivel(todos('ytcp-media-timestamp-input input', painel));
      cabeca = umVisivel(todos('ytve-playhead#playhead[role="slider"], ytve-playhead[role="slider"]', painel));
      const dur = todos('video', painel).map(v => v.duration).filter(n => Number.isFinite(n) && n > 0);
      duracao = dur.length ? Math.max(...dur) : NaN;
      if (linhas.length && cursor && Number.isFinite(duracao)) break;
      await espera(200);
    }
    if (!linhas.length) throw Error('Não achei as linhas de produto no editor de tempos.');
    if (!cursor) throw Error('Não achei o campo de horário (cursor) do editor de tempos.');
    if (!Number.isFinite(duracao)) throw Error('Não consegui ler a duração do vídeo no editor de tempos.');
    for (const v of todos('video', painel)) try { v.pause(); } catch {}

    // linhas que já têm tempo são puladas (dá para continuar de onde parou).
    const nomes = linhas.map(l => l.nome);
    const porNome = new Set(nomes).size === nomes.length && nomes.every(Boolean);
    const acharLinha = (k) => { const ls = linhasDeTempo(painel); return porNome ? ls.find(l => l.nome === nomes[k]) : ls[k]; };
    if (linhas.every(l => l.marcado)) { etapa = 'conferir-tempos'; registrar('Todos os produtos já têm tempo.'); mostrarFinal(); return; }
    // momento falado de cada produto (vem da prévia); linha ↔ produto pelo começo do nome
    const chaveNome = n => norm(n).slice(0, 28);
    const prefs = nomes.map(n => {
      const p = ultimosEscolhidos.find(x => chaveNome(x.nome) && (chaveNome(n).startsWith(chaveNome(x.nome)) || chaveNome(x.nome).startsWith(chaveNome(n))));
      return p && Number.isFinite(p.tempo) ? p.tempo : null;
    });
    const novas = linhas.map((l, i) => (l.marcado ? -1 : i)).filter(i => i >= 0);
    const ocupados = linhas.filter(l => l.marcado).map(l => l.intervalo);
    let plano, cobrem;
    if (ocupados.length && ocupados.every(Boolean)) {
      // o vídeo já tinha produtos com tempo: os novos vão para os espaços livres, sem passar por cima deles
      plano = planoNosLivres(duracao, novas.map(i => prefs[i]), ocupados).map(p => ({ ...p, linha: novas[p.linha] }));
      cobrem = [...plano, ...ocupados];
      registrar(ocupados.length + ' produto(s) já tinham tempo (' + ocupados.map(o => mmss(o.inicio) + '–' + mmss(o.fim)).join(', ') + '): os novos entram nos espaços livres.');
    } else {
      plano = planoQueCabe(duracao, prefs).filter(p => !linhas[p.linha].marcado);
      cobrem = plano;
    }
    const semTempo = novas.filter(i => !plano.some(p => p.linha === i));
    if (semTempo.length) registrar('Atenção: não coube tempo para ' + semTempo.length + ' produto(s) neste vídeo (cada tempo precisa de pelo menos ' + TEMPO_MIN + ' s): ' + semTempo.map(i => (nomes[i] || '?').slice(0, 40)).join('; ') + '. Eles ficam marcados, mas sem tempo.');
    const comMomento = prefs.filter(Number.isFinite).length;
    registrar(comMomento ? comMomento + ' produto(s) seguem a ordem em que são falados.' : 'Nenhum produto tem momento na fala: ficam na ordem da lista.');
    const jaTinham = linhas.length - novas.length;
    registrar('Duração ' + mmss(duracao) + ' — ' + plano.length + ' tempo(s) para pôr' + (jaTinham ? ' (' + jaTinham + ' já tinham tempo, vou pular)' : '') + '.');
    const cob = cobertura(cobrem, duracao);
    ultimaCobertura = cob;
    registrar(cob.faltaProdutos ? 'Atenção: ' + linhas.length + ' produtos cobrem ' + mmss(cob.coberto) + ' de ' + mmss(cob.total) + '. ' + textoFaltam(cob.faltaProdutos, duracao) : videoLongo(duracao) ? 'Vídeo longo: ' + linhas.length + ' produtos (o limite do Studio), colados a partir de 0:30.' : 'Os tempos cobrem o vídeo todo, sem buraco.');

    // de trás para frente: o Studio corta um intervalo novo no começo do próximo
    const naoConfirmados = [], semCursor = [];
    let falhasSeguidas = 0;
    // digita o horário no campo do cursor e confere se a agulha chegou: true = chegou, false = não, null = sem como ver.
    // O campo e a agulha são procurados de novo a cada vez (o Studio redesenha o editor depois de cada tempo).
    const tentarCursor = async (valor, alvo) => {
      cursor = umVisivel(todos('ytcp-media-timestamp-input input', painel)) || cursor;
      cabeca = umVisivel(todos('ytve-playhead#playhead[role="slider"], ytve-playhead[role="slider"]', painel)) || cabeca;
      const digitar = () => {
        cursor.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(cursor, valor);
        cursor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        for (const tipo of ['keydown', 'keyup']) cursor.dispatchEvent(new KeyboardEvent(tipo, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true, cancelable: true }));
        cursor.dispatchEvent(new Event('change', { bubbles: true })); cursor.blur();
      };
      // pelo texto da agulha (m:ss:quadro ou h:mm:ss:quadro); sem agulha, pelo vídeo do editor
      const ondeEsta = () => {
        const m = /^(?:(\d+):)?(\d+):([0-5]\d):(\d+)$/.exec((cabeca?.textContent || '').trim());
        if (m) return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
        const v = todos('video', painel).find(x => x.duration > 0 && Number.isFinite(x.currentTime));
        return v ? v.currentTime : null;
      };
      digitar();
      let viu = false, redigitou = false;
      // vídeo longo: o player demora a carregar um trecho novo; espera 5 s e digita de novo na metade
      for (const t0 = Date.now(); Date.now() - t0 < 5000;) {
        await espera(100);
        const pos = ondeEsta();
        if (pos !== null) { viu = true; if (Math.abs(pos - alvo) < 1) return true; }
        if (!redigitou && Date.now() - t0 > 2500) { redigitou = true; digitar(); }
      }
      return viu ? false : null;
    };
    // o formato vem do que o campo mostra e do tamanho do VÍDEO; se não andar, tenta o outro formato
    const moverCursor = async (alvo, quadro) => {
      const mostra = String((cursor && (cursor.value || cursor.placeholder)) || cabeca?.textContent || '').trim();
      const horas = duracao >= 3600 || mostra.split(':').length >= 4;
      for (let volta = 0; volta < 2; volta++) {
        for (const h of [horas, !horas]) {
          const r = await tentarCursor(valorDoCursor(alvo, quadro, h), alvo);
          if (r === null) registrar('Aviso: não consegui conferir onde o cursor parou (' + mmss(alvo) + '). Confira esse tempo na Parada 2.');
          if (r !== false) return true;
        }
        // aba escondida: o Chrome para de atualizar a tela do Studio. Espera você voltar e tenta de novo.
        if (!document.hidden) break;
        registrar('Deixe a aba do Studio na frente: escondida, o cursor não anda. Estou esperando…');
        while (document.hidden) { if (parar) throw Error('Parado por você.'); await espera(500); }
        await espera(1500);
      }
      return false;
    };
    // de trás para frente: o Studio corta um intervalo novo no começo do próximo
    for (let k = plano.length - 1; k >= 0; k--) {
      if (parar) throw Error('Parado por você.');
      const passo = plano[k];
      const lk = passo.linha;
      let linha = acharLinha(lk);
      if (!linha) throw Error('Não achei mais a linha do produto ' + (lk + 1) + ' (' + (nomes[lk] || '?') + ').');
      if (linha.marcado) { registrar('Já tinha tempo, pulei: ' + linha.nome.slice(0, 60)); continue; }
      let ini = Math.round(passo.inicio);
      if (!(await moverCursor(ini))) {
        // um que falhar não derruba os outros; dois seguidos = o editor não está respondendo
        semCursor.push(mmss(ini) + ' ' + linha.nome.slice(0, 40));
        registrar('Atenção: o Studio não moveu o cursor para ' + mmss(ini) + '. Esse tempo ficou sem pôr: ' + linha.nome.slice(0, 60));
        if (++falhasSeguidas >= 2) throw Error('O Studio não moveu o cursor para ' + mmss(ini) + '. Parei depois de 2 falhas seguidas; os tempos já colocados continuam.');
        continue;
      }
      falhasSeguidas = 0;
      linha = acharLinha(lk);
      if (!linha || linha.marcado) throw Error('A linha do produto ' + (lk + 1) + ' mudou durante a operação.');
      const intervalosNaTela = () => raizes(painel).map(r => (r.textContent || '')).join(' ').match(/\d+:\d{2}(?::\d{2})?\s*[-–]\s*\d+:\d{2}/g)?.length || 0;
      const clicarEsperar = async () => {
        const antes = intervalosNaTela();
        linha.add.scrollIntoView({ block: 'center' });
        await humano();
        linha.add.click();
        for (let i = 0; i < 60; i++) {
          await espera(100);
          const l = acharLinha(lk);
          if (l && l.marcado) return l;
          if (intervalosNaTela() > antes) return l || linha; // o Studio pôs o intervalo, mesmo que a linha não mostre
          // o Studio recusou por estar nos 30 primeiros segundos: não adianta esperar (só depois de ~1 s, para não
          // confundir com um aviso que já estava na tela antes do clique)
          if (i >= 8 && l && /primeiros 30 segundos|first 30 seconds/i.test((l.escopo || l.add).innerText || '')) return null;
        }
        return null;
      };
      let feito = await clicarEsperar();
      // 1.23.7: recusou "nos primeiros 30 segundos"? Anda o cursor para 0:31 e tenta UMA vez de novo
      const linhaAgora = acharLinha(lk);
      if (!feito && ini <= 31 && linhaAgora && !linhaAgora.marcado && /primeiros 30 segundos|first 30 seconds/i.test((linhaAgora.escopo || linhaAgora.add).innerText || '')) {
        registrar('O Studio recusou 0:30 ("primeiros 30 segundos"): tentei de novo em 0:31 — ' + linha.nome.slice(0, 50));
        ini = 31;
        await moverCursor(31, 0);
        linha = linhaAgora;
        feito = await clicarEsperar();
      }
      if (!feito) { naoConfirmados.push(linha.nome); registrar('Atenção: o Studio não confirmou o tempo de "' + linha.nome.slice(0, 60) + '". Não repeti o clique; confira esse na Parada 2.'); continue; }
      const iv = feito.intervalo;
      registrar('Tempo ' + (k + 1) + ': ' + (iv ? mmss(iv.inicio) + '–' + mmss(iv.fim) : 'a partir de ' + mmss(ini)) + ' — '+ linha.nome.slice(0, 60) + (Number.isFinite(prefs[lk]) ? ' (falado em ' + mmss(prefs[lk]) + ')' : ''));
    }
    etapa = 'conferir-tempos';
    if (naoConfirmados.length) registrar('Confira com atenção (o Studio não confirmou): ' + naoConfirmados.map(n => n.slice(0, 40)).join('; '));
    if (semCursor.length) registrar('Ponha na mão (o cursor não foi): ' + semCursor.join('; '));
    registrar('PARADA PARA CONFERÊNCIA: tempos colocados. Confira e clique em "Pronto" no Studio.');
    mostrarFinal();
  }

  function pedirJSON(url) {
    return new Promise((ok, erro) => GM_xmlhttpRequest({
      method: 'GET', url, timeout: 8000,
      onload: r => { try { ok(JSON.parse(r.responseText)); } catch { erro(Error('resposta inválida (' + r.status + ')')); } },
      onerror: () => erro(Error('sem conexão')), ontimeout: () => erro(Error('demorou demais')),
    }));
  }

  async function resumoWikipedia(nome) {
    const chave = 'wiki:' + norm(nome);
    const cache = GM_getValue(chave, null);
    if (cache !== null) return ehPessoa(cache) ? cache : '';
    const base = 'https://pt.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=extracts&exintro=1&explaintext=1&exchars=600&titles=';
    const extrato = async titulo => {
      const j = await pedirJSON(base + encodeURIComponent(titulo));
      const pag = Object.values(j?.query?.pages || {})[0];
      return pag && !('missing' in pag) && pag.extract && !/pode referir-se a|desambigua/i.test(pag.extract) ? pag.extract : '';
    };
    let texto = await extrato(nome);
    if (!texto) {
      const j = await pedirJSON('https://pt.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=3&srsearch=' + encodeURIComponent(nome));
      const achado = (j?.query?.search || []).find(r => tem(r.title, norm(nome)));
      if (achado) texto = await extrato(achado.title);
    }
    // só vale se a página for de uma PESSOA (ano de nascimento entre parênteses ou "é um(a) ... brasileiro(a)").
    // Evita xará: "Rubão" na Wikipédia é uma música, não o convidado.
    if (texto && !ehPessoa(texto)) texto = '';
    GM_setValue(chave, texto || '');
    return texto || '';
  }

  async function tituloDoEpisodio(id) {
    const cache = GM_getValue('ep:' + id, '');
    if (cache) return cache;
    try { const t = await tituloOEmbed(id); if (t) return t; } catch (e) { registrar('oEmbed falhou (' + e.message + '), tentando a página do vídeo…'); }
    // plano B: lê o título direto da página pública do vídeo
    const html = await new Promise((ok, erro) => GM_xmlhttpRequest({
      method: 'GET', timeout: 10000, url: 'https://www.youtube.com/watch?v=' + id + '&hl=pt-BR',
      onload: r => ok(r.responseText || ''), onerror: () => erro(Error('sem conexão')), ontimeout: () => erro(Error('demorou demais')),
    }));
    const m = html.match(/<meta\s+(?:property|name)="og:title"\s+content="([^"]+)"/i) || html.match(/<title>([^<]+?)(?:\s*-\s*YouTube)?<\/title>/i);
    const t = m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : '';
    if (!t || /^youtube$/i.test(t)) throw Error('não achei o título do episódio');
    GM_setValue('ep:' + id, t);
    return t;
  }

  // LEGENDA AUTOMÁTICA do vídeo (para descobrir o assunto pela fala): a faixa pública de legenda
  // que a página do vídeo indica. Em 11/2026 o YouTube devolve essa faixa vazia para scripts na
  // maioria dos vídeos; quando vier vazia, o script segue pelo título e pelo campo "Assunto".
  function pedirTexto(url, opcoes = {}) {
    return new Promise((ok, erro) => GM_xmlhttpRequest({
      method: opcoes.method || 'GET', url, timeout: 12000, headers: opcoes.headers, data: opcoes.data,
      onload: r => ok({ status: r.status, texto: r.responseText || '' }), onerror: () => erro(Error('sem conexão')), ontimeout: () => erro(Error('demorou demais')),
    }));
  }
  function jsonDepois(html, marcador) {
    const i = html.indexOf(marcador); if (i < 0) return null;
    const ini = html.indexOf('{', i); if (ini < 0) return null;
    let nivel = 0, dentroStr = false, esc = false;
    for (let k = ini; k < html.length; k++) {
      const c = html[k];
      if (dentroStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') dentroStr = false; continue; }
      if (c === '"') dentroStr = true; else if (c === '{') nivel++; else if (c === '}') { nivel--; if (!nivel) { try { return JSON.parse(html.slice(ini, k + 1)); } catch { return null; } } }
    }
    return null;
  }
  function coletar(o, chave, out = []) {
    if (Array.isArray(o)) o.forEach(v => coletar(v, chave, out));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === chave) out.push(v); coletar(v, chave, out); }
    return out;
  }
  async function lerTranscricao(id) {
    const cache = GM_getValue('fala:' + id, '');
    if (cache) return { texto: cache, metodo: 'guardada' };
    const pagina = await pedirTexto('https://www.youtube.com/watch?v=' + id + '&hl=pt-BR');
    const html = pagina.texto;
    // 1) faixa de legenda
    const pr = jsonDepois(html, 'ytInitialPlayerResponse');
    const faixas = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const faixa = faixas.find(f => /^pt/.test(f.languageCode) && f.kind !== 'asr') || faixas.find(f => /^pt/.test(f.languageCode)) || faixas[0];
    let texto = '', metodo = '';
    if (faixa?.baseUrl) {
      try {
        const r = await pedirTexto(faixa.baseUrl + '&fmt=json3');
        const j = JSON.parse(r.texto || '{}');
        texto = (j.events || []).flatMap(e => (e.segs || []).map(x => x.utf8 || '')).join(' ').replace(/\s+/g, ' ').trim();
        if (texto) metodo = 'faixa de legenda (' + (faixa.languageCode || '?') + (faixa.kind === 'asr' ? ', automática' : '') + ')';
      } catch {}
    }
    if (!texto) throw Error(faixas.length ? 'o YouTube não libera o texto da legenda para scripts' : 'o vídeo ainda não tem legenda (página ' + pagina.status + ')');
    GM_setValue('fala:' + id, texto.slice(0, 60000));
    return { texto, metodo };
  }
  // ===== LEGENDA PELO STUDIO =====
  // Na página "Legendas" do Studio, quem gerencia o canal vê a legenda automática com o tempo de
  // cada frase. O script abre essa página num quadro invisível, lê as frases e apaga o quadro.
  // NUNCA clica em "Salvar rascunho" nem em "Publicar".
  const segTempo = t => { const p = String(t).split(':').map(Number); return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 30 : p.length === 2 ? p[0] * 60 + p[1] : NaN; };
  // Lê a legenda dentro de uma página do Studio (doc/win de um quadro invisível).
  async function lerLegendaNoQuadro(doc, win) {
    const ate = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (parar) throw Error('parado por você'); const r = fn(); if (r) return r; await espera(400); } return null; };
    const tq = sel => raizes(doc).flatMap(r => [...r.querySelectorAll(sel)]);
    const vis = el => !!el && el.getClientRects().length > 0 && win.getComputedStyle(el).visibility !== 'hidden';
    const btnTexto = re => {
      const todosBtn = tq('ytcp-button, button, tp-yt-paper-button').filter(b => re.test((b.textContent || '').replace(/\s+/g, ' ').trim()));
      return todosBtn.find(vis) || todosBtn.find(b => !b.hasAttribute('disabled') && b.getAttribute('aria-disabled') !== 'true') || null;
    };
    const textoPagina = () => ((doc.body && doc.body.innerText) || '').replace(/\s+/g, ' ');
    const erroGerando = () => { const e = Error('o YouTube ainda está gerando a legenda automática deste corte'); e.gerando = true; return e; };
    const ehGerando = () => /Gerando legendas autom|Generating automatic|depois que as legendas forem geradas|after (the )?(subtitles|captions) are generated|Processando|Processing|Enviando v|Uploading/i.test(textoPagina());
    const editar = await ate(() => btnTexto(/^Editar legendas$/i) || btnTexto(/^Edit subtitles$/i) || (ehGerando() ? 'gerando' : null), 35000);
    if (editar === 'gerando' || (editar && ehGerando())) throw erroGerando();
    if (!editar) {
      const txt = textoPagina();
      if (/Algo deu errado|Something went wrong/i.test(txt)) { const e = Error('a página de legendas deu erro ("Algo deu errado")'); e.tentarDeNovo = true; throw e; }
      if (/Adicionar legenda|Add subtitles|Adicionar idioma|Add language/i.test(txt)) throw Error('o vídeo ainda não tem legenda automática (o YouTube demora um pouco depois do envio)');
      const erro = txt.match(/(Ocorreu um erro|Algo deu errado|erro|não encontrad)[^.]{0,80}/i);
      const nomesBtn = [...new Set(tq('ytcp-button, button').map(b => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(t => t && t.length < 40))].slice(0, 12).join(' | ');
      throw Error('não achei o botão "Editar legendas"' + (erro ? ' — a página disse: ' + erro[0] : '') + ' [botões na página: ' + (nomesBtn || 'nenhum') + ']');
    }
    editar.click();
    // o editor abre com a transcrição inteira numa caixa de texto (com pontuação). Só lê; nada é salvo.
    const caixa = await ate(() => { const t = tq('textarea').sort((x, y) => y.value.length - x.value.length)[0]; return t && t.value.length > 200 ? t : null; }, 40000);
    if (!caixa) { if (ehGerando()) throw erroGerando(); const e = Error('a legenda veio vazia (o YouTube pode ainda estar gerando a legenda automática)'); e.gerando = true; throw e; }
    await espera(800);
    const texto = caixa.value.replace(/\s+/g, ' ').trim();
    const dur = (await ate(() => { const d = tq('video').map(v => v.duration).filter(n => Number.isFinite(n) && n > 0); return d.length ? Math.max(...d) : null; }, 8000)) || 0;
    // frases com a posição relativa no texto (vira minuto proporcional ao tamanho da fala)
    const frases = texto.split(/(?<=[.!?…])\s+/).filter(Boolean);
    const segs = []; let pos = 0;
    for (const f of frases) { segs.push({ p: pos / texto.length, texto: f }); pos += f.length + 1; }
    return { ok: true, segs, dur };
  }
  // Abre a página Legendas do vídeo num quadro invisível DENTRO desta mesma aba (nenhuma aba nova),
  // lê o texto e apaga o quadro. NUNCA clica em "Salvar", "Publicar" ou "Pronto".
  async function obterLegendaDoStudio(id) {
    try { return await obterLegendaUmaVez(id); }
    catch (e) { if (e.tentarDeNovo && !parar) { await espera(3000); return await obterLegendaUmaVez(id); } throw e; }
  }
  async function obterLegendaUmaVez(id) {
    const guardada = GM_getValue('legenda:' + id, '');
    if (guardada) { try { const j = JSON.parse(guardada); if (j.ok && j.segs?.length) return j; } catch {} }
    const q = document.createElement('iframe');
    q.setAttribute('aria-hidden', 'true'); q.tabIndex = -1;
    // dentro da tela, mas atrás de tudo e transparente: alguns navegadores (Opera GX) nem desenham o que fica fora da tela
    q.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:900px;opacity:0.001;pointer-events:none;border:0;z-index:-2147483647;';
    q.src = '/video/' + id + '/translations';
    document.body.appendChild(q);
    try {
      const t0 = Date.now();
      while (!(q.contentDocument && q.contentDocument.body && /\/translations/.test(q.contentWindow.location.pathname))) {
        if (parar) throw Error('parado por você');
        if (Date.now() - t0 > 30000) throw Error('a página de legendas não abriu');
        await espera(500);
      }
      const r = await lerLegendaNoQuadro(q.contentDocument, q.contentWindow);
      GM_setValue('legenda:' + id, JSON.stringify({ ...r, t: Date.now() }));
      return r;
    } finally { try { q.remove(); } catch {} }
  }

  // Lista dos produtos marcados nos últimos cortes (neste navegador), para variar de um corte para outro.
  function lerRecentes() { try { return JSON.parse(GM_getValue('recentes', '[]')).map(x => x.n).slice(0, 60); } catch { return []; } }
  function guardarRecentes(nomes) {
    let lista = []; try { lista = JSON.parse(GM_getValue('recentes', '[]')); } catch {}
    lista = [...nomes.map(n => ({ n, t: Date.now() })), ...lista.filter(x => !nomes.some(n => repetido(n, x.n)))].slice(0, 60);
    GM_setValue('recentes', JSON.stringify(lista));
  }

  // ===== 🧹 DO ZERO (1.23.3): o vídeo aberto volta a ser como se o script nunca tivesse rodado nele =====
  // Erik 07/12, antes de mostrar para a empresa: depois de um teste, o vídeo já vinha com a legenda lida, as buscas
  // guardadas (sem procurar de novo na tela) e os produtos do teste indo para o fim da fila.
  // NÃO mexe no Studio: produto que já foi SALVO no vídeo continua lá.
  function guardarMarcadosDoVideo(id, nomes) {
    if (!id || !nomes.length) return;
    try {
      const m = JSON.parse(GM_getValue('pf-marcados', '') || '{}'), agora = Date.now();
      const velho = m[id] && agora - m[id].t < 12 * 3600000 ? m[id] : null;
      m[id] = { t: velho ? velho.t : agora, nomes: [...new Set([...(velho ? velho.nomes : []), ...nomes])].slice(0, 40) };
      const ks = Object.keys(m).sort((a, b) => m[b].t - m[a].t); for (const k of ks.slice(60)) delete m[k];
      GM_setValue('pf-marcados', JSON.stringify(m));
    } catch {}
  }
  // quais produtos foram do teste neste vídeo, e desde quando
  function nomesDoTeste(registro, recentes, tLegenda, agora = Date.now()) {
    if (registro && registro.nomes && registro.nomes.length) return { nomes: registro.nomes, desde: registro.t - 60000 };
    // vídeo testado antes da 1.23.3 (sem registro): o que foi marcado depois que a legenda DELE foi lida (até 12 h)
    if (tLegenda && agora - tLegenda < 12 * 3600000) return { nomes: (recentes || []).filter(x => x.t >= tLegenda).map(x => x.n), desde: tLegenda };
    return { nomes: [], desde: agora };
  }
  // tira esses produtos da lista "usados nos últimos cortes" e do aprendizado (só o que foi gravado desde o teste)
  function semOsDoTeste(recentes, aprovados, nomes, desde) {
    const doTeste = (nome, t) => (t || 0) >= desde && nomes.some(n => repetido(n, nome));
    const rec = (recentes || []).filter(x => !doTeste(x.n, x.t));
    const apr = {}; let tiradosApr = 0;
    for (const [k, lista] of Object.entries(aprovados || {})) {
      const l = (lista || []).filter(x => !doTeste(x.nome, x.t)); tiradosApr += (lista || []).length - l.length;
      if (l.length) apr[k] = l;
    }
    return { recentes: rec, aprovados: apr, tiradosRec: (recentes || []).length - rec.length, tiradosApr };
  }
  function zerarVideo() {
    if (ocupado) { status('Espere terminar o que está rodando (ou clique em Parar) e clique em 🧹 Do zero de novo.'); return; }
    const id = idDoVideo() || chaveDoVideo();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) { status('Abra o vídeo (Detalhes) primeiro: o "Do zero" vale só para o vídeo aberto.'); return; }
    if (!confirm('Começar ESTE vídeo do zero?\n\nO Produtos Flow esquece o que fez neste vídeo: a legenda que leu, as buscas guardadas, as palavras digitadas e os produtos marcados no teste (voltam a contar como novos).\n\nNo Studio nada muda: produto que você já SALVOU no vídeo continua lá.\n\nDepois eu recarrego a página.')) return;
    let tLeg = 0; try { const g = JSON.parse(GM_getValue('legenda:' + id, '') || 'null'); tLeg = (g && g.t) || 0; } catch {}
    let marcados = {}, rec = [], apr = {};
    try { marcados = JSON.parse(GM_getValue('pf-marcados', '') || '{}'); } catch {}
    try { rec = JSON.parse(GM_getValue('recentes', '[]')); } catch {}
    try { apr = JSON.parse(GM_getValue('aprovados2', '{}')); } catch {}
    const teste = nomesDoTeste(marcados[id], rec, tLeg);
    const r = semOsDoTeste(rec, apr, teste.nomes, teste.desde);
    GM_setValue('recentes', JSON.stringify(r.recentes));
    GM_setValue('aprovados2', JSON.stringify(r.aprovados));
    delete marcados[id]; GM_setValue('pf-marcados', JSON.stringify(marcados));
    GM_setValue('legenda:' + id, ''); GM_setValue('fala:' + id, '');
    GM_setValue('pf-buscas-zeradas', String(Date.now()));
    if (legendaFalhou(id)) GM_setValue('pf-legenda-falhou', '');
    if (GM_getValue('pf-forcar-legenda', '') === id) GM_setValue('pf-forcar-legenda', '');
    // não começa sozinho depois de recarregar: você clica em INICIAR
    // (1.23.4: tira também o nome "pf-studio" da aba da lista, senão o F5 dela pedia o automático de novo)
    if (autoDoVideo(id)) GM_setValue('pf-auto-id', '');
    GM_setValue('pf-auto', '');
    try { if (typeof unsafeWindow !== 'undefined' && unsafeWindow) unsafeWindow.name = ''; } catch {}
    try { window.name = ''; } catch {}
    cfg.dica = ''; guardarDica(''); const d = document.getElementById('pf-dica'); if (d) d.value = '';
    registrar('Do zero: esqueci a legenda, as buscas guardadas, as palavras digitadas e ' + teste.nomes.length + ' produto(s) do teste deste vídeo (' + r.tiradosRec + ' da lista de recentes, ' + r.tiradosApr + ' do aprendizado).');
    status('Pronto: este vídeo está do zero. Recarregando a página…');
    setTimeout(() => location.reload(), 1500);
  }
  // ===== Pasta das transcrições (escolhida uma vez; guardada no navegador) =====
  // O Tampermonkey pode rodar o script num "mundo" separado da página. A pasta é escolhida e guardada no
  // MESMO mundo (primeiro o do script, depois o da página). E fica também na memória da aba: mesmo que o
  // navegador não guarde, ela vale até a aba ser recarregada.
  const janela = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
  const MUNDOS = [window, janela !== window ? janela : null].filter(Boolean);
  let pastaMemoria = null, erroPasta = '';
  function textoErro(e) { return (e && (e.name ? e.name + ': ' : '') + (e.message || '')) || String(e); }
  function bancoPasta(w, nome = 'produtos-flow-pasta', versao = 2) {
    return new Promise((ok, erro) => {
      const r = w.indexedDB.open(nome, versao);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); r.onblocked = () => erro(Error('banco ocupado em outra aba'));
    });
  }
  async function guardarPasta(h) {
    const erros = [];
    for (const w of MUNDOS) {
      try {
        const db = await bancoPasta(w);
        await new Promise((ok, erro) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(h, 'pasta'); t.oncomplete = ok; t.onerror = () => erro(t.error); t.onabort = () => erro(t.error || Error('gravação cancelada')); });
        erroPasta = ''; registrar('Pasta "' + h.name + '" guardada no navegador.'); return true;
      } catch (e) { erros.push(textoErro(e)); }
    }
    erroPasta = erros.join(' | ');
    registrar('Não consegui guardar a pasta no navegador (vale só até recarregar a aba): ' + erroPasta);
    return false;
  }
  async function lerPasta() {
    if (pastaMemoria) return pastaMemoria;
    // endereço colado (o jeito principal): vale para sempre, sem pergunta do navegador
    const end = String(GM_getValue('pf-endereco', '') || '').trim();
    if (end) { pastaMemoria = pastaDoEndereco(end); return pastaMemoria; }
    for (const w of MUNDOS) for (const [nome, versao] of [['produtos-flow-pasta', 2], ['produtos-flow', 1]]) {
      try {
        const db = await bancoPasta(w, nome, versao);
        if (!db.objectStoreNames.contains('kv')) continue;
        const r = await new Promise(ok => { const t = db.transaction('kv', 'readonly'); const g = t.objectStore('kv').get('pasta'); g.onsuccess = () => ok(g.result || null); g.onerror = () => ok(null); });
        if (r && typeof r.entries === 'function') { pastaMemoria = r; return r; }
      } catch (e) { erroPasta = textoErro(e); }
    }
    return null;
  }
  // ===== Pasta pelo ENDEREÇO (ex.: C:\Users\Erik\Videos\flow\Postados\Transcrições) =====
  // Sem janela de pasta e sem "Enviar arquivos": o Tampermonkey lê o disco pelo endereço (precisa da chave
  // "Permitir acesso aos URLs de arquivo" ligada no Tampermonkey). Lê a LISTA de nomes da pasta e das subpastas
  // e abre só o arquivo com o nome do vídeo. Cada colega cola o endereço da pasta dele.
  function limparEndereco(c) {
    let s = String(c || '').trim().replace(/^["']+|["']+$/g, '');
    // colou um endereço "file:///C:/..." (copiado do navegador): vira caminho normal do Windows
    if (/^file:\/+/i.test(s)) { s = s.replace(/^file:\/+/i, ''); try { s = decodeURIComponent(s); } catch {} s = s.replace(/\//g, '\\'); }
    return s.replace(/[\\/]+$/, '');
  }
  function urlDoEndereco(caminho) {
    const c = limparEndereco(caminho).replace(/\\/g, '/');
    if (c.startsWith('//')) return 'file:' + c.split('/').map((p, i) => (i < 2 ? p : encodeURIComponent(p))).join('/'); // \\servidor\pasta
    return 'file:///' + c.split('/').map((p, i) => (i === 0 && /^[A-Za-z]:$/.test(p) ? p : encodeURIComponent(p))).join('/');
  }
  function lerArquivoLocal(caminho, pasta) {
    const url = urlDoEndereco(caminho) + (pasta ? '/' : '');
    return new Promise(ok => {
      try {
        GM_xmlhttpRequest({
          method: 'GET', url, timeout: 10000, overrideMimeType: 'text/plain; charset=utf-8',
          onload: r => ok({ ok: (r.status === 200 || r.status === 0) && !!r.responseText, status: r.status, texto: r.responseText || '' }),
          onerror: e => ok({ ok: false, erro: (e && (e.error || e.statusText)) || 'sem acesso' }),
          ontimeout: () => ok({ ok: false, erro: 'demorou demais' }),
        });
      } catch (e) { ok({ ok: false, erro: textoErro(e) }); }
    });
  }
  // lista que o navegador gera para uma pasta (file:///…/): addRow("nome","url",é_pasta,tamanho,"…",data,"…")
  function itensDaListagem(html) {
    const out = [];
    for (const m of String(html || '').matchAll(/addRow\(("(?:[^"\\]|\\.)*"),\s*("(?:[^"\\]|\\.)*"),\s*(\d)(?:\s*,\s*(\d+)\s*,\s*"(?:[^"\\]|\\.)*"\s*,\s*(\d+))?/g)) {
      let nome; try { nome = JSON.parse(m[1]); } catch { continue; }
      if (!nome || nome === '..') continue;
      out.push({ nome, pasta: m[3] === '1', data: m[5] ? Number(m[5]) * 1000 : 0 });
    }
    return out;
  }
  function pastaDoEndereco(caminho) {
    const limpo = limparEndereco(caminho);
    return {
      kind: 'directory', name: limpo.split(/[\\/]/).pop() || limpo, endereco: limpo,
      async *entries() {
        const r = await lerArquivoLocal(limpo, true);
        if (!r.ok) {
          const e = Error('não consegui ler a pasta "' + limpo + '" (' + (r.erro || 'código ' + r.status) + ')');
          e.semAcesso = /forbidden|refused|denied|proibid|not allowed/i.test(r.erro || ''); // só falta de permissão; pasta errada é outra coisa
          throw e;
        }
        for (const it of itensDaListagem(r.texto)) {
          const cam = limpo + '\\' + it.nome;
          if (it.pasta) yield [it.nome, pastaDoEndereco(cam)];
          // só a DATA vem da lista; o texto só é lido se este for o arquivo do vídeo
          else yield [it.nome, { kind: 'file', name: it.nome, getFile: async () => ({ name: it.nome, lastModified: it.data, async text() { const a = await lerArquivoLocal(cam); if (!a.ok) throw Error('não li ' + it.nome); return a.texto; } }) }];
        }
      },
      queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    };
  }
  // Pasta escolhida pela janela comum (input de pasta): monta uma "pasta" de mentira com os arquivos escolhidos,
  // com o mesmo jeito de ler (entries/getFile) da pasta de verdade. Não vê arquivos criados depois.
  function pastaDeArquivos(files) {
    const raiz = { kind: 'directory', name: '', filhos: new Map() };
    for (const f of files) {
      const partes = String(f.webkitRelativePath || f.name).split('/');
      if (!raiz.name) raiz.name = partes.length > 1 ? partes[0] : 'pasta';
      let no = raiz;
      for (const p of partes.slice(1, -1)) { if (!no.filhos.has(p)) no.filhos.set(p, { kind: 'directory', name: p, filhos: new Map() }); no = no.filhos.get(p); }
      no.filhos.set(partes[partes.length - 1], { kind: 'file', name: f.name, getFile: async () => f });
    }
    const vira = no => no.kind === 'file' ? no : {
      kind: 'directory', name: no.name, deOutroJeito: true,
      async *entries() { for (const [k, v] of no.filhos) yield [k, vira(v)]; },
      queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    };
    return vira(raiz);
  }
  async function escolherPasta() {
    const w = MUNDOS.find(x => typeof x.showDirectoryPicker === 'function');
    if (!w) throw Error('este navegador não deixa escolher pasta (use Chrome, Edge ou Opera)');
    // abre em "Vídeos" (e não dentro de Transcrições): o certo é escolher a pasta flow, que tem Transcrições e Postados\Transcrições
    let h;
    try { h = await w.showDirectoryPicker({ id: 'produtos-flow-pasta', mode: 'read', startIn: 'videos' }); }
    catch (e) { if (e && e.name === 'AbortError') throw e; registrar('Janela da pasta (1ª tentativa): ' + textoErro(e)); h = await w.showDirectoryPicker({ mode: 'read' }); }
    pastaMemoria = h;
    registrar('Pasta escolhida: "' + h.name + '".');
    await guardarPasta(h);
    return h;
  }
  // pede permissão de leitura (precisa ser chamado logo no clique do botão)
  async function permissaoPasta(h) {
    if (!h) return false;
    try {
      if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
      return (await h.requestPermission({ mode: 'read' })) === 'granted';
    } catch { return false; }
  }
  // "Nome do arquivo" que o Studio mostra (página de detalhes e janela de envio). É por ele que a pasta é procurada.
  const ROTULO_ARQUIVO = /^\s*(nome do arquivo|nome do ficheiro|file ?name)\s*:?\s*/i;
  function nomeArquivoDoVideo() {
    const limpa = t => String(t || '').replace(/\s+/g, ' ').trim().replace(ROTULO_ARQUIVO, '').replace(/\.(mp4|mov|mkv|avi|webm|m4v)$/i, '').trim();
    // 1) o campo do Studio
    for (const sel of ['#original-filename', '.original-filename', '[id*="filename" i]', '[class*="filename" i]']) {
      const e = umVisivel(todos(sel)); // só o que está na tela (janela velha escondida mostrava o nome de outro vídeo)
      const t = e ? limpa(e.textContent) : '';
      if (t) return t;
    }
    // 2) pelo rótulo "Nome do arquivo": o valor vem logo depois dele
    for (const r of raizes()) for (const el of r.querySelectorAll('*')) {
      if (el.children.length || !/^\s*(nome do arquivo|nome do ficheiro|file ?name)\s*:?\s*$/i.test(el.textContent || '') || !visivel(el)) continue;
      const prox = el.nextElementSibling || (el.parentElement && el.parentElement.nextElementSibling);
      const t = prox ? limpa(prox.textContent) : (el.parentElement ? limpa(el.parentElement.textContent) : '');
      if (t) return t;
    }
    return '';
  }
  // acha na pasta (e subpastas, até 2 níveis) o arquivo de transcrição do vídeo.
  // 1) pelo nome do arquivo enviado (ou pelo título); 2) pela DURAÇÃO do vídeo, que acha mesmo quando o título
  // no Studio é outro ("JOSÉ KOBORI dando UMA AULA…" × "BRASIL seguiu regras….transcricao.txt").
  // Transcrição de outro tamanho nunca é usada (evita pegar a do "(2)" ou de outro corte).
  async function acharTranscricaoNaPasta(h, base, titulo, durVideo) {
    const alvoN = norm(base || ''), tituloN = norm(titulo || '');
    const palavras = t => new Set(norm(t).split(' ').filter(w => w.length >= 3));
    const pa = palavras(base || titulo || ''), pt = palavras(titulo || '');
    const temDur = Number.isFinite(durVideo) && durVideo >= 20;
    const todosArq = [];
    // qualquer pasta (cada colega organiza de um jeito): entra até 3 subpastas para dentro; para em 30 mil itens
    let vistos = 0;
    const varre = async (dir, nivel, onde) => {
      for await (const [nome, item] of dir.entries()) {
        if (++vistos > 30000) return;
        // subpasta que não abre (sem permissão etc.) é pulada; só a pasta escolhida dá erro
        if (item.kind === 'directory') { if (nivel < 3 && !/^(\.|node_modules|\$|backup_)/i.test(nome)) { try { await varre(item, nivel + 1, onde + '/' + nome); } catch {} } continue; }
        if (!/\.(srt|vtt|txt)$/i.test(nome)) continue;
        const semExt = nome.replace(/\.(transcricao\.|prompt_chatgpt\.)?(srt|vtt|txt)$/i, '').replace(/\.(transcricao|prompt_chatgpt)$/i, '');
        const n = norm(semExt);
        let nota = 0;
        if (alvoN && n === alvoN) nota = 100;
        // começo igual vale ("… KOBORI" × "… KOBORI legendado"), mas cópia numerada não: "… KOBORI (2)" é OUTRO vídeo
        else if (alvoN && (n.startsWith(alvoN) || alvoN.startsWith(n)) && n.length > 5 && !/^\d+$/.test((n.length > alvoN.length ? n.slice(alvoN.length) : alvoN.slice(n.length)).trim())) nota = 85;
        else if (!alvoN && tituloN && n === tituloN) nota = 80;
        // nome parecido (60% das palavras) só quando o Studio NÃO mostra o nome do arquivo:
        // "KOBORI explica JUROS ALTOS…" pegava "KOBORI explica JUROS…" de outro corte
        else if (!alvoN) {
          const pb = palavras(semExt); let comum = 0; for (const w of pb) if (pa.has(w)) comum++;
          const frac = pa.size ? comum / Math.max(pa.size, pb.size) : 0;
          if (frac >= 0.6) nota = 50 + Math.round(frac * 20);
        }
        // cópia numerada "(2)" só casa com a mesma cópia (olha o "(n)" de verdade no nome, não qualquer número no fim)
        const copia = s => (/\((\d+)\)\s*$/.exec(String(s || '')) || [])[1] || '';
        if (alvoN && nota && nota < 100 && copia(semExt) !== copia(base)) nota = 0;
        let comumTitulo = 0; for (const w of palavras(semExt)) if (pt.has(w)) comumTitulo++;
        const extra = (/\.srt$/i.test(nome) ? 3 : /\.vtt$/i.test(nome) ? 2 : 0) - (/prompt|youtube\.txt|metadados|descri/i.test(nome) ? 12 : 0);
        todosArq.push({ nome, item, nota, notaNome: nota, extra, comumTitulo, base: n, onde });
      }
    };
    await varre(h, 0, '');
    for (const a of todosArq) { try { a.arq = await a.item.getFile(); a.data = a.arq.lastModified; } catch { a.data = 0; } }
    const agora = Date.now();
    // 1) pelo NOME (do arquivo do vídeo ou do título). Sem duração do vídeo, fica só nisso.
    let candidatos = todosArq.filter(a => a.nota > 0);
    const conferir = async lista => {
      for (const a of lista) {
        try { a.texto = await (a.arq || await a.item.getFile()).text(); } catch { a.texto = ''; }
        const dados = lerArquivoTranscricao(a.texto);
        const conf = conferirDuracao(dados, durVideo);
        a.dur = conf; a.fala = dados && dados.ultimaFala;
        if (conf.ok === false) { a.nota = -1; continue; }
        // nome que não é exatamente o do vídeo: a duração tem que BATER (não basta "não dá para saber")
        if (a.notaNome < 100 && conf.ok !== true) { a.nota = -1; continue; }
        if (conf.ok === true && conf.exata) a.nota = Math.max(a.nota, 60) + 40 + Math.min(10, a.comumTitulo * 2);
        else if (conf.ok === true) a.nota = Math.max(a.nota, 45) + 20 + Math.min(10, a.comumTitulo * 2);
      }
      // o .txt diz "Duração: 11:47" e o vídeo tem outra: o .srt e o pedido do mesmo nome NA MESMA PASTA também são do
      // outro vídeo. Só na mesma pasta: sobra velha em Postados\Transcrições não derruba a certa em Transcrições (14/12).
      const chave = a => a.onde + '|' + a.base;
      const certa = a => a.dur && a.dur.ok === true && a.dur.exata; // o próprio arquivo diz a duração deste vídeo
      const erradas = new Set(lista.filter(a => a.dur && a.dur.ok === false && a.dur.exata).map(chave));
      const certas = new Set(lista.filter(certa).map(chave));
      return lista.filter(a => a.nota > 0 && (certas.has(chave(a)) || !erradas.has(chave(a))));
    };
    if (temDur) candidatos = await conferir(candidatos);
    // 2) pela DURAÇÃO, só quando o Studio NÃO mostra o nome do arquivo (e só se bater certinho; empate = não chuta).
    //    Com o nome em mãos, nunca: dois cortes de 8:41 (GALÍPOLO × BRASIL tem que ENFRENTAR) se confundiam.
    if (!candidatos.length && temDur && !alvoN) {
      const recentes = todosArq.filter(a => !a.notaNome && agora - a.data < 21 * 864e5 && !/prompt|youtube\.txt|metadados|descri/i.test(a.nome)).sort((x, y) => y.data - x.data).slice(0, 150);
      let porTamanho = (await conferir(recentes)).filter(a => a.dur && a.dur.ok === true && (a.dur.exata || (Number.isFinite(a.fala) && Math.abs(durVideo - a.fala) <= 5)));
      const bases = [...new Set(porTamanho.map(a => a.base))];
      if (bases.length > 1) {
        const notaBase = b => Math.max(...porTamanho.filter(a => a.base === b).map(a => a.comumTitulo));
        bases.sort((x, y) => notaBase(y) - notaBase(x));
        porTamanho = notaBase(bases[0]) > notaBase(bases[1]) ? porTamanho.filter(a => a.base === bases[0]) : [];
      }
      candidatos = porTamanho;
    }
    // 3) vídeo "… (2)" (render refeito) sem transcrição com o "(2)": serve a do mesmo nome sem o número, mas só se o
    //    arquivo disser a MESMA duração deste vídeo ("Duração: 10:12"). Erik 15/12: Palantir (2).
    const semNumero = alvoN && /\(\d+\)\s*$/.test(base) ? norm(base.replace(/\s*\(\d+\)\s*$/, '')) : '';
    if (!candidatos.length && temDur && semNumero) {
      const mesmas = todosArq.filter(a => a.base === semNumero);
      mesmas.forEach(a => { a.nota = a.notaNome = 60; });
      candidatos = (await conferir(mesmas)).filter(a => a.dur && a.dur.ok === true && a.dur.exata);
    }
    if (!candidatos.length) return null;
    candidatos.forEach(a => { a.nota += a.extra; });
    candidatos.sort((x, y) => y.nota - x.nota || y.data - x.data);
    const melhor = candidatos[0];
    const texto = melhor.texto != null ? melhor.texto : await (melhor.arq || await melhor.item.getFile()).text();
    return { nome: melhor.nome, texto, peloTamanho: !melhor.notaNome };
  }
  // usada no INICIAR e no botão "Procurar transcrição"
  async function carregarDaPasta(avisar) {
    const h = await lerPasta();
    if (!h) { registrar('Pasta: nenhuma escolhida ainda' + (erroPasta ? ' (erro ao ler a guardada: ' + erroPasta + ')' : '') + '.'); if (avisar) status('Escolha antes a pasta das transcrições (botão Pasta).'); return false; }
    if (!(await permissaoPasta(h))) { registrar('Sem permissão para ler a pasta "' + h.name + '". Clique em Pasta e permita "Ver arquivos".'); if (avisar) status('O navegador não liberou a leitura da pasta "' + h.name + '". Clique em Pasta e, quando perguntar, clique em "Ver arquivos".'); return false; }
    const idInicio = idDoVideo() || location.pathname; // trocou de vídeo no meio da procura? a transcrição não vale
    const base = nomeArquivoDoVideo();
    const titulo = await lerTitulo().catch(() => '');
    const durVideo = duracaoDoVideo();
    const r = await acharTranscricaoNaPasta(h, base, titulo, durVideo);
    if ((idDoVideo() || location.pathname) !== idInicio) { registrar('Pasta: você trocou de vídeo durante a procura; ignorei o resultado.'); return false; }
    const tam = Number.isFinite(durVideo) ? ' (' + mmss(durVideo) + ')' : '';
    if (!r) { registrar('Pasta "' + h.name + '": não achei transcrição deste vídeo' + tam + (base ? ' — arquivo "' + base + '"' : '') + '.'); if (avisar) status('Não achei na pasta "' + h.name + '" a transcrição deste vídeo' + tam + '. Se ela ainda não ficou pronta, espere a fila de transcrição ou use Legenda YT.'); return false; }
    const dados = lerArquivoTranscricao(r.texto);
    if (!dados) { registrar('O arquivo "' + r.nome + '" não parece transcrição.'); return false; }
    transcricaoArquivo = { id: idInicio, nome: r.nome, dados, daPasta: true, durConferida: Number.isFinite(durVideo) };
    try { atualizarFonte(); } catch {}
    registrar('Transcrição achada na pasta "' + h.name + '": ' + r.nome + (r.peloTamanho ? ' (achada pela duração do vídeo' + tam + ')' : ''));
    if (avisar) status('Achei: ' + r.nome + ' (' + dados.segs.length + ' trechos' + (r.peloTamanho ? ', mesma duração do vídeo' : '') + '). Pode clicar em INICIAR.');
    try { const rot = document.getElementById('pf-rot-arquivo'); if (rot) rot.textContent = '✔ ' + r.nome; } catch {}
    return true;
  }
  // Duração do vídeo aberto. O Studio deixa players ESCONDIDOS de vídeos abertos antes na página (o "SEI LA" de 10:16
  // virava 15:05 porque pegava o maior). Agora: só players VISÍVEIS; se aparecerem dois tamanhos diferentes, não chuta (NaN).
  function duracaoDoVideo() {
    const vids = todos('video').filter(v => Number.isFinite(v.duration) && v.duration > 0 && visivel(v));
    const tamanhos = [...new Set(vids.map(v => Math.round(v.duration)))];
    return tamanhos.length === 1 ? vids[0].duration : NaN;
  }
  // qual vídeo está aberto, só pelo endereço (não muda à toa enquanto a página carrega): serve para saber se você trocou de vídeo
  function chaveDoVideo() {
    const m = location.href.match(/\/video\/([A-Za-z0-9_-]{11})/) || location.href.match(/[?&]udvid=([A-Za-z0-9_-]{11})/);
    return m ? m[1] : location.pathname;
  }
  // palavras do "Assunto do corte": ficam guardadas POR VÍDEO (12 h, até 30 vídeos), para não sumirem quando a
  // página recarrega (ida à página de Idiomas, F5) nem passarem para outro vídeo
  const VALIDADE_DICA = 12 * 3600000;
  function guardarDica(v) {
    try {
      const m = JSON.parse(GM_getValue('pf-dicas', '') || '{}'), agora = Date.now(), id = chaveDoVideo();
      for (const k of Object.keys(m)) if (!m[k] || agora - m[k].t > VALIDADE_DICA) delete m[k];
      if (String(v || '').trim()) m[id] = { v: String(v), t: agora }; else delete m[id];
      const ks = Object.keys(m).sort((a, b) => m[b].t - m[a].t); for (const k of ks.slice(30)) delete m[k];
      GM_setValue('pf-dicas', JSON.stringify(m));
    } catch {}
  }
  function dicaGuardada() {
    try { const g = JSON.parse(GM_getValue('pf-dicas', '') || '{}')[chaveDoVideo()]; if (g && Date.now() - g.t < VALIDADE_DICA) return g.v || ''; } catch {}
    return '';
  }
  // a legenda do YouTube falhou neste vídeo há menos de 30 min? (live/vídeo novo sem legenda ainda)
  // quadrado "Legenda YT" clicado há menos de 12 h (clicar em "Pasta" desfaz)
  function ytFixa() { const t = Number(GM_getValue('pf-yt-fixa', '') || 0); return t > 0 && Date.now() - t < 12 * 3600000; }
  // MODO AUTOMÁTICO (vídeo aberto por uma lista, link com ?pf-auto=1): começa sozinho, vai direto à legenda do YouTube
  // se a transcrição não estiver na pasta, PARA na prévia para a pessoa conferir e, depois do Marcar, já põe os tempos
  function autoDoVideo(id) { try { const x = JSON.parse(GM_getValue('pf-auto-id', '') || 'null'); return !!(x && id && x.id === id && Date.now() - x.t < 30 * 60000); } catch { return false; } }
  // a volta da página de Idiomas é do próprio script (ele só LEU a legenda, não mudou nada): sem a pergunta "Sair do site?"
  // (o Chrome roda primeiro os avisos que o Studio registrou antes; por isso não adianta "chegar antes":
  //  aqui o pedido de "segurar a página" — preventDefault / returnValue / onbeforeunload — vira nada, só nesta saída)
  function semAvisoDeSaida() {
    const W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
    for (const w of new Set([W, window])) {
      try { w.onbeforeunload = null; } catch {}
      try {
        const P = w.Event.prototype, pd = P.preventDefault;
        P.preventDefault = function () { if (this && this.type === 'beforeunload') return; return pd.apply(this, arguments); };
        for (const proto of [w.BeforeUnloadEvent && w.BeforeUnloadEvent.prototype, P]) {
          const d = proto && Object.getOwnPropertyDescriptor(proto, 'returnValue');
          if (d && d.set && d.configurable) Object.defineProperty(proto, 'returnValue', { configurable: true, enumerable: d.enumerable, get: d.get, set(v) { if (this && this.type === 'beforeunload') return; d.set.call(this, v); } });
        }
      } catch {}
    }
  }
  function legendaFalhou(id) {
    try { const x = JSON.parse(GM_getValue('pf-legenda-falhou', '') || 'null'); if (x && id && x.id === id && x.t && Date.now() - x.t < 30 * 60000) return x; } catch {}
    return null;
  }
  function idDoVideo() {
    const m = location.href.match(/\/video\/([A-Za-z0-9_-]{11})/) || location.href.match(/[?&]udvid=([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    const a = todos('a[href*="youtu.be/"], a[href*="watch?v="]').map(x => (x.href.match(/(?:youtu\.be\/|v=)([A-Za-z0-9_-]{11})/) || [])[1]).find(Boolean);
    return a || null;
  }

  function tituloOEmbed(id) {
    return new Promise((ok, erro) => {
      GM_xmlhttpRequest({
        method: 'GET', timeout: 8000,
        url: 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id),
        onload: r => { try { const t = JSON.parse(r.responseText).title || ''; if (t) GM_setValue('ep:' + id, t); ok(t); } catch (e) { erro(Error('código ' + r.status)); } },
        onerror: () => erro(Error('sem conexão')), ontimeout: () => erro(Error('demorou demais')),
      });
    });
  }

  // ====================================================================================
  //  PAINEL (botão flutuante)
  // ====================================================================================
  const CSS = `
  #pf-botao,#pf-painel{--vid:linear-gradient(145deg,rgba(255,255,255,.16),rgba(255,255,255,.05) 45%,rgba(255,255,255,.09));font-family:-apple-system,"SF Pro Text","SF Pro Display",system-ui,"Segoe UI",Roboto,sans-serif}
  #pf-botao{position:fixed;right:18px;bottom:18px;z-index:2147483646;width:72px;height:72px;border-radius:50%;display:grid;place-items:center;cursor:pointer;padding:0;
    background:transparent;border:0;isolation:isolate;box-shadow:0 10px 26px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.3)}
  /* sem "filter" no botão: filter num pai apaga a lente do vidro (o vidro passa a não ver o fundo) */
  #pf-botao:hover .pf-tinta{background:linear-gradient(180deg,rgba(70,70,78,.30),rgba(34,34,40,.46))}
  #pf-botao:active{transform:scale(.96)}
  /* VIDRO (09/12, o mesmo da Entrada, pedido do Erik): lente na borda + tinta escura + borda de luz.
     Camadas ATRÁS do conteúdo: o desenho, os botões e os ícones não mudam. A lente (filtro SVG que entorta
     o fundo perto da borda) entra pelo script no Chrome/Opera/Edge; nos outros fica este fosco simples. */
  .pf-lente,.pf-tinta,.pf-borda{position:absolute;inset:0;border-radius:inherit;pointer-events:none}
  .pf-lente{z-index:-3;-webkit-backdrop-filter:blur(14px) saturate(180%);backdrop-filter:blur(14px) saturate(180%)}
  .pf-tinta{z-index:-2;background:linear-gradient(180deg,rgba(22,22,26,.34),rgba(10,10,12,.50))}
  .pf-borda{z-index:-1;overflow:hidden;
    box-shadow:inset 0 1px .5px rgba(255,255,255,.55),inset 0 -1px .5px rgba(255,255,255,.16),inset 1px 0 .5px rgba(255,255,255,.14),inset -1px 0 .5px rgba(255,255,255,.10),inset 0 14px 30px -18px rgba(255,255,255,.22),inset 0 -18px 30px -22px rgba(0,0,0,.45)}
  .pf-borda::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.2px;
    background:linear-gradient(135deg,rgba(255,255,255,.75),rgba(255,255,255,.10) 26%,rgba(255,255,255,.02) 52%,rgba(255,255,255,.08) 74%,rgba(255,255,255,.45));
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
  .pf-borda::after{content:"";position:absolute;left:8%;right:30%;top:0;height:46%;border-radius:30px 30px 60% 60%/30px 30px 40% 40%;
    background:radial-gradient(120% 90% at 20% 0%,rgba(255,255,255,.13),rgba(255,255,255,0) 60%)}
  /* o vidro do painel fica numa camada própria logo atrás dele (o painel rola; o vidro não rola junto) */
  #pf-vidro{position:fixed;right:18px;bottom:102px;z-index:2147483646;width:384px;height:200px;border-radius:30px;display:none;pointer-events:none;isolation:isolate;overflow:hidden;
    -webkit-backdrop-filter:blur(14px) saturate(180%);backdrop-filter:blur(14px) saturate(180%);
    box-shadow:0 22px 60px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.35)}
  #pf-painel.aberto+#pf-vidro{display:block;transform-origin:calc(100% - 36px) calc(100% + 48px);animation:pf-abre .38s cubic-bezier(.2,.9,.3,1.15) both}
  /* ÍCONE: etiqueta de preço (12/12). Balança presa pelo furinho.
     1.23.1 "parada" (Erik, enquete 07/12): parada ela NÃO anima (a animação sem fim deixava o Studio lento
     para digitar no Opera). Só balança com o mouse em cima e quando está trabalhando (.pensando). */
  .pf-carro{width:84%;height:84%;display:block;overflow:visible}
  .pf-carro .pf-corpo{transform-box:view-box;transform-origin:45.6px 28.6px}
  #pf-botao:not(.pensando):hover .pf-carro .pf-corpo{animation:pf-balanca 3s ease-in-out infinite}
  .pensando .pf-carro .pf-corpo{animation:pf-balanca 2.2s ease-in-out infinite}
  @keyframes pf-balanca{0%,62%,100%{transform:rotate(0)}8%{transform:rotate(-17deg)}19%{transform:rotate(12deg)}30%{transform:rotate(-8deg)}41%{transform:rotate(5deg)}52%{transform:rotate(-2deg)}}
  /* A: o painel abre saindo do botão redondo */
  @keyframes pf-abre{from{opacity:0;transform:scale(.3)}}
  /* B: cartões de produto entram um por um */
  .pf-entra{animation:pf-entra .36s cubic-bezier(.2,.8,.3,1) both}
  @keyframes pf-entra{from{opacity:0;transform:translateY(10px)}}
  /* C: brilho passando no INICIAR */
  #pf-painel button.pf.pf-brilho{position:relative;overflow:hidden}
  #pf-painel button.pf.pf-brilho::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.45) 50%,transparent 65%);transform:translateX(-130%);animation:pf-brilho 4.5s ease-in-out infinite}
  @keyframes pf-brilho{0%,60%{transform:translateX(-130%)}90%,100%{transform:translateX(130%)}}
  /* D: ✓ se desenha quando acha a transcrição */
  .pf-check{width:13px;height:13px;vertical-align:-2px;margin-right:4px;overflow:visible}
  .pf-check path{stroke-dasharray:30;animation:pf-check .55s .1s ease-out both}
  @keyframes pf-check{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}
  /* E: barrinha correndo no alto do painel enquanto procura */
  #pf-painel.pensando::before{content:"";position:absolute;top:0;left:26px;right:26px;height:3px;border-radius:2px;
    background:linear-gradient(90deg,transparent,#64b5ff,transparent) no-repeat,rgba(255,255,255,.08);background-size:40% 100%,100% 100%;animation:pf-busca 1.3s linear infinite}
  @keyframes pf-busca{from{background-position:-60% 0,0 0}to{background-position:160% 0,0 0}}
  /* G: linha do tempo da prévia enchendo, pedaço por pedaço */
  .pf-tl-seg.pf-enche{transform-origin:left;animation:pf-enche .45s cubic-bezier(.2,.8,.3,1) both}
  @keyframes pf-enche{from{transform:scaleX(0)}}
  /* H: botões sobem um pouco com o mouse */
  #pf-painel button.pf,.pf-bolinha{transition:transform .18s ease,filter .18s ease,box-shadow .18s ease}
  #pf-painel button.pf:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.06)}
  .pf-bolinha:hover{transform:translateY(-1px)}
  /* NOTINHAS verdes (Erik escolheu a 8): sobem devagar no fundo do vidro, atrás do conteúdo; o mouse espanta */
  .pf-notas{position:absolute;left:0;right:0;top:0;height:100%;overflow:hidden;border-radius:30px;pointer-events:none;z-index:0}
  #pf-painel > :not(.pf-notas){position:relative;z-index:1}
  #pf-painel.pensando::before{z-index:2}
  .pf-nota-voo{position:absolute;top:0;animation:pf-nota-sobe 13s linear infinite;will-change:transform}
  @keyframes pf-nota-sobe{from{transform:translateY(var(--alt,640px)) rotate(var(--r,0deg)) scale(var(--esc,1))}to{transform:translateY(-60px) rotate(calc(var(--r,0deg) + 25deg)) scale(var(--esc,1))}}
  .pf-nota{position:relative;width:46px;height:22px;border-radius:4px;display:grid;place-items:center;font:700 9px -apple-system,system-ui,"Segoe UI",sans-serif;color:rgba(255,255,255,.95);
    background:#3aa864;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.35);opacity:.4;filter:blur(.5px);transform:translate(var(--dx,0px),var(--dy,0px));transition:transform .6s cubic-bezier(.2,.8,.3,1)}
  .pf-nota::before{content:"";position:absolute;width:12px;height:12px;border-radius:50%;left:5px;top:5px;background:rgba(255,255,255,.28)}
  /* MOVIMENTO 1.24.0: ✓ que se desenha, caixinhas, seta que abre, cartões vazios e o reflexo do botão */
  .pf-ck svg,.pf-caixa svg{width:14px;height:14px;overflow:visible}
  .pf-ck path,.pf-caixa path{fill:none;stroke:currentColor;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:24;transition:stroke-dashoffset .28s cubic-bezier(.3,0,.2,1) .06s}
  .pf-card.on .pf-ck path,.pf-nativa:checked+.pf-caixa path{stroke-dashoffset:0}
  #pf-painel input.pf-nativa{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
  .pf-caixa{width:18px;height:18px;flex:none;border-radius:6px;border:1.5px solid rgba(255,255,255,.4);display:grid;place-items:center;color:#fff;transition:background .18s,border-color .18s}
  .pf-nativa:checked+.pf-caixa{background:#0a84ff;border-color:#0a84ff}
  .pf-nativa:focus-visible+.pf-caixa{outline:2px solid #64b5ff;outline-offset:2px}
  .pf-seta{margin-left:6px;vertical-align:-2px;opacity:.55;overflow:visible;transition:opacity .2s}
  .pf-seta path{transition:stroke-dashoffset .24s cubic-bezier(.2,.8,.2,1),transform .26s cubic-bezier(.2,1.3,.4,1)}
  .pf-seta path:first-child{stroke-dashoffset:1}
  summary:hover>.pf-seta{opacity:1}
  summary:hover>.pf-seta path:first-child{stroke-dashoffset:0}
  summary:hover>.pf-seta path:last-child{transform:translateX(2px)}
  .pf-esq{display:flex;gap:11px;align-items:center;padding:9px 11px;margin-bottom:7px;border-radius:18px;background:rgba(255,255,255,.05)}
  .pf-esq>span{flex:1;display:flex;flex-direction:column;gap:8px}
  .pf-esq i{display:block;border-radius:6px;background:rgba(255,255,255,.09)}
  #pf-botao .pf-carro{transition:transform .2s ease}
  .pf-reflexo{position:absolute;inset:0;border-radius:50%;pointer-events:none;opacity:0;transition:opacity .25s,transform .12s;background:radial-gradient(circle,rgba(255,255,255,.34),rgba(255,255,255,0) 56%)}
  #pf-painel.pf-parado *,#pf-botao.pf-parado *{animation:none!important;transition:none!important}
  #pf-painel.pf-parado .pf-notas{display:none}
  @media (prefers-reduced-motion:reduce){#pf-botao *,#pf-painel,#pf-painel *,#pf-painel::before,#pf-painel *::after,#pf-vidro{animation:none!important;transition:none!important}.pf-notas{display:none}}
  #pf-painel{position:fixed;right:18px;bottom:102px;z-index:2147483647;width:384px;max-height:calc(100vh - 130px);overflow:auto;border-radius:30px;padding:16px;display:none;color:#f2f2f7;font-size:13px;line-height:1.45;
    background:transparent;border:1px solid transparent;box-shadow:none;scrollbar-width:thin}
  #pf-painel.aberto{display:block;transform-origin:calc(100% - 36px) calc(100% + 48px);animation:pf-abre .38s cubic-bezier(.2,.9,.3,1.15) both}
  #pf-painel *{box-sizing:border-box}
  #pf-painel header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
  .pf-marca{display:flex;align-items:center;gap:10px;font-weight:600;font-size:16px;letter-spacing:-.01em}
  .pf-marca small{font-weight:400;font-size:11px;color:rgba(235,235,245,.55)}
  .pf-icone{width:52px;height:52px;display:grid;place-items:center;flex:none}
  .pf-pensa{display:none;font-size:12px;font-weight:400;color:rgba(235,235,245,.75)}
  #pf-painel.pensando .pf-pensa{display:block}
  .pf-bolinhas{display:flex;gap:6px}
  .pf-bolinha{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#eee;font-size:14px;cursor:pointer;padding:0;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
  .pf-bolinha.nova{background:linear-gradient(180deg,#3d9bff,#0a6cff);border-color:rgba(255,255,255,.45);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 4px 12px rgba(10,132,255,.45)}
  .pf-faixa{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:-2px 0 12px;padding:7px 7px 7px 13px;border-radius:18px;background:rgba(10,132,255,.18);border:1px solid rgba(100,181,255,.45);box-shadow:inset 0 1px 0 rgba(255,255,255,.2);font-size:12.5px}
  #pf-painel .pf-faixa button.pf{margin:0;padding:6px 14px;font-size:12.5px}
  #pf-painel section{padding:0;margin:0 0 12px;border:0}
  #pf-painel h4{margin:0 0 8px;font-size:12px;font-weight:500;color:rgba(235,235,245,.6)}
  .pf-rotulo{font-size:12px;color:rgba(235,235,245,.6);margin:10px 2px 7px}
  .pf-fontes{display:flex;gap:4px;padding:4px;border-radius:18px;background:rgba(118,118,128,.24);box-shadow:inset 0 1px 2px rgba(0,0,0,.25)}
  .pf-fonte{flex:1;text-align:center;padding:8px 4px 7px;border-radius:14px;cursor:pointer;color:rgba(235,235,245,.75);font-size:12px;transition:background .25s,color .25s,box-shadow .25s;user-select:none}
  .pf-fonte b{display:block;font-size:18px;font-weight:400;line-height:1.2}
  .pf-fonte small{display:block;font-size:10px;color:rgba(235,235,245,.5)}
  .pf-fonte.ativa{color:#fff;background:linear-gradient(160deg,rgba(255,255,255,.30),rgba(255,255,255,.12));box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 2px 8px rgba(0,0,0,.25)}
  .pf-fonte.ativa small{color:rgba(255,255,255,.75)}
  .pf-usando-linha{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:7px 2px 0}
  #pf-usando{flex:1;min-width:0;font-size:11.5px;color:rgba(235,235,245,.65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #pf-usando.ok{color:#32d74b}
  #pf-usando.msg{white-space:normal;flex-basis:100%}
  .pf-usando-linha .pf-links{margin:0;flex:none;white-space:nowrap}
  .pf-links{font-size:11.5px;margin:4px 2px 0;color:rgba(235,235,245,.55)}
  .pf-links a{color:#64b5ff;cursor:pointer;text-decoration:none}
  #pf-status{min-height:18px;margin:8px 2px 0;color:#ffd60a}
  #pf-status:empty{display:none}
  #pf-painel button.pf{border:0;border-radius:99px;padding:9px 16px;font:600 13px -apple-system,system-ui,"Segoe UI",sans-serif;cursor:pointer;margin:6px 6px 0 0;color:#fff;
    background:linear-gradient(180deg,#3d9bff,#0a6cff);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -2px 6px rgba(0,0,0,.18),0 6px 16px rgba(10,132,255,.3)}
  #pf-acoes button.pf:first-child{display:block;width:100%;margin-right:0;padding:11px 0;font-size:14px}
  #pf-painel button.pf.sec{background:rgba(255,255,255,.10);color:#f2f2f7;border:1px solid rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.3)}
  #pf-acoes button.pf.sec:first-child{display:inline-block;width:auto;padding:9px 16px;font-size:13px}
  #pf-painel button.pf.perigo{background:linear-gradient(180deg,#ff6961,#e5332a);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 6px 16px rgba(229,51,42,.3)}
  #pf-painel button.pf.sec.pf-destaque{background:#3ea6ff;color:#0f0f0f;border-color:#3ea6ff}
  #pf-painel button.pf:disabled{opacity:.5;cursor:default}
  #pf-painel button.pf:active{transform:scale(.985)}
  #pf-lista{margin:6px 0 0;padding-left:18px}
  #pf-lista li{margin:2px 0}
  .pf-tag{display:inline-block;font-size:11.5px;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.2);margin:2px 4px 2px 0}
  #pf-det{border-radius:16px;padding:10px 12px !important;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12) !important}
  #pf-det b{font-weight:500;color:rgba(235,235,245,.7)}
  .pf-alerta{background:rgba(255,159,10,.14);border:1px solid rgba(255,159,10,.45);border-radius:14px;padding:9px 11px;margin-top:6px}
  .pf-ok{background:rgba(48,209,88,.14);border:1px solid rgba(48,209,88,.45);border-radius:14px;padding:9px 11px;margin-top:6px}
  #pf-painel label{display:inline-flex;align-items:center;gap:6px;margin-right:12px}
  #pf-painel input[type=number],#pf-painel input[type=text],#pf-painel textarea{background:rgba(0,0,0,.28);color:#f2f2f7;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:5px 8px}
  #pf-painel input[type=number]{width:56px}
  #pf-painel textarea{width:100%;height:70px;font:12px ui-monospace,monospace}
  .pf-cab{display:flex;justify-content:space-between;align-items:baseline;margin:0 2px 8px}
  .pf-cab b{font-weight:600;font-size:14px}
  .pf-cab a{color:#64b5ff;cursor:pointer;font-size:12.5px}
  .pf-cards{display:flex;flex-direction:column;gap:7px;max-height:300px;overflow:auto;padding:1px}
  .pf-card{display:flex;gap:11px;align-items:center;padding:9px 11px;border-radius:18px;cursor:pointer;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.15);transition:background .2s,border-color .2s,transform .12s;user-select:none}
  .pf-card:active{transform:scale(.98)}
  .pf-card.on{background:linear-gradient(160deg,rgba(10,132,255,.32),rgba(10,132,255,.14));border-color:rgba(100,181,255,.65);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 4px 14px rgba(10,132,255,.18)}
  #pf-painel label.pf-card{display:flex;margin-right:0;width:100%}
  .pf-card input{display:none}
  .pf-ck{width:24px;height:24px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:14px;color:transparent;border:1.6px solid rgba(255,255,255,.45);transition:all .2s}
  .pf-card.on .pf-ck{background:#0a84ff;border-color:#0a84ff;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.45)}
  .pf-nome{font-size:13px;line-height:1.3}
  .pf-sub{font-size:11.5px;color:rgba(235,235,245,.6)}
  .pf-rodape{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 10px;margin-top:4px;font-size:12px}
  .pf-rodape button{background:none;border:0;color:rgba(235,235,245,.7);cursor:pointer;font:inherit;padding:4px}
  .pf-rodape button:hover{color:#fff}
  .pf-foto{width:36px;height:46px;border-radius:8px;flex:none;overflow:hidden;background:linear-gradient(160deg,rgba(255,255,255,.28),rgba(255,255,255,.10));box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
  .pf-foto img{width:100%;height:100%;object-fit:cover;display:block;background:#fff}
  .pf-mini{width:28px;height:34px}
  .pf-trocar{flex:none;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#f2f2f7;cursor:pointer;font-size:14px;padding:0}
  .pf-trocar:disabled{opacity:.3;cursor:default}
  .pf-opcoes{margin:4px 0 2px 34px;border-radius:14px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.12);padding:4px}
  .pf-opcao{display:flex;gap:9px;align-items:center;padding:6px 8px;border-radius:10px;cursor:pointer}
  .pf-opcao:hover{background:rgba(255,255,255,.08)}
  .pf-tl{position:relative;height:16px;border-radius:6px;background:rgba(255,255,255,.08);box-shadow:inset 0 1px 2px rgba(0,0,0,.3)}
  .pf-tl-seg{position:absolute;top:2px;bottom:2px;border-radius:4px;background:linear-gradient(180deg,#5ac8fa,#0a84ff);box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}
  .pf-tl-escala{display:flex;justify-content:space-between;font-size:10.5px;color:rgba(235,235,245,.5);margin:3px 1px 0}
  .pf-tl-aviso{font-size:11.5px;color:#ffd60a;margin:5px 2px 0}
  .pf-tl-aviso.ok{color:#32d74b}
  #pf-acoes button.pf:nth-child(2){margin-right:6px}
  .pf-gpt{display:flex;gap:6px;margin-top:8px}
  #pf-det summary{list-style:none;display:flex;justify-content:space-between;font-size:12px;color:rgba(235,235,245,.7)}
  #pf-det summary::-webkit-details-marker{display:none}
  #pf-det summary::after{content:'▾';opacity:.7}
  #pf-det details[open] summary{margin-bottom:6px}
  #pf-det details[open] summary::after{content:'▴'}
  #pf-painel .pf-gpt button.pf{flex:1;margin:0;padding:9px 6px;font-size:12px}
  #pf-log{max-height:160px;overflow:auto;font:11px ui-monospace,monospace;color:rgba(235,235,245,.7);white-space:pre-wrap}
  #pf-painel details summary{cursor:pointer;color:rgba(235,235,245,.8)}
  `;


  // O YouTube Studio bloqueia innerHTML ("Trusted Types"), então tudo é montado peça por peça.
  function el(tag, attrs = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'onclick') e.onclick = v;
      else if (k === 'texto') e.textContent = v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v);
    }
    for (const f of filhos) if (f !== null && f !== undefined && f !== false) e.append(f);
    return e;
  }
  // O Studio às vezes não deixa digitar em campos de fora dele (prende o foco na janela de produtos
  // ou intercepta o teclado). Por isso, clicar num campo do painel abre uma janelinha do próprio
  // navegador para digitar — essa funciona sempre.
  function campoDigitavel(campo, titulo, aoMudar, multilinha = false) {
    const sep = typeof multilinha === 'string' ? multilinha : ';';
    const abrir = (ev) => {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      const atual = multilinha ? campo.value.split(/\r?\n/).filter(Boolean).join(' ' + sep + ' ') : campo.value;
      const r = window.prompt(titulo + (multilinha ? '\n(separe os itens com ' + sep + ')' : ''), atual);
      if (r === null) return;
      campo.value = multilinha ? r.split(sep).map(x => x.trim()).filter(Boolean).join('\n') : r.trim();
      aoMudar && aoMudar(campo.value);
    };
    campo.readOnly = true;
    campo.style.cursor = 'pointer';
    campo.title = 'Clique para digitar';
    campo.addEventListener('mousedown', abrir);
    campo.addEventListener('focus', () => campo.blur());
    return campo;
  }
  const limpar = box => { while (box.firstChild) box.removeChild(box.firstChild); return box; };
  const cinza = (...f) => el('div', { style: 'color:#999;margin-top:4px' }, ...f);

  // ====================================================================================
  //  MOVIMENTO (1.24.0, 12/12, Erik: "manda o produtos flow fazer animação também"): as 20 animações do
  //  vídeo que ele mandou, as mesmas da Entrada. Cada uma roda UMA vez quando algo muda (nada em loop) e
  //  mexe só em posição, tamanho e transparência. Não roda com "reduzir movimento", com a aba escondida nem
  //  com ⚙ Ajustes › Animações desligado. Só enfeita o painel: não lê nem mexe em nada do Studio.
  // ====================================================================================
  const MOV = (() => {
    const NS = 'http://www.w3.org/2000/svg';
    const SAI = 'cubic-bezier(.4,0,1,1)', ENTRA = 'cubic-bezier(.2,.8,.2,1)', MOLA = 'cubic-bezier(.2,1.35,.4,1)';
    const ESPERA = /^\W{0,3}(Aguardando|Procurando|Buscando|Marcando|Lendo|Colocando|Conferindo|Carregando|Abrindo|Esperando|Salvando|Pegando|Parando)/i;
    const ERRADO = /^\W{0,3}(Erro|Deu erro|Não |Nao |Esse arquivo não|Escolha |Espere )/i;
    const reduz = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
    const quer = () => { try { return GM_getValue('pf-movimento', true) !== false; } catch (e) { return true; } };
    const ligado = () => quer() && !reduz();
    const pode = e => !document.hidden && ligado() && (!e || typeof e.animate === 'function');
    const naTela = e => !!e && e.isConnected && e.getClientRects().length > 0;
    const relativo = e => { if (e && getComputedStyle(e).position === 'static') e.style.position = 'relative'; };
    const depoisDe = (a, f) => { a.finished.then(f, f); return a; };
    const peca = (tag, estilo, pai) => { const e = document.createElement(tag); e.setAttribute('aria-hidden', 'true'); Object.assign(e.style, estilo); if (pai) pai.append(e); return e; };
    // ponto de partida de faíscas/confete dentro de "pai" (o centro de "alvo", ou x,y)
    const ninho = (pai, x, y) => { relativo(pai); const w = peca('span', { position: 'absolute', left: x + 'px', top: y + 'px', width: '0', height: '0', pointerEvents: 'none', zIndex: '5' }, pai); w.dataset.movPeca = '1'; return w; };
    const centro = (alvo, pai) => { const a = alvo.getBoundingClientRect(), b = pai.getBoundingClientRect(); return [a.left - b.left + a.width / 2, a.top - b.top + a.height / 2]; };
    const ponto = (w, s, cor, redondo = true) => peca('span', { position: 'absolute', left: (-s / 2) + 'px', top: (-s / 2) + 'px', width: s + 'px', height: s + 'px', borderRadius: redondo ? '50%' : '1px', background: cor }, w);
    const px = n => n.toFixed(1) + 'px';

    // 2: número que muda — só os dígitos novos sobem, um atrás do outro
    function numero(el, txt) {
      if (!el) return;
      const velho = el.textContent; if (velho === txt) return;
      let p = 0; while (p < velho.length && p < txt.length && velho[p] === txt[p]) p++;
      let s = 0; while (s < velho.length - p && s < txt.length - p && velho[velho.length - 1 - s] === txt[txt.length - 1 - s]) s++;
      const meio = txt.slice(p, txt.length - s);
      if (!pode(el) || !naTela(el) || !/\d/.test(meio) || !/^[\s\d%+·.,:]{1,8}$/.test(meio)) { el.textContent = txt; return; }
      const dig = [...meio].map(c => { const x = document.createElement('span'); x.textContent = c; x.style.display = 'inline-block'; return x; });
      el.replaceChildren(document.createTextNode(txt.slice(0, p)), ...dig, document.createTextNode(txt.slice(txt.length - s)));
      dig.forEach((x, i) => { if (!/\s/.test(x.textContent)) x.animate([{ opacity: 0, transform: 'translateY(60%) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 45, easing: MOLA, fill: 'backwards' }); });
      setTimeout(() => { if (el.textContent === txt) el.textContent = txt; }, dig.length * 45 + 340);
    }
    // 3 + 13 + 14: o aviso troca — o velho sai, o novo entra palavra por palavra; aviso de espera ganha um brilho
    let vez = 0;
    const limparAviso = sp => { const b = sp.parentElement; if (b) for (const j of b.querySelectorAll(':scope > [data-mov-brilho],:scope > [data-mov-fantasma]')) j.remove(); };
    function aviso(sp, msg) {
      msg = String(msg === null || msg === undefined ? '' : msg);
      const velho = sp.textContent;
      if (velho === msg) return;
      const t = ++vez;
      limparAviso(sp);
      sp.textContent = msg;
      if (!msg || msg.length > 420 || !pode(sp) || !naTela(sp)) return;
      if (velho && velho.replace(/\d+/g, '#') === msg.replace(/\d+/g, '#')) { sp.textContent = velho; numero(sp, msg); return; }
      const bolha = sp.parentElement; relativo(bolha);
      if (velho) {
        const g = peca('span', { position: 'absolute', left: sp.offsetLeft + 'px', top: sp.offsetTop + 'px', width: sp.offsetWidth + 'px', maxHeight: sp.offsetHeight + 'px', overflow: 'hidden', color: getComputedStyle(sp).color, pointerEvents: 'none' }, bolha);
        g.dataset.movFantasma = '1'; g.textContent = velho;
        depoisDe(g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-9px)' }], { duration: 130, easing: SAI, fill: 'forwards' }), () => g.remove());
      }
      const palavras = [];
      sp.replaceChildren(...msg.split(/(\s+)/).filter(Boolean).map(p => { if (/^\s+$/.test(p)) return document.createTextNode(p); const x = document.createElement('span'); x.textContent = p; x.style.display = 'inline-block'; palavras.push(x); return x; }));
      let maior = 0;
      palavras.slice(0, 40).forEach((x, k) => { const atraso = 70 + k * 18; maior = atraso; x.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: atraso, easing: ENTRA, fill: 'backwards' }); });
      setTimeout(() => { if (t !== vez || sp.textContent !== msg) return; sp.textContent = msg; if (ESPERA.test(msg)) brilho(sp, t); }, maior + 340);
      if (ERRADO.test(msg)) tremer(document.querySelector('#pf-acoes button') || sp);
    }
    // 14: a luz passa duas vezes pelo texto e para (3 janelas, sem máscara)
    function brilho(sp, t) {
      if (t !== vez || !pode(sp) || !naTela(sp)) return;
      const bolha = sp.parentElement; relativo(bolha);
      const w = sp.offsetWidth, h = sp.offsetHeight, B = Math.max(70, Math.round(w * .38)), op = { duration: 1150, iterations: 2, easing: 'cubic-bezier(.45,0,.55,1)' };
      for (const [f, o] of [[1, .3], [.6, .45], [.28, 1]]) {
        const L = Math.round(B * f), dx = Math.round((B - L) / 2);
        const jan = peca('span', { position: 'absolute', left: (sp.offsetLeft + dx) + 'px', top: sp.offsetTop + 'px', width: L + 'px', height: h + 'px', overflow: 'hidden', pointerEvents: 'none', opacity: String(o) }, bolha);
        jan.dataset.movBrilho = '1';
        const cop = peca('span', { position: 'absolute', left: (-dx) + 'px', top: '0', width: w + 'px', color: '#fff' }, jan);
        cop.textContent = sp.textContent;
        cop.animate([{ transform: 'translateX(' + B + 'px)' }, { transform: 'translateX(' + (-w) + 'px)' }], op);
        depoisDe(jan.animate([{ transform: 'translateX(' + (-B) + 'px)' }, { transform: 'translateX(' + w + 'px)' }], op), () => jan.remove());
      }
      sp.animate([{ opacity: 1 }, { opacity: .55, offset: .1 }, { opacity: .55, offset: .9 }, { opacity: 1 }], { duration: 2300 });
    }
    // 10: tremida que vai diminuindo
    function tremer(el) {
      if (!pode(el) || !naTela(el)) return;
      el.animate([{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2.5px)' }, { transform: 'translateX(-1px)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    }
    // 15: um ponto de luz dá uma volta pela borda (no máximo 1× a cada 20 s na mesma peça)
    const bordaEm = new WeakMap();
    function borda(box, cor) {
      const agora = Date.now();
      if (!pode(box) || !naTela(box) || agora - (bordaEm.get(box) || 0) < 20000) return;
      bordaEm.set(box, agora); relativo(box);
      const W = box.offsetWidth, H = box.offsetHeight, r = Math.min(parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0, W / 2, H / 2), P = 30;
      const fio = peca('span', { position: 'absolute', inset: '-1px', borderRadius: 'inherit', border: '1.5px solid ' + cor, pointerEvents: 'none', zIndex: '7' }, box);
      const luz = peca('span', { position: 'absolute', left: (-P / 2 - .75) + 'px', top: (-P / 2 - .75) + 'px', width: P + 'px', height: P + 'px', borderRadius: '50%', pointerEvents: 'none', zIndex: '8', background: 'radial-gradient(circle,#fff 0 9%,' + cor + ' 24%,transparent 68%)' }, box);
      const pts = [[W / 2, 0]], arco = (cx, cy, a0) => { for (let i = 1; i <= 4; i++) { const a = a0 + i * Math.PI / 8; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
      pts.push([W - r, 0]); arco(W - r, r, -Math.PI / 2); pts.push([W, H - r]); arco(W - r, H - r, 0); pts.push([r, H]); arco(r, H - r, Math.PI / 2); pts.push([0, r]); arco(r, r, Math.PI); pts.push([W / 2, 0]);
      const acum = [0]; for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const tot = acum[acum.length - 1] || 1;
      const ks = pts.map((p, i) => ({ transform: 'translate(' + px(p[0]) + ',' + px(p[1]) + ')', offset: acum[i] / tot }));
      ks[0].opacity = 0; ks[1].opacity = 1; ks[ks.length - 2].opacity = 1; ks[ks.length - 1].opacity = 0;
      depoisDe(luz.animate(ks, { duration: 1100, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'both' }), () => luz.remove());
      depoisDe(fio.animate([{ opacity: 0 }, { opacity: .85, offset: .2 }, { opacity: .85, offset: .7 }, { opacity: 0 }], { duration: 1100, fill: 'both' }), () => fio.remove());
    }
    // 18: faíscas (como o coração do "curtir")
    function faiscas(el, cor, pai) {
      pai = pai || (el && el.parentElement);
      if (!pai || !pode(el) || !naTela(el)) return;
      const [x, y] = centro(el, pai), w = ninho(pai, x, y), cores = [cor, '#fff', cor, '#64D2FF', cor, '#fff', '#FFD60A', cor];
      cores.forEach((c, i) => {
        const a = (i / cores.length) * Math.PI * 2 + (Math.random() - .5) * .6, d = 13 + Math.random() * 9;
        ponto(w, i % 2 ? 3 : 4, c).animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + px(Math.cos(a) * d) + ',' + px(Math.sin(a) * d) + ') scale(.2)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' });
      });
      setTimeout(() => w.remove(), 700);
    }
    // 4 + 7: terminou — um ✓ verde se desenha e sai confete
    function pronto(box) {
      if (!pode(box) || !naTela(box)) return;
      const w = ninho(box, box.offsetWidth - 22, 12);
      const svg = document.createElementNS(NS, 'svg'); for (const [k, v] of [['width', 22], ['height', 22], ['viewBox', '0 0 18 18']]) svg.setAttribute(k, v);
      Object.assign(svg.style, { position: 'absolute', left: '-11px', top: '-11px', overflow: 'visible' });
      const c = document.createElementNS(NS, 'circle'); for (const [k, v] of [['cx', 9], ['cy', 9], ['r', 9], ['fill', '#30D158']]) c.setAttribute(k, v);
      const p = document.createElementNS(NS, 'path'); for (const [k, v] of [['d', 'M5 9.4l2.6 2.6L13 6.6'], ['fill', 'none'], ['stroke', '#fff'], ['stroke-width', 2.3], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['pathLength', 1], ['stroke-dasharray', 1]]) p.setAttribute(k, v);
      svg.append(c, p); w.append(svg);
      svg.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.14)', offset: .6 }, { opacity: 1, transform: 'none' }], { duration: 440, easing: 'ease-out' });
      p.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], { duration: 320, delay: 170, easing: 'ease-out', fill: 'both' });
      const cores = ['#30D158', '#FFD60A', '#64D2FF', '#FF9F0A', '#BF5AF2', '#fff'];
      for (let i = 0; i < 22; i++) {
        const q = ponto(w, i % 3 ? 4 : 6, cores[i % cores.length], false);
        const x = -20 - Math.random() * 150, alto = -(8 + Math.random() * 40), cai = 20 + Math.random() * 40, giro = (Math.random() < .5 ? -1 : 1) * (240 + Math.random() * 420);
        q.animate([{ transform: 'translate(0,0) rotate(0deg)', opacity: 1, easing: 'cubic-bezier(.15,.7,.35,1)' }, { transform: 'translate(' + px(x * .55) + ',' + px(alto) + ') rotate(' + (giro * .45).toFixed(0) + 'deg)', opacity: 1, offset: .38, easing: 'cubic-bezier(.5,0,.85,.6)' }, { transform: 'translate(' + px(x) + ',' + px(cai) + ') rotate(' + giro.toFixed(0) + 'deg)', opacity: 0 }], { duration: 1150 + Math.random() * 350, delay: 90 + i * 8, fill: 'both' });
      }
      depoisDe(svg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.45)' }], { duration: 260, delay: 2000, easing: SAI, fill: 'forwards' }), () => w.remove());
    }
    // 8: o que está no mouse sobe e os vizinhos sobem um pouco
    function grupo(box, sel) {
      const todos = () => [...box.querySelectorAll(sel)];
      const ir = i => { const on = i >= 0 && pode(); todos().forEach((d, k) => { const x = Math.abs(k - i); d.style.transition = 'translate .26s cubic-bezier(.2,1.4,.4,1), transform .18s ease, background .25s, color .25s, box-shadow .25s'; d.style.translate = on && x === 0 ? '0 -4px' : on && x === 1 ? '0 -1.5px' : ''; }); };
      box.addEventListener('pointerover', ev => { const d = ev.target.closest && ev.target.closest(sel); if (d) ir(todos().indexOf(d)); });
      box.addEventListener('pointerleave', () => ir(-1));
    }
    // 9: os cartões saem de uma pilha e se espalham
    function pilha(ws) {
      if (!ws.length || !pode(ws[0]) || !naTela(ws[0])) return;
      const topo = ws[0].offsetTop;
      ws.slice(0, 7).forEach((w, i) => w.animate([{ transform: 'translateY(' + (topo - w.offsetTop + i * 4) + 'px) scale(' + (1 - i * .025) + ')', opacity: i < 3 ? 1 - i * .25 : 0 }, { transform: 'none', opacity: 1 }], { duration: 440, delay: 80 + i * 30, easing: MOLA, fill: 'backwards' }));
    }
    // 5: do "+ Mais sugestões" sai uma gota que vira o cartão novo
    function gota(botao, cartao, pai) {
      if (!cartao || !pode(cartao) || !naTela(cartao) || !naTela(botao)) return;
      const [x0, y0] = centro(botao, pai), [x1, y1] = centro(cartao, pai), w = ninho(pai, 0, 0), em = (x, y, esc) => 'translate(' + px(x) + ',' + px(y) + ') scale(' + esc + ')';
      ponto(w, 18, '#3d9bff').animate([{ transform: em(x0, y0, '.5'), opacity: 1 }, { transform: em((x0 + x1) / 2, (y0 + y1) / 2, '.7,1.7'), opacity: 1, offset: .5 }, { transform: em(x1, y1, '1.8,.5'), opacity: 1, offset: .85 }, { transform: em(x1, y1, '.2'), opacity: 0 }], { duration: 520, easing: 'ease-in', fill: 'both' });
      cartao.animate([{ opacity: 0, transform: 'scale(.9,1.12)' }, { opacity: 1, transform: 'scale(1.03,.95)', offset: .6 }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 430, easing: 'ease-out', fill: 'backwards' });
      setTimeout(() => w.remove(), 900);
    }
    // 11: o produto trocado se desfaz em pontinhos e o novo aparece no lugar
    function desfazer(el, pai) {
      if (!pode(el) || !naTela(el)) return;
      const r = el.getBoundingClientRect(), b = pai.getBoundingClientRect(), w = ninho(pai, r.left - b.left, r.top - b.top);
      for (let i = 0; i < 24; i++) {
        const x = Math.random() * r.width, y = Math.random() * r.height;
        ponto(w, 2 + Math.random() * 3, i % 3 ? 'rgba(255,255,255,.75)' : '#64b5ff').animate([{ transform: 'translate(' + px(x) + ',' + px(y) + ')', opacity: 1 }, { transform: 'translate(' + px(x + (Math.random() - .5) * 26) + ',' + px(y - 8 - Math.random() * 22) + ') scale(.2)', opacity: 0 }], { duration: 420 + Math.random() * 220, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
      }
      setTimeout(() => w.remove(), 800);
    }
    const chega = el => { if (pode(el) && naTela(el)) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 0, transform: 'translateY(6px)', offset: .3 }, { opacity: 1, transform: 'none' }], { duration: 440, easing: ENTRA }); };
    // 16: a caixa nasce do botão que a abriu
    function crescer(el, botao) {
      if (!pode(el) || !naTela(el)) return;
      const r = el.getBoundingClientRect(), d = botao && botao.getBoundingClientRect();
      el.style.transformOrigin = d ? px(d.left + d.width / 2 - r.left) + ' ' + px(d.top + d.height / 2 - r.top) : '100% 0';
      el.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: MOLA });
    }
    // 17: fecha mais rápido do que abre
    function fechar(el, depois) {
      if (!pode(el) || !naTela(el)) { if (depois) depois(); return; }
      let feito = false;
      const a = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }], { duration: 140, easing: SAI, fill: 'forwards' });
      el.pfSaindo = () => { feito = true; a.cancel(); el.pfSaindo = null; };
      const fim = () => { if (feito) return; feito = true; el.pfSaindo = null; if (depois) depois(); a.cancel(); };
      a.finished.then(fim, () => {}); setTimeout(fim, 400);
    }
    const voltar = el => { if (el && el.pfSaindo) { el.pfSaindo(); return true; } return false; };
    // 19: a seta se estica quando o mouse passa
    function seta(linha) {
      const svg = document.createElementNS(NS, 'svg'); for (const [k, v] of [['width', 14], ['height', 14], ['viewBox', '0 0 16 16'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', 1.8], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
      svg.setAttribute('class', 'pf-seta');
      const cabo = document.createElementNS(NS, 'path'); for (const [k, v] of [['d', 'M3 8h9'], ['pathLength', 1], ['stroke-dasharray', 1]]) cabo.setAttribute(k, v);
      const ponta = document.createElementNS(NS, 'path'); ponta.setAttribute('d', 'M7.5 3.5 12 8l-4.5 4.5');
      svg.append(cabo, ponta); linha.append(svg);
    }
    // 6: o ícone do botão troca girando
    function icone(b, txt) {
      if (b.textContent === txt) return;
      b.textContent = txt;
      if (pode(b) && naTela(b)) b.animate([{ transform: 'rotate(-90deg) scale(.4)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: MOLA });
    }
    // 6: os botões de baixo trocam (INICIAR ↔ Parar ↔ Marcar) crescendo no lugar
    function trocou(caixa) {
      if (!pode(caixa) || !naTela(caixa)) return;
      [...caixa.children].forEach((b, i) => b.animate([{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 45, easing: MOLA, fill: 'backwards' }));
    }
    // 13: etiquetas entram uma atrás da outra
    const itens = els => { [...els].forEach((e, k) => { if (pode(e)) e.animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: 40 + Math.min(k, 20) * 28, easing: ENTRA, fill: 'backwards' }); }); };
    // 12: enquanto procura, três cartões vazios (parados) no lugar das sugestões
    function esqueleto(box) {
      if (!box || !pode(box) || (box.firstChild && box.style.display !== 'none')) return;
      while (box.firstChild) box.firstChild.remove();
      box.style.display = 'block';
      const g = peca('div', {}, box); g.dataset.movEsqueleto = '1';
      for (let i = 0; i < 3; i++) {
        const c = peca('div', {}, g); c.className = 'pf-esq';
        peca('i', { width: '36px', height: '46px' }, c);
        const linhas = peca('span', {}, c); peca('i', { width: (86 - i * 9) + '%', height: '10px' }, linhas); peca('i', { width: (48 + i * 6) + '%', height: '8px' }, linhas);
        c.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 90, easing: ENTRA, fill: 'backwards' });
      }
    }
    const semEsqueleto = box => { const g = box && box.querySelector('[data-mov-esqueleto]'); if (g) { g.remove(); if (!box.firstChild) box.style.display = 'none'; } };
    // 1: o desenho do botão redondo inclina em 3D com um brilho embaixo do mouse
    function inclinar(botao) {
      const luz = peca('span', {}, botao); luz.className = 'pf-reflexo';
      const desenho = () => botao.querySelector('.pf-carro');
      botao.addEventListener('pointermove', ev => {
        if (!pode(botao)) return;
        const r = botao.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width - .5, y = (ev.clientY - r.top) / r.height - .5, d = desenho();
        if (d) d.style.transform = 'perspective(190px) rotateX(' + (-y * 28).toFixed(1) + 'deg) rotateY(' + (x * 28).toFixed(1) + 'deg)';
        luz.style.transform = 'translate(' + px(x * 34) + ',' + px(y * 34) + ')'; luz.style.opacity = '1';
      });
      botao.addEventListener('pointerleave', () => { const d = desenho(); if (d) d.style.transform = ''; luz.style.opacity = '0'; });
    }
    return { ligado, aviso, numero, tremer, borda, faiscas, pronto, grupo, pilha, gota, desfazer, chega, crescer, fechar, voltar, seta, icone, trocou, itens, esqueleto, semEsqueleto, inclinar };
  })();
  // 7: o ✓ do cartão é um traço, para poder se desenhar
  function tique() {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', 'M4 12.5l5 5L20 6.5'); s.append(p);
    return s;
  }
  // 20: caixinha desenhada no lugar da caixa comum dos Ajustes (a caixa de verdade continua lá, escondida)
  function caixaDesenhada(input) {
    input.classList.add('pf-nativa');
    const c = document.createElement('span'); c.className = 'pf-caixa'; c.setAttribute('aria-hidden', 'true'); c.append(tique());
    input.addEventListener('change', () => { if (input.checked) MOV.faiscas(c, '#0a84ff'); });
    return c;
  }

  // Logo do canal (arquivo enviado pela equipe): branca; na etiqueta ela entra pintada de preto
  const LOGO_FLOW = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKAAAABhCAYAAABRe6o8AAAfS0lEQVR42u1de7xVVbX+xtobBAQERNCgUMQ3IuIrnyg+KsM085Fes25e9WaSdc3Mut5M89HTsu41H5lp3fRXPlJ8pOErTbuISgEqKvhARUQUEZBz9l7f/WONqcPpesy1z977HPWs32/94Oy99lpzzTnmmGN8Y4xvAr3H++ogKfrvBST31f9Xemp7o94he98dov9+EsCUnj7OvQL4/j0eB7CZasRarwD2Hu0+3gCwM4AhIkKSUa8Avvftq4hk1dlZ7bDlunB0AFgfwEd6cp/2CmCOAJizQrIqIrGI1ESELTfkuq61XBv3bMeE6RXAxgUscgKmZ0RSRITmrItIjeR6JA8jOajFbeujbYhdO7twu93TJkxPEcrq+x2OSPEORc+6Dgwzfl8FMBjAaAAfBbA9gN0BbA7gaABXkqyISL2ZbdY2CYDvkfyHiFztoJSSz3LvuwPJDQAsthpVROJeAWyOkInR5k6gmDLr07RAHwAbABgGYBSAIQC2VNtpKwAbARjurRR1APsAuLJFy66ISAfJ3wG4gOQnAJwiIi83KIijAOwgIjfYPmj25HlfC6DRZlbgoB3oOjX2flMB0BfAIABDVaCqALZWQdscwDoARujf6xTYU7EKX18AG7rnG63VbCGcp8J3BYC/kzwPwKXume7aAA1YAbAVyZt1sm0L4HAA8wF8t9ntf88LoNFqTqPFpoPoXdsXwIcADAAwBsBIABurUG1iBC0CsFbBo2OjQSXlrJjnU5foeisGzzkgItIJ4AiSFwO4CMChJM8Ukb86rzxD2/uT52sA9gcwEcBA/fwiI6gfXAE0AidJ30vNaBwraP0AjNcZPFoFbIwKWz/9N8Qz9O0++/wip8x9vwmAMSLylApK3AIhjFXARESOI7kawFcA7EryDwDOEJGFAcspAaynp51oqz6QNqAKXJTlCKhdtqGe4/WcoMI23C7BGcskvaU6ShG2Zoa8WgnFvOUFi8hJJAngJHWCDiL5IwD/LSLLjNnBjL6pe9o8+sAIoNVyOlPr5rsBALZQT3NXAONUw20QqMWsfdhjg+5dXY61D0/WdzxRbdszARxG8nQAf1L7sC/JTjMZneBV02zl960AaodVfC2ny8pEADuZc9OMGVnLsMe6G8OSNgthrP1JEZmm//8ygE5dIa4DMF3tw5naz2trO/vobV4GsFxt5DR72jdB4nY4J9VWLbGq6Wr62UAVugMBTFaBWydjCbVLZU9zktyALATwrBOKbtCEJ2lfTdM+jgBMBTBZHZbvq8A9BuAOAPcBeFBNmFtVe1ZtiFHt2HoKkhB3p5dcJqpQ8T7rT/KTJH9JciHffXSSrJGM+d45avrvHd0VUbDPIzmNZF3PTtPOBSS/mvLbQfodSf7AAO4gOZjkRJJbkdzGRns0UiQ9NkDv/b0ZyXNJPpIygPX3oND5AhiT/EV3Jnq6EKL+/zhtW2yE0R23k9zdRndI3qzfTTWff4HkbJKr9VxB8h8k/5Pk0J4WvoPf+fpiU0j+3puJ8XtQ4GJPq3Qabe3e7ZCekGlstNcXTZtjc7rj5yTH6rXf1M8+rX//wly3iOTDJJd4n00j2b9HCKFdbtUmOYzk/d7M60maLk4566aN/ll0PEdyeE/RCGYsjjN9Xzd9v8II0vEktyXZQXInkkea33yH5ChdijciuSfJa8x730hyrSYkRzRN6+1h1LlvI3WX1qp5WqvewL1eI/mMLkHXkbxFO/97JM8iuU1PW46MJjzGm/Q3klyX5K/MZ/eRfJXkLiT/rNefk3PvvbQ/SPLUNLOr5XCCw/EUDvgIgG8COAZJXJQp4G8rvVA/LBcSwagDWKHXPQtgKYDVAB7R+ywE8LTCRs9plGAEgAUAXtPoTFrWSo8yiRQH/AKAs5GEKB9Rj/mrAD5lYtlQr3ii9sNuAObo+1voy8W7jwJwufbhFiKyuFl9IKEvpv8/WsHPMWZgewL4uxzA6wCeUeGZqzDF0wCW6PdzFHp4UUQ6Ct75M0iyXWIAf1ec7UoRWU6yj8Zoe6JD6IRwhOKEeyu4Dy9TumLG7VUkxUuzDXzmBxCqAOYphnisiFzarBBktcjD1RfqA+DnAI43ghc1QfisNgvRoI/os+ciyeZYoAL2vM7klwCsCZmZXiqX1aR1JGHA/iqAU/Q8huTXRWRGT8PHjDkQJdE67Kq44I0A/oIkdr0PgHWNBqzr+w3SuPYjurTWPewRmh62Qq8f2RYw3hi3G5G8zYMhumqv1Urai86W+1WoTaRZxVXFsCohxrOBNs4172sxttdJ/luz7aCuZnWnfP5103eL1cEYTnJf9Xof8Pr3/hTcr6qKx2GEzg48quUIgBmI7Ug+b4QgboKT4B+vaof80xO2LBD4AiNkTsAiFyXoinNgirqvTWmLbftp3Q3DeID0SJKbkNxCheU4bfubDobxfru2OiEXm8n1AMmd0yYWyR/pNc/r8t46J8xovm3UdaeH7bGk5vJ/+xLJv5D8MclDSG6kz7s44FlOIA5qlRZSgZ6dMRliMxE/012a0CiIIYrxvWTa+ATJB42yWElyZ72+b0rEaqpqSTfJrid5IsmDdXx+a+59eEsnntEAI0i+2AVoJfZ+9wbJP5H8V5JjnWo3z/2Qwh8s0LIO43rIxEWb/e7DCtrihHKpIgJthWRMMdVIkjNNu17WNvka+0mzlIrFco0gb6qQU9bkX0Ty8zYC0zKAWdXzrQ0Kny94L5A8n+R2GZqmjwrSUQXLLz2BWEVyl2ZqIDMYu5BcUzAZanZpa+dSbMbpKm3DfBWOEXqerOCz68tf5vWTh+1+jOSFJG9Qu/8atSdHtnyimQH4SYPCZ69fqqDthn780mou88ybzPIWIoB1kns3c/CN6fEvKaGsrJjwAyTXapcWNIDzvvr8JSQnplx3jGnr54omatpqkrJKRe3weD/egPDZwXqF5A/c0mSchShH4MeY2GM9wKZ0Az+gmWEh0weXBtiirn9mtlkAnaPl4rfn6edrmQnuhPQuvebYUAFyiIGnNFrKBBG5whaSQwD8xGByIUds8Ls/AthNRL4hIs86badMAnFOfcXeSPLU6oFp4gLglyKySqMzbFI9bl0Hb1wJnOtJAB0KALPVS6/24wAkOZUAMEPHr6YF9DEAl7y6oIGcw7qrujOVdy1lgqji7YzbkzQ1Pg4UBBcFeRnAySJypZfEGAf8HtqZIYmd1HYtBHADmp/hTCRlABsGCKDrn7sdWNvGox+Sar+XAczM6WfpSvJru14mUuEbDeBUM8hFguCE7y4AU0TkSqPxCksVXRyR5DAkbAMIiKo4gb1YRJY5rpYmx8Q/jKSQu2gSOsqz+9pYZ+HaOAZJzcxrIvJaWvdq/2+sY1V5L5ATnWJCTyHhswqASwB8TETmGOKeuGRn7oiEfaBo2adq69cAXKvLQysGfRd9TlGdLQA8hCS+jDaH5FYAWANgbZIDbbaysWO3RFJJKABm9WgBVNtvn0DBc/UH/4MkLtzp7LwGn39YSp1uXhbMnSIy32XmNLHewmnXPQKWL/fcB9rMu+f66BkAM5HQh3xW215V4Yt0MpyApObmQQDz2lm70ohxO1U9vjgQZvmNnxbeIOA7UEHSMvjffq0CQzWq8GIgGB6TPLgbMEDn4X7DJMce5F1zvCacxiZzu+dSsChQXAS9OAG518AfURfhjskKKMcBA06NFQ9qNuRh4KA9TR/EBW15zkRBojYTZIrSxM3RtqwhOZ3kOYqnuuOinpI0UfRSdxZ0ugOIl5i6gkoTZvF3A+PMTii+0wyN408eE6b6doA2dm25q7sqxcwKsrHB+uzxJMkv5mXLoIcVpo8NwPoqir0tUIej1gUsq6ZsCFMDSDKdw7MMwNWhtozHpvWuIm9TJC8AHNvUJPO+UYHzNEPxsopfS9um+mBRXpqPAzgAwDZqn/8TwF9FZEkgg1aP0IAhttfLmk/WrHSnzdVOCc0DvClrOfFYTvsUaUiNl07yvMcNSD5VIgq0a3fXhRSE1irtyj3sqixUkaSyDy7Qfv8rIkubUAcgCtrug4QyIhT0/q12eOSDvlajeZwz6+h7jUFCOrmJQhObI4kmHCAiD+jl4xQOinNwMwcVPakQDLqZMyZOyep+C1RvRs2Gvb9DHbpyX/9+JKWKJLV9+wwszj3oScMdUm/CErIfwsJ8EYBFAG53Yaa0an8VnjFICnHGqkCN08+yiCc3BfCAwSOlIBxY1wl7vYisbhUtWwMRC/olFM2sLzHmSjUwwpXJE2So996iA6kiqaNAhgC6v/tk0dyWWTJU6kciqcYKFcDLVfsORVK/4LTZeMMROBRJeEpycDtfkOxATQ6wR8UA0A2HujK0FrrK3WwKkvqpff24iPyzrMZyS7tj2lLldDCSnZdikp8RkcdCJ6C5rqZt21bvtz/J5VUAM/TmzAE/Bzvjt4tRl1gbsH5A9KOqhvVYzWlzLFoDkB+uYwHpZGw/V89+zwKhckvzAgB3NjIZDdlkPe+3RgDikiWzdc27/IkC6juUZUC1QkXyMCTBhineZWs1UMobATgUSaXe7v4g/1XtwEEpQuHsoSNIntVFNJ0m3NVHhasaILRHFmg0nw8ZASG9lQCe0U46SN89zx51383Tmthggm87EMZk2BLAdmqPEkml2sMAbhaRRb4wFAgrdZCnAfie2r2/F5EH3fcltF5McjMA52m/2AhYBUmF3ZyiCei1a2e93x6mL11/3uby9aanZDP7nuhX0xIVy2Bvmrd2d8mcw7phOWhGRZ7LW3QMB1cE4JHud19LYwILZJKYQPKHJGflPGcZyctIblwUwTAAekWzmG1/nRwaAfHaeKq2wc9ud/+eGNCuqskDPdvIj72fK634LExUIguEdQO/wsAP1ZLofcXUW7wREO5qNb3awwrZrG/oyuoFwreC5KgQ+MVjr1qX5EVa/ZdGgFRPYbV6guT4LEjFS+b9k5lAda8IqRIYBRphUvz98tu6mRxbFaT3R6aUd0YGQVXdlBKMtNjcTTmaIDYVbTuGaEJfU2jZ4CXdKHy2Y3+tbTo8IPphs7CjknjnQSQf9zgR6wWa1uGjC9MG3BO+eXpth+nTpabSUAJCohNIPppT9+0m7Z15IVhzv73NpK7lKIGfvoN8UMHh53N+WDfL1y55M8zrsAkkf61gdruZsHwNU/OoyS7MMT3oTchvF2kVT/OdbAazbEG/a89c1dK27jki2c+E4Tq98ZntqNQCNN9kMy61gmDAf+RoZDfh9tP4foiJtetbE8Q0aEetZCsSQqsJKxnUbSO1PuS1JrNn5TFhhQzyHGVv7Wdmflwg0CtJfrRg0klKYVdopk+aZnSC9QdjykReoXhHynNmFi2T2tZhutSHxOM7jF0qGff7cIHs2H5+9F0rqBGcnU2RUNrMtXWxO/qdo38fal6uEVaFLA0Wco831N5aqi86R5eqh9Th2F3buJPp+KLyy3tccU7WsmaM77NTlsW8ieQPdNr3u5nnbJox4dy1vw60084pUXx1i5EPydB+lwXcz313pmtL1SZlaqLB/ST3R7KTziQvxBWZaMi6AC4lOQXAq/r70QDOQELdBuO+Rw2mn6cN9isaHVkG4CkTLVmg7v18JERFHQCeyNlOax8DSBd5tXM0iSI1EcMl5ZI8EsA3DNgtBWE9QUIVN10hjm/jnXU5bouFkwDcq8IzyGRtp93/uYAQXn8ke43EBe/u+uxWIx+1lMjWMACfDigBiHRcZmQC/2aGDFK3fHEGz7ObcXvo9bsbg7veIDmkPV5RDXYNyW+pwzBBVf06itI3UtDtuGSmBy4/dZL75iRDuP7a1tg/IfmNdQ9yOVu5XOoZMNShet32GTmUda9YPspxFKYw4YIuMj+o101OMz/M/Q4018cBCMSg3OQGbzndWDNw7zAQCj11/ym1k7rCI+MavlwpPLbU0E0RxOPv91vxC+BThGX9gGxs156ns/iRjVCH4psW0vmcuc9PU65JM3k2VgKivOtOyxFAl/t4Sonld65yykiO2XFOwLu7784PgvJSEjf7Kq/LzurBTNLP/8sDGBs9XGfclSFkUVdZsMyMPSDA+3XfXZlj91U8kvCOALt2lfHCI2U5KLKTXd9cotnQeQK4X5621r67rAQR1KUZ2k8MinJ7CeXzDkqValGmhYlhdqidtcA04hwAp5mioSjHjiiqenPfT9dnVgF0NjnjJDbhQAkMHf5F7Zx32D+uMk+TK84w+98VUQsfLyLXkVxLRNa47OWCktiKtv1wJKWgy5DscZxmB/YrSAYZpu8fmnxxe0bozcWYR5ik5qJQ5qNICqreinVHIXlnplo+craXLiGnqaPBnEyUUO7oijoPf3O79jQ7m9fcb3JA8kFVHYSZGQPgKtBORlJPXC+4XwTgWq2hdrFwGLrjvCwe14eDkPA9d3ShGzbSpA4GCGCMJMs6T0DH6juw4P0B4A8i0mm1c1Ry8Nxu3vsDuNB4UVFOp7+unmteAJtmP7PZXqkkmlxLsQGSzatRoLEA4AkA8x11Rwp18TBNLWJAUsWrAE7VdtTMbxantKVu9kvu9DTONppN1GhK2E4BGTLuuzlIeLbTxs79PdFoaMlRLp1Itg17h9xFJfP56iTHALgYwNoZnRCb2XWruufPB6Yw3S0iK1tUyeXuuX9G5k/a8jJDl90oY/Z/VjVAHpzhNOMFIrIAb/PZiOG9ZkodzL1IeHMWe6tJV1eFPUpkLj2bo22tAKIgRU50+X3Y1eGUFkDHwoSEEWGUKVJP03oC4FwR+YRK/paBpEe3tKHOYieT/ZwnrIKEeuRdE8dowyMLTAw3EZcD+L2zp717zjefucF6BMnGjnNT7PSi/pEC/G+7ErbyfMU330W+pHZxRSdJiCzNEJHXjekSLoDagBjAlwDsa2ykrBT6A0XkWypM2xnAV3IGqRPAQ62o4jLsVwN1CQtZfpc5c8BLe3dL+WZIsoXz7uXe+VZdzm3KvLvn39T2dYK8GsAJugn1sAZe980cWG1bVR5Fguy+W1UA021t7pdn2wPA1WmTOQq0najbU305g0rD2SyPA9hLRG5Qr5FIUudDZtvsEkt1o8vvGO20Io8NAG4TkaUppY2umu5AJNnBcc7Ecp1/o1c8BUPrsQgJtZ3L0n5Jo1Fi7L8yx9Y5QrADEg6gesEEdNfPyhDWyKAJfQucUCDZNvbhtEzvKJRBSzt8XEroytk/8wF8SkSedJCFAsnjC57lBmWWiLzRYq690YaEqUgD3puRfODYp3YIYMYSdaxuybjW2XQ/U2FbA+B00weNmCMfSdPEZjVCIBcP8HYtUNb32/vViBkCeJ06r1HZjWrEbFTzhRRBcsvnAgBTReQJRbhdg9bX2CZyMEI3wDNbuAGK64g9C8iQXHvWAPiH3x7jiLlKvJA6kv9TOjlJsaPqes9ZyvGySkTuMlGCjgZYwN7MwP+GGoEJUTxrkLCRIa3yTkmttgsY206Nc9u6oNI7po9Csp+YfZgbyFUAPu+ETzVfZEDKwQEe5wokW2K1jGtPNdkOgU7DM+oAZLVnKBJW15AJM9NUwjGrvldEbjb2VWye07/kq2Yt2xsr/hcSFIjMjuu+xnS/3UxXtzgHhqtoP/7d935Dl2D3/dQUzeEefKGI3Kt7qPmZIhMDNA6QZHA8Zmhom+2AuMKfzQMdkHmqtfzCIBdfHhNAZOnuNVefHxXUSleMsxcZoRlWkjZ5h4zPtw/A63y7sW8GmYboahIFKIx7RGSl1gWzrADCeE+WFNKp11cA/NiAq/4smRT4svep8LZi+RXDfjAk8Np7sjBO7cS9dPWIA5by50LsLsfP7F07zsMAQ46sQvwpzZrT2gcfL5Aht/PmJXkrWxRg/0WK46XZVFeJyGLrKXoEQhsGGrv3ofXHBsiIk6b0x+wM/C9W2+e4gjJQmly/JWU8e4/9dYsGUIE+itfSIBj9A8kAEEitPNp423ne7wPOlMla2UKC0WONZyXeQ24zlB3+QA3KiXPa59d1K1C0mIZ4nFkyJGcyLHWQgWd8O2E7VJffkGWxT44nWURfMhQJYUCaoLOA53q0KgQHhU1SBKCrTp5rx0FIEpKL+vJ3BrBGWQHM6kQa9fpcyrpu7ZeRBbNEFL55skX4n332CM+MyOq02Uji12lYaAVv0wrHJTfYLkPgJKph1svovyJGiX7edVsGwE9p/fYuE0RXxCk5y2psdk+4LVQ7FEEYccpALQDwQo7gDMbb8eI8aOQJAMtbGIKLvXctytiYY+AReljozgjjkeli0o5QNW2aoHciKUXozBD4ISlg9IQGEIaafYZxyMYgodfISr93k+52AAuLWCSiLlBsLEESrspy0z9c4HW53zyuL9Z0ANrYsWIwsCJNuTDD3ACSeo8+JTRJXEYDOghG6X8/7T3DIgYXpMSUrXZ3JlMnybWRsH+hxEZAADDQOG1WG+6lEFRWH1T085/57F2NCmBWouWADIzKXTtSG1PP4WiB4RpBi2nM8uwnC5M8Yd/DRSWUFWJqyb03qiWwVptj+MmUhA83mPOMk5TJv2OiKesXOAxZE2eIiWJZ4T4+x/51Y30ngFkhjLYhTkjNE6LIAJGj7GceHFMUcxUkJEFz2rTZCwMyspeYjO/YJB70RZL1HLo/iXOu1jNIQBTg/dZVY30pJWHUtfEW1YIrc5yEbY39uLnahKFYon3H8Z5jtDWSZA7J4JJ0Ane+LrtR0aqW1yluAJ5CEhmgeUiMJKdunG+7mQf2C3jZF1rsgJQ9OvDOUJazXw5HUsZZM4Mc6ohsGzjBnMY6QycvPe0XKa54t47Hogzzh7oEb6hjM7mBPEL33P0U0nFjfAKSBIxaRh5ohCSF7SYvolNeAB16r/bZ3RlSf6Jd5x2HoMYy185R+64zXhCR1z2Dv9VbXeVpxxcBvGQo1WokNwfw05SlVwomsPvuyKKlyIQwdwMwLSVbxf39Z1frjOxUefecY7RPJzQIXVGxwwmaRr8VgCNykm9de09xmF/ImEaBy9YVXhTESfd+JL/iSAhN2GtwQK4cTLy1HYTecUB7VorIagB9DEPo5UjCYTYjmYoVTs/RhO7a8UjyI+mXN7rJqsK3IYBLVcP4k90JxFVaHAZDL5x17KM82WO74ChFAC5Wtq0L8HaURTLS8c7XxIrm0Ren8J2sMSWGNaXB2M0rUxyi7E5Zhcqu5PFrrd5MxbTprADGprvN+w4wlGX1lBLJw0huXVBSWTd8NOt7e/BWPLqNxzJKW929Z7kd5g071sqc8sc1SkeyKqBOuWztdlrfzSI5tOz+wlHgTg6CZDfNa5AEqO0MHYK307LLLodz27gh45oS7POT1JM73PNEXS7kw+oMPIWEMzrL3nGaaysA1ysvTVX34K1rje8Req/NMpIbnN19noh0moSIRWoaMQNp6Kv2Z/8Cx+tpBY3zEII4w4lxy/ESAEeLyKsmXt78PSKUUepMpc1wx1Mkt/e0zWDDEZdVQP2a2lft0oCHeGydWawM1xqW0FpG2w8x99+nxFZnsfLsXUbyN2a7rayifqdt71CNXDE2Nkj+e4EGLmKpel33TLmlAfayutG0B7R83zzPdhlJcqKew1OW6x0D+OaeI/mhNgig3dpqRYmlp54xmH9MoUu7ogTTQBYBZhZ71nLDlhp5CmGg8vHEJVgpYtNOt6XXVSVpVVxfvKmETO3ZEDGLIdMMst34L2ug3UveZmaytGl/tdsKBivO2DnUXf8syVGmSN/x0gw3xExF3DA1j9OwiKpkWgEx0LElhCf2GUr1XaaadsWBFCqrSR7V7h1DfdLxyNOMTgB3CzBab2qjADpOlGMaWGrcoHUw2ZvNJ+V077yH4YGudZGA0w3y9237cwgxrzb8glk837ZNF9gx1HvcYASslsI0a3+/SGn50F2bNoZQvxZpwHPapbpNu9ZT7zwOFBIrDKfnUNRWjD241LxnWS/TLsc/DtgTzk2skUy20rV93GmEyR1LSB6btv+bavbbA8yGq8yuqT1rK1hPA9YLBPBcNLjtQxe3iZ0WwGDqC+h5AfzQTggneVsx1AqYr3wNU8/TfDnmxWCSl6vN6B+L1fHZIu++qs1OUA6/V41jNo/kxST3DNkssTsF0HXGcOXV87WgVeuf64YdxyPFqa4xwtHp0QB3enS/Xw/tcCOE6yjh5Cspk69mTt9ue4rk1LK7U3o0epOU/++HJL+vZsdmRTtpevcYoA7mVJLbKQcOerTweQI4hOQzGQLoZvknukEAXfv6G468tGOVQhPbh2qijIEcrUTtj+Y4CbGC0KeTXK/RAS7axT7UVssR0GorBE9aUYFGcjCAB5FsJhh7QXUXojpYRK4vs+1Vk6vkQPJjSPLbdtHw4fMK7t7jtnJtpH0p23MNVzB6E000iBTAfQZJPfRcEXmp0edlCJDNE2SZ0Jgps3gr9NjdO4M2ghVeneIRWh7hg7vFhU9Z3lQ79C2jUUo8pxoqOD3Gm2zjEbVgO3k/0TRt5iwzhT9xN+2z6wY90pLIDvNZpStbp9rnuEJ9Q5Au5qx4beAHTQBbCYHcj6SmIG1LgQ4khI3o5s2e61Zzq8DUW7G7ObLZs3qPFnmbfVOY490SbDfUi3p77IN7RC3UMB0AzknJLSSSnLdRrW5D7/HB1oLO3vmNAX5diGeZVtfjg2h49x7txdwGenvRUpH1tRvd76P36D0agWWOJnm/Zunu2Wv/9R4A8P8W9fdjMQp82wAAAABJRU5ErkJggg==';
  let nIcone = 0;
  function iconeEtiqueta() {
    const NS = 'http://www.w3.org/2000/svg';
    const n = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    // Logo escolhida pelo Erik (12/12, a nº 1 de 10): ETIQUETA de preço branca com o logo Flow em preto.
    // (A sacola vermelha de 01/12 saiu: "logo feia".) O grupo pf-corpo balança preso pelo furinho.
    const id = 'pf-etq-' + (++nIcone); // o desenho aparece 2 vezes na tela: cada um com o seu degradê
    const svg = n('svg', { viewBox: '0 0 64 64', class: 'pf-carro', 'aria-hidden': 'true' });
    const defs = n('defs', {}), grad = n('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' });
    grad.append(n('stop', { offset: '0', 'stop-color': '#ffffff' }), n('stop', { offset: '1', 'stop-color': '#d9d9df' }));
    defs.append(grad);
    const corpo = n('g', { class: 'pf-corpo' }), giro = n('g', { transform: 'rotate(-14 32 32)' });
    const logo = n('image', { href: LOGO_FLOW, x: '12', y: '23', width: '29', height: '17.7', preserveAspectRatio: 'xMidYMid meet' });
    logo.style.filter = 'brightness(0)';
    giro.append(
      n('path', { d: 'M9 20a5 5 0 0 1 5-5h27l16 17-16 17H14a5 5 0 0 1-5-5z', fill: 'url(#' + id + ')' }),
      n('circle', { cx: '46', cy: '32', r: '3.2', fill: '#17171a' }),
      logo);
    corpo.append(giro); svg.append(defs, corpo);
    return svg;
  }
  // mostra de onde vem a transcrição (Pasta / Arquivo / Legenda do YouTube)
  // ===== Atualizar (botão ↻ e faixa azul) =====
  // Confere a versão publicada no GitHub. Para instalar, abre o link do script: o Tampermonkey mostra
  // a tela dele com o botão "Atualizar" (é só clicar lá e dar F5 no Studio).
  const URL_SCRIPT = 'https://raw.githubusercontent.com/erikbrasil/produtos-flow/main/produtos-flow.user.js';
  function versaoMaior(a, b) {
    const pa = String(a || '').split('.').map(Number), pb = String(b || '').split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  }
  function pedirGM(url, headers) {
    return new Promise((ok, erro) => GM_xmlhttpRequest({
      method: 'GET', url, headers: headers || {}, timeout: 10000,
      onload: r => ok(r), onerror: () => erro(Error('sem conexão')), ontimeout: () => erro(Error('demorou demais')),
    }));
  }
  // 1.23.6: o link "main" do GitHub fica até 5 min com a cópia velha MESMO com "?t=" / "?v=" no fim (testado 07/12:
  // 1.23.5 publicada e o link ainda dava 1.23.4). Já o link pelo CÓDIGO da publicação (commit) vem certo na hora.
  // Então: pergunta à API do GitHub qual é a última publicação e lê a versão por ela. Se a API falhar, usa o link antigo.
  async function versaoNoGitHub() {
    try {
      const r = await pedirGM(URL_ULTIMO_COMMIT + '?t=' + Date.now(), { Accept: 'application/vnd.github.sha' });
      const sha = String(r.responseText || '').trim();
      const url = r.status === 200 ? linkDoCommit(sha) : null;
      if (url) {
        const s = await pedirGM(url);
        const m = /@version\s+([\d.]+)/.exec(s.responseText || '');
        if (m) return { v: m[1], sha };
      }
    } catch {}
    const r = await pedirGM(URL_SCRIPT + '?t=' + Date.now());
    const m = /@version\s+([\d.]+)/.exec(r.responseText || '');
    if (!m) throw Error('não achei a versão (código ' + r.status + ')');
    return { v: m[1], sha: '' };
  }
  function mostrarAtualizacao(v) {
    const nova = !!v && versaoMaior(v, VERSAO);
    const b = document.getElementById('pf-atualizar');
    if (b) { b.classList.toggle('nova', nova); b.title = nova ? 'Versão nova ' + v + ': clique para atualizar' : 'Procurar versão nova (você está na ' + VERSAO + ')'; }
    const f = document.getElementById('pf-faixa-nova');
    if (f) { const escondida = f.style.display === 'none'; f.style.display = nova ? '' : 'none'; f.firstChild.textContent = 'Versão nova: ' + v; if (nova && escondida) { MOV.chega(f); MOV.borda(f.querySelector('button'), '#3ea6ff'); } }
  }
  async function procurarAtualizacao(manual) {
    try {
      if (manual) status('Procurando versão nova…');
      const { v, sha } = await versaoNoGitHub();
      GM_setValue('pf-versao-gh', JSON.stringify({ v, sha, t: Date.now() }));
      mostrarAtualizacao(v);
      if (manual) status(versaoMaior(v, VERSAO) ? 'Tem versão nova (' + v + '). Clique em "Atualizar".' : 'Você já está na versão mais nova (' + VERSAO + ').');
    } catch (e) { if (manual) status('Não consegui ver se tem versão nova: ' + e.message); }
  }
  function verificarAtualizacaoAoAbrir() {
    let g = null; try { g = JSON.parse(GM_getValue('pf-versao-gh', '') || 'null'); } catch {}
    if (g && g.v) mostrarAtualizacao(g.v);
    if (!g || Date.now() - g.t > 30 * 60 * 1000) procurarAtualizacao(false); // no máximo 1 vez a cada 30 min
  }
  async function abrirAtualizacao() {
    // 1.23.6: abre a versão pelo CÓDIGO da última publicação (vem certa na hora; o link "main" ficava até 5 min na velha:
    // Erik 07/12 atualizou 1 min depois de publicar e o Tampermonkey instalou a versão de antes)
    status('Pegando a versão nova…');
    let g = null;
    try { const x = await versaoNoGitHub(); g = { ...x, t: Date.now() }; GM_setValue('pf-versao-gh', JSON.stringify(g)); } catch {}
    if (!g) { try { g = JSON.parse(GM_getValue('pf-versao-gh', '') || 'null'); } catch {} }
    const url = (g && linkDoCommit(g.sha)) || linkDeAtualizacao(URL_SCRIPT, g && g.v);
    try { GM_openInTab(url, { active: true }); } catch { window.open(url, '_blank'); }
    status('Abri a tela do Tampermonkey' + (g && g.v ? ' com a versão ' + g.v : '') + ': clique em "Atualizar" lá e depois aperte F5 aqui no Studio.');
  }

  // ===== 📈 Vendas: lê as Análises do Studio (Shopping por produto) numa aba nova. Só LÊ: não clica em nada lá. =====
  function lerVendas() {
    try { const x = JSON.parse(GM_getValue('pf-vendas', '') || 'null'); if (x && Array.isArray(x.itens) && Date.now() - x.t < 60 * 86400000) return x.itens; } catch {}
    return [];
  }
  function idadeVendas() {
    try { const x = JSON.parse(GM_getValue('pf-vendas', '') || 'null'); const d = Math.floor((Date.now() - x.t) / 86400000); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : 'há ' + d + ' dias'; } catch { return ''; }
  }
  function canalAtual() {
    const m = location.pathname.match(/\/channel\/(UC[\w-]{22})/); if (m) return m[1];
    const a = todos('a[href*="/channel/UC"]').map(x => (String(x.getAttribute('href') || '').match(/\/channel\/(UC[\w-]{22})/) || [])[1]).find(Boolean);
    if (a) return a;
    try { const W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window; const c = W.ytcfg && W.ytcfg.get && W.ytcfg.get('CHANNEL_ID'); if (/^UC[\w-]{22}$/.test(c || '')) return c; } catch {}
    return CANAL_FLOW;
  }
  let abaVendas = null, vendasPedidoEm = 0, lendoVendas = false;
  function abrirVendas() {
    const canal = canalAtual();
    vendasPedidoEm = Date.now();
    GM_setValue('pf-vendas-erro', '');
    GM_setValue('pf-ler-vendas', JSON.stringify({ t: vendasPedidoEm, canal, etapa: 'cliques', itens: [] }));
    const url = urlVendas(canal, 'OFFER_CLICKS');
    try { abaVendas = GM_openInTab(url, { active: true, insert: true }); } catch { abaVendas = null; window.open(url, '_blank'); }
    status('📈 Abri as Análises do canal numa aba nova (só leio, não mexo em nada). Em uns 30 s eu leio o que vende e fecho a aba.');
  }
  function faixaNaPagina(txt) {
    let f = document.getElementById('pf-faixa-vendas');
    if (!f) {
      f = document.createElement('div'); f.id = 'pf-faixa-vendas';
      f.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;background:#1c1c1e;color:#fff;border:1px solid #ff3b30;border-radius:12px;padding:10px 16px;font:14px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.4);max-width:90vw';
      document.body.append(f);
    }
    f.textContent = 'Produtos Flow: ' + txt;
  }
  // roda na aba das Análises aberta pelo botão: lê a tabela por cliques, depois por pedidos, junta e guarda
  async function lerVendasNaPagina(pedido) {
    lendoVendas = true;
    faixaNaPagina('lendo o que vende no canal (só leitura, não mexo em nada)…');
    let itens = [], antes = -1;
    for (let i = 0; i < 45; i++) {
      await espera(1000);
      const textos = [...new Set(todos('yta-explore-table-row, [role="row"]'))].map(l => l.innerText || '').filter(t => t.trim());
      itens = lerLinhasVendas(textos);
      if (itens.length && itens.length === antes) break; // a tabela parou de crescer
      antes = itens.length;
    }
    const juntos = juntarVendas(pedido.itens || [], itens);
    if (!juntos.length) {
      GM_setValue('pf-ler-vendas', '');
      GM_setValue('pf-vendas-erro', JSON.stringify({ t: Date.now(), msg: 'não achei a tabela de vendas. Esta conta tem acesso às Análises do canal?' }));
      faixaNaPagina('não consegui ler as vendas (não achei a tabela). Esta conta tem acesso às Análises do canal? Pode fechar esta aba.');
      lendoVendas = false;
      return;
    }
    if (pedido.etapa === 'cliques') {
      GM_setValue('pf-ler-vendas', JSON.stringify({ ...pedido, t: Date.now(), etapa: 'pedidos', itens: juntos }));
      faixaNaPagina('li ' + itens.length + ' produtos (pelos cliques). Agora pelos pedidos…');
      await espera(800);
      location.href = urlVendas(pedido.canal, 'ORDERS_COUNT');
      return;
    }
    GM_setValue('pf-vendas', JSON.stringify({ t: Date.now(), canal: pedido.canal, itens: juntos }));
    GM_setValue('pf-ler-vendas', '');
    faixaNaPagina('pronto! Li ' + juntos.length + ' produtos (' + juntos.filter(v => v.pedidos >= 1).length + ' com pedido). Pode fechar esta aba.');
    lendoVendas = false;
    try { window.close(); } catch {}
  }
  // Ao abrir o painel: acha sozinho a transcrição deste vídeo na pasta guardada (o clique na etiqueta
  // já serve para o navegador liberar a leitura da pasta).
  function procurarNaPastaAoAbrir() {
    const id = idDoVideo() || location.pathname;
    if (transcricaoArquivo && transcricaoArquivo.id !== id) { transcricaoArquivo = null; atualizarFonte(); }
    if (transcricaoArquivo) return;
    lerPasta().then(async h => {
      if (!h) {
        atualizarFonte('Escolha uma vez a pasta das transcrições (botão Pasta). Depois eu acho sozinho a de cada vídeo.');
        const lp = document.getElementById('pf-links-pasta'); if (lp) lp.style.display = 'none'; // sem pasta, "trocar pasta" não faz sentido
        return;
      }
      if (!(await permissaoPasta(h))) { atualizarFonte('Clique em Pasta para liberar a leitura da pasta "' + h.name + '".'); return; }
      // endereço colado: confere se o Tampermonkey consegue ler o disco
      if (h.endereco) {
        const t = await lerArquivoLocal(h.endereco, true);
        if (!t.ok) {
          registrar('Endereço "' + h.endereco + '": não consegui ler (' + (t.erro || 'código ' + t.status) + ').');
          atualizarFonte(/forbidden|proibid|refused/i.test(t.erro || '')
            ? 'O Tampermonkey não deixou ler a pasta. Na página de extensões do navegador, Tampermonkey → Detalhes: ligue "Permitir acesso aos URLs de arquivo" e ponha "Acesso ao site" em "Em todos os sites". Depois aperte F5.'
            : 'Não consegui abrir a pasta "' + h.endereco + '". Confira o endereço (botão Pasta).');
          const oj = document.getElementById('pf-outro-jeito'); if (oj) oj.style.display = '';
          return;
        }
      }
      const base = nomeArquivoDoVideo();
      const curto = base.length > 42 ? base.slice(0, 40) + '…' : base;
      atualizarFonte('Procurando ' + (base ? '“' + curto + '”' : 'a transcrição deste vídeo') + ' na pasta "' + h.name + '"…');
      const achou = await carregarDaPasta(false).catch(e => { registrar('Pasta: ' + textoErro(e)); return false; });
      if (achou) { atualizarFonte(); return; }
      // vale para a pasta de qualquer colega: se a transcrição foi para outra pasta (ex.: a dos vídeos já postados),
      // o certo é escolher a pasta de cima, que tem todas
      atualizarFonte((base ? 'A transcrição de “' + curto + '”' : 'A transcrição deste vídeo') + ' não está na pasta "' + h.name + '" (nem nas subpastas). ' +
        (h.deOutroJeito ? 'Se ela ficou pronta agora, escolha a pasta de novo.' : 'Confiro de novo a cada minuto.') + ' Se ela fica em outra pasta, clique em "trocar pasta" e escolha a pasta de cima, que tem todas.');
      if (!h.deOutroJeito) agendarNovaProcura(id); // a pasta "de outro jeito" é uma foto: não vê arquivo novo
    }).catch(() => {});
  }
  // transcrição ainda não pronta (fila de transcrição trabalhando): procura de novo a cada minuto
  // enquanto o painel estiver aberto no MESMO vídeo; para quando achar.
  let timerPasta = null;
  function agendarNovaProcura(id) {
    clearTimeout(timerPasta);
    timerPasta = setTimeout(() => {
      const painel = document.getElementById('pf-painel');
      if (!painel || !painel.classList.contains('aberto') || transcricaoArquivo || (idDoVideo() || location.pathname) !== id) return;
      if (ocupado) { agendarNovaProcura(id); return; }
      lerPasta().then(async h => {
        if (!h || (await h.queryPermission({ mode: 'read' }).catch(() => '')) !== 'granted') return;
        const achou = await carregarDaPasta(false).catch(() => false);
        if (achou) { atualizarFonte(); status('Achei a transcrição na pasta: ' + transcricaoArquivo.nome + '. Pode clicar em INICIAR.'); }
        else agendarNovaProcura(id);
      }).catch(() => {});
    }, 60 * 1000);
  }
  function atualizarFonte(msg) {
    const tipo = transcricaoArquivo ? (transcricaoArquivo.daPasta ? 'pasta' : 'arquivo') : 'yt';
    for (const t of ['pasta', 'arquivo', 'yt']) { const e = document.getElementById('pf-fonte-' + t); if (e) e.classList.toggle('ativa', t === tipo); }
    const lp = document.getElementById('pf-links-pasta'); if (lp) lp.style.display = tipo === 'arquivo' ? 'none' : '';
    const sy = document.getElementById('pf-sub-yt'); if (sy) sy.textContent = ytFixa() ? 'fixa 12 h' : 'reserva';
    const u = document.getElementById('pf-usando'); if (!u) return;
    u.classList.toggle('ok', !!transcricaoArquivo && !msg);
    u.classList.toggle('msg', !!msg); // recado (não nome de arquivo): quebra a linha em vez de cortar
    const achou = !msg && !!transcricaoArquivo;
    const texto = msg || (transcricaoArquivo ? transcricaoArquivo.nome.replace(/\.(transcricao\.)?(srt|vtt|txt)$/i, '') + ' · ' + transcricaoArquivo.dados.segs.length + ' trechos' : 'Sem transcrição: uso a legenda do YouTube.');
    // D: achou a transcrição → o ✓ se desenha (só quando muda, para não ficar repetindo)
    const chave = (achou ? 'ok:' : 'tx:') + texto;
    if (u.dataset.chave !== chave) {
      u.dataset.chave = chave; u.textContent = '';
      if (achou) {
        const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
        s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'pf-check'); s.setAttribute('aria-hidden', 'true');
        for (const [k, v] of Object.entries({ d: 'M4 12.5l5 5L20 6.5', fill: 'none', stroke: '#32d74b', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
        s.append(p); u.append(s);
      }
      u.append(texto);
    }
    u.title = texto;
  }
  // ====================================================================================
  //  VIDRO (09/12, o mesmo da Entrada): a lente. Um mapa de refração (desenhado num canvas) diz para onde
  //  "puxar" o que está atrás: perto da borda puxa forte para dentro (borda grossa de lente), no meio não mexe.
  //  Chrome/Opera/Edge: backdrop-filter com esse filtro SVG. Outros navegadores: fosco simples (já no CSS).
  //  Sem WebGL (o vidro antigo da Entrada travava a página 21–25 s): fica pronto em milissegundos.
  //  O filtro é criado com createElementNS (o Studio tem Trusted Types) e só é refeito quando o tamanho muda.
  // ====================================================================================
  // (window.CSS: o "CSS" sozinho aqui dentro é o texto do estilo do painel)
  const VIDRO_LENTE = (() => { try { return /Chrome\//.test(navigator.userAgent) && window.CSS.supports('backdrop-filter', 'url(#pf)'); } catch (e) { return false; } })();
  function mapaVidro(w, h, raio, borda) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = 'rgb(128,128,128)'; x.fillRect(0, 0, w, h);
    const img = x.getImageData(0, 0, w, h), d = img.data;
    const sd = (px, py) => { const qx = Math.abs(px) - (w / 2 - raio), qy = Math.abs(py) - (h / 2 - raio); return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - raio; };
    const B = Math.max(raio, borda); // longe B da borda e dos cantos, o fundo não mexe (fica o cinza 128): pula
    for (let j = 0; j < h; j++) {
      const meio = j >= B && j < h - B;
      for (let i = 0; i < w; i++) {
        if (meio && i === B && w - B > B) { i = w - B - 1; continue; }
        const px = i + .5 - w / 2, py = j + .5 - h / 2, dist = -sd(px, py);
        if (!(dist > 0 && dist < borda)) continue;
        const forca = Math.pow(1 - dist / borda, 2.2);
        const gx = sd(px + .5, py) - sd(px - .5, py), gy = sd(px, py + .5) - sd(px, py - .5), gl = Math.hypot(gx, gy) || 1;
        const o = (j * w + i) * 4; d[o] = Math.round(128 - 127 * gx / gl * forca); d[o + 1] = Math.round(128 - 127 * gy / gl * forca);
      }
    }
    x.putImageData(img, 0, 0); return c.toDataURL();
  }
  const svgEl = (n, a, pai) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); if (pai) pai.append(e); return e; };
  let defsVidro = null; const filtrosVidro = {};
  function filtroVidro(id, w, h, raio, borda, forca) {
    if (!defsVidro || !defsVidro.isConnected) {
      const s = svgEl('svg', { width: '0', height: '0', 'aria-hidden': 'true', id: 'pf-vidro-svg' }); s.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
      defsVidro = svgEl('defs', {}, s); document.body.append(s);
      for (const k in filtrosVidro) delete filtrosVidro[k];
    }
    let f = filtrosVidro[id];
    if (!f) {
      f = svgEl('filter', { id, x: 0, y: 0, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, defsVidro);
      f.pfMapa = svgEl('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'mapa' }, f);
      // três passadas com força um pouco diferente = a franja de cor fininha que o vidro de verdade tem
      const canais = [['R', '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', 1], ['G', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', .95], ['B', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', .9]];
      for (const [c, m, k] of canais) {
        svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'mapa', scale: forca * k, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' + c }, f);
        svgEl('feColorMatrix', { in: 'd' + c, type: 'matrix', values: m, result: 'c' + c }, f);
      }
      svgEl('feBlend', { in: 'cR', in2: 'cG', mode: 'screen', result: 'rg' }, f); svgEl('feBlend', { in: 'rg', in2: 'cB', mode: 'screen', result: 'rgb' }, f);
      svgEl('feGaussianBlur', { in: 'rgb', stdDeviation: w > 120 ? 4.2 : 1.6, result: 'fosco' }, f);
      svgEl('feColorMatrix', { in: 'fosco', type: 'saturate', values: 1.8 }, f);
      filtrosVidro[id] = f;
    }
    for (const k of ['width', 'height']) { const v = k === 'width' ? w : h; f.setAttribute(k, v); f.pfMapa.setAttribute(k, v); }
    f.pfMapa.setAttribute('href', mapaVidro(w, h, raio, borda));
    return f;
  }
  // põe a lente em "lente" (w × h): só refaz o mapa quando o tamanho muda. Se der qualquer erro, fica o fosco simples.
  function vestirVidro(lente, id, w, h, raio, borda, forca) {
    if (!VIDRO_LENTE || !lente) return;
    w = Math.round(w); h = Math.round(h);
    if (!w || !h) return;
    const tam = w + 'x' + h;
    if (lente.dataset.pfTam === tam && document.getElementById(id)) return;
    try { filtroVidro(id, w, h, raio, borda, forca); } catch (e) { return; }
    lente.dataset.pfTam = tam;
    lente.style.setProperty('-webkit-backdrop-filter', 'url(#' + id + ')'); lente.style.setProperty('backdrop-filter', 'url(#' + id + ')');
  }
  let ajustarVidroPainel = () => {}; // montar() troca por: vidro do mesmo tamanho do painel + lente
  function montar() {
    if (document.getElementById('pf-botao')) return;
    const estilo = document.createElement('style'); estilo.textContent = CSS;
    (document.head || document.documentElement).append(estilo);
    const botao = el('button', { id: 'pf-botao', title: 'Produtos Flow', 'aria-label': 'Produtos Flow' }); botao.append(iconeEtiqueta());
    botao.append(el('div', { class: 'pf-lente' }), el('div', { class: 'pf-tinta' }), el('div', { class: 'pf-borda' })); // vidro (atrás do ícone)
    // fecha o painel (e o vidro atrás dele) mais rápido do que abre
    const fecharPainel = () => {
      const p = document.getElementById('pf-painel'), v = document.getElementById('pf-vidro');
      document.documentElement.removeAttribute('data-produtos-flow-aberto');
      MOV.fechar(v); MOV.fechar(p, () => p.classList.remove('aberto'));
    };
    botao.onclick = () => {
      const p = document.getElementById('pf-painel'), v = document.getElementById('pf-vidro');
      MOV.voltar(v);
      // clicou de novo enquanto fechava: volta a abrir
      const aberto = MOV.voltar(p) || !p.classList.contains('aberto');
      if (!aberto) { fecharPainel(); return; }
      p.classList.add('aberto');
      // sinal para os outros scripts da página (ex.: o Envio pode se esconder enquanto este painel está aberto)
      document.documentElement.toggleAttribute('data-produtos-flow-aberto', aberto);
      if (aberto) try { ajustarVidroPainel(); } catch (e) {}
      if (aberto && !ocupado) procurarNaPastaAoAbrir();
      if (aberto) verificarAtualizacaoAoAbrir();
    };
    const fechar = el('button', { class: 'pf-bolinha', id: 'pf-fechar', title: 'Fechar' }, '✕');
    // ↻ Atualizar: confere a versão no GitHub; se tiver nova, abre a tela do Tampermonkey para atualizar
    const atualizarB = el('button', { class: 'pf-bolinha', id: 'pf-atualizar', title: 'Procurar versão nova' }, '↻');
    atualizarB.onclick = () => { if (atualizarB.classList.contains('nova')) abrirAtualizacao(); else procurarAtualizacao(true); };
    const faixaNova = el('div', { id: 'pf-faixa-nova', class: 'pf-faixa', style: 'display:none' }, el('span', {}, ''), el('button', { class: 'pf', onclick: () => abrirAtualizacao() }, '↻ Atualizar'));
    const engrenagem = el('button', { class: 'pf-bolinha', id: 'pf-engrenagem', title: 'Ajustes' }, '⚙');
    const alvo = el('input', { type: 'number', id: 'pf-alvo', min: '1', max: '30' }); alvo.value = cfg.alvo;
    const autoCx = el('input', { type: 'checkbox', id: 'pf-auto' }); autoCx.checked = cfg.auto;
    const autoListaCx = el('input', { type: 'checkbox', id: 'pf-auto-lista' }); autoListaCx.checked = cfg.autoLista;
    const notasCx = el('input', { type: 'checkbox', id: 'pf-notas-cx' }); notasCx.checked = GM_getValue('notas', true) !== false;
    const movCx = el('input', { type: 'checkbox', id: 'pf-mov-cx' }); movCx.checked = GM_getValue('pf-movimento', true) !== false;
    const dica = el('input', { type: 'text', id: 'pf-dica', placeholder: 'Assunto do corte (opcional): mochila, livro O Capital', title: 'Palavras separadas por vírgula. Vêm antes de tudo e são buscadas do jeito que você escreveu (para livro, escreva "livro ...").', style: 'width:100%;margin-top:10px' });
    if (!cfg.dica) cfg.dica = dicaGuardada();
    dica.value = cfg.dica;
    campoDigitavel(dica, 'Assunto do corte (palavras separadas por vírgula):', v => { cfg.dica = v; guardarDica(v); });
    const numero = (input, nome, chave, padrao) => campoDigitavel(input, nome + ' (número):', v => { const n = Math.max(1, Math.min(30, Number(v) || padrao)); input.value = n; cfg[chave] = n; GM_setValue(chave, n); });
    const maximo = el('input', { type: 'number', id: 'pf-max', min: '1', max: '30' }); maximo.value = cfg.maximo;
    const minimo = el('input', { type: 'number', id: 'pf-min', min: '1', max: '30' }); minimo.value = cfg.minimo;
    const extras = el('textarea', { id: 'pf-extras' }); extras.value = cfg.extras;
    campoDigitavel(extras, 'Convidados extras. Formato: Nome = busca 1; busca 2', v => { cfg.extras = v; GM_setValue('extras', v); status('Convidados extras guardados (' + lerExtras(v).length + ').'); }, '|');
    const salvarExtras = el('button', { class: 'pf sec', id: 'pf-salvar-extras' }, 'Guardar convidados extras');
    const coringas = el('textarea', { id: 'pf-coringas' }); coringas.value = cfg.coringas;
    campoDigitavel(coringas, 'Itens coringa (uma busca por item):', v => { cfg.coringas = v; GM_setValue('coringas', v); status('Itens coringa guardados (' + listaCoringas().length + ').'); }, true);
    const salvarCoringas = el('button', { class: 'pf sec' }, 'Guardar itens coringa');
    const copiar = el('button', { id: 'pf-copiar', title: 'Copiar relatório para mandar ao Claude' }, '⧉ Relatório');
    // transcrição de arquivo
    const entradaArquivo = el('input', { type: 'file', accept: '.srt,.vtt,.txt,text/plain', style: 'display:none' });
    const tile = (id, icone, nome, sub) => el('div', { class: 'pf-fonte', id: 'pf-fonte-' + id, role: 'button', tabindex: '0' }, el('b', {}, icone), nome, el('small', { id: 'pf-sub-' + id }, sub));
    const botaoPasta = tile('pasta', '🗀', 'Pasta', 'escolher');
    const botaoArquivo = tile('arquivo', '🗎', 'Arquivo', 'escolher');
    const botaoYt = tile('yt', '▶', 'Legenda YT', 'reserva');
    const rotuloArquivo = el('span', { id: 'pf-rot-arquivo', style: 'display:none' }, '');
    const trocarPasta = el('a', {}, 'trocar pasta');
    const procurarDeNovo = el('a', {}, 'procurar de novo');
    // "escolher de outro jeito": a janela comum de enviar pasta do navegador. Serve quando o navegador recusa a
    // permissão "Ver arquivos" (no Opera aconteceu: "The user aborted a request"). Vale até recarregar a aba.
    const entradaPasta = el('input', { type: 'file', style: 'display:none' }); entradaPasta.setAttribute('webkitdirectory', ''); entradaPasta.multiple = true;
    const outroJeito = el('a', {}, 'escolher de outro jeito');
    const outroJeitoCaixa = el('span', { id: 'pf-outro-jeito', style: 'display:none' }, ' · ', outroJeito, entradaPasta);
    outroJeito.onclick = () => { entradaPasta.value = ''; entradaPasta.click(); };
    entradaPasta.onchange = () => {
      const files = [...(entradaPasta.files || [])];
      if (!files.length) return;
      const h = pastaDeArquivos(files);
      pastaMemoria = h; erroPasta = 'escolhida de outro jeito: vale até recarregar a aba';
      registrar('Pasta "' + h.name + '" escolhida de outro jeito (' + files.length + ' arquivos).');
      usarPasta(h);
    };
    lerPasta().then(h => { if (h) document.getElementById('pf-sub-pasta').textContent = h.name; }).catch(() => {});
    // escolheu/clicou em Pasta: procura pelo NOME DO ARQUIVO do vídeo; se ainda não tiver, tenta de novo a cada minuto
    const usarPasta = h => {
      document.getElementById('pf-sub-pasta').textContent = h.name;
      status('Pasta "' + h.name + '" escolhida' + (erroPasta ? ' (o navegador não guardou: vale até recarregar a aba)' : '') + '. Eu procuro nela e nas subpastas a transcrição de cada vídeo pelo nome do arquivo.');
      transcricaoArquivo = null; procurarNaPastaAoAbrir();
    };
    const escolherEUsar = () => escolherPasta().then(usarPasta).catch(e => {
      registrar('Pasta não escolhida: ' + textoErro(e));
      const msg = e && e.name === 'AbortError'
        ? 'O navegador não liberou a pasta (a pergunta "Ver arquivos" foi fechada ou não apareceu). Tente de novo e clique em "Ver arquivos", ou use "escolher de outro jeito".'
        : 'Não consegui usar a pasta: ' + textoErro(e) + '. Use "escolher de outro jeito".';
      limparStatus(); atualizarFonte(msg); // o recado fica num lugar só (embaixo da Transcrição)
      const oj = document.getElementById('pf-outro-jeito'); if (oj) oj.style.display = '';
      const lp = document.getElementById('pf-links-pasta'); if (lp) lp.style.display = '';
    });
    // Pasta = colar o ENDEREÇO da pasta uma vez (no Explorer: clique na barra de endereço, Ctrl+C). Guardado para sempre.
    const pedirEndereco = () => {
      const atual = String(GM_getValue('pf-endereco', '') || '');
      const r = window.prompt('Cole o endereço da pasta das transcrições.\n(No Explorer: abra a pasta, clique na barra de endereço lá em cima e aperte Ctrl+C.)\nEu procuro nela e nas subpastas o arquivo com o nome do vídeo.', atual);
      if (r === null) return;
      const end = limparEndereco(r);
      if (!end) { GM_setValue('pf-endereco', ''); pastaMemoria = null; document.getElementById('pf-sub-pasta').textContent = 'escolher'; atualizarFonte(); return; }
      GM_setValue('pf-endereco', end);
      registrar('Endereço da pasta guardado: ' + end);
      pastaMemoria = pastaDoEndereco(end); erroPasta = '';
      usarPasta(pastaMemoria);
    };
    const procurarNaPasta = () => { lerPasta().then(h => { if (!h) return pedirEndereco(); transcricaoArquivo = null; procurarNaPastaAoAbrir(); }); };
    botaoPasta.onclick = () => { GM_setValue('pf-yt-fixa', ''); atualizarFonte(); procurarNaPasta(); }; // volta ao normal (para de ir direto à legenda)
    trocarPasta.onclick = pedirEndereco;
    procurarDeNovo.onclick = procurarNaPasta;
    void escolherEUsar; // (janela de pasta do navegador: guardada como reserva; no Opera ela recusava a pasta)
    // lote de vídeos antigos (não estão na pasta): "Legenda YT" fica escolhida por 12 h e o INICIAR não para mais pedindo a legenda
    botaoYt.onclick = () => { transcricaoArquivo = null; GM_setValue('pf-yt-fixa', String(Date.now())); atualizarFonte(); status('Legenda YT escolhida por 12 h: vídeo que não está na pasta vai direto para a legenda do YouTube, sem parar. Para voltar ao normal, clique em Pasta.'); };
    const mostrarArquivo = () => atualizarFonte();
    botaoArquivo.onclick = () => { entradaArquivo.value = ''; entradaArquivo.click(); };
    entradaArquivo.onchange = () => {
      const f = entradaArquivo.files && entradaArquivo.files[0];
      if (!f) return;
      const leitor = new FileReader();
      leitor.onload = () => {
        const dados = lerArquivoTranscricao(String(leitor.result || ''));
        if (!dados) { status('Esse arquivo não parece uma transcrição (.srt ou .txt com o texto do corte).'); return; }
        const conf = conferirDuracao(dados, duracaoDoVideo());
        if (conf.ok === false) { status('Esse arquivo não é deste vídeo: ' + conf.motivo + '. Escolha a transcrição certa.'); return; }
        transcricaoArquivo = { id: idDoVideo() || location.pathname, nome: f.name, dados };
        mostrarArquivo();
        status('Transcrição carregada: ' + f.name + ' (' + dados.segs.length + ' trechos' + (dados.comTempo ? ', com horários' : '') + (conf.ok ? ', mesma duração do vídeo' : '') + '). Agora clique em INICIAR.');
      };
      leitor.readAsText(f, 'utf-8');
    };
    // ChatGPT: copie o pedido, cole lá, copie a resposta e clique em "Colar resposta" (explicação fica na dica do botão)
    const botaoPedido = el('button', { class: 'pf sec', id: 'pf-pedido-gpt', type: 'button', title: 'Copia o pedido com a transcrição e abre o ChatGPT. Cole lá (Ctrl+V e Enter) e copie a resposta.' }, '✦ Pedido pro ChatGPT');
    const botaoResposta = el('button', { class: 'pf sec', id: 'pf-resposta-gpt', type: 'button', title: 'Depois de copiar a resposta do ChatGPT, clique aqui: eu busco esses produtos no Studio.' }, '⤓ Colar resposta');
    botaoPedido.onclick = () => { copiarPedidoGPT().catch(e => status('Erro: ' + e.message)); };
    botaoResposta.onclick = () => { if (ocupado) { status('Espere terminar o que está rodando.'); return; } colarRespostaGPT().catch(e => status('Erro: ' + e.message)); };
    const marca = el('div', { class: 'pf-marca' });
    const icone = el('div', { class: 'pf-icone' }); icone.append(iconeEtiqueta());
    marca.append(icone, el('div', {}, el('div', {}, 'Produtos Flow ', el('small', {}, 'v' + VERSAO)), el('div', { class: 'pf-pensa' }, 'procurando produtos…')));
    const verDetalhes = el('button', { id: 'pf-ver-detalhes' }, '☰ Detalhes');
    const avisarRod = el('button', { id: 'pf-avisar-rod' }, '⚑ Avisar erro');
    const zerarRod = el('button', { id: 'pf-zerar-rod', title: 'Esquece o que o script fez NESTE vídeo (legenda lida, buscas guardadas, produtos do teste) e recarrega a página. Não mexe no Studio.', onclick: () => zerarVideo() }, '🧹 Do zero');
    const vendasRod = el('button', { id: 'pf-vendas-rod', title: 'Lê nas Análises do Studio o que vende no canal (só leitura). Depois, produto que vende passa na frente. Clique 1 vez por semana.', onclick: () => { if (ocupado) { status('Espere terminar o que está rodando.'); return; } abrirVendas(); } }, '📈 Vendas');
    const camadaNotas = el('div', { class: 'pf-notas', 'aria-hidden': 'true' });
    const painel = el('div', { id: 'pf-painel' },
      camadaNotas,
      el('header', {}, marca, el('div', { class: 'pf-bolinhas' }, atualizarB, engrenagem, fechar)),
      faixaNova,
      el('section', {},
        el('div', { class: 'pf-rotulo' }, 'Transcrição'),
        el('div', { class: 'pf-fontes' }, botaoPasta, botaoArquivo, botaoYt),
        el('div', { class: 'pf-usando-linha' }, el('span', { id: 'pf-usando' }, ''), el('span', { class: 'pf-links', id: 'pf-links-pasta' }, trocarPasta, ' · ', procurarDeNovo, outroJeitoCaixa), rotuloArquivo, entradaArquivo),
        dica,
        el('div', { class: 'pf-gpt' }, botaoPedido, botaoResposta),
        el('div', { id: 'pf-status' }, 'Abra o vídeo (detalhes) ou o rascunho e clique em INICIAR.')),
      el('section', { id: 'pf-conf', style: 'display:none' }),
      el('section', {}, el('div', { id: 'pf-acoes' })),
      el('section', { id: 'pf-det', style: 'display:none' }),
      el('section', { id: 'pf-aviso', style: 'display:none' }),
      el('section', { id: 'pf-ajustes', style: 'display:none' },
        el('h4', {}, 'Ajustes'),
        el('label', {}, autoCx, caixaDesenhada(autoCx), ' Automático (cobrir o vídeo todo)'), el('br'),
        el('label', { title: 'Desligado: o vídeo aberto pela lista "Produtos do Erik" espera você clicar em ▶ INICIAR (bom para mostrar o passo a passo).' }, autoListaCx, caixaDesenhada(autoListaCx), ' Começar sozinho quando abro pela lista'), el('br'),
        el('label', {}, notasCx, caixaDesenhada(notasCx), ' Notinhas no fundo do painel'), el('br'),
        el('label', { title: 'Desligue se o computador ficar lento: o painel fica parado.' }, movCx, caixaDesenhada(movCx), ' Animações'), el('br'),
        el('label', {}, 'Quantos (manual) ', alvo),
        el('label', {}, 'Máximo ', maximo),
        el('label', {}, 'Mínimo ', minimo),
        el('details', { style: 'margin-top:8px' },
          el('summary', {}, 'Convidados extras (sem mexer no código)'),
          el('div', { style: 'color:rgba(235,235,245,.6);margin:4px 0' }, 'Uma linha por convidado: ', el('code', {}, 'Nome = busca 1; busca 2'), el('br'), 'Ex.: ', el('code', {}, 'Edu Falaschi = Angra vinil; corda guitarra')),
          extras, salvarExtras),
        el('details', { style: 'margin-top:8px' },
          el('summary', {}, 'Itens coringa (quando não achar produto do assunto)'),
          el('div', { style: 'color:rgba(235,235,245,.6);margin:4px 0' }, 'Uma busca por linha. Entram por último, só para completar a quantidade.'),
          coringas, salvarCoringas)),
      el('section', { id: 'pf-registro', style: 'display:none' }, el('h4', {}, 'Registro'), el('div', { id: 'pf-log' })),
      el('div', { class: 'pf-rodape' }, avisarRod, copiar, vendasRod, zerarRod, verDetalhes));
    engrenagem.onclick = () => {
      const a = document.getElementById('pf-ajustes'), abrir = a.style.display === 'none';
      a.style.display = abrir ? 'block' : 'none';
      MOV.icone(engrenagem, abrir ? '✕' : '⚙');
      if (abrir) MOV.crescer(a, engrenagem);
    };
    verDetalhes.onclick = () => { const r = document.getElementById('pf-registro'); r.style.display = r.style.display === 'none' ? 'block' : 'none'; if (r.style.display === 'block') MOV.crescer(r, verDetalhes); };
    avisarRod.onclick = () => { abrirAviso(); MOV.crescer(document.getElementById('pf-aviso'), avisarRod); };
    // movimento: botão que inclina, vizinhos que sobem, seta nas linhas que abrem e o liga/desliga dos Ajustes
    const parado = () => { for (const e of [botao, painel]) e.classList.toggle('pf-parado', !movCx.checked); };
    movCx.addEventListener('change', () => { GM_setValue('pf-movimento', movCx.checked); parado(); });
    parado();
    MOV.inclinar(botao);
    MOV.grupo(painel.querySelector('.pf-bolinhas'), '.pf-bolinha');
    MOV.grupo(painel.querySelector('.pf-fontes'), '.pf-fonte');
    MOV.grupo(painel.querySelector('.pf-rodape'), 'button');
    for (const s of painel.querySelectorAll('summary')) MOV.seta(s);
    setTimeout(() => atualizarFonte(), 0);
    // vidro do painel: camada logo DEPOIS do painel (o CSS mostra com "#pf-painel.aberto+#pf-vidro"), do mesmo tamanho dele
    const vidro = el('div', { id: 'pf-vidro', 'aria-hidden': 'true' }, el('div', { class: 'pf-tinta' }), el('div', { class: 'pf-borda' }));
    document.body.append(botao, painel, vidro);
    ajustarVidroPainel = () => {
      const w = painel.offsetWidth, h = painel.offsetHeight;
      if (!w || !h) return;
      if (vidro.style.width !== w + 'px') vidro.style.width = w + 'px';
      if (vidro.style.height !== h + 'px') vidro.style.height = h + 'px';
      vestirVidro(vidro, 'pf-lente-painel', w, h, 30, 34, 72);
    };
    try { new ResizeObserver(ajustarVidroPainel).observe(painel); } catch (e) {}
    vestirVidro(botao.querySelector('.pf-lente'), 'pf-lente-botao', botao.offsetWidth, botao.offsetHeight, 36, 16, 34);
    numero(alvo, 'Quantos produtos (manual)', 'alvo', 10);
    numero(minimo, 'Mínimo de produtos', 'minimo', 5);
    numero(maximo, 'Máximo de produtos', 'maximo', 10);
    // não deixa o teclado do painel acionar atalhos do Studio
    for (const tipo of ['keydown', 'keyup', 'keypress']) painel.addEventListener(tipo, e => e.stopPropagation());
    fechar.onclick = fecharPainel;
    autoCx.onchange = () => { cfg.auto = autoCx.checked; GM_setValue('auto', cfg.auto); };
    autoListaCx.onchange = () => {
      cfg.autoLista = autoListaCx.checked; GM_setValue('auto-lista', cfg.autoLista);
      if (!cfg.autoLista) { GM_setValue('pf-auto', ''); GM_setValue('pf-auto-id', ''); } // pedido já guardado também não começa mais
      status(cfg.autoLista ? 'Vídeo aberto pela lista volta a começar sozinho.' : 'Pronto: vídeo aberto pela lista espera você clicar em ▶ INICIAR.');
    };
    notasCx.onchange = () => { GM_setValue('notas', notasCx.checked); montarNotas(painel, camadaNotas, notasCx.checked); };
    montarNotas(painel, camadaNotas, notasCx.checked);
    maximo.onchange = e => { cfg.maximo = Math.max(1, Math.min(30, Number(e.target.value) || 10)); GM_setValue('maximo', cfg.maximo); };
    alvo.onchange = e => { cfg.alvo = Math.max(1, Math.min(30, Number(e.target.value) || 10)); GM_setValue('alvo', cfg.alvo); };
    minimo.onchange = e => { cfg.minimo = Math.max(1, Math.min(30, Number(e.target.value) || 5)); GM_setValue('minimo', cfg.minimo); };
    salvarExtras.onclick = () => { cfg.extras = extras.value; GM_setValue('extras', cfg.extras); status('Convidados extras guardados (' + lerExtras(cfg.extras).length + ').'); };
    salvarCoringas.onclick = () => { cfg.coringas = coringas.value; GM_setValue('coringas', cfg.coringas); status('Itens coringa guardados (' + listaCoringas().length + ').'); };
    copiar.onclick = copiarRelatorio;
    acoesInicio();
  }

  function status(msg) {
    const s = document.getElementById('pf-status'); if (s) MOV.aviso(s, msg);
    const l = document.getElementById('pf-log'); if (l) { l.textContent = log.map(x => x.t + '  ' + x.msg).join('\n'); l.scrollTop = l.scrollHeight; }
  }
  function limparStatus() { const s = document.getElementById('pf-status'); if (s) s.textContent = ''; }
  // troca de página. Se em 1 minuto não trocou (o navegador perguntou "Sair do site?" e você ficou),
  // avisa e devolve o botão INICIAR em vez de ficar travado em "■ Parar".
  async function irPara(url) {
    if (url) location.href = url; else location.reload();
    await espera(60000);
    GM_setValue('pf-ir-legenda', ''); GM_setValue('pf-continuar', ''); GM_setValue('pf-ir-legenda-espera', '');
    const e = Error('A página não trocou (o navegador pediu para confirmar a saída?). Clique em ▶ INICIAR de novo.');
    e.naoTrocou = true;
    throw e;
  }
  function conferirMesmoVideo() {
    const atual = chaveDoVideo();
    if (previa.idVideo && previa.idVideo !== atual) throw Error('Você abriu outro vídeo: esta prévia era do vídeo anterior. Clique em ▶ INICIAR de novo neste vídeo.');
  }
  // ===== Notinhas verdes no fundo do vidro (Erik escolheu a 8, 01/12) =====
  // Sobem devagar atrás do conteúdo. Com o mouse em cima do painel, as que estão perto fogem um pouco ("espantar").
  // Só rodam com o painel aberto (painel fechado = display:none, não gasta nada). Desliga em ⚙ Ajustes.
  let notasLigadas = null;
  function montarNotas(painel, camada, ligar) {
    if (notasLigadas) { notasLigadas.desligar(); notasLigadas = null; }
    camada.textContent = '';
    camada.style.display = ligar ? '' : 'none';
    if (!ligar) return;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const notas = [];
    for (let i = 0; i < 8; i++) {
      const voo = el('div', { class: 'pf-nota-voo' });   // a subida (CSS)
      const nota = el('div', { class: 'pf-nota' }, 'R$'); // o empurrão do mouse (JS)
      voo.style.left = rnd(2, 82).toFixed(0) + '%';
      voo.style.setProperty('--r', rnd(-22, 22).toFixed(0) + 'deg');
      voo.style.setProperty('--esc', rnd(0.8, 1.1).toFixed(2));
      voo.style.animationDuration = rnd(10, 16).toFixed(1) + 's';
      voo.style.animationDelay = (-rnd(0, 16)).toFixed(1) + 's';
      voo.append(nota); camada.append(voo); notas.push(nota);
    }
    // a camada fica sempre na parte visível do painel (acompanha a rolagem e o tamanho)
    const ajusta = () => { camada.style.top = painel.scrollTop + 'px'; camada.style.height = painel.clientHeight + 'px'; camada.style.setProperty('--alt', (painel.clientHeight + 30) + 'px'); };
    const ro = new ResizeObserver(ajusta); ro.observe(painel);
    painel.addEventListener('scroll', ajusta, { passive: true }); ajusta();
    // espantar: enquanto o mouse está no painel, as notas a menos de 110 px fogem até 34 px, de leve
    let quadro = 0, dentro = false, mx = 0, my = 0, ultimo = 0;
    const calcula = () => {
      // lê a posição de todas primeiro e só depois mexe (ler e mexer intercalado obrigava o navegador a recalcular a tela 8 vezes por quadro)
      const rs = notas.map(n => n.getBoundingClientRect());
      notas.forEach((n, i) => {
        const r = rs[i], dx = r.left + r.width / 2 - mx, dy = r.top + r.height / 2 - my, d = Math.hypot(dx, dy) || 1;
        const f = d < 110 ? (1 - d / 110) * 34 : 0;
        n.style.setProperty('--dx', (dx / d * f).toFixed(1) + 'px'); n.style.setProperty('--dy', (dy / d * f).toFixed(1) + 'px');
      });
    };
    // mouse parado em cima: continua espantando as notas que vão subindo até ele
    const segue = () => { quadro = 0; if (!dentro) return; calcula(); quadro = requestAnimationFrame(segue); };
    const mexe = e => {
      mx = e.clientX; my = e.clientY; dentro = true;
      const t = performance.now(); if (t - ultimo > 40) { ultimo = t; calcula(); }
      if (!quadro) quadro = requestAnimationFrame(segue);
    };
    const sai = () => { dentro = false; cancelAnimationFrame(quadro); quadro = 0; for (const n of notas) { n.style.setProperty('--dx', '0px'); n.style.setProperty('--dy', '0px'); } };
    painel.addEventListener('mousemove', mexe, { passive: true }); painel.addEventListener('mouseleave', sai);
    notasLigadas = { desligar() { sai(); ro.disconnect(); painel.removeEventListener('scroll', ajusta); painel.removeEventListener('mousemove', mexe); painel.removeEventListener('mouseleave', sai); } };
  }
  // F: número que conta até o valor novo (rápido, ~0,3 s)
  function animarNumero(elem, de, ate, pinta) {
    cancelAnimationFrame(elem._pfNum || 0);
    if (!Number.isFinite(de) || !Number.isFinite(ate) || de === ate || document.hidden || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { pinta(ate); return; }
    pinta(de || ate); // já mostra um número na hora (aba escondida não roda a contagem)
    const t0 = performance.now(), dur = Math.min(450, 60 * Math.abs(ate - de) + 150);
    const passo = agora => { const f = Math.min(1, (agora - t0) / dur); pinta(Math.round(de + (ate - de) * (1 - Math.pow(1 - f, 3)))); if (f < 1) elem._pfNum = requestAnimationFrame(passo); };
    elem._pfNum = requestAnimationFrame(passo);
  }
  function acoes(...botoes) { const a = document.getElementById('pf-acoes'); limpar(a); a.append(...botoes); MOV.trocou(a); }
  const btn = (txt, fn, classe = '') => el('button', { class: 'pf ' + classe, onclick: fn }, txt);

  function acoesInicio() {
    acoes(btn('▶ INICIAR', () => {
      // permissão da pasta tem de ser pedida no próprio clique
      lerPasta().then(h => (h ? permissaoPasta(h) : false)).catch(() => false).finally(() => rodar(etapaProdutos));
    }, 'pf-brilho'));
    document.getElementById('pf-conf').style.display = 'none';
  }
  function acoesRodando() { acoes(btn('■ Parar', () => { parar = true; status('Parando…'); }, 'perigo')); }

  const etiquetas = lista => lista.map(c => el('span', { class: 'pf-tag' }, c));

  function mostrarDeteccao() {
    const d = ultimaDeteccao, box = limpar(document.getElementById('pf-det'));
    box.style.display = 'block';
    // fica fechado: uma linha só; abre com um clique
    const resumo = [d.convidados[0], d.temas[0]].filter(Boolean).map(x => String(x).replace(/ \(.*\)$/, '')).join(' · ');
    const det = el('details', {}, el('summary', {}, el('span', {}, 'O que eu entendi' + (resumo ? ': ' + resumo : ''))));
    box.append(det);
    det.append(...[
      d.citados && d.citados.length ? el('div', {}, el('b', {}, 'Citado no corte: '), ...etiquetas(d.citados)) : null,
      el('div', {}, el('b', {}, 'Convidado: '), ...(d.convidados.length ? etiquetas(d.convidados) : [el('i', {}, 'não identificado')])),
      el('div', {}, el('b', {}, 'Assunto: '), ...(d.temas.length ? etiquetas(d.temas) : [el('i', {}, 'não identificado')])),
      el('div', {}, el('b', {}, 'Legenda do corte: '), d.legenda ? el('span', {}, d.legenda) : el('i', {}, 'não lida')),
      d.assuntos && d.assuntos.length ? el('div', {}, el('b', {}, 'Assuntos da fala: '), ...etiquetas(d.assuntos)) : null,
      d.livros && d.livros.length ? el('div', {}, el('b', {}, 'Livros citados: '), ...etiquetas(d.livros)) : null,
      d.fala && d.fala.length ? el('div', {}, el('b', {}, 'Mais falado no corte: '), ...etiquetas(d.fala)) : null,
      d.palavras && d.palavras.length ? el('div', {}, el('b', {}, 'Palavras usadas na busca: '), ...etiquetas(d.palavras)) : null,
      d.tituloEpisodio ? cinza('Episódio completo: ' + d.tituloEpisodio) : null,
      ...Object.entries(d.wiki || {}).map(([k, v]) => cinza('Wikipédia (' + k + '): ' + v.slice(0, 140) + '…'))].filter(Boolean));
    det.addEventListener('toggle', () => { if (det.open) MOV.itens(det.querySelectorAll('.pf-tag')); });
  }

  const ROTULO_ORIGEM = { gpt: 'sugestão do ChatGPT', aprovado: 'aprovado antes', vendeu: 'já vendeu no canal', 'convidado-produto': 'do convidado', fala: 'assunto falado no corte', citado: 'citado no corte', tema: 'assunto do corte', titulo: 'palavra do corte (título/fala)', convidado: 'convidado', 'tema-ep': 'assunto do episódio', coringa: 'coringa' };

  function mostrarSugestoes(candidatos, faltam, jaTem, escolhidosAntes) {
    const box = limpar(document.getElementById('pf-conf'));
    box.style.display = 'block';
    const jaNaLista = new Set((ultimosCandidatos || []).map(p => p.nome)); // para a gota: quais são novos
    ultimosCandidatos = candidatos;
    const caixas = candidatos.map((p, i) => {
      const c = el('input', { type: 'checkbox' });
      c.checked = escolhidosAntes ? escolhidosAntes.has(p.nome) : i < faltam;
      return { p, c };
    });
    const marcar = btn('', () => {
      const lista = caixas.filter(x => x.c.checked).map(x => x.p);
      if (!lista.length) { status('Escolha pelo menos um produto.'); return; }
      // guarda a prévia como está: se der erro no meio, ela volta (antes o erro apagava a lista e era preciso começar do zero)
      previa.voltar = { candidatos: caixas.map(x => x.p), escolhidos: new Set(lista.map(p => p.nome)), faltam, jaTem };
      previa.marcadosAgora = [];
      rodar(() => etapaMarcar(lista, jaTem), { voltaPrevia: true });
    });
    // linha do tempo: onde cada escolhido vai cair
    const barra = el('div', { class: 'pf-tl' });
    const escala = el('div', { class: 'pf-tl-escala' });
    const aviso = el('div', { class: 'pf-tl-aviso' });
    let primeiraLinha = true, nMostrado = 0;
    const desenharLinha = () => {
      limpar(barra); limpar(escala);
      if (!Number.isFinite(previa.duracao)) { const d = [duracaoDoVideo()].filter(n => Number.isFinite(n) && n > 0); if (d.length) previa.duracao = Math.max(...d); }
      const dur = previa.duracao;
      const sel = caixas.filter(x => x.c.checked).map(x => x.p);
      if (!Number.isFinite(dur) || dur < 60) { aviso.textContent = ''; barra.style.display = 'none'; escala.style.display = 'none'; return; }
      barra.style.display = ''; escala.style.display = '';
      let plano = [];
      try { if (sel.length) plano = planoQueCabe(dur, sel.map(p => (Number.isFinite(p.tempo) ? p.tempo : null))); } catch { plano = []; }
      plano.forEach((t, i) => {
        const seg = el('div', { class: 'pf-tl-seg', title: mmss(t.inicio) + '–' + mmss(t.fim) + ' · ' + sel[t.linha].nome });
        seg.style.left = (t.inicio / dur * 100) + '%'; seg.style.width = Math.max(0.6, (t.fim - t.inicio) / dur * 100 - 0.4) + '%';
        // G: na primeira vez, a linha do tempo enche pedaço por pedaço
        if (primeiraLinha) { seg.classList.add('pf-enche'); seg.style.animationDelay = (i * 70) + 'ms'; }
        barra.append(seg);
      });
      if (plano.length) primeiraLinha = false;
      for (const f of [0, 0.25, 0.5, 0.75, 1]) escala.append(el('span', {}, mmss(Math.round(dur * f))));
      const precisa = produtosParaCobrir(dur), tem = sel.length + jaTem;
      const cabem = Math.max(0, Math.floor((Math.floor(dur) - 1 - 30) / TEMPO_MIN));
      if (tem > cabem) { aviso.textContent = 'Vídeo curto: só cabem ' + cabem + ' produto(s) com tempo. Os outros ficam marcados, mas sem tempo.'; aviso.classList.remove('ok'); return; }
      aviso.textContent = tem >= precisa ? (videoLongo(dur) ? '✓ ' + LIMITE_STUDIO + ' produtos: o máximo que o Studio aceita.' : '✓ O vídeo todo fica coberto.') : textoFaltam(precisa - tem, dur);
      aviso.classList.toggle('ok', tem >= precisa);
    };
    const atualizar = () => {
      const n = caixas.filter(x => x.c.checked).length;
      // já avisa ANTES de marcar quantos faltam para não ficar buraco (cada produto cobre no máximo 1 min)
      if (!Number.isFinite(previa.duracao)) { const d = [duracaoDoVideo()].filter(z => Number.isFinite(z) && z > 0); if (d.length) previa.duracao = Math.max(...d); }
      const falta = Number.isFinite(previa.duracao) ? Math.max(0, produtosParaCobrir(previa.duracao) - n - jaTem) : 0;
      // F: o número do botão sobe (ou desce) contando até o novo valor
      const texto = k => (k ? '✓ Marcar ' + k + ' produto' + (k > 1 ? 's' : '') + (falta ? (videoLongo(previa.duracao) ? ' · cabem mais ' : ' · faltam ') + falta : '') : 'Escolha um produto');
      if (nMostrado && MOV.ligado()) MOV.numero(marcar, texto(n)); // o dígito novo sobe
      else animarNumero(marcar, nMostrado, n, k => { marcar.textContent = texto(k); });
      nMostrado = n;
      try { mais.classList.toggle('pf-destaque', falta > 0); } catch {}
      caixas.forEach(x => x.card.classList.toggle('on', x.c.checked));
      desenharLinha();
    };
    const lista = el('div', { class: 'pf-cards' });
    const montarCard = x => {
      const { p, c } = x;
      const sub = (/^(livro (citado na fala|do autor citado)|jogo citado no corte)$/.test(p.rotulo) ? p.rotulo : ROTULO_ORIGEM[p.origem] || '') + (Number.isFinite(p.tempo) ? ' · falado em ' + mmss(p.tempo) : '') + (p.loja ? ' · ' + p.loja : '') + (p.venda ? ' · 💰 no canal: ' + p.venda.pedidos + ' pedido(s), ' + p.venda.cliques + ' clique(s)' : '') + (p.recente ? ' · já usado num corte recente' : '');
      const foto = el('div', { class: 'pf-foto' });
      if (p.img) { const im = el('img', { src: p.img, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }); im.onerror = () => im.remove(); foto.append(im); }
      const alternativas = (previa.alternativas.get(p.busca) || []).filter(a => a.nome !== p.nome && !caixas.some(y => y.p.nome === a.nome));
      const trocar = el('button', { class: 'pf-trocar', title: alternativas.length ? 'Ver outras opções desta busca' : 'Sem outras opções nesta busca' }, '⇄');
      if (!alternativas.length) trocar.disabled = true;
      const opcoes = el('div', { class: 'pf-opcoes', style: 'display:none' });
      trocar.onclick = e => {
        e.preventDefault(); e.stopPropagation();
        if (opcoes.style.display === 'none') {
          limpar(opcoes);
          for (const a of alternativas.slice(0, 6)) {
            const op = el('div', { class: 'pf-opcao' });
            const mini = el('div', { class: 'pf-foto pf-mini' }); if (a.img) { const im = el('img', { src: a.img, alt: '', referrerpolicy: 'no-referrer' }); im.onerror = () => im.remove(); mini.append(im); }
            op.append(mini, el('div', {}, el('div', { class: 'pf-nome' }, a.nome), el('div', { class: 'pf-sub' }, a.loja || 'mesma busca')));
            op.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); const velho = x.wrap; MOV.desfazer(x.card, box); x.p = { ...a, tempo: Number.isFinite(p.tempo) ? p.tempo : a.tempo }; x.c.checked = true; velho.replaceWith(montarCard(x)); atualizar(); MOV.chega(x.wrap); status('Trocado por: ' + a.nome); };
            opcoes.append(op);
          }
          opcoes.style.display = 'block';
          MOV.crescer(opcoes, trocar);
        } else opcoes.style.display = 'none';
      };
      x.card = el('label', { class: 'pf-card', title: 'busca: ' + p.busca }, c, el('div', { class: 'pf-ck' }, tique()), foto, el('div', { style: 'flex:1;min-width:0' }, el('div', { class: 'pf-nome' }, p.nome), el('div', { class: 'pf-sub' }, sub)), trocar);
      c.onchange = () => { atualizar(); if (c.checked) MOV.faiscas(x.card.querySelector('.pf-ck'), '#0a84ff', box); };
      x.wrap = el('div', {}, x.card, opcoes);
      return x.wrap;
    };
    caixas.forEach((x, i) => {
      const w = montarCard(x);
      // B: na primeira vez, os cartões entram um por um
      if (!escolhidosAntes && !MOV.ligado()) { w.classList.add('pf-entra'); w.style.animationDelay = Math.min(i, 12) * 60 + 'ms'; }
      lista.append(w);
    });
    const todosL = el('a', {}, 'Todos'), nenhumL = el('a', {}, 'Nenhum');
    todosL.onclick = () => { caixas.forEach(x => { x.c.checked = true; }); atualizar(); };
    nenhumL.onclick = () => { caixas.forEach(x => { x.c.checked = false; }); atualizar(); };
    // Mais sugestões: primeiro o que já foi achado e não apareceu; depois as buscas que tinham sido puladas
    const mais = btn('＋ Mais sugestões', () => {
      const escolhidos = new Set(caixas.filter(x => x.c.checked).map(x => x.p.nome));
      const jaMostrados = new Set(caixas.map(x => x.p.nome));
      let extras = escolher(previa.achados, faltam + caixas.length + 6, previa.recentes, previa.vendas).filter(p => !jaMostrados.has(p.nome) && !caixas.some(x => repetido(x.p.nome, p.nome))).slice(0, 5);
      // acabaram os "melhores de cada busca": entram os outros resultados das mesmas buscas (instantâneo, sem buscar de novo)
      if (!extras.length) extras = maisDasBuscas(previa.alternativas, caixas.map(x => x.p.nome));
      if (extras.length) {
        for (const e of extras) if (!Number.isFinite(e.tempo)) e.tempo = momentoNaFala(previa.segs, e.chaves);
        mostrarSugestoes([...caixas.map(x => x.p), ...extras], faltam, jaTem, escolhidos);
        status('+' + extras.length + ' sugestão(ões) no fim da lista.');
        return;
      }
      if (!previa.pulados.length) { status('Não tenho mais sugestões. Digite um assunto no campo "Assunto do corte" e clique em INICIAR de novo.'); return; }
      rodar(async () => {
        const painel = await abrirSeletor();
        for (const q of previa.pulados.splice(0, 5)) { const r = await buscarComCache(painel, q); previa.achados.push(...r.aceitos); }
        let novos = escolher(previa.achados, faltam + caixas.length + 6, previa.recentes, previa.vendas).filter(p => !jaMostrados.has(p.nome) && !caixas.some(x => repetido(x.p.nome, p.nome))).slice(0, 5);
        if (!novos.length) novos = maisDasBuscas(previa.alternativas, caixas.map(x => x.p.nome));
        for (const e of novos) if (!Number.isFinite(e.tempo)) e.tempo = momentoNaFala(previa.segs, e.chaves);
        mostrarSugestoes([...caixas.map(x => x.p), ...novos], faltam, jaTem, escolhidos);
        status(novos.length ? '+' + novos.length + ' sugestão(ões) no fim da lista.' : 'As outras buscas não trouxeram nada novo.');
      });
    }, 'sec');
    box.append(...[
      el('div', { class: 'pf-cab' }, el('b', {}, 'Sugestões'), el('span', {}, todosL, ' · ', nenhumL)),
      candidatos.length ? null : el('div', { class: 'pf-alerta' }, 'Não achei nenhum produto que combine. Use os itens coringa (⚙ Ajustes) ou marque à mão.'),
      el('div', { class: 'pf-sub', style: 'margin:0 2px 8px' }, 'Toque para escolher · ⇄ outras opções'),
      lista,
      el('div', { class: 'pf-rotulo' }, 'Onde cada produto vai aparecer'), barra, escala, aviso].filter(Boolean));
    atualizar();
    acoes(marcar, mais, btn('Cancelar', () => { etapa = 'inicio'; acoesInicio(); status('Cancelado. Nada foi marcado.'); }, 'sec'));
    if (!escolhidosAntes) {
      // primeira vez: os cartões saem da pilha e a luz corre no botão de marcar
      MOV.pilha([...lista.children]);
      MOV.borda(marcar, '#64b5ff');
    } else {
      // "+ Mais sugestões": cada cartão novo sai do botão como uma gota
      const novos = caixas.filter(x => !jaNaLista.has(x.p.nome));
      if (novos.length && MOV.ligado()) { lista.scrollTop = novos[0].wrap.offsetTop - lista.offsetTop; novos.slice(0, 5).forEach(x => MOV.gota(mais, x.wrap, box)); }
    }
  }

  // Botão de avisar: abre um relatório no GitHub do script (o Claude lê de lá) e copia o relatório completo.
  const btnAvisar = () => btn('📨 Avisar o Claude do que ficou errado', abrirAviso, 'sec');
  function abrirAviso() {
    const box = document.getElementById('pf-aviso'); limpar(box); box.style.display = 'block';
    const lista = (ultimosEscolhidos.length ? ultimosEscolhidos : ultimosCandidatos).slice(0, 16);
    const caixas = lista.map(p => ({ p, c: el('input', { type: 'checkbox' }) }));
    const texto = el('textarea', { placeholder: 'Clique aqui para escrever o que ficou errado…' });
    campoDigitavel(texto, 'O que ficou errado? (ex.: o assunto era STF e veio livro de economia)', null);
    box.append(...[
      el('h4', {}, '📨 O que ficou errado?'),
      texto,
      lista.length ? el('div', { style: 'color:#aaa;margin:6px 0 2px' }, 'Marque os produtos que NÃO combinam:') : null,
      ...caixas.map(({ p, c }) => el('label', { style: 'display:flex;gap:6px;margin:2px 0' }, c, el('span', {}, p.nome))),
      el('div', { style: 'color:#aaa;margin-top:6px' }, 'Abre uma página do GitHub já preenchida: é só clicar em "Create" / "Submit new issue". Depois diga ao Claude: "olha os avisos".'),
      btn('Enviar aviso (abre o GitHub)', () => {
        const errados = caixas.filter(x => x.c.checked).map(x => x.p);
        enviarAviso(texto.value.trim(), errados);
      }),
      btn('Fechar', () => { box.style.display = 'none'; }, 'sec')].filter(Boolean));
  }
  function enviarAviso(texto, errados) {
    const d = ultimaDeteccao || {};
    const linhas = [
      '**O que ficou errado:** ' + (texto || '(sem comentário)'),
      '',
      errados.length ? '**Produtos que não combinam:**\n' + errados.map(p => '- ' + p.nome + ' _(busca "' + p.busca + '", ' + (ROTULO_ORIGEM[p.origem] || p.origem) + ')_').join('\n') : '',
      '',
      '**Vídeo:** ' + (d.titulo || '?'),
      '**Episódio:** ' + (d.tituloEpisodio || '?'),
      '**Entendeu:** citado ' + ((d.citados || []).join(', ') || '—') + ' | convidado ' + ((d.convidados || []).join(', ') || '—') + ' | assunto ' + ((d.temas || []).join(', ') || '—'),
      '**Marcados:** ' + (ultimosEscolhidos.map(p => p.nome).join(' · ') || '—'),
      '**Buscas:** ' + ((d.buscas || []).map(b => b.busca + ' ' + b.aceitos + '/' + b.resultados).join(' · ') || '—'),
      '**Versão:** ' + VERSAO + ' · etapa ' + etapa,
      '',
      '<details><summary>Registro</summary>\n\n```\n' + log.slice(-50).map(x => x.t + ' ' + x.msg).join('\n') + '\n```\n</details>',
    ];
    let corpo = linhas.join('\n');
    if (corpo.length > 6000) corpo = corpo.slice(0, 6000) + '\n…(cortado)';
    const tituloAviso = 'Aviso: ' + (d.titulo || 'vídeo').slice(0, 70);
    try { GM_setClipboard('RELATÓRIO PRODUTOS FLOW\n' + corpo, 'text'); } catch {}
    window.open('https://github.com/erikbrasil/produtos-flow/issues/new?title=' + encodeURIComponent(tituloAviso) + '&body=' + encodeURIComponent(corpo), '_blank');
    status('Abri o aviso no GitHub (e copiei o relatório). Clique em "Create" lá.');
  }

  function mostrarConferencia(total, marcados, pouco) {
    const box = limpar(document.getElementById('pf-conf'));
    box.style.display = 'block';
    limparStatus();
    // F: o total de produtos marcados conta de 0 até o número
    const totalB = el('b', {}, (total ?? '?') + ' produto(s) marcado(s). ');
    if (Number.isFinite(total)) animarNumero(totalB, 0, total, k => { totalB.textContent = k + ' produto(s) marcado(s). '; });
    box.append(...[
      el('h4', {}, '⏸ Parada 1 — confira os produtos'),
      el('div', { class: pouco ? 'pf-alerta' : 'pf-ok' }, totalB,
        pouco ? 'Abaixo do mínimo de ' + cfg.minimo + ': dá para marcar mais à mão no Studio.' : 'Confira na janela do Studio; tire ou ponha à mão o que quiser.'),
      el('details', { style: 'margin-top:6px' }, el('summary', {}, 'Ver a lista'), el('ol', { id: 'pf-lista' }, ...marcados.map(p => el('li', {}, p.nome + ' ', el('span', { style: 'color:#888' }, '(' + p.rotulo + ')')))))].filter(Boolean));
    acoes(btn('✔ Está certo — marcar os tempos', () => rodar(etapaTempos)), btn('Parar aqui', () => { etapa = 'inicio'; acoesInicio(); status('Parado. Nada mais será feito.'); }, 'sec'));
    MOV.borda(document.querySelector('#pf-acoes button'), pouco ? '#ff9f0a' : '#30d158');
  }

  function mostrarFinal() {
    const box = limpar(document.getElementById('pf-conf'));
    box.style.display = 'block';
    // um aviso só: o que fazer agora (+ quantos faltam, se sobrou buraco); a linha amarela repetiria o mesmo
    const falta = ultimaCobertura && ultimaCobertura.faltaProdutos;
    limparStatus();
    box.append(...[
      el('h4', {}, '⏸ Parada 2 — confira os tempos'),
      el('div', { class: falta ? 'pf-alerta' : 'pf-ok' },
        el('b', {}, 'Tempos colocados.'), ' Confira no Studio e clique em ', el('b', {}, 'Pronto'), ' (em vídeo publicado, depois ', el('b', {}, 'Salvar'), ').',
        falta ? el('div', { style: 'margin-top:4px' }, videoLongo(ultimaCobertura.duracao) ? textoFaltam(falta, ultimaCobertura.duracao) : 'Ficou buraco: faltam ' + falta + ' produto(s) para cobrir o vídeo todo (cada um cobre até 1 min).') : null)].filter(Boolean));
    acoes(btn('Fechar / novo vídeo', () => { etapa = 'inicio'; cfg.dica = ''; guardarDica(''); const d = document.getElementById('pf-dica'); if (d) d.value = ''; acoesInicio(); status('Pronto para o próximo vídeo.'); }, 'sec'));
    MOV.pronto(box); // ✓ que se desenha e confete
  }

  async function rodar(fn, opcoes = {}) {
    if (ocupado) return;
    ocupado = true; parar = false; acoesRodando();
    const pensar = on => { for (const id of ['pf-painel', 'pf-botao']) { const e = document.getElementById(id); if (e) e.classList.toggle('pensando', on); } };
    pensar(true);
    if (fn === etapaProdutos) MOV.esqueleto(document.getElementById('pf-conf')); // cartões vazios enquanto procura
    try { await fn(); }
    catch (e) {
      registrar('ERRO: ' + e.message, diagnostico());
      // erro (ou ■ Parar) enquanto marcava pela prévia: a prévia volta, sem os que já foram marcados
      const v = previa.voltar;
      if (opcoes.voltaPrevia && etapa === 'previa' && v && v.candidatos.length && !/outro vídeo/i.test(e.message)) {
        const feitos = new Set((previa.marcadosAgora || []).map(p => p.nome));
        try {
          mostrarSugestoes(v.candidatos.filter(p => !feitos.has(p.nome)), Math.max(0, v.faltam - feitos.size), v.jaTem + feitos.size, new Set([...v.escolhidos].filter(n => !feitos.has(n))));
          document.getElementById('pf-conf').prepend(el('div', { class: 'pf-alerta' }, el('b', {}, 'Deu erro: '), e.message, feitos.size ? el('div', {}, feitos.size + ' produto(s) já foram marcados; eles saíram da lista.') : null, el('div', {}, 'A lista continua aqui: clique em ✓ Marcar para tentar de novo.')));
          return;
        } catch {}
      }
      const box = document.getElementById('pf-conf');
      box.style.display = 'block';
      limpar(box).append(el('div', { class: 'pf-alerta' }, el('b', {}, 'Deu erro: '), e.message, el('br'), 'Para avisar, use "⚑ Avisar erro" ou "⧉ Relatório" aqui embaixo.'));
      acoes(btn('▶ INICIAR', () => rodar(etapaProdutos), 'pf-brilho'), ...(etapa === 'conferir-produtos' ? [btn('Tentar só os tempos', () => rodar(etapaTempos), 'sec')] : []));
    } finally { ocupado = false; pensar(false); MOV.semEsqueleto(document.getElementById('pf-conf')); try { atualizarFonte(); } catch {} }
  }

  function diagnostico() {
    const p = painelProdutos();
    return {
      url: location.href.replace(/[?#].*$/, ''),
      painel: p?.tipo || 'nenhum',
      cabecalhoPainel: p ? (p.el.innerText || '').trim().split('\n').slice(0, 3).join(' | ') : '',
      produtosNaTela: p ? todos('ytshopping-product', p.el).length : 0,
      linhasComBotao: p ? linhasDeProduto(p.el).length : 0,
      contador: p ? contagemMarcados(p.el) : null,
      campoBusca: p ? !!umVisivel(todos('input#search-input', p.el)) : false,
      avancar: p ? !!umVisivel(todos('#picker-next-button', p.el)) : false,
      botoesTempo: p ? todos('#add-timestamp-button', p.el).filter(visivel).length : 0,
      cursor: p ? !!umVisivel(todos('ytcp-media-timestamp-input input', p.el)) : false,
      botaoProdutos: !!umVisivel(todos('#products-description-button')),
      editarProdutos: !!umVisivel(todos('#shopping-toolbar-edit')),
      navegador: navigator.userAgent.replace(/.*(OPR|Chrome|Firefox|Edg)\/([\d.]+).*/, '$1 $2'),
    };
  }

  function copiarRelatorio() {
    const rel = { script: 'Produtos Flow', versao: VERSAO, quando: new Date().toISOString(), etapa, deteccao: ultimaDeteccao, escolhidos: ultimosEscolhidos.map(p => p.nome + ' [' + p.busca + ']'), ajustes: { alvo: cfg.alvo, minimo: cfg.minimo, extras: lerExtras(cfg.extras).map(c => c.nome) }, diagnostico: diagnostico(), registro: log.slice(-120) };
    const txt = 'RELATÓRIO PRODUTOS FLOW\n' + JSON.stringify(rel, null, 1);
    try { GM_setClipboard(txt, 'text'); status('Relatório copiado. Cole na conversa com o Claude.'); }
    catch { navigator.clipboard.writeText(txt).then(() => status('Relatório copiado.'), () => status('Não consegui copiar; selecione o registro e copie à mão.')); }
  }

  // O Studio é uma página que troca de tela sem recarregar: confere de tempos em tempos.
  // aberto por uma lista (link com ?pf-auto=1, ou na aba "pf-studio" que a lista "Produtos do Erik" usa):
  // guarda o pedido deste vídeo; o laço abaixo começa sozinho quando os Detalhes carregarem
  try {
    const idL = (location.pathname.match(/\/video\/([A-Za-z0-9_-]{11})\/edit/) || [])[1];
    let nomeAba = ''; try { nomeAba = String((typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow.name : window.name) || ''); } catch {}
    // o Studio apaga o "?pf-auto=1" logo ao abrir: lê também o endereço com que a página foi aberta
    let nav = null; try { nav = performance.getEntriesByType('navigation')[0] || null; } catch {}
    const idPedido = pedidoDaLista(location.href, nav && nav.name, nav && nav.type);
    // pela aba só conta se este vídeo ainda não começou sozinho (a volta da página de Idiomas recarrega a mesma aba)
    // (o Studio costuma apagar o nome da aba ao abrir: o que vale mesmo é o endereço)
    const idAuto = idPedido || (idL && nomeAba === 'pf-studio' && !autoDoVideo(idL) ? idL : null);
    // "Começar sozinho pela lista" desligado nos Ajustes: abre o vídeo e espera você clicar em INICIAR
    if (idAuto && cfg.autoLista) GM_setValue('pf-auto', JSON.stringify({ id: idAuto, t: Date.now() }));
  } catch {}
  let autoNaLegenda = false;
  let transcricaoArquivo = null; // { id, nome, dados } — arquivo .srt/.txt escolhido para o vídeo aberto
  let falhouMontar = false;
  let ultimoVideoVisto = null;
  setInterval(() => {
    if (!document.body) return;
    try { montar(); } catch (e) { if (!falhouMontar) { falhouMontar = true; console.error('[Produtos Flow] não consegui montar o botão:', e); } }
    // abriu OUTRO vídeo sem recarregar (o Studio troca de tela sozinho): a prévia/paradas do vídeo anterior somem
    try {
      const agora = chaveDoVideo();
      // "Assunto do corte" é de CADA vídeo: ao trocar de vídeo, as palavras do anterior não vão junto
      // (antes "GTA 6" digitado numa live entrava na busca do próximo corte)
      if (ultimoVideoVisto && agora !== ultimoVideoVisto && !ocupado) {
        const ehId = k => /^[A-Za-z0-9_-]{11}$/.test(k || '');
        if (ehId(ultimoVideoVisto)) cfg.dica = ''; // ficaram guardadas para aquele vídeo
        if (ehId(agora)) { const g = dicaGuardada(); if (g) cfg.dica = g; else if (cfg.dica) guardarDica(cfg.dica); }
        const d = document.getElementById('pf-dica'); if (d && d.value !== cfg.dica) d.value = cfg.dica;
      }
      if (ultimoVideoVisto && agora !== ultimoVideoVisto && !ocupado && etapa !== 'inicio') {
        etapa = 'inicio'; previa.idVideo = null; previa.segs = null; previa.voltar = null; ultimaDeteccao = null;
        acoesInicio();
        const det = document.getElementById('pf-det'); if (det) det.style.display = 'none';
        status('Outro vídeo aberto: clique em ▶ INICIAR para este vídeo.');
      }
      ultimoVideoVisto = agora;
    } catch {}
    // foi mandado à página de Idiomas para ler a legenda: começa sozinho quando a página carregar
    try {
      let ir = GM_getValue('pf-ir-legenda', '');
      // pedido velho (mais de 20 min): não roda sozinho de surpresa numa visita futura à página de Idiomas
      if (ir && Date.now() - (Number(GM_getValue('pf-ir-legenda-t0', 0)) || 0) > 20 * 60000) { GM_setValue('pf-ir-legenda', ''); ir = ''; }
      if (ir && !ocupado && location.pathname.includes('/video/' + ir + '/translations') && document.getElementById('pf-painel') && !autoNaLegenda) {
        autoNaLegenda = true;
        document.getElementById('pf-painel').classList.add('aberto');
        setTimeout(() => rodar(etapaProdutos), 2500);
      }
    } catch {}
    // aberto pela lista: começa sozinho (uma vez por abertura) quando os Detalhes carregarem
    try {
      const pa = JSON.parse(GM_getValue('pf-auto', '') || 'null');
      if (pa && Date.now() - pa.t > 3 * 60000) GM_setValue('pf-auto', ''); // pedido velho: não começa de surpresa
      else if (pa && !ocupado && location.pathname.includes('/video/' + pa.id + '/edit') && document.getElementById('pf-painel') && campo('titulo') && !GM_getValue('pf-continuar', '')) {
        GM_setValue('pf-auto', '');
        GM_setValue('pf-auto-id', JSON.stringify({ id: pa.id, t: Date.now() }));
        document.getElementById('pf-painel').classList.add('aberto');
        registrar('Aberto pela lista: comecei sozinho. Eu paro na prévia para você conferir; depois do Marcar, já ponho os tempos.');
        rodar(etapaProdutos);
      }
    } catch {}
    // 📈 Vendas: esta é a aba das Análises aberta pelo botão (pedido de menos de 5 min): lê a tabela
    try {
      if (!lendoVendas && /\/analytics\//.test(location.pathname)) {
        const pv = JSON.parse(GM_getValue('pf-ler-vendas', '') || 'null');
        if (pv && pv.canal && Date.now() - pv.t < 5 * 60000 && location.pathname.includes(pv.canal)) lerVendasNaPagina(pv);
      }
    } catch {}
    // 📈 Vendas: esta é a aba que pediu: quando a outra terminar, fecha ela e avisa
    try {
      if (vendasPedidoEm) {
        const x = JSON.parse(GM_getValue('pf-vendas', '') || 'null');
        const er = JSON.parse(GM_getValue('pf-vendas-erro', '') || 'null');
        if (x && x.t > vendasPedidoEm) {
          vendasPedidoEm = 0; try { if (abaVendas && abaVendas.close) abaVendas.close(); } catch {}
          status('📈 Vendas lidas: ' + x.itens.length + ' produto(s), ' + x.itens.filter(v => v.pedidos >= 1).length + ' com pedido. Daqui para frente, produto que vende (e tem a ver com o corte) passa na frente.');
        } else if (er && er.t > vendasPedidoEm) { vendasPedidoEm = 0; status('📈 Vendas: ' + er.msg); }
        else if (Date.now() - vendasPedidoEm > 3 * 60000) { vendasPedidoEm = 0; status('📈 Vendas: a outra aba não terminou em 3 minutos. Dê uma olhada nela.'); }
      }
    } catch {}
    // voltou da página de Idiomas com a legenda guardada: abre o painel e começa sozinho quando os Detalhes carregarem
    try {
      const cont = GM_getValue('pf-continuar', '');
      if (cont && !ocupado && location.pathname.includes('/video/' + cont + '/edit') && document.getElementById('pf-painel') && campo('titulo')) {
        GM_setValue('pf-continuar', '');
        document.getElementById('pf-painel').classList.add('aberto');
        rodar(etapaProdutos);
      }
    } catch {}
  }, 1500);
  console.info('[Produtos Flow] v' + VERSAO + ' carregado');
})();
