// Esteira do Aton Launch — as contas (puras, client-safe).
// Recebe os leads do Core e devolve tudo que a tela mostra. Roda no navegador
// a cada troca de filtro, então não lê nada de fora.

import { E, ESTACOES, FAIXAS_RENDA, FILA, METAS, ORDEM_MIDIA_TOQUE, ORDEM_SITUACAO_LEMBRETE, type FaseEsteira, type FiltrosEsteira, type LeadEsteira, type MidiaToque, type VisitaEsteira } from "./tipos";

// ── Onde o lead está agora (um ponto por lead) ──────────────────────────────

export type PontoEsteira = { chave: string; texto: string; grupo: FaseEsteira | "Corretor" | "Saída" };

function textoDoDesfecho(d: string): string {
  if (d.includes("sem_opcao")) return "Saiu: renda abaixo do corte";
  if (d.includes("ja_financiou")) return "Saiu: já tem financiamento ou imóvel";
  if (d.includes("sem_interesse")) return "Saiu: não quis seguir";
  if (d.includes("pediu_parar")) return "Saiu: pediu para não receber mensagens";
  if (d.includes("perdido")) return "Saiu: negócio perdido";
  return "Saiu da esteira";
}

/** Última estação da fila (o caminho, na ordem) a que o lead chegou. */
export function ultimaDaFila(l: LeadEsteira): number {
  for (let i = FILA.length - 1; i > 0; i--) if (l.estacoes[FILA[i]]) return FILA[i];
  return E.lead;
}

/** O lead visitou (estação da visita feita ou resultado "compareceu" na visita)? */
export const visitou = (l: LeadEsteira) => !!l.estacoes[E.visita] || l.visita?.resultado === "compareceu";

export function pontoDoLead(l: LeadEsteira): PontoEsteira {
  if (l.desfecho && !l.desfecho.startsWith("vini")) return { chave: `saiu:${textoDoDesfecho(l.desfecho)}`, texto: textoDoDesfecho(l.desfecho), grupo: "Saída" };
  if (l.humano || l.desfecho) return { chave: "corretor", texto: "Em atendimento com o corretor", grupo: "Corretor" };
  const u = ultimaDaFila(l);
  if (u <= E.lead) return { chave: "p0", texto: "Recebeu a abertura e não respondeu", grupo: "Atendimento" };
  if (u === E.conversa) return { chave: "p1", texto: "Escreveu e parou antes de dizer a renda", grupo: "Atendimento" };
  if (u === E.renda) return { chave: "p2", texto: "Parou no meio das perguntas", grupo: "Atendimento" };
  if (u === E.perguntas) return { chave: "p3", texto: "Respondeu tudo e aguarda a simulação", grupo: "Atendimento" };
  if (u === E.simulacao) return { chave: "p4", texto: "Recebeu a simulação e não aceitou os documentos", grupo: "Atendimento" };
  if (u === E.aceite) return { chave: "p5", texto: "Aceitou e não mandou o primeiro documento", grupo: "Documentos" };
  if (u === E.documento) {
    const doc = (l.doc_da_vez ?? "o próximo documento").replace(/^(a|o|as|os) /, "");
    return { chave: `p6:${doc}`, texto: `Mandou documento e parou em: ${doc}`, grupo: "Documentos" };
  }
  if (u === E.completos) return { chave: "p7", texto: "Documentos completos, em análise de crédito", grupo: "Documentos" };
  if (u === E.aprovado) return { chave: "p8", texto: "Crédito aprovado, sem visita agendada", grupo: "Venda" };
  if (u === E.visitaAgendada) return { chave: "p8a", texto: "Com visita agendada", grupo: "Venda" };
  if (u === E.visita) return { chave: "p8v", texto: "Visita feita", grupo: "Venda" };
  if (u === E.negociacao) return { chave: "p9", texto: "Em negociação", grupo: "Venda" };
  return { chave: "p10", texto: "Venda fechada", grupo: "Venda" };
}

// ── Filtros ─────────────────────────────────────────────────────────────────

export function faixaDaRenda(renda: number | null): string {
  if (renda === null) return "nao_disse";
  return FAIXAS_RENDA.find((f) => renda >= f.de && renda < f.ate)?.chave ?? "nao_disse";
}

export function filtrar(leads: LeadEsteira[], f: FiltrosEsteira): LeadEsteira[] {
  return leads.filter((l) => {
    if (f.origem && l.origem !== f.origem) return false;
    if (f.anuncio && l.anuncio_id !== f.anuncio) return false;
    if (f.renda && faixaDaRenda(l.renda) !== f.renda) return false;
    const p = pontoDoLead(l);
    if (f.fase && p.grupo !== f.fase) return false;
    if (f.situacao === "esteira" && (p.grupo === "Corretor" || p.grupo === "Saída")) return false;
    if (f.situacao === "corretor" && p.grupo !== "Corretor") return false;
    if (f.situacao === "saiu" && p.grupo !== "Saída") return false;
    return true;
  });
}

/** Filtro que muda QUEM entra na conta de custo (o gasto é do anúncio, não da fase em que o lead está). */
export const filtroRecortaCusto = (f: FiltrosEsteira) => !!(f.renda || f.fase || f.situacao);

// ── Régua de meta (família "a": mínimo em 50%, ideal em 75%, teto em 100%) ───

export type Regua = { pos: number; estado: "acima" | "entre" | "abaixo" };

export function regua(valor: number, min: number, ideal: number): Regua {
  const teto = ideal + (ideal - min);
  const pos = valor <= min ? (min > 0 ? (valor / min) * 50 : 0) : valor <= ideal ? 50 + ((valor - min) / (ideal - min)) * 25 : Math.min(100, 75 + ((valor - ideal) / (teto - ideal)) * 25);
  return { pos: Math.max(0, Math.min(100, pos)), estado: valor >= ideal ? "acima" : valor >= min ? "entre" : "abaixo" };
}

// ── Resumo ──────────────────────────────────────────────────────────────────

/** `doTotal` = quanto a estação representa do total de leads ("2,3% dos leads"); null em Leads e Conversa (02/12/2026). */
export type Kpi = { rotulo: string; valor: string; apoio: string; doTotal: string | null; v: number; min: number; ideal: number; unidade: "" | "%" };

export type AnuncioEsteira = {
  id: string;
  nome: string;
  apoio: string;
  gasto: number | null;
  leads: number;
  conversa: number;
  simulacao: number;
  aceite: number;
  documento: number;
  /** MQL: leads com os documentos completos (definição da reunião de 07/12/2026). */
  completos: number;
  /** Leads com visita agendada alguma vez. */
  visitasAgendadas: number;
  /** Leads que visitaram (com ou sem agendamento). */
  visitasFeitas: number;
  /** Faltas à visita (uma por vez que o lead não compareceu). */
  faltas: number;
  vendas: number;
};

/** Uma linha da agenda de visitas: quem ainda vai visitar e quem passou da data sem resultado. */
export type VisitaNaAgenda = { id: string; nome: string | null; telefone_final: string; para: string | null; passou: boolean; credito: boolean; faltas: number; por: VisitaEsteira["por"] };

export type ResumoVisitas = {
  /** Leads com visita agendada alguma vez. */
  agendadas: number;
  peloCorretor: number;
  peloAgente: number;
  /** Leads que visitaram, com ou sem agendamento. */
  feitas: number;
  /** Visitaram com hora marcada (base da taxa de comparecimento). */
  compareceram: number;
  /** Visita registrada direto como feita, sem agendamento. */
  semAgendar: number;
  /** Faltas: uma por vez que um lead não compareceu, mesmo que depois tenha vindo. */
  faltas: number;
  leadsQueFaltaram: number;
  /** compareceram ÷ (compareceram + faltas), em %. null = nenhuma visita com resultado. */
  taxa: number | null;
  aguardando: number;
  semRegistro: number;
  desmarcadas: number;
  remarcacoes: number;
  /** Visitaram e fecharam a venda. */
  vendas: number;
  comCredito: { visitas: number; vendas: number };
  semCredito: { visitas: number; vendas: number };
  agenda: VisitaNaAgenda[];
};

export type GastoPorAnuncio = { id: string; nome: string; gasto: number; impressoes: number; cliques: number };

export type ResumoEsteira = {
  total: number;
  dias: number;
  chegou: number[];
  kpis: Kpi[];
  pontos: (PontoEsteira & { n: number; comLembrete: number })[];
  maiorPerda: { de: string; para: string; n: number; base: number } | null;
  /** Uma linha por situação e tipo de toque. voltaram e documentos contam até o toque seguinte. */
  lembretes: { situacao: string; midia: MidiaToque; lembretes: number; leads: number; voltaram: number; documentos: number; comBanner: number; respostaMin: number | null }[];
  totalLembretes: number;
  totalRetomadas: number;
  totalDocumentos: number;
  visitas: ResumoVisitas;
  ciclo: { rotulo: string; minutos: number | null; n: number }[];
  faixas: { rotulo: string; n: number }[];
  comRenda: number;
  creditoMediano: number | null;
  ia: { latenciaMs: number | null; duvidas: number; leadsComDuvida: number; comCorretor: number; custoUsd: number; atendidos: number };
};

export const pct = (a: number, b: number) => (b ? ((a / b) * 100).toFixed(1).replace(".", ",") + "%" : "0,0%");

export function mediana(xs: number[]): number | null {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

const minutos = (a: string | null, b: string | null) => (a && b ? (Date.parse(b) - Date.parse(a)) / 60000 : NaN);

/** As visitas dos leads: agendamento, comparecimento e falta (04/12/2026). Conta por lead; a falta conta por vez. */
export function resumirVisitas(leads: LeadEsteira[]): ResumoVisitas {
  const comAgenda = leads.filter((l) => !!l.visita?.agendada_em);
  const quemVisitou = leads.filter(visitou);
  const compareceram = quemVisitou.filter((l) => !!l.visita?.agendada_em).length;
  const faltas = leads.reduce((a, l) => a + (l.visita?.no_shows ?? 0), 0);
  const parte = (ls: LeadEsteira[]) => ({ visitas: ls.length, vendas: ls.filter((l) => l.estacoes[E.venda]).length });
  const comCredito = quemVisitou.filter((l) => (l.visita ? l.visita.credito_aprovado_antes : !!l.estacoes[E.aprovado]));
  const agenda: VisitaNaAgenda[] = leads
    .filter((l) => !visitou(l) && (l.visita?.resultado === "aguardando" || l.visita?.resultado === "sem_registro"))
    .map((l) => ({ id: l.id, nome: l.nome, telefone_final: l.telefone_final, para: l.visita!.para, passou: l.visita!.resultado === "sem_registro", credito: !!l.estacoes[E.aprovado], faltas: l.visita!.no_shows, por: l.visita!.por }))
    .sort((a, b) => String(a.para ?? "9").localeCompare(String(b.para ?? "9")));
  return {
    agendadas: comAgenda.length,
    peloCorretor: comAgenda.filter((l) => l.visita!.por !== "agente").length,
    peloAgente: comAgenda.filter((l) => l.visita!.por === "agente").length,
    feitas: quemVisitou.length,
    compareceram,
    semAgendar: quemVisitou.length - compareceram,
    faltas,
    leadsQueFaltaram: leads.filter((l) => (l.visita?.no_shows ?? 0) > 0).length,
    taxa: compareceram + faltas ? (compareceram / (compareceram + faltas)) * 100 : null,
    aguardando: agenda.filter((x) => !x.passou).length,
    semRegistro: agenda.filter((x) => x.passou).length,
    desmarcadas: leads.filter((l) => !visitou(l) && l.visita?.resultado === "desmarcada").length,
    remarcacoes: leads.reduce((a, l) => a + (l.visita?.remarcacoes ?? 0), 0),
    vendas: parte(quemVisitou).vendas,
    comCredito: parte(comCredito),
    semCredito: parte(quemVisitou.filter((l) => !comCredito.includes(l))),
    agenda,
  };
}

/**
 * `dias` = quantos dias o período cobre (para a meta de leads por dia). `agora` vem de quem chama, para
 * a conta ser igual no servidor e no navegador.
 */
export function resumir(leads: LeadEsteira[], dias: number, agora: number): ResumoEsteira {
  const total = leads.length;
  const chegou = ESTACOES.map((_, k) => leads.filter((l) => l.estacoes[k]).length);
  const d = Math.max(1, dias);

  const taxa = (k: number, base: number) => (chegou[base] ? (chegou[k] / chegou[base]) * 100 : 0);
  const doTotal = (k: number) => `${pct(chegou[k], total)} dos leads`;
  const kpis: Kpi[] = [
    { rotulo: "Leads", valor: String(total), apoio: `${(total / d).toFixed(1).replace(".", ",")} por dia`, doTotal: null, v: total, min: METAS.leadsPorDia.min * d, ideal: METAS.leadsPorDia.ideal * d, unidade: "" },
    { rotulo: "Conversa", valor: pct(chegou[E.conversa], chegou[E.lead]), apoio: `${chegou[E.conversa]} de ${chegou[E.lead]}`, doTotal: null, v: taxa(E.conversa, E.lead), ...METAS.conversa, unidade: "%" },
    { rotulo: "Simulação", valor: pct(chegou[E.simulacao], chegou[E.conversa]), apoio: `${chegou[E.simulacao]} de ${chegou[E.conversa]}`, doTotal: doTotal(E.simulacao), v: taxa(E.simulacao, E.conversa), ...METAS.simulacao, unidade: "%" },
    { rotulo: "Aceite", valor: pct(chegou[E.aceite], chegou[E.simulacao]), apoio: `${chegou[E.aceite]} de ${chegou[E.simulacao]}`, doTotal: doTotal(E.aceite), v: taxa(E.aceite, E.simulacao), ...METAS.aceite, unidade: "%" },
    { rotulo: "1º documento", valor: pct(chegou[E.documento], chegou[E.aceite]), apoio: `${chegou[E.documento]} de ${chegou[E.aceite]}`, doTotal: doTotal(E.documento), v: taxa(E.documento, E.aceite), ...METAS.primeiroDocumento, unidade: "%" },
    { rotulo: "Documentos completos", valor: pct(chegou[E.completos], chegou[E.documento]), apoio: `${chegou[E.completos]} de ${chegou[E.documento]}`, doTotal: doTotal(E.completos), v: taxa(E.completos, E.documento), ...METAS.documentosCompletos, unidade: "%" },
    { rotulo: "Crédito aprovado", valor: pct(chegou[E.aprovado], chegou[E.completos]), apoio: `${chegou[E.aprovado]} de ${chegou[E.completos]}`, doTotal: doTotal(E.aprovado), v: taxa(E.aprovado, E.completos), ...METAS.creditoAprovado, unidade: "%" },
    // 07/12/2026: a visita voltou para o caminho, como no quadro. Cada cartão é sobre o anterior.
    { rotulo: "Visita agendada", valor: pct(chegou[E.visitaAgendada], chegou[E.aprovado]), apoio: `${chegou[E.visitaAgendada]} de ${chegou[E.aprovado]}`, doTotal: doTotal(E.visitaAgendada), v: taxa(E.visitaAgendada, E.aprovado), ...METAS.visitaAgendada, unidade: "%" },
    { rotulo: "Visita feita", valor: pct(chegou[E.visita], chegou[E.visitaAgendada]), apoio: `${chegou[E.visita]} de ${chegou[E.visitaAgendada]}`, doTotal: doTotal(E.visita), v: taxa(E.visita, E.visitaAgendada), ...METAS.visitaFeita, unidade: "%" },
    { rotulo: "Em negociação", valor: pct(chegou[E.negociacao], chegou[E.visita]), apoio: `${chegou[E.negociacao]} de ${chegou[E.visita]}`, doTotal: doTotal(E.negociacao), v: taxa(E.negociacao, E.visita), ...METAS.negociacao, unidade: "%" },
    { rotulo: "Venda", valor: pct(chegou[E.venda], chegou[E.negociacao]), apoio: `${chegou[E.venda]} de ${chegou[E.negociacao]}`, doTotal: doTotal(E.venda), v: taxa(E.venda, E.negociacao), ...METAS.venda, unidade: "%" },
  ];

  // Onde os leads estão parados (a soma fecha no total).
  const porPonto = new Map<string, PontoEsteira & { n: number; comLembrete: number }>();
  for (const l of leads) {
    const p = pontoDoLead(l);
    const x = porPonto.get(p.chave) ?? { ...p, n: 0, comLembrete: 0 };
    x.n++;
    if (l.proximo_lembrete_em && Date.parse(l.proximo_lembrete_em) > agora) x.comLembrete++;
    porPonto.set(p.chave, x);
  }
  const pontos = [...porPonto.values()].sort((a, b) => b.n - a.n || a.texto.localeCompare(b.texto));

  // Maior perda entre estações em que alguém já chegou; empate em quantidade decide pela taxa.
  const perdas = FILA.slice(1)
    .map((k, i) => ({ de: ESTACOES[FILA[i]].nome, para: ESTACOES[k].nome, n: chegou[FILA[i]] - chegou[k], base: chegou[FILA[i]], chegouAqui: chegou[k] }))
    .filter((p) => p.base > 0 && p.chegouAqui > 0 && p.n > 0)
    .sort((a, b) => b.n - a.n || b.n / b.base - a.n / a.base);
  const maiorPerda = perdas[0] ? { de: perdas[0].de, para: perdas[0].para, n: perdas[0].n, base: perdas[0].base } : null;

  // Lembretes do agente por situação e tipo de toque: quem voltou, quem mandou documento e em quanto tempo voltou.
  type Grupo = { situacao: string; midia: MidiaToque; lembretes: number; leads: Set<string>; voltaram: number; documentos: number; comBanner: number; respostas: number[] };
  const porToque = new Map<string, Grupo>();
  for (const l of leads) {
    for (const t of l.lembretes) {
      const midia = t.midia ?? "texto";
      const chave = `${t.situacao}|${midia}`;
      const x = porToque.get(chave) ?? { situacao: t.situacao, midia, lembretes: 0, leads: new Set<string>(), voltaram: 0, documentos: 0, comBanner: 0, respostas: [] };
      x.lembretes++;
      x.leads.add(l.id);
      if (t.voltou) x.voltaram++;
      if (t.documento) x.documentos++;
      if (t.banner) x.comBanner++;
      const m = minutos(t.em, t.voltou_em ?? null);
      if (Number.isFinite(m) && m >= 0) x.respostas.push(m);
      porToque.set(chave, x);
    }
  }
  const posSit = (s: string) => (ORDEM_SITUACAO_LEMBRETE.indexOf(s) + 1 || ORDEM_SITUACAO_LEMBRETE.length + 1);
  const lembretes = [...porToque.values()]
    .map((x) => ({ situacao: x.situacao, midia: x.midia, lembretes: x.lembretes, leads: x.leads.size, voltaram: x.voltaram, documentos: x.documentos, comBanner: x.comBanner, respostaMin: mediana(x.respostas) }))
    .sort((a, b) => posSit(a.situacao) - posSit(b.situacao) || a.situacao.localeCompare(b.situacao) || ORDEM_MIDIA_TOQUE.indexOf(a.midia) - ORDEM_MIDIA_TOQUE.indexOf(b.midia));

  const ciclo = [
    { rotulo: "Da primeira mensagem à simulação", xs: leads.map((l) => minutos(l.primeira_entrada_em, l.simulado_em)) },
    { rotulo: "Da simulação ao aceite dos documentos", xs: leads.map((l) => minutos(l.simulado_em, l.aceitou_em)) },
    { rotulo: "Do aceite ao primeiro documento", xs: leads.map((l) => minutos(l.aceitou_em, l.primeiro_doc_em)) },
  ].map((c) => ({ rotulo: c.rotulo, minutos: mediana(c.xs.filter((x) => x >= 0)), n: c.xs.filter((x) => Number.isFinite(x) && x >= 0).length }));

  const comRenda = leads.filter((l) => l.renda !== null);
  const faixas = FAIXAS_RENDA.map((f) => ({ rotulo: f.rotulo, n: comRenda.filter((l) => l.renda! >= f.de && l.renda! < f.ate).length }));
  const atendidos = leads.filter((l) => l.turnos > 0);

  return {
    total,
    dias: d,
    chegou,
    kpis,
    pontos,
    maiorPerda,
    lembretes,
    totalLembretes: lembretes.reduce((a, x) => a + x.lembretes, 0),
    totalRetomadas: lembretes.reduce((a, x) => a + x.voltaram, 0),
    totalDocumentos: lembretes.reduce((a, x) => a + x.documentos, 0),
    visitas: resumirVisitas(leads),
    ciclo,
    faixas,
    comRenda: comRenda.length,
    creditoMediano: mediana(leads.map((l) => l.financiamento ?? NaN)),
    ia: {
      latenciaMs: mediana(leads.flatMap((l) => l.latencias_ms)),
      duvidas: leads.reduce((a, l) => a + l.duvidas, 0),
      leadsComDuvida: leads.filter((l) => l.duvidas > 0).length,
      comCorretor: leads.filter((l) => l.humano).length,
      custoUsd: atendidos.reduce((a, l) => a + l.custo_ia_usd, 0),
      atendidos: atendidos.length,
    },
  };
}

/** Linhas da tabela de custo por anúncio: os anúncios com gasto ou com lead, mais quem veio sem mídia paga. */
export function porAnuncio(leads: LeadEsteira[], gastos: GastoPorAnuncio[], gastoSemLead: number): AnuncioEsteira[] {
  const conta = (ls: LeadEsteira[]) => ({
    leads: ls.length,
    conversa: ls.filter((l) => l.estacoes[E.conversa]).length,
    simulacao: ls.filter((l) => l.estacoes[E.simulacao]).length,
    aceite: ls.filter((l) => l.estacoes[E.aceite]).length,
    documento: ls.filter((l) => l.estacoes[E.documento]).length,
    completos: ls.filter((l) => l.estacoes[E.completos]).length,
    visitasAgendadas: ls.filter((l) => !!l.visita?.agendada_em).length,
    visitasFeitas: ls.filter(visitou).length,
    faltas: ls.reduce((a, l) => a + (l.visita?.no_shows ?? 0), 0),
    vendas: ls.filter((l) => l.estacoes[E.venda]).length,
  });
  const linhas: AnuncioEsteira[] = [];
  const vistos = new Set<string>();
  for (const g of [...gastos].sort((a, b) => b.gasto - a.gasto)) {
    vistos.add(g.id);
    linhas.push({ id: g.id, nome: g.nome, apoio: `${g.impressoes.toLocaleString("pt-BR")} impressões · ${g.cliques.toLocaleString("pt-BR")} cliques no link`, gasto: g.gasto, ...conta(leads.filter((l) => l.anuncio_id === g.id)) });
  }
  // Anúncio com lead na esteira e sem linha de gasto (a Meta não devolveu no período).
  const orfaos = [...new Set(leads.map((l) => l.anuncio_id).filter((id): id is string => !!id && !vistos.has(id)))];
  for (const id of orfaos) linhas.push({ id, nome: `Anúncio ${id}`, apoio: "sem gasto no período", gasto: null, ...conta(leads.filter((l) => l.anuncio_id === id)) });
  if (gastoSemLead > 0.005) linhas.push({ id: "outros", nome: "Outros anúncios da conta", apoio: "gasto sem lead na esteira", gasto: gastoSemLead, ...conta([]) });
  // Veio de anúncio (texto pronto do anúncio ou formulário da Meta), mas o WhatsApp não mandou qual (02/12/2026).
  const semCartao = leads.filter((l) => !l.anuncio_id && (l.origem === "whatsapp" || l.origem === "formulario"));
  if (semCartao.length) linhas.push({ id: "sem_cartao", nome: "Anúncio não identificado", apoio: "veio de anúncio, sem dizer qual", gasto: null, ...conta(semCartao) });
  const indicacao = leads.filter((l) => l.origem === "indicacao");
  if (indicacao.length) linhas.push({ id: "indicacao", nome: "Indicação de outro lead", apoio: "sem mídia paga", gasto: null, ...conta(indicacao) });
  const semOrigem = leads.filter((l) => !l.anuncio_id && l.origem === "sem_origem");
  if (semOrigem.length) linhas.push({ id: "sem_origem", nome: "Origem não identificada", apoio: "sem pista de onde veio", gasto: null, ...conta(semOrigem) });
  return linhas;
}

// ── Formatação pt-BR ────────────────────────────────────────────────────────

export const reais = (n: number) => "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");

export function duracao(min: number | null): string {
  if (min === null || !Number.isFinite(min)) return "sem dado";
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, "0")}`;
  return `${Math.floor(min / 1440)} d`;
}

const FUSO = "America/Sao_Paulo";
export function diaHora(iso: string): string {
  const d = new Date(iso);
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(d);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(d);
  return `${dia} ${hora}`;
}
