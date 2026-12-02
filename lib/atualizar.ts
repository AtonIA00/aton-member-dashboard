import "server-only";
import { invalidarRecursos } from "./access";
import { invalidarCvLeads } from "./cv-leads";
import { invalidarGoogleAds } from "./google-ads";
import { invalidateLeadsCache } from "./leads";
import { invalidarMetaAds } from "./meta-ads";
import { invalidarRetornoComercial } from "./retorno-comercial/source";
import { invalidarTrisul, isTrisulWorkspace } from "./trisul";

// Botão "Atualizar" do dash (02/12/2026). Recarregar a tela não basta: o
// servidor guarda leads (1 min), CV (5 min), Meta, Google e retorno
// comercial (15 min), e o assinante veria o mesmo número achando que o botão
// não funciona. Aqui o guardado da workspace é descartado, e o render
// seguinte busca tudo de novo.
//
// Trava de 1 minuto por workspace: o acesso ao Meta é um só para todos os
// assinantes, e cliques em sequência poderiam estourar o limite de chamadas
// e derrubar o investimento de todos os dashs. Um container só (deploy com
// --replicas 1), então a memória limpa aqui é a que serve a página.

export const INTERVALO_ATUALIZAR_MS = 60_000;

const ultima = new Map<string, number>();

export type ResultadoAtualizar =
  | { ok: true }
  | { ok: false; esperarSegundos: number };

export function atualizarWorkspace(workspaceId: string): ResultadoAtualizar {
  const agora = Date.now();
  const antes = ultima.get(workspaceId);
  if (antes && agora - antes < INTERVALO_ATUALIZAR_MS) {
    return { ok: false, esperarSegundos: Math.ceil((INTERVALO_ATUALIZAR_MS - (agora - antes)) / 1000) };
  }
  ultima.set(workspaceId, agora);

  invalidateLeadsCache(workspaceId);
  invalidarRecursos(workspaceId);
  invalidarMetaAds(workspaceId);
  invalidarGoogleAds();
  invalidarCvLeads(workspaceId);
  invalidarRetornoComercial(workspaceId);
  if (isTrisulWorkspace(workspaceId)) invalidarTrisul();
  return { ok: true };
}
