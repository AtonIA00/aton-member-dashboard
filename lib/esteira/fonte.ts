import "server-only";
import { hojeEmBrasilia, type DateRange } from "@/lib/period";
import type { LeadEsteira, RetomadaEsteira } from "./tipos";

// Esteira do Aton Launch — leitura dos leads no Aton Core.
//
// Servidor a servidor, pelo mesmo canal do TON e do retorno comercial
// (ATON_CORE_INTERNAL_URL + Bearer INTERNAL_SHARED_SECRET). O Core conhece o
// agente do MCMV e devolve um registro por lead com as estações por onde ele
// passou; aqui não há credencial do banco do Core.
//
// Qualquer falha (sem configuração, tempo esgotado, resposta fora do formato)
// devolve null, e a página cai no dashboard padrão: nunca mostra esteira vazia
// por erro.

const TEMPO_MAX_MS = 12_000;

/**
 * Workspaces que usam a esteira no lugar do dashboard padrão. Padrão: Aton
 * Launch (347131). MEMBER_DASHBOARD_ESTEIRA_WORKSPACES troca a lista (ids
 * separados por vírgula) e "off" desliga para todos, sem deploy de código.
 */
export function isEsteiraWorkspace(workspaceId: string): boolean {
  const cfg = process.env.MEMBER_DASHBOARD_ESTEIRA_WORKSPACES?.trim();
  if (cfg === "off") return false;
  const ids = (cfg || "347131").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(workspaceId);
}

export type EsteiraDoCore = {
  leads: LeadEsteira[];
  geradoEm: string;
  truncado: boolean;
  /** Quem voltou pelo anúncio de retomada no período (Core desde 14/12/2026; Core antigo = []). */
  retomadas: RetomadaEsteira[];
};

function leadValido(x: unknown): x is LeadEsteira {
  if (!x || typeof x !== "object") return false;
  const l = x as Record<string, unknown>;
  return typeof l.id === "string" && typeof l.criado_em === "string" && Array.isArray(l.estacoes) && Array.isArray(l.lembretes) && Array.isArray(l.latencias_ms);
}

function retomadaValida(x: unknown): x is RetomadaEsteira {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.voltou_em === "string" && typeof r.docs_depois === "number" && Array.isArray(r.estacoes);
}

export async function getEsteira(workspaceId: string, range: DateRange): Promise<EsteiraDoCore | null> {
  const base = process.env.ATON_CORE_INTERNAL_URL?.replace(/\/+$/, "");
  const segredo = process.env.INTERNAL_SHARED_SECRET;
  if (!base || !segredo) {
    console.warn("[esteira] canal com o Core não configurado; seguindo com o dashboard padrão", { workspaceId });
    return null;
  }
  const q = new URLSearchParams({ workspace: workspaceId });
  if (range.from) q.set("de", range.from);
  if (range.to) q.set("ate", range.to);
  try {
    const res = await fetch(`${base}/api/mcmv/quadro/interno/esteira?${q}`, {
      headers: { Authorization: `Bearer ${segredo}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TEMPO_MAX_MS),
    });
    if (!res.ok) {
      console.error("[esteira] Core respondeu com erro", { workspaceId, status: res.status });
      return null;
    }
    const j = (await res.json()) as { leads?: unknown; gerado_em?: unknown; truncado?: unknown; retomadas?: unknown };
    if (!Array.isArray(j.leads) || !j.leads.every(leadValido)) {
      console.error("[esteira] resposta do Core fora do formato", { workspaceId });
      return null;
    }
    // Retomadas fora do formato não derrubam a esteira: o painel do retarget fica vazio.
    const retomadas = Array.isArray(j.retomadas) ? j.retomadas.filter(retomadaValida) : [];
    return { leads: j.leads, geradoEm: typeof j.gerado_em === "string" ? j.gerado_em : new Date().toISOString(), truncado: j.truncado === true, retomadas };
  } catch (e) {
    console.error("[esteira] falha ao ler o Core", { workspaceId, error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/**
 * Quantos dias o período cobre até hoje (base da meta de leads por dia). "Todo período" conta do
 * primeiro lead até hoje.
 */
export function diasDoPeriodo(range: DateRange, leads: LeadEsteira[], agora: Date = new Date()): number {
  const hoje = hojeEmBrasilia(agora);
  const primeiro = leads.length ? hojeEmBrasilia(new Date(leads.reduce((m, l) => (l.criado_em < m ? l.criado_em : m), leads[0].criado_em))) : hoje;
  const de = range.from ?? primeiro;
  const ate = range.to && range.to < hoje ? range.to : hoje;
  const n = Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000) + 1;
  return Math.max(1, n);
}
