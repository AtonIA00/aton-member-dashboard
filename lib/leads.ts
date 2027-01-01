import "server-only";
import { getSupabaseAdmin } from "./supabase/server";
import { classify, GRUPO_LABEL, posAtendimento } from "./classify";
import {
  hojeEmBrasilia,
  previousRange,
  type DateRange,
  type PeriodKey,
} from "./period";
import {
  applyFilters,
  computeDimensions,
  dropInvalidFilters,
  type Dimensions,
  type Filters,
} from "./filters";
import { getCampanhaPorAnuncio, getEntradaPorAnuncio } from "./meta-ads";
import {
  buildAllCharts,
  buildMonthlyEvolution,
  type ChartsData,
  type MonthlyEvolutionPoint,
} from "./charts";
import { computeDelta, type Delta } from "./deltas";
import { getExcludedLeadIds } from "./lead-exclusions";
import { getRecursosAssinante, type QuemRecebe } from "./access";
import { atendimentoDoLead } from "./filters";
import { chegouAo, resumirPerdas, type PerdaEtapa } from "./marcos";

/** Telefone comparável: DDD + 8 últimos dígitos. Ignora o 55 e o nono
 *  dígito, que o CRM grava às vezes sim, às vezes não, para o mesmo número. */
export function chaveTelefone(t: string | null | undefined): string | null {
  let d = (t ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

// Linha crua da terrace360_leads_atonhub — apenas as colunas que o dashboard
// consome. Demais colunas (probabilidade_avanco, dia_hora_semana, cliente,
// titulo_campanha) são ignoradas — não usadas até M5.
export type LeadRow = {
  id: number;
  data: string | null; // timestamptz ISO
  nome_lead: string | null;
  etapa_funil: string | null;
  resumo_conversa: string | null;
  telefone: string | null;
  ddd_lead: string | null;
  nome_campanha: string | null;
  id_anuncio: string | null;
  mql: string | null; // 'sim' | 'não' | null
  canal_campanha: string | null;
  cidade_campanha: string | null;
  estado_campanha: string | null;
  /** 'flavia' | 'direto' | null — só a WDS grava (28/10/2026). Opcional
   *  porque outras leituras de LeadRow não selecionam a coluna. */
  atendimento_modo?: string | null;
  /** Marcos do funil gravados pelo gatilho do CRM (11/11/2026), nunca
   *  apagados. Ver lib/marcos.ts. Opcionais pelo mesmo motivo do acima. */
  agendado_em?: string | null;
  reuniao_em?: string | null;
  venda_em?: string | null;
  perdido_em?: string | null;
  perda_etapa?: string | null;
  perda_motivo?: string | null;
};

export type Kpis = {
  total: number;
  interagiram: number;
  pctInteracao: number;
  mqlSim: number;
  /** mqlSim / total. Denominador é o TOTAL (não só os classificados): leads
   *  sem `mql` preenchido contam como não-MQL. Logo a taxa é um PISO — pode
   *  subir se a classificação for completada. Ver mqlSemClassificacao. */
  mqlRate: number;
  /** MQL "sim" ENTRE QUEM INTERAGIU (exclui quem ficou em "Novo Lead").
   *  Mede coisa diferente da mqlRate: aproveitamento da conversa, não do
   *  tráfego. Quem nunca respondeu é problema de criativo e de canal; quem
   *  respondeu e não chegou a qualificado é problema de abordagem. Este é o
   *  número que o assinante consegue agir em cima, por isso virou o valor
   *  em destaque do card. */
  mqlSimInteragiram: number;
  /** mqlSimInteragiram / interagiram. */
  mqlRateInteragiram: number;
  /** Leads com `mql` vazio/null no recorte. Era crônico (47-62%/mês até
   *  jul/2026) até o cron do SOL passar a preencher o que a AI task da UChat
   *  deixava em branco. Segue exposto na UI porque assinante novo ainda pode
   *  entrar com a classificação atrasada, e aí a mqlRate vira piso, não taxa. */
  mqlSemClassificacao: number;
  agendadoPlus: number;
  pctAgendamento: number;
  /** Pós-atendimento (só existe para quem registra visita e venda). Cumulativo:
   *  visitas inclui quem já está em "Vendido". */
  visitas: number;
  vendas: number;
  anunciosAtivos: number;
  campanhasAtivas: number;
};

export type FunnelStep = { label: string; count: number; pctOfTotal: number };

export type AdsPerfRow = {
  rank: number;
  idAnuncio: string;
  agendados: number;
  /** MQL "sim" absolutos do anúncio (pro cruzamento custo/MQL com Meta Ads). */
  mqlSim: number;
  pctAgendamento: number;
  pctMql: number;
  pctInteracao: number;
  total: number;
  isUnknownId: boolean;
  /** Linha "Origem não identificada": vai por último na tabela e no export. */
  naoIdentificada?: boolean;
  /** Deltas vs. período anterior — igual aos KPIs. Ausentes no "Todo período".
   *  Os de % só existem quando o anúncio também teve leads no período anterior
   *  (senão não há taxa comparável). */
  totalDelta?: Delta;
  pctAgendamentoDelta?: Delta;
  pctMqlDelta?: Delta;
  pctInteracaoDelta?: Delta;
};

export type Deltas = {
  total: Delta;
  pctInteracao: Delta;
  mqlRate: Delta;
  /** Delta do valor em destaque do card de MQL. Separado do mqlRate: os dois
   *  aparecem no mesmo card e podem andar em direções opostas (o total sobe
   *  porque entrou mais lead, o aproveitamento cai). */
  mqlRateInteragiram: Delta;
  agendadoPlus: Delta;
  /** Delta da TAXA de conversão. Existe desde que o card de Convertido passou
   *  a destacar a taxa, e não a contagem: variação de contagem embaixo de uma
   *  taxa seria lida como se a taxa tivesse mudado aquilo. */
  pctAgendamento: Delta;
  anunciosAtivos: Delta;
  campanhasAtivas: Delta;
};

export type DashboardData = {
  workspaceId: string;
  range: DateRange;
  /** Período anterior derivado (M8). null = "Todo período" ou sem referência. */
  previousRange: DateRange | null;
  /** Filtros efetivamente aplicados (depois de drop dos inválidos). */
  filters: Filters;
  /** Dimensões disponíveis no recorte do período (ANTES dos filtros). */
  dimensions: Dimensions;
  kpis: Kpis;
  /** O assinante registra visita e venda (algum lead em "Visita Feita" ou
   *  "Vendido" nos últimos 12 meses). Decide se o bloco de pós-atendimento e
   *  as etapas extras do funil aparecem. Olha 12 meses e não o período: quem
   *  registra, registra; período sem venda mostra zero, não esconde o bloco. */
  temPosAtendimento: boolean;
  /** KPIs do período anterior (M8). null quando previousRange=null. */
  kpisPrevious: Kpis | null;
  /** Deltas atual vs anterior por KPI (M8). null quando previousRange=null. */
  deltas: Deltas | null;
  funnel: FunnelStep[];
  adsPerformance: AdsPerfRow[];
  /** Dados pros charts. monthlyEvolution (M8) é independente de filtros. */
  charts: ChartsData & { monthlyEvolution: MonthlyEvolutionPoint[] };
  leads: LeadRow[];
  fetchedAt: string;
  fetchMs: number;
  /** Quantos leads o período tem no total (ignora filtros) — útil pra UI. */
  totalNoPeriodo: number;
  /** Assinante separa KPIs por quem atendeu (WDS). Quando true, `kpis`,
   *  `kpisPrevious` e `deltas` são SÓ dos leads da Flávia: quem foi direto ao
   *  corretor não teve conversa e derrubaria interação e MQL. O `funnel`
   *  segue o legado; a tela troca pelo funil até o CV. */
  separarAtendimentoModo: boolean;
  /** KPIs de TODOS os leads do recorte, mesmo separando por modo. É o que a
   *  tabela de anúncios usa: o investimento pagou os leads diretos também, e
   *  o CPL só da Flávia sairia inflado. Igual a `kpis` quando não separa. */
  kpisTodos: Kpis;
  /** Funil até a venda sem o rótulo "Convertido" (Launch e Portovelas):
   *  Agendamentos, Reunião acontecida e Venda no strip, no funil e na tabela. */
  funilReuniao: boolean;
  /** Só qualifica (iGUi): funil Leads, Interação, Qualificados. */
  funilQualifica: boolean;
  /** Só qualifica: quem recebe o lead passado (consultora, consultor ou corretor). */
  quemRecebe: QuemRecebe;
  /** Perdas do recorte por etapa e motivo (marcos do CRM). null fora do
   *  funil até a venda. */
  perdas: PerdaEtapa[] | null;
};

// Cache em memória do FETCH BASE (leads do período, sem filtros). Filters
// são aplicados sobre o resultado in-memory — zero round-trip DB extra.
type CacheEntry = { ts: number; leads: LeadRow[]; fetchMs: number };
const cache = new Map<string, CacheEntry>();
const TTL_MS = 60_000;

function cacheKey(workspaceId: string, range: DateRange): string {
  return `${workspaceId}|${range.from ?? ""}|${range.to ?? ""}`;
}

/** Invalida o cache base de um workspace (todas as janelas). Chamar após uma
 *  escrita (edição de status/mql) pra o próximo fetch refletir na hora. */
export function invalidateLeadsCache(workspaceId: string): void {
  const prefix = `${workspaceId}|`;
  for (const k of cache.keys()) {
    if (k.startsWith(prefix)) cache.delete(k);
  }
}

async function fetchBaseLeads(
  workspaceId: string,
  range: DateRange,
): Promise<{ leads: LeadRow[]; fetchMs: number; fromCache: boolean }> {
  const key = cacheKey(workspaceId, range);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.ts < TTL_MS) {
    return { leads: hit.leads, fetchMs: hit.fetchMs, fromCache: true };
  }

  const supabase = getSupabaseAdmin();
  const t0 = Date.now();

  // PostgREST do Supabase tem hard cap em `db-max-rows` (1000 por default).
  // Solução: paginar do client em chunks de 1000 — Cleide (1818) → 2 round-trips.
  // Documentado no FRAMEWORK.md §4.
  const PAGE = 1000;
  const HARD_CAP = 10_000;
  let allLeads: LeadRow[] = [];
  let offset = 0;

  while (offset < HARD_CAP) {
    let q = supabase
      .from("terrace360_leads_atonhub")
      .select(
        "id, data, nome_lead, etapa_funil, resumo_conversa, telefone, ddd_lead, nome_campanha, id_anuncio, mql, canal_campanha, cidade_campanha, estado_campanha, atendimento_modo, agendado_em, reuniao_em, venda_em, perdido_em, perda_etapa, perda_motivo",
      )
      .eq("id_workspace_responsavel", workspaceId)
      .order("data", { ascending: false })
      .range(offset, offset + PAGE - 1);

    if (range.from) q = q.gte("data", `${range.from}T00:00:00Z`);
    if (range.to) q = q.lte("data", `${range.to}T23:59:59.999Z`);

    const { data, error } = await q;
    if (error) {
      console.error("[leads] supabase error", {
        workspaceId,
        offset,
        code: error.code,
        message: error.message,
      });
      throw new Error("Falha ao buscar leads do workspace");
    }
    const chunk = (data ?? []) as LeadRow[];
    allLeads = allLeads.concat(chunk);
    if (chunk.length < PAGE) break;
    offset += PAGE;
  }

  const fetchMs = Date.now() - t0;
  cache.set(key, { ts: now, leads: allLeads, fetchMs });

  // GC oportunista — evita Map crescer indefinidamente.
  if (cache.size > 200) {
    for (const [k, v] of cache) {
      if (now - v.ts >= TTL_MS) cache.delete(k);
    }
  }

  return { leads: allLeads, fetchMs, fromCache: false };
}

/**
 * Filtra leads in-memory pelo range (inclusive ambos os limites).
 * Helper interno usado quando o fetch é expandido pra cobrir current+previous.
 *
 * Comparação por PORÇÃO DE DATA (YYYY-MM-DD), não por string ISO completa.
 *
 * Por quê: o PostgREST devolve `data` como ISO com offset explícito
 * ("2026-06-15T00:00:00+00:00"), enquanto uma borda construída como
 * "2026-06-15T00:00:00Z" usa sufixo Z. Comparar essas strings inteiras
 * quebra: no caractere do offset, '+' (43) < 'Z' (90), então
 * "...00:00+00:00" < "...00:00Z" é TRUE — e TODO lead de meia-noite UTC
 * era descartado da borda `from` do próprio dia. Resultado observado:
 * "Hoje" mostrava 0 leads mesmo com leads datados de hoje (o fetch no DB
 * pegava, o re-filtro em memória derrubava). Ranges multi-dia só perdiam
 * os leads do dia-borda (undercount silencioso).
 *
 * `data` é semanticamente uma data (sempre meia-noite UTC), então comparar
 * só os 10 primeiros chars contra range.from/to (YYYY-MM-DD) é robusto e
 * livre de ambiguidade de formato/timezone — mesma convenção que
 * buildDailyVolume/buildMonthlyEvolution já usam.
 */
function leadsInRange(leads: LeadRow[], range: DateRange): LeadRow[] {
  if (!range.from && !range.to) return leads;
  return leads.filter((l) => {
    if (!l.data) return false;
    const day = l.data.slice(0, 10); // "YYYY-MM-DD" em UTC
    if (range.from && day < range.from) return false;
    if (range.to && day > range.to) return false;
    return true;
  });
}

/**
 * Computa o union range cobrindo current ∪ previous pra fazer 1 fetch só.
 * Se previous é null → retorna current.
 */
function unionRange(current: DateRange, previous: DateRange | null): DateRange {
  if (!previous) return current;
  // "Todo período" + previous (não acontece pelo design, mas defensivo).
  if (!current.from || !current.to) return current;
  const from = previous.from && previous.from < current.from ? previous.from : current.from;
  const to = previous.to && previous.to > current.to ? previous.to : current.to;
  return { from, to };
}

/**
 * Agrega o dashboard do workspace.
 *
 * Computa em paralelo:
 * 1. Fetch base expandido cobrindo current ∪ previous (1 round-trip cacheado).
 *    Filters aplicados em memória pra cada janela.
 * 2. Fetch separado dos últimos 12 meses (ignora filtros — chart de
 *    trajetória do workspace inteiro). Cacheado independente.
 *
 * Resultado: kpis (current), kpisPrevious, deltas (current vs previous),
 * charts existentes (sobre current), monthlyEvolution (sobre 12 meses sem
 * filtro).
 */
export async function getDashboardData(
  workspaceId: string,
  range: DateRange,
  filtersIn: Filters = {},
  periodKey?: PeriodKey,
): Promise<DashboardData> {
  const prev = previousRange(range, periodKey);
  const expanded = unionRange(range, prev);

  // 12 meses corridos pro MonthlyEvolutionChart — independente do range
  // selecionado e dos filtros. Esse chart mostra a trajetória do workspace
  // inteiro, é a "vista panorâmica" do produto.
  const now = new Date(`${hojeEmBrasilia()}T00:00:00Z`); // o dia de Brasília
  const twelveMoStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
  );
  const twelveMoRange: DateRange = {
    from: `${twelveMoStart.getUTCFullYear()}-${String(
      twelveMoStart.getUTCMonth() + 1,
    ).padStart(2, "0")}-01`,
    to: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(
      2,
      "0",
    )}-${String(now.getUTCDate()).padStart(2, "0")}`,
  };

  // Os 2 fetches + a lista de exclusões são independentes — paralelizar.
  // Recursos do assinante lidos aqui, e não passados por quem chama, para o
  // dash, a API e as tools do TON verem os mesmos números.
  const [baseExpanded, twelveMo, excludedIds, recursos] = await Promise.all([
    fetchBaseLeads(workspaceId, expanded),
    fetchBaseLeads(workspaceId, twelveMoRange),
    getExcludedLeadIds(workspaceId),
    getRecursosAssinante(workspaceId),
  ]);
  const separarModo = recursos.separarAtendimentoModo;
  const telefonesTeste = new Set(
    recursos.telefonesTeste.map(chaveTelefone).filter((t): t is string => t !== null),
  );

  // Campanha REAL da Meta, pelo anúncio do lead (21/10/2026): o fluxo grava
  // em nome_campanha um rótulo fixo do assinante ("EMIVE" em todos os leads),
  // e o filtro, os gráficos, a tabela e o export não separavam campanhas.
  // Troca o nome antes de qualquer cálculo, só da leitura (o CRM não muda).
  // Lead sem anúncio, ou com anúncio fora da conta/campanha excluída,
  // mantém o nome_campanha que veio.
  const idsTodos = [
    ...new Set(
      [...baseExpanded.leads, ...twelveMo.leads]
        .map((l) => (l.id_anuncio ?? "").trim())
        .filter((s) => s !== ""),
    ),
  ];
  const campanhaPorAnuncio = idsTodos.length
    ? await getCampanhaPorAnuncio(workspaceId, idsTodos).catch(() => null)
    : null;
  const comCampanha = (l: LeadRow): LeadRow => {
    const nome = campanhaPorAnuncio?.get((l.id_anuncio ?? "").trim());
    return nome ? { ...l, nome_campanha: nome } : l;
  };

  // Leads marcados como teste somem de TUDO (KPIs, funil, ads, charts, tabela,
  // export, tools do TON). Filtro aplicado uma vez, antes de qualquer cálculo.
  // Telefones de teste do assinante (wa_member_dashboard_access.telefones_teste)
  // têm o mesmo efeito, sem precisar marcar lead a lead a cada teste.
  const ehTeste = (l: LeadRow) =>
    excludedIds.has(l.id) ||
    (telefonesTeste.size > 0 && telefonesTeste.has(chaveTelefone(l.telefone) ?? ""));
  const base = baseExpanded.leads.filter((l) => !ehTeste(l)).map(comCampanha);
  const twelveMoLeads = twelveMo.leads.filter((l) => !ehTeste(l)).map(comCampanha);
  const currentLeadsAll = leadsInRange(base, range);
  const previousLeadsAll = prev ? leadsInRange(base, prev) : [];

  // Porta de entrada do lead (formulário da Meta / formulário no WhatsApp /
  // conversa direta). Vem do ANÚNCIO, não de coluna do lead, então precisa
  // estar pronta ANTES de dimensões e filtros. Cache por anúncio de 6h: em
  // regime não custa chamada; só anúncio novo. null = sem Meta vinculada, e
  // aí o seletor nem aparece.
  const idsAnuncio = [
    ...new Set(
      currentLeadsAll.map((l) => (l.id_anuncio ?? "").trim()).filter((s) => s !== ""),
    ),
  ];
  const entradaPorAnuncio = idsAnuncio.length
    ? await getEntradaPorAnuncio(workspaceId, idsAnuncio).catch((e) => {
        console.error("[dashboard] entrada por anúncio falhou (seguindo sem o filtro)", {
          workspaceId,
          error: e instanceof Error ? e.message : String(e),
        });
        return null;
      })
    : null;

  // Dimensões e filtros derivam SEMPRE do recorte CURRENT (mais útil pra UI).
  const dimensions = computeDimensions(currentLeadsAll, entradaPorAnuncio, separarModo);
  const filters = dropInvalidFilters(filtersIn, dimensions, workspaceId);

  // Aplica filtros aos DOIS recortes — comparativo é "mesma lente filtrada
  // em janelas temporais diferentes" (decisão M8).
  const currentFiltered = applyFilters(currentLeadsAll, filters, entradaPorAnuncio);
  const previousFiltered = prev
    ? applyFilters(previousLeadsAll, filters, entradaPorAnuncio)
    : [];

  // Interação, MQL e convertido medem a CONVERSA. Separando por modo, só os
  // leads da Flávia entram; os diretos ganham bloco próprio na tela.
  const soFlavia = (ls: LeadRow[]) =>
    separarModo ? ls.filter((l) => atendimentoDoLead(l) === "flavia") : ls;
  const comDatas = recursos.funilReuniao;
  const kpis = computeKpis(soFlavia(currentFiltered), comDatas);
  const temPosAtendimento = twelveMoLeads.some((l) => posAtendimento(l.etapa_funil) !== null);
  const kpisPrevious = prev ? computeKpis(soFlavia(previousFiltered), comDatas) : null;
  const deltas: Deltas | null = kpisPrevious
    ? {
        total: computeDelta(kpis.total, kpisPrevious.total, {
          kind: "count",
          orientation: "higher_is_better",
        }),
        pctInteracao: computeDelta(kpis.pctInteracao, kpisPrevious.pctInteracao, {
          kind: "percent",
          orientation: "higher_is_better",
        }),
        mqlRate: computeDelta(kpis.mqlRate, kpisPrevious.mqlRate, {
          kind: "percent",
          orientation: "higher_is_better",
        }),
        mqlRateInteragiram: computeDelta(
          kpis.mqlRateInteragiram,
          kpisPrevious.mqlRateInteragiram,
          { kind: "percent", orientation: "higher_is_better" },
        ),
        agendadoPlus: computeDelta(kpis.agendadoPlus, kpisPrevious.agendadoPlus, {
          kind: "count",
          orientation: "higher_is_better",
        }),
        pctAgendamento: computeDelta(kpis.pctAgendamento, kpisPrevious.pctAgendamento, {
          kind: "percent",
          orientation: "higher_is_better",
        }),
        anunciosAtivos: computeDelta(
          kpis.anunciosAtivos,
          kpisPrevious.anunciosAtivos,
          { kind: "count", orientation: "neutral" },
        ),
        campanhasAtivas: computeDelta(
          kpis.campanhasAtivas,
          kpisPrevious.campanhasAtivas,
          { kind: "count", orientation: "neutral" },
        ),
      }
    : null;

  // Performance por anúncio + comparativo por anúncio (Total vs período anterior).
  const adsCurrent = computeAdsPerformance(currentFiltered, comDatas);
  const adsPerformance = prev
    ? attachAdsPerfDeltas(adsCurrent, computeAdsPerformance(previousFiltered, comDatas))
    : adsCurrent;

  return {
    workspaceId,
    range,
    previousRange: prev,
    filters,
    dimensions,
    kpis,
    kpisPrevious,
    deltas,
    temPosAtendimento,
    funnel: recursos.funilQualifica
      ? computeFunnelQualifica(currentFiltered)
      : recursos.funilReuniao
      ? computeFunnelReuniao(currentFiltered)
      : computeFunnel(currentFiltered, temPosAtendimento),
    adsPerformance,
    charts: {
      ...buildAllCharts(currentFiltered),
      // MonthlyEvolution: dos 12 meses, SEM filtros aplicados (trajetória
      // do workspace inteiro — decisão M8 pendência B). Já sem os leads de teste.
      monthlyEvolution: buildMonthlyEvolution(twelveMoLeads),
    },
    leads: currentFiltered,
    fetchedAt: new Date().toISOString(),
    fetchMs: baseExpanded.fetchMs + twelveMo.fetchMs,
    totalNoPeriodo: currentLeadsAll.length,
    separarAtendimentoModo: separarModo,
    kpisTodos: separarModo ? computeKpis(currentFiltered, comDatas) : kpis,
    funilReuniao: recursos.funilReuniao,
    funilQualifica: recursos.funilQualifica,
    quemRecebe: recursos.quemRecebe,
    perdas: recursos.funilReuniao ? resumirPerdas(currentFiltered) : null,
  };
}

/** comDatas: agendamento, reunião e venda pelos marcos gravados (funil até a
 *  venda). Sem isso, pela etapa atual, como sempre foi. */
export function computeKpis(leads: LeadRow[], comDatas = false): Kpis {
  const total = leads.length;
  let novos = 0;
  let mqlSim = 0;
  let mqlSimInteragiram = 0;
  let mqlSemClassificacao = 0;
  let agendadoPlus = 0;
  let visitas = 0;
  let vendas = 0;
  const anuncios = new Set<string>();
  const campanhas = new Set<string>();

  for (const l of leads) {
    const g = classify(l.etapa_funil);
    if (g === "Novo") novos++;
    if (chegouAo(l, "agendado", comDatas)) agendadoPlus++;
    if (chegouAo(l, "reuniao", comDatas)) visitas++;
    if (chegouAo(l, "venda", comDatas)) vendas++;
    const mqlRaw = (l.mql ?? "").trim();
    if (mqlRaw === "") mqlSemClassificacao++;
    if (mqlRaw.toLowerCase() === "sim") {
      mqlSim++;
      // Contado à parte, e não como mqlSim/interagiram na divisão, porque
      // existe lead com mql="sim" que nunca saiu de "Novo Lead" no funil.
      // Dividir o mqlSim cheio pelos que interagiram passaria de 100%.
      if (g !== "Novo") mqlSimInteragiram++;
    }
    if (l.id_anuncio && l.id_anuncio.trim()) anuncios.add(l.id_anuncio.trim());
    if (l.nome_campanha && l.nome_campanha.trim()) campanhas.add(l.nome_campanha.trim());
  }

  const interagiram = total - novos;
  const safeDiv = (a: number, b: number) => (b > 0 ? a / b : 0);

  return {
    total,
    interagiram,
    pctInteracao: safeDiv(interagiram, total),
    mqlSim,
    mqlRate: safeDiv(mqlSim, total),
    mqlSimInteragiram,
    mqlRateInteragiram: safeDiv(mqlSimInteragiram, interagiram),
    mqlSemClassificacao,
    agendadoPlus,
    pctAgendamento: safeDiv(agendadoPlus, total),
    visitas,
    vendas,
    anunciosAtivos: anuncios.size,
    campanhasAtivas: campanhas.size,
  };
}

export function computeFunnel(leads: LeadRow[], comPosAtendimento = false, comDatas = false): FunnelStep[] {
  const total = leads.length;
  let novos = 0;
  let mqlSim = 0;
  let agendadoPlus = 0;
  let visitas = 0;
  let vendas = 0;
  for (const l of leads) {
    const g = classify(l.etapa_funil);
    if (g === "Novo") novos++;
    if (chegouAo(l, "agendado", comDatas)) agendadoPlus++;
    if (chegouAo(l, "reuniao", comDatas)) visitas++;
    if (chegouAo(l, "venda", comDatas)) vendas++;
    if ((l.mql ?? "").toLowerCase().trim() === "sim") mqlSim++;
  }
  const interagiram = total - novos;
  const pct = (n: number) => (total > 0 ? n / total : 0);

  return [
    { label: "Leads Totais", count: total, pctOfTotal: 1 },
    { label: "Interagiram", count: interagiram, pctOfTotal: pct(interagiram) },
    // Trava visual (decisão do Murillo, 01/10/2026): o funil nunca mostra MQL
    // maior que Interagiram, o que seria impossível na leitura de funil. Só o
    // funil: os outros números seguem contando mql="sim" como antes.
    // A diferença existe por dois motivos verificados conversa a conversa:
    // classificador da UChat marcando "sim" em quem nunca escreveu (corrigido
    // na fonte) e fluxos que não movem a etapa de quem conversou, deixando
    // MQL legítimo parado em "Novo Lead". Por isso a trava e não uma regra
    // que exclua todo MQL em "Novo Lead".
    { label: "MQL Sim", count: Math.min(mqlSim, interagiram), pctOfTotal: pct(Math.min(mqlSim, interagiram)) },
    { label: GRUPO_LABEL["Agendado+"], count: agendadoPlus, pctOfTotal: pct(agendadoPlus) },
    ...(comPosAtendimento
      ? [
          { label: "Visita feita", count: visitas, pctOfTotal: pct(visitas) },
          { label: "Vendido", count: vendas, pctOfTotal: pct(vendas) },
        ]
      : []),
  ];
}

/** Mesmo funil com pós-atendimento, nos nomes do funil até a venda (Launch e
 *  Portovelas, 11/11/2026): o Convertido vira Agendamentos, a visita ou
 *  videochamada vira Reunião acontecida. Sem Proposta, por decisão do Murillo.
 *  Cumulativo pela etapa atual: o lead que fez a reunião e depois foi para
 *  "Não se interessou" sai da reunião, porque etapa_funil é sobrescrita. */
export function computeFunnelReuniao(leads: LeadRow[]): FunnelStep[] {
  const rotulos = ["Leads", "Interação", "MQL", "Agendamentos", "Reunião acontecida", "Venda"];
  return computeFunnel(leads, true, true).map((s, i) => ({ ...s, label: rotulos[i] ?? s.label }));
}

/** Só qualifica (iGUi, 17/12/2026): a IA faz as perguntas e passa à
 *  consultora; o passado é o qualificado. Sem o degrau de MQL (seria um
 *  segundo "qualificado") e sem pós-atendimento. */
export function computeFunnelQualifica(leads: LeadRow[]): FunnelStep[] {
  const [total, interagiram, , passados] = computeFunnel(leads, false, false);
  return [
    { ...total, label: "Leads" },
    { ...interagiram, label: "Interação" },
    { ...passados, label: "Qualificados" },
  ];
}

/** Origem de um lead que não veio de anúncio rastreado. Medido em 07/10/2026,
 *  90 dias: canal_campanha nesses leads só aparece como "site" (175) ou vazio
 *  (1.991); nenhum lead de anúncio sem ID. */
function origemSemAnuncio(canal: string | null | undefined): { chave: string; rotulo: string } {
  if ((canal ?? "").trim().toLowerCase() === "site") {
    return { chave: "origem_site", rotulo: "Site (formulário)" };
  }
  return { chave: "origem_nao_identificada", rotulo: "Origem não identificada" };
}

export function computeAdsPerformance(leads: LeadRow[], comDatas = false): AdsPerfRow[] {
  type Bucket = {
    idAnuncio: string;
    isUnknownId: boolean;
    naoIdentificada: boolean;
    total: number;
    agendados: number;
    mqlSim: number;
    novos: number;
  };
  const map = new Map<string, Bucket>();

  for (const l of leads) {
    const raw = (l.id_anuncio ?? "").trim();
    const isUnknownId = !raw;
    // Lead sem anúncio é quebrado pela origem que o fluxo grava em
    // canal_campanha (pedido do Murillo, 07/10/2026: "Sem ID" o assinante não
    // entendia). Só o que o canal DIZ: canal "site" vira "Site (formulário)";
    // todo o resto, inclusive quem escreveu direto no WhatsApp, fica em
    // "Origem não identificada", porque sem anúncio e sem canal o dado não
    // distingue os dois. Nunca chutar "Site" pela falta de ID: um lead de
    // anúncio que perdeu o ID viraria site e o assinante concluiria errado.
    const origem = isUnknownId ? origemSemAnuncio(l.canal_campanha) : null;
    const key = origem ? `__${origem.chave}__` : raw;
    let b = map.get(key);
    if (!b) {
      b = {
        idAnuncio: origem ? origem.rotulo : raw,
        isUnknownId,
        naoIdentificada: origem?.chave === "origem_nao_identificada",
        total: 0,
        agendados: 0,
        mqlSim: 0,
        novos: 0,
      };
      map.set(key, b);
    }
    b.total++;
    const g = classify(l.etapa_funil);
    if (g === "Novo") b.novos++;
    if (chegouAo(l, "agendado", comDatas)) b.agendados++;
    if ((l.mql ?? "").toLowerCase().trim() === "sim") b.mqlSim++;
  }

  const rows: AdsPerfRow[] = [];
  for (const b of map.values()) {
    const interagiram = b.total - b.novos;
    const safeDiv = (a: number, c: number) => (c > 0 ? a / c : 0);
    rows.push({
      rank: 0,
      idAnuncio: b.idAnuncio,
      agendados: b.agendados,
      mqlSim: b.mqlSim,
      pctAgendamento: safeDiv(b.agendados, b.total),
      pctMql: safeDiv(b.mqlSim, b.total),
      pctInteracao: safeDiv(interagiram, b.total),
      total: b.total,
      isUnknownId: b.isUnknownId,
      naoIdentificada: b.naoIdentificada,
    });
  }

  // Origens conhecidas sem anúncio (site etc.) no topo, depois os anúncios,
  // e "Origem não identificada" por último (pedido do Murillo, 29/10/2026).
  // Dentro de cada faixa, pelo volume.
  const faixa = (r: AdsPerfRow) => (r.naoIdentificada ? 2 : r.isUnknownId ? 0 : 1);
  rows.sort((a, b) => faixa(a) - faixa(b) || b.total - a.total);

  let nextRank = 1;
  for (const r of rows) {
    if (!r.isUnknownId) r.rank = nextRank++;
  }

  return rows;
}

/**
 * Anexa a cada anúncio do período ATUAL os deltas vs. o período anterior,
 * casando por idAnuncio (mesma régua dos KPIs):
 * - Total: sempre (count, higher_is_better). Sem par no anterior → "novo".
 * - % Agendamento / MQL / Interação: só quando o anúncio TAMBÉM teve leads no
 *   anterior (senão não há taxa comparável) — percent (pp), higher_is_better.
 */
function attachAdsPerfDeltas(current: AdsPerfRow[], previous: AdsPerfRow[]): AdsPerfRow[] {
  const prevByAd = new Map<string, AdsPerfRow>();
  for (const p of previous) prevByAd.set(p.idAnuncio, p);
  const pctOpts = { kind: "percent" as const, orientation: "higher_is_better" as const };
  return current.map((r) => {
    const prev = prevByAd.get(r.idAnuncio);
    return {
      ...r,
      totalDelta: computeDelta(r.total, prev?.total ?? 0, {
        kind: "count",
        orientation: "higher_is_better",
      }),
      pctAgendamentoDelta: prev ? computeDelta(r.pctAgendamento, prev.pctAgendamento, pctOpts) : undefined,
      pctMqlDelta: prev ? computeDelta(r.pctMql, prev.pctMql, pctOpts) : undefined,
      pctInteracaoDelta: prev ? computeDelta(r.pctInteracao, prev.pctInteracao, pctOpts) : undefined,
    };
  });
}
