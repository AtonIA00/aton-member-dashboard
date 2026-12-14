// Painel do retarget do Aton Launch (14/12/2026): contas sobre as voltas pelo
// anúncio de retomada. Client-safe (sem 'use client' nem 'server-only').
//
// A volta vem do Core (o agente reconhece o lead antigo pelo cartão do anúncio
// ou pela mensagem pronta "retomar ... processo"); o gasto, o alcance e as
// conversas iniciadas vêm da Meta (getRetargetForWorkspace). O que importa é o
// que o lead fez DEPOIS de voltar: documento novo e documentação completa (o
// MQL recuperado), que se compara com o custo por MQL da captação.

import type { RetomadaEsteira } from "./tipos";

/**
 * O Core marca a volta por qualquer anúncio (o lead antigo que toca no cartão de um anúncio de captação também volta).
 * O painel do retarget conta só a volta pelos anúncios das campanhas de retarget, ou pela mensagem pronta de retomada.
 * Sem a lista de anúncios (Meta fora), não dá para separar: tudo fica no painel.
 */
export function separarVoltasDoRetarget(rs: RetomadaEsteira[], anuncioIds: string[] | null): { doRetarget: RetomadaEsteira[]; outros: RetomadaEsteira[] } {
  if (!anuncioIds) return { doRetarget: rs, outros: [] };
  const ids = new Set(anuncioIds);
  const doRetarget: RetomadaEsteira[] = [];
  const outros: RetomadaEsteira[] = [];
  for (const r of rs) (r.por === "mensagem" || (r.anuncio_id !== null && ids.has(r.anuncio_id)) ? doRetarget : outros).push(r);
  return { doRetarget, outros };
}

export type SituacaoDaVolta = "antes_dos_documentos" | "sem_documento" | "documentos_parciais" | "completos" | "fora_do_agente";

export const ORDEM_SITUACAO_VOLTA: SituacaoDaVolta[] = ["antes_dos_documentos", "sem_documento", "documentos_parciais", "completos", "fora_do_agente"];

export const ROTULO_SITUACAO_VOLTA: Record<SituacaoDaVolta, string> = {
  antes_dos_documentos: "Parou antes dos documentos",
  sem_documento: "Aceitou e não mandou documento",
  documentos_parciais: "Parou no meio dos documentos",
  completos: "Já estava com os documentos completos",
  fora_do_agente: "Com o Vini ou encerrada",
};

/** Onde o lead estava quando voltou. */
export function situacaoDaVolta(r: RetomadaEsteira): SituacaoDaVolta {
  const e = r.etapa_ao_voltar ?? "";
  if (e === "vini" || e === "encerrada") return "fora_do_agente";
  if (r.completos_antes) return "completos";
  if (e === "E3_documentos") return r.docs_ao_voltar > 0 ? "documentos_parciais" : "sem_documento";
  return "antes_dos_documentos";
}

export type ContagemVolta = {
  voltaram: number;
  /** Escreveram mais alguma coisa depois da mensagem da volta. */
  conversaram: number;
  /** Mandaram ao menos um documento novo depois da volta. */
  docNovo: number;
  /** Completaram a documentação depois da volta (MQL recuperado). */
  completos: number;
  aprovados: number;
  visitas: number;
};

export function contarVoltas(rs: RetomadaEsteira[]): ContagemVolta {
  return {
    voltaram: rs.length,
    conversaram: rs.filter((r) => r.mensagens_depois >= 2).length,
    docNovo: rs.filter((r) => r.docs_depois > 0).length,
    completos: rs.filter((r) => r.completos_depois).length,
    aprovados: rs.filter((r) => r.aprovado_depois).length,
    visitas: rs.filter((r) => r.visita_depois).length,
  };
}

export type LinhaSituacaoVolta = { situacao: SituacaoDaVolta } & ContagemVolta;

/** Uma linha por situação na volta (só as que têm alguém), na ordem do caminho. */
export function porSituacaoDaVolta(rs: RetomadaEsteira[]): LinhaSituacaoVolta[] {
  return ORDEM_SITUACAO_VOLTA.map((s) => ({ situacao: s, ...contarVoltas(rs.filter((r) => situacaoDaVolta(r) === s)) })).filter((l) => l.voltaram > 0);
}

/** O lado da Meta de um anúncio do retarget. */
export type GastoRetarget = { id: string; gasto: number; impressoes: number; conversas: number };

export type LinhaAnuncioRetarget = {
  /** Id do anúncio, ou "sem_anuncio" para a volta pela mensagem pronta sem o cartão. */
  id: string;
  gasto: number | null;
  impressoes: number | null;
  conversas: number | null;
} & ContagemVolta;

/**
 * Uma linha por anúncio: os da Meta primeiro (maior gasto antes), depois os que só o Core conhece (volta por
 * anúncio fora da campanha cadastrada) e, no fim, a volta pela mensagem pronta sem cartão.
 */
export function porAnuncioRetarget(rs: RetomadaEsteira[], gastos: GastoRetarget[]): LinhaAnuncioRetarget[] {
  const doAnuncio = (id: string | null) => rs.filter((r) => (r.anuncio_id ?? null) === id);
  const linhas: LinhaAnuncioRetarget[] = [...gastos]
    .sort((a, b) => b.gasto - a.gasto)
    .map((g) => ({ id: g.id, gasto: g.gasto, impressoes: g.impressoes, conversas: g.conversas, ...contarVoltas(doAnuncio(g.id)) }));
  const conhecidos = new Set(gastos.map((g) => g.id));
  const soDoCore = [...new Set(rs.map((r) => r.anuncio_id).filter((x): x is string => !!x && !conhecidos.has(x)))];
  for (const id of soDoCore) linhas.push({ id, gasto: null, impressoes: null, conversas: null, ...contarVoltas(doAnuncio(id)) });
  const semAnuncio = doAnuncio(null);
  if (semAnuncio.length) linhas.push({ id: "sem_anuncio", gasto: null, impressoes: null, conversas: null, ...contarVoltas(semAnuncio) });
  return linhas;
}
