/**
 * Prova das contas da esteira do Aton Launch (sem banco e sem rede):
 *   npx tsx scripts/esteira-teste.mts
 *
 * Os números conferidos aqui são os dos primeiros 26 leads do agente (26 a 28/11/2026), contados
 * à mão no banco do Core antes de a tela existir.
 */
import { E, FILA, FILTROS_VAZIOS, METAS, type LeadEsteira, type VisitaEsteira } from "../lib/esteira/tipos";
import { duracao, faixaDaRenda, filtrar, filtroRecortaCusto, pontoDoLead, porAnuncio, regua, resumir, resumirVisitas, ultimaDaFila } from "../lib/esteira/resumo";

let falhas = 0;
const ok = (nome: string, cond: boolean, det = "") => {
  if (!cond) falhas++;
  console.log((cond ? "ok   " : "FALHA") + " " + nome + (cond ? "" : " " + det));
};

const T = (min: number) => new Date(Date.parse("2026-11-28T12:00:00Z") + min * 60000).toISOString();
const AGORA = Date.parse(T(600));
let n = 0;
/** Lead que chegou até a estação `ate`, na ordem da FILA (o caminho). */
function lead(ate: number, p: Partial<LeadEsteira> = {}): LeadEsteira {
  n++;
  return {
    id: `l${n}`, nome: `Pessoa ${n}`, telefone_final: "1234", criado_em: T(n), origem: "formulario", anuncio_id: "FORM", faixa_formulario: null,
    estacoes: Array.from({ length: 13 }, (_, k) => FILA.indexOf(k) <= FILA.indexOf(ate)), humano: false, desfecho: null, renda: ate >= E.renda ? 6000 : null, financiamento: ate >= E.simulacao ? 200000 : null,
    docs_aceitos: 0, docs_total: 0, doc_da_vez: null, primeira_entrada_em: ate >= E.conversa ? T(n + 1) : null, ultima_entrada_em: null,
    simulado_em: ate >= E.simulacao ? T(n + 7) : null, aceitou_em: ate >= E.aceite ? T(n + 8) : null, primeiro_doc_em: ate >= E.documento ? T(n + 15) : null,
    proximo_lembrete_em: null, lembretes: [], duvidas: 0, turnos: ate >= E.conversa ? 4 : 0, custo_ia_usd: ate >= E.conversa ? 0.1 : 0, latencias_ms: ate >= E.conversa ? [3000, 4000] : [], ...p,
  };
}

// A carteira dos 26 primeiros leads: 7 sem resposta, 6 pararam antes da renda, 5 na simulação,
// 3 aceitaram sem documento, 3 com documento, 1 com o corretor, 1 saiu.
const leads: LeadEsteira[] = [
  ...Array.from({ length: 7 }, () => lead(E.lead, { proximo_lembrete_em: T(900), lembretes: [{ situacao: "nunca_respondeu", em: T(100), banner: false, voltou: false }] })),
  ...Array.from({ length: 5 }, () => lead(E.conversa)),
  lead(E.conversa, { origem: "whatsapp", anuncio_id: "VIDEO" }),
  ...Array.from({ length: 4 }, () => lead(E.simulacao, { lembretes: [{ situacao: "simulacao", em: T(200), banner: false, voltou: false }] })),
  lead(E.simulacao, { origem: "sem_origem", anuncio_id: null, lembretes: [{ situacao: "simulacao", em: T(200), banner: false, voltou: true }] }),
  ...Array.from({ length: 3 }, () => lead(E.aceite, { docs_total: 11, doc_da_vez: "a CNH" })),
  ...Array.from({ length: 2 }, () => lead(E.documento, { docs_aceitos: 2, docs_total: 11, doc_da_vez: "o comprovante de residência", lembretes: [{ situacao: "documentos", em: T(300), banner: true, voltou: false }] })),
  lead(E.documento, { origem: "whatsapp", anuncio_id: "VIDEO", docs_aceitos: 1, docs_total: 11, doc_da_vez: "o comprovante de residência" }),
  lead(E.conversa, { origem: "indicacao", anuncio_id: null, humano: true, turnos: 0, custo_ia_usd: 0, latencias_ms: [] }),
  lead(E.perguntas, { renda: 1700, desfecho: "desqualificado:sem_opcao" }),
];

const r = resumir(leads, 3, AGORA);
ok("26 leads e quantos chegaram a cada estação", r.total === 26 && r.chegou.join() === "26,19,12,12,11,6,3,0,0,0,0,0,0", r.chegou.join());
ok("faixa de KPI: taxas sobre a estação anterior", r.kpis.slice(0, 5).map((k) => k.valor).join(" ") === "26 73,1% 57,9% 54,5% 50,0%" && r.kpis[1].apoio === "19 de 26" && r.kpis[2].apoio === "11 de 19", r.kpis.map((k) => k.valor).join(" "));
// 30/11/2026: a faixa segue a esteira até a venda. 07/12/2026: com visita agendada, visita feita e em negociação.
ok("faixa de KPI vai até a venda, com as visitas e a negociação", r.kpis.length === 11 && r.kpis.map((k) => k.rotulo).slice(5).join("|") === "Documentos completos|Crédito aprovado|Visita agendada|Visita feita|Em negociação|Venda" && r.kpis[5].apoio === "0 de 3" && r.kpis[10].valor === "0,0%", r.kpis.map((k) => `${k.rotulo}=${k.valor} (${k.apoio})`).join(" | "));
{
  // 10 com 1º documento: 4 completaram, 3 aprovados, 2 agendaram visita, 1 visitou, negociou e assinou.
  const fim = [...Array.from({ length: 6 }, () => lead(E.documento)), lead(E.completos), lead(E.aprovado), lead(E.visitaAgendada), lead(E.venda)];
  const k = resumir(fim, 1, AGORA).kpis;
  ok("faixa de KPI: cada cartão sobre o anterior do caminho", k.slice(5).map((x) => `${x.valor} ${x.apoio}`).join(" | ") === "40,0% 4 de 10 | 75,0% 3 de 4 | 66,7% 2 de 3 | 50,0% 1 de 2 | 100,0% 1 de 1 | 100,0% 1 de 1" && k[5].min === 50 && k[10].min === METAS.venda.min && k[10].ideal === METAS.venda.ideal && k[7].min === METAS.visitaAgendada.min && k[9].ideal === METAS.negociacao.ideal, k.slice(5).map((x) => `${x.valor} ${x.apoio}`).join(" | "));
}
ok("Core de antes (11 estações): as estações novas contam zero", resumir([{ ...lead(E.aprovado), estacoes: Array.from({ length: 11 }, (_, k) => k <= E.aprovado) }], 1, AGORA).chegou.slice(11).join() === "0,0");
ok("% do total de leads: sem a linha em Leads e Conversa, o resto sobre o total", r.kpis[0].doTotal === null && r.kpis[1].doTotal === null && r.kpis.slice(2, 6).map((k) => k.doTotal).join(" | ") === "42,3% dos leads | 23,1% dos leads | 11,5% dos leads | 0,0% dos leads", r.kpis.map((k) => k.doTotal).join(" | "));
ok("meta de leads acompanha os dias do período", r.kpis[0].min === 30 && r.kpis[0].ideal === 45 && r.kpis[0].apoio === "8,7 por dia");
ok("onde estão parados: a soma fecha no total", r.pontos.reduce((a, p) => a + p.n, 0) === 26 && r.pontos[0].n === 7 && r.pontos[0].texto === "Recebeu a abertura e não respondeu" && r.pontos[0].comLembrete === 7);
ok("ponto dos documentos diz em qual documento parou", r.pontos.some((p) => p.texto === "Mandou documento e parou em: comprovante de residência" && p.n === 3));
ok("corretor e saída são pontos próprios", r.pontos.some((p) => p.grupo === "Corretor" && p.n === 1) && r.pontos.some((p) => p.texto === "Saiu: renda abaixo do corte" && p.n === 1));
ok("maior perda: empate em 7 decide pela taxa (7 de 19)", r.maiorPerda?.n === 7 && r.maiorPerda.base === 19 && r.maiorPerda.para === "Renda informada", JSON.stringify(r.maiorPerda));
ok("lembretes e retomadas por situação", r.totalLembretes === 14 && r.totalRetomadas === 1 && r.lembretes.find((x) => x.situacao === "simulacao")?.voltaram === 1 && r.lembretes.find((x) => x.situacao === "documentos")?.comBanner === 2);
ok("sem o tipo do toque (Core antigo): tudo é texto, na ordem do caminho do lead", r.lembretes.every((x) => x.midia === "texto") && r.lembretes.map((x) => x.situacao).join() === "nunca_respondeu,simulacao,documentos" && r.totalDocumentos === 0);
{
  // Tipo do toque (30/11/2026): uma linha por situação e mídia, documento e tempo até responder.
  const ts = [
    lead(E.aceite, { lembretes: [{ situacao: "primeiro_documento", em: T(100), banner: false, voltou: false, midia: "texto" }, { situacao: "primeiro_documento", em: T(200), banner: false, voltou: true, voltou_em: T(230), documento: true, midia: "audio_corretor" }] }),
    lead(E.aceite, { lembretes: [{ situacao: "primeiro_documento", em: T(200), banner: false, voltou: true, voltou_em: T(290), midia: "audio_corretor" }, { situacao: "primeiro_documento", em: T(400), banner: false, voltou: false, midia: "video_corretor" }] }),
    lead(E.documento, { lembretes: [{ situacao: "documentos", em: T(500), banner: false, voltou: false, midia: "audio_retomada" }, { situacao: "x_nova", em: T(600), banner: false, voltou: false }] }),
    lead(E.lead, { lembretes: [{ situacao: "nunca_respondeu", em: T(50), banner: false, voltou: false }] }),
  ];
  const q = resumir(ts, 1, AGORA);
  const linha = (s: string, m: string) => q.lembretes.find((x) => x.situacao === s && x.midia === m);
  ok("toques: uma linha por situação e mídia, na ordem do caminho e da régua", q.lembretes.map((x) => `${x.situacao}:${x.midia}`).join() === "nunca_respondeu:texto,primeiro_documento:texto,primeiro_documento:audio_corretor,primeiro_documento:video_corretor,documentos:audio_retomada,x_nova:texto", q.lembretes.map((x) => `${x.situacao}:${x.midia}`).join());
  ok("áudio: 2 envios, 2 respostas, 1 documento, mediana de 60 min até responder", linha("primeiro_documento", "audio_corretor")?.lembretes === 2 && linha("primeiro_documento", "audio_corretor")?.voltaram === 2 && linha("primeiro_documento", "audio_corretor")?.documentos === 1 && linha("primeiro_documento", "audio_corretor")?.respostaMin === 60, JSON.stringify(linha("primeiro_documento", "audio_corretor")));
  ok("vídeo sem resposta: tempo vazio; total de documentos", linha("primeiro_documento", "video_corretor")?.respostaMin === null && q.totalDocumentos === 1 && q.totalLembretes === 7);
}
ok("tempo de produção em minutos (mediana)", r.ciclo[0].minutos === 6 && r.ciclo[1].minutos === 1 && r.ciclo[2].minutos === 7 && r.ciclo[0].n === 11 && r.ciclo[2].n === 3, JSON.stringify(r.ciclo));
ok("renda declarada por faixa", r.comRenda === 12 && r.faixas.map((x) => x.n).join() === "1,11,0,0,0", r.faixas.map((x) => x.n).join());
ok("atendimento da IA", r.ia.atendidos === 18 && Math.abs(r.ia.custoUsd - 1.8) < 1e-9 && r.ia.latenciaMs === 3500 && r.ia.comCorretor === 1);

// Régua da família "a": mínimo em 50%, ideal em 75%.
ok("régua: mínimo no meio, ideal em 75%, teto em 100%", regua(60, 60, 75).pos === 50 && regua(75, 60, 75).pos === 75 && regua(90, 60, 75).pos === 100 && regua(30, 60, 75).pos === 25);
ok("régua: estado pelo mínimo e pelo ideal", regua(59, 60, 75).estado === "abaixo" && regua(60, 60, 75).estado === "entre" && regua(75, 60, 75).estado === "acima");

// Filtros.
ok("filtro por origem e por anúncio", filtrar(leads, { ...FILTROS_VAZIOS, origem: "whatsapp" }).length === 2 && filtrar(leads, { ...FILTROS_VAZIOS, anuncio: "VIDEO" }).length === 2);
ok("filtro por fase e por situação", filtrar(leads, { ...FILTROS_VAZIOS, fase: "Documentos" }).length === 6 && filtrar(leads, { ...FILTROS_VAZIOS, situacao: "corretor" }).length === 1 && filtrar(leads, { ...FILTROS_VAZIOS, situacao: "saiu" }).length === 1 && filtrar(leads, { ...FILTROS_VAZIOS, situacao: "esteira" }).length === 24);
ok("filtro por renda", faixaDaRenda(null) === "nao_disse" && faixaDaRenda(3500) === "3500_6500" && filtrar(leads, { ...FILTROS_VAZIOS, renda: "ate_3500" }).length === 1 && filtrar(leads, { ...FILTROS_VAZIOS, renda: "nao_disse" }).length === 14);
ok("renda, fase e situação recortam o custo; origem e anúncio não", filtroRecortaCusto({ ...FILTROS_VAZIOS, fase: "Venda" }) && !filtroRecortaCusto({ ...FILTROS_VAZIOS, origem: "formulario", anuncio: "X" }));

// Custo por anúncio.
const linhas = porAnuncio(leads, [{ id: "VIDEO", nome: "Vídeo", gasto: 46.27, impressoes: 1153, cliques: 7 }, { id: "FORM", nome: "Banner", gasto: 30.32, impressoes: 1859, cliques: 33 }], 19.14);
ok("anúncios por gasto, depois o gasto sem lead e quem veio sem mídia", linhas.map((x) => x.id).join() === "VIDEO,FORM,outros,indicacao,sem_origem", linhas.map((x) => x.id).join());
const form = linhas.find((x) => x.id === "FORM")!;
ok("contagens do anúncio por estação", form.leads === 22 && form.simulacao === 9 && form.documento === 2 && linhas.find((x) => x.id === "VIDEO")!.leads === 2, JSON.stringify(form));
// 07/12/2026: MQL = documentos completos, para o R$ por MQL de cada criativo.
ok("MQL do anúncio = leads com documentos completos", form.completos === leads.filter((l) => l.anuncio_id === "FORM" && l.estacoes[E.completos]).length && linhas.find((x) => x.id === "outros")!.completos === 0, String(form.completos));
{
  const mql = porAnuncio([lead(E.completos, { anuncio_id: "M" }), lead(E.aprovado, { anuncio_id: "M" }), lead(E.documento, { anuncio_id: "M" })], [{ id: "M", nome: "M", gasto: 90, impressoes: 1, cliques: 1 }], 0).find((x) => x.id === "M")!;
  ok("quem passou dos documentos completos também conta como MQL", mql.completos === 2 && mql.documento === 3, JSON.stringify(mql));
}
{
  const so = porAnuncio([lead(E.conversa, { origem: "whatsapp", anuncio_id: null }), lead(E.conversa, { origem: "formulario", anuncio_id: null }), lead(E.conversa, { origem: "sem_origem", anuncio_id: null }), lead(E.conversa, { origem: "indicacao", anuncio_id: null })], [], 0);
  const n = (id: string) => so.find((x) => x.id === id)?.leads ?? 0;
  ok("anúncio sem o cartão fica em 'Anúncio não identificado', o resto em 'Origem não identificada'", n("sem_cartao") === 2 && n("sem_origem") === 1 && n("indicacao") === 1 && so.find((x) => x.id === "sem_cartao")!.nome === "Anúncio não identificado", so.map((x) => `${x.id}:${x.leads}`).join());
}
ok("anúncio com lead e sem linha de gasto aparece", porAnuncio(leads, [], 0).some((x) => x.id === "FORM" && x.gasto === null));

// Visitas: a visita voltou para o caminho (07/12/2026); o bloco Visitas segue com agendamento, comparecimento e falta.
{
  const SAB = "2026-11-29T13:00:00.000Z";
  const vis = (p: Partial<VisitaEsteira> = {}): VisitaEsteira => ({ agendada_em: T(100), para: SAB, por: "quadro", resultado: "aguardando", feita_em: null, no_shows: 0, remarcacoes: 0, credito_aprovado_antes: false, ...p });
  /** Lead que chegou até `ate` no caminho; `visitou` liga ou desliga a estação da visita feita (para o bloco Visitas). */
  const fila = (ate: number, visitou: boolean, p: Partial<LeadEsteira> = {}) => lead(ate, { estacoes: Array.from({ length: 13 }, (_, k) => (k === E.visita ? visitou : FILA.indexOf(k) <= FILA.indexOf(ate))), ...p });

  ok("a fila vai do crédito aprovado à venda passando pelas visitas e pela negociação", FILA.length === 13 && FILA.slice(8).join() === [E.aprovado, E.visitaAgendada, E.visita, E.negociacao, E.venda].join());
  ok("última estação da fila", ultimaDaFila(lead(E.visitaAgendada)) === E.visitaAgendada && ultimaDaFila(lead(E.visita)) === E.visita && ultimaDaFila(lead(E.negociacao)) === E.negociacao && ultimaDaFila(lead(E.venda)) === E.venda && ultimaDaFila(lead(E.lead)) === E.lead);
  ok("pontos do fim do caminho, um por coluna do quadro", pontoDoLead(lead(E.aprovado)).texto === "Crédito aprovado, sem visita agendada" && pontoDoLead(lead(E.visitaAgendada)).texto === "Com visita agendada" && pontoDoLead(lead(E.visita)).texto === "Visita feita" && pontoDoLead(lead(E.negociacao)).texto === "Em negociação" && pontoDoLead(lead(E.venda)).chave === "p10");

  const carteira = [
    fila(E.documento, false, { anuncio_id: "A", visita: vis({ para: "2026-12-06T13:00:00.000Z" }) }), // aguardando, sem crédito
    fila(E.aprovado, false, { anuncio_id: "A", visita: vis({ para: SAB, resultado: "sem_registro", por: "agente", no_shows: 1, remarcacoes: 1 }) }), // passou da data
    fila(E.aceite, true, { anuncio_id: "A", visita: vis({ resultado: "compareceu", feita_em: T(300) }) }), // veio sem crédito
    fila(E.venda, true, { anuncio_id: "A", visita: vis({ resultado: "compareceu", feita_em: T(300), credito_aprovado_antes: true, no_shows: 1, remarcacoes: 1 }) }), // faltou, remarcou, veio e comprou
    fila(E.aprovado, true, { anuncio_id: "B", visita: vis({ agendada_em: null, para: null, por: null, resultado: "compareceu", feita_em: T(300), credito_aprovado_antes: true }) }), // visita direta, sem agendar
    fila(E.simulacao, false, { anuncio_id: "B", visita: vis({ resultado: "nao_compareceu", no_shows: 2, remarcacoes: 1 }) }), // faltou duas vezes
    fila(E.simulacao, false, { anuncio_id: "B", visita: vis({ resultado: "desmarcada" }) }),
    fila(E.venda, false, { anuncio_id: "B" }), // vendeu sem visita registrada
    fila(E.conversa, false, { anuncio_id: "B", visita: null }),
  ];
  const v = resumirVisitas(carteira);
  ok("visitas: agendadas e quem agendou", v.agendadas === 6 && v.peloCorretor === 5 && v.peloAgente === 1, JSON.stringify([v.agendadas, v.peloCorretor, v.peloAgente]));
  ok("visitas: feitas, com hora marcada e sem agendamento", v.feitas === 3 && v.compareceram === 2 && v.semAgendar === 1, JSON.stringify([v.feitas, v.compareceram, v.semAgendar]));
  ok("visitas: a falta conta por vez, mesmo de quem depois veio", v.faltas === 4 && v.leadsQueFaltaram === 3 && v.remarcacoes === 3, JSON.stringify([v.faltas, v.leadsQueFaltaram, v.remarcacoes]));
  ok("taxa de comparecimento = compareceram ÷ (compareceram + faltas)", v.taxa !== null && Math.abs(v.taxa - (2 / 6) * 100) < 1e-9, String(v.taxa));
  ok("visitas: aguardando, sem resultado e desmarcadas", v.aguardando === 1 && v.semRegistro === 1 && v.desmarcadas === 1);
  ok("visita e venda, com e sem crédito aprovado na visita", v.vendas === 1 && v.comCredito.visitas === 2 && v.comCredito.vendas === 1 && v.semCredito.visitas === 1 && v.semCredito.vendas === 0, JSON.stringify([v.vendas, v.comCredito, v.semCredito]));
  ok("agenda: quem passou da data primeiro (mais antiga), com crédito e faltas", v.agenda.length === 2 && v.agenda[0].passou && v.agenda[0].credito && v.agenda[0].faltas === 1 && v.agenda[0].por === "agente" && !v.agenda[1].passou && !v.agenda[1].credito, JSON.stringify(v.agenda));
  ok("sem visita nenhuma: tudo zero e taxa vazia", resumirVisitas(leads).agendadas === 0 && resumirVisitas(leads).feitas === 0 && resumirVisitas(leads).taxa === null && resumirVisitas(leads).agenda.length === 0);

  const rv = resumir(carteira, 1, AGORA);
  ok("resumo: a faixa tem a visita feita, e o bloco Visitas conta as mesmas 3", rv.visitas.feitas === 3 && rv.chegou[E.visita] === 3 && rv.kpis[8].rotulo === "Visita feita" && rv.kpis[8].apoio.startsWith("3 de "));
  ok("venda sobre em negociação", rv.kpis[10].apoio === `${rv.chegou[E.venda]} de ${rv.chegou[E.negociacao]}` && rv.chegou[E.venda] === 2, rv.kpis[10].apoio);
  ok("Core antigo (sem o campo visita): a estação da visita ainda conta como visita feita", resumirVisitas([fila(E.aprovado, true)]).feitas === 1 && resumirVisitas([fila(E.aprovado, true)]).semAgendar === 1 && resumirVisitas([fila(E.aprovado, true)]).comCredito.visitas === 1);

  const pa = porAnuncio(carteira, [{ id: "A", nome: "Anúncio A", gasto: 300, impressoes: 1000, cliques: 30 }], 10);
  const a = pa.find((x) => x.id === "A")!;
  const b = pa.find((x) => x.id === "B")!;
  ok("por anúncio: agendadas, feitas, faltas e vendas", a.visitasAgendadas === 4 && a.visitasFeitas === 2 && a.faltas === 2 && a.vendas === 1 && b.visitasAgendadas === 2 && b.visitasFeitas === 1 && b.faltas === 2 && b.vendas === 1 && b.gasto === null, JSON.stringify([a, b]));
  ok("gasto sem lead não tem visita", pa.find((x) => x.id === "outros")?.visitasFeitas === 0 && pa.find((x) => x.id === "outros")?.leads === 0);
}

// Ponto de um lead que o corretor assumiu por passagem (desfecho "vini:...").
ok("lead passado ao corretor conta como corretor, não como saída", pontoDoLead(lead(E.simulacao, { desfecho: "vini:pediu_ligacao" })).grupo === "Corretor");
ok("duração legível", duracao(0.4) === "menos de 1 min" && duracao(6) === "6 min" && duracao(189) === "3 h 09" && duracao(3000) === "2 d" && duracao(null) === "sem dado");

console.log(falhas ? `\n${falhas} FALHA(S)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
