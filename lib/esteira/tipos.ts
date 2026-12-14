// Esteira do Aton Launch (agente Minha Casa Minha Vida) — tipos e constantes.
// Client-safe: sem 'use client' nem 'server-only', usado nos dois lados.
//
// O dashboard padrão mede MQL, agendamento e reunião, que não existem no
// processo do MCMV. A esteira mede o caminho de verdade, como linha de
// produção: do lead captado à venda, e onde cada lead está parado.
// Os leads vêm do Aton Core (lib/esteira/fonte.ts); aqui só se soma e desenha.
//
// O caminho bate com o quadro (07/12/2026, Murillo): de documentos completos em
// diante o Core conta a coluna atual do card no Kanban. A visita voltou para a
// FILA: crédito aprovado, visita agendada, visita feita, em negociação e venda
// (visita agendada conta crédito aprovado). O bloco Visitas continua com
// agendamento, comparecimento e falta.

export type OrigemEsteira = "formulario" | "whatsapp" | "indicacao" | "sem_origem";

export type MidiaToque = "texto" | "audio_corretor" | "video_corretor" | "audio_retomada";

export type LembreteEsteira = {
  situacao: string;
  em: string;
  banner: boolean;
  /** O lead voltou a escrever depois deste lembrete. */
  voltou: boolean;
  /** Como o toque saiu (o Core manda desde 30/11/2026; sem o campo, texto). */
  midia?: MidiaToque;
  /** Número do toque na régua da situação. */
  tentativa?: number | null;
  /** Primeira resposta do lead depois deste lembrete. */
  voltou_em?: string | null;
  /** Documento aceito depois deste lembrete e antes do seguinte. */
  documento?: boolean;
};

/** A visita do lead, como o Core devolve desde 04/12/2026 (coluna Visita agendada do quadro). */
export type VisitaEsteira = {
  /** Quando a primeira visita foi agendada. null = registrada direto como feita, sem agendamento. */
  agendada_em: string | null;
  /** Dia e hora da visita (a última data marcada). */
  para: string | null;
  /** Quem agendou a primeira: o corretor pelo quadro ou o agente (visita ao showroom). */
  por: "quadro" | "agente" | null;
  /** aguardando = a data ainda não chegou; sem_registro = a data passou e ninguém disse como foi. */
  resultado: "aguardando" | "sem_registro" | "compareceu" | "nao_compareceu" | "desmarcada";
  feita_em: string | null;
  /** Vezes em que o lead não compareceu (mesmo que depois tenha vindo). */
  no_shows: number;
  remarcacoes: number;
  /** O crédito já estava aprovado quando a visita aconteceu (sem visita feita: na data marcada). */
  credito_aprovado_antes: boolean;
};

/** Um lead da esteira, como o Core devolve (src/lib/mcmv/esteira-regra.ts do Core). */
export type LeadEsteira = {
  id: string;
  /** Nome que consta no WhatsApp do lead. */
  nome: string | null;
  telefone_final: string;
  criado_em: string;
  origem: OrigemEsteira;
  anuncio_id: string | null;
  faixa_formulario: string | null;
  /** Uma posição por estação (ESTACOES); na FILA, quem chegou a uma passou pelas anteriores. */
  estacoes: boolean[];
  /** Visita agendada ou feita. null = nunca teve visita; sem o campo = Core de antes de 04/12/2026. */
  visita?: VisitaEsteira | null;
  humano: boolean;
  desfecho: string | null;
  renda: number | null;
  financiamento: number | null;
  docs_aceitos: number;
  docs_total: number;
  doc_da_vez: string | null;
  primeira_entrada_em: string | null;
  ultima_entrada_em: string | null;
  simulado_em: string | null;
  aceitou_em: string | null;
  primeiro_doc_em: string | null;
  proximo_lembrete_em: string | null;
  lembretes: LembreteEsteira[];
  duvidas: number;
  turnos: number;
  custo_ia_usd: number;
  latencias_ms: number[];
};

export type FaseEsteira = "Atendimento" | "Documentos" | "Venda";

export const ESTACOES: { nome: string; fase: FaseEsteira }[] = [
  { nome: "Lead captado", fase: "Atendimento" },
  { nome: "Conversa iniciada", fase: "Atendimento" },
  { nome: "Renda informada", fase: "Atendimento" },
  { nome: "Perguntas completas", fase: "Atendimento" },
  { nome: "Simulação entregue", fase: "Atendimento" },
  { nome: "Aceitou enviar documentos", fase: "Documentos" },
  { nome: "Primeiro documento", fase: "Documentos" },
  { nome: "Documentos completos", fase: "Documentos" },
  { nome: "Crédito aprovado", fase: "Venda" },
  { nome: "Visita feita", fase: "Venda" },
  { nome: "Venda", fase: "Venda" },
  // 07/12/2026: entram no fim do vetor para os índices de antes não mudarem; a ordem do caminho é a da FILA.
  { nome: "Visita agendada", fase: "Venda" },
  { nome: "Em negociação", fase: "Venda" },
];

/** Índices das estações, para o código não espalhar número solto. */
export const E = { lead: 0, conversa: 1, renda: 2, perguntas: 3, simulacao: 4, aceite: 5, documento: 6, completos: 7, aprovado: 8, visita: 9, venda: 10, visitaAgendada: 11, negociacao: 12 } as const;

/** A sequência da esteira, na ordem: quem chegou a uma estação passou pelas anteriores. */
export const FILA: number[] = [E.lead, E.conversa, E.renda, E.perguntas, E.simulacao, E.aceite, E.documento, E.completos, E.aprovado, E.visitaAgendada, E.visita, E.negociacao, E.venda];

/** Cor por fase (categoria, não estado): família "a" do Design System de dashboards. */
export const COR_FASE: Record<FaseEsteira, string> = { Atendimento: "#0057FF", Documentos: "#00B4F0", Venda: "#0B2E24" };

/**
 * METAS INICIAIS da esteira (Murillo, 28/11/2026: "coloque as metas que você acha saudável em nossa
 * operação; depois reavaliamos com mais dados"). Cada taxa é sobre a estação anterior da faixa.
 * Base: os primeiros 26 leads (26 a 28/11) deram conversa 73%, simulação 58%, aceite 55% e primeiro
 * documento 50%. O mínimo fica perto do que a operação já faz; o ideal é o próximo degrau.
 * Reavaliar com pelo menos 200 leads.
 */
export const METAS = {
  /** Leads por dia, com a verba de lançamento. */
  leadsPorDia: { min: 10, ideal: 15 },
  /** % dos leads captados que escrevem no WhatsApp (o formulário depende da abertura do agente). */
  conversa: { min: 65, ideal: 80 },
  /** % de quem iniciou conversa e recebeu a simulação. */
  simulacao: { min: 55, ideal: 70 },
  /** % de quem recebeu a simulação e aceitou enviar documentos. */
  aceite: { min: 50, ideal: 65 },
  /** % de quem aceitou e mandou o primeiro documento. */
  primeiroDocumento: { min: 50, ideal: 70 },
  // Daqui para a frente (30/11/2026, pedido do Murillo: a faixa ia só até o 1º documento) ainda não há
  // base: metas de partida, para reavaliar quando houver pelo menos 30 leads em cada estação.
  /** % de quem mandou o primeiro documento e completou todos. */
  documentosCompletos: { min: 50, ideal: 70 },
  /** % de quem completou os documentos e teve o crédito aprovado pelo correspondente. */
  creditoAprovado: { min: 50, ideal: 70 },
  // 07/12/2026: a visita voltou para o caminho, com em negociação antes da venda. Metas de partida.
  /** % de quem teve o crédito aprovado e agendou a visita. */
  visitaAgendada: { min: 60, ideal: 80 },
  /** % de quem agendou e visitou. */
  visitaFeita: { min: 60, ideal: 80 },
  /** % de quem visitou e entrou em negociação. */
  negociacao: { min: 50, ideal: 70 },
  /** % de quem negociou e assinou o contrato. */
  venda: { min: 30, ideal: 50 },
  /** % das visitas com hora marcada em que o lead compareceu: compareceu ÷ (compareceu + faltas). Meta de partida. */
  comparecimento: { min: 60, ideal: 80 },
} as const;

/** Faixas de renda da família, as mesmas do quadro do agente. */
export const FAIXAS_RENDA: { chave: string; rotulo: string; de: number; ate: number }[] = [
  { chave: "ate_3500", rotulo: "até R$ 3.500", de: 0, ate: 3500 },
  { chave: "3500_6500", rotulo: "R$ 3.500 a 6.500", de: 3500, ate: 6500 },
  { chave: "6500_8000", rotulo: "R$ 6.500 a 8.000", de: 6500, ate: 8000 },
  { chave: "8000_13000", rotulo: "R$ 8.000 a 13.000", de: 8000, ate: 13001 },
  { chave: "acima_13000", rotulo: "acima de R$ 13.000", de: 13001, ate: Infinity },
];

export const ROTULO_ORIGEM: Record<OrigemEsteira, string> = {
  formulario: "Formulário",
  whatsapp: "WhatsApp",
  indicacao: "Indicação",
  sem_origem: "Sem origem",
};

export const ROTULO_MIDIA_TOQUE: Record<MidiaToque, string> = {
  texto: "Texto",
  audio_corretor: "Áudio do Vinícius",
  video_corretor: "Vídeo do Vinícius",
  audio_retomada: "Áudio de retomada",
};
export const ORDEM_MIDIA_TOQUE: MidiaToque[] = ["texto", "audio_corretor", "video_corretor", "audio_retomada"];

/** Ordem das situações na tabela: a do caminho do lead. */
export const ORDEM_SITUACAO_LEMBRETE = ["nunca_respondeu", "perguntas", "simulacao", "primeiro_documento", "documentos", "programado"];

export const ROTULO_SITUACAO_LEMBRETE: Record<string, string> = {
  nunca_respondeu: "Não respondeu à abertura",
  perguntas: "Parou nas perguntas",
  simulacao: "Recebeu a simulação",
  primeiro_documento: "Aceitou e não mandou documento",
  documentos: "Parou no meio dos documentos",
  programado: "Pediu para chamar depois",
};

export type FiltrosEsteira = {
  origem: OrigemEsteira | "";
  anuncio: string;
  renda: string; // chave de FAIXAS_RENDA, "nao_disse" ou ""
  fase: FaseEsteira | "";
  situacao: "" | "esteira" | "corretor" | "saiu";
};

export const FILTROS_VAZIOS: FiltrosEsteira = { origem: "", anuncio: "", renda: "", fase: "", situacao: "" };

// ── Retarget (14/12/2026) ───────────────────────────────────────────────────
// Quem já é lead e voltou pelo anúncio de retomada. O lead que volta é antigo e
// não entra como lead novo na esteira; o Core manda as voltas numa lista
// própria, filtrada pelo dia da volta (src/lib/mcmv/retarget-regra.ts do Core).

export type RetomadaEsteira = {
  id: string;
  nome: string | null;
  telefone_final: string;
  /** Quando o lead chegou pela primeira vez. */
  criado_em: string;
  /** Primeira volta pelo anúncio no período. */
  voltou_em: string;
  voltas: number;
  /** Como a volta foi reconhecida: cartão do anúncio ou mensagem pronta. */
  por: "anuncio" | "mensagem";
  anuncio_id: string | null;
  horas_parado: number | null;
  /** enviada = boas-vindas da etapa; sem_texto = a etapa não tinha o que dizer; nao = com o Vini, encerrado ou parado há menos de 12 h. */
  boas_vindas: "enviada" | "sem_texto" | "nao";
  etapa_ao_voltar: string | null;
  etapa_agora: string | null;
  docs_ao_voltar: number;
  docs_depois: number;
  docs_total: number;
  completos_antes: boolean;
  /** Completou a documentação depois da volta (o MQL recuperado). */
  completos_depois: boolean;
  completos_depois_em: string | null;
  aprovado_depois: boolean;
  visita_depois: boolean;
  /** Mensagens do lead da volta em diante (1 = só tocou no anúncio). */
  mensagens_depois: number;
  estacoes: boolean[];
};

/** Nome da coluna do quadro para cada etapa do Core. */
export const ROTULO_ETAPA: Record<string, string> = {
  E0_entrada: "Entrada",
  E1_qualificacao: "Qualificação",
  E2_simulacao: "Simulação",
  E3_documentos: "Documentos",
  E4_analise: "Análise de crédito",
  E5b_pendencia: "Pendência de documentos",
  E5c_pendencia_financeira: "Pendência financeira",
  E5_aprovado: "Aprovado",
  E6_visita: "Visita feita",
  E7_negociacao: "Em negociação",
  E8_venda: "Venda",
  vini: "Com o Vini",
  encerrada: "Encerrada",
};
