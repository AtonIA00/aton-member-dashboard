import { PERIOD_LABEL, hojeEmBrasilia, resolvePeriod, type PeriodKey } from "@/lib/period";
import type { Tier } from "@/lib/access";
import { isTonEnabledForTier } from "@/lib/ton/auth";
import { getMetaAdsForWorkspace, getRetargetForWorkspace, toTablePayload, type MetaAdsForTable, type RetargetMeta } from "@/lib/meta-ads";
import { E } from "@/lib/esteira/tipos";
import { diasDoPeriodo, type EsteiraDoCore } from "@/lib/esteira/fonte";
import { AtonLogo } from "@/components/brand/AtonLogo";
import { PeriodPicker } from "@/components/dashboard/PeriodPicker";
import { AtualizarButton } from "@/components/AtualizarButton";
import { TabSwitcher } from "@/components/dashboard/TabSwitcher";
import { EsteiraPainel } from "./EsteiraPainel";
import { RetargetPainel } from "./RetargetPainel";
import type { HmacParams } from "@/components/dashboard/AdsPerformanceTable";
import "./esteira.css";

// Dashboard do Aton Launch: a esteira do agente Minha Casa Minha Vida.
// Substitui o dashboard padrão (MQL, agendamento, reunião) nas workspaces de
// lib/esteira/fonte.ts → isEsteiraWorkspace. Visual: Design System Aton, camada
// Dashboard, família "a" (10_dashboards/04_telas/painel-aton-launch). Tela só
// em tema claro: as variáveis de tema são fixadas em .es-root.

type Props = {
  workspaceId: string;
  workspaceName: string;
  tier: Tier;
  periodKey: PeriodKey;
  customFrom?: string;
  customTo?: string;
  esteira: EsteiraDoCore;
  /** Params assinados do iframe: auth do preview do criativo (clique na miniatura). */
  hmac: HmacParams;
  adminView: boolean;
};

function fmtBr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export async function EsteiraView({ workspaceId, workspaceName, tier, periodKey, customFrom, customTo, esteira, hmac, adminView }: Props) {
  const range = resolvePeriod(periodKey, customFrom, customTo);
  const ids = [...new Set(esteira.leads.map((l) => l.anuncio_id).filter((x): x is string => !!x))];

  // Gasto e retenção de vídeo dos anúncios. Falha aqui não derruba a esteira:
  // os blocos de custo e de vídeo somem e o resto segue.
  // "Todo período" na mídia começa no dia do primeiro lead da esteira: a conta de
  // anúncios tem campanhas de antes do agente do MCMV, e o gasto delas não é custo
  // desta esteira (sem isso, 26 leads apareciam com R$ 41,00 de custo por lead).
  const hoje = hojeEmBrasilia();
  const primeiroDia = esteira.leads.length ? hojeEmBrasilia(new Date(esteira.leads.reduce((m, l) => (l.criado_em < m ? l.criado_em : m), esteira.leads[0].criado_em))) : hoje;
  const rangeDaMidia = range.from ? range : { from: primeiroDia, to: range.to ?? hoje };

  // Retarget (14/12/2026): campanhas de quem já é lead, fora do custo da esteira, com painel próprio.
  const [m, retarget] = await Promise.all([
    getMetaAdsForWorkspace(workspaceId, rangeDaMidia, ids).catch((e) => {
      console.error("[esteira] meta-ads falhou (seguindo sem custo e sem vídeo)", { workspaceId, error: e instanceof Error ? e.message : String(e) });
      return null;
    }),
    getRetargetForWorkspace(workspaceId, range).catch((e): RetargetMeta | null => {
      console.error("[esteira] retarget falhou (painel só com as voltas do Core)", { workspaceId, error: e instanceof Error ? e.message : String(e) });
      return null;
    }),
  ]);
  const metaAds: MetaAdsForTable | null = m ? toTablePayload(m) : null;
  // Custo por MQL da captação, sem filtro (o mesmo do bloco de custo): base de comparação do retarget.
  const mqls = esteira.leads.filter((l) => l.estacoes[E.completos]).length;
  const custoMqlCaptacao = metaAds && mqls ? metaAds.totalSpend / mqls : null;

  const periodo = periodKey === "custom" && range.from && range.to ? `${fmtBr(range.from)} a ${fmtBr(range.to)}` : PERIOD_LABEL[periodKey];

  return (
    <main className="es-root">
      <div className="es-col">
        <header className="es-topo">
          <div>
            <div className="es-marca">
              <AtonLogo height={20} color="#0576f7" />
              <span>· MEMBER DASHBOARD</span>
            </div>
            <h1>{workspaceName}</h1>
          </div>
          <div className="es-ctl">
            {adminView && <span className="es-admin">Admin</span>}
            <AtualizarButton hmac={{ workspace_id: hmac.workspace_id, user_id: hmac.user_id, timestamp: hmac.timestamp, signature: hmac.signature }} atualizadoEm={new Date().toISOString()} />
            <PeriodPicker />
          </div>
        </header>

        <TabSwitcher active="dashboard" tonAvailable={isTonEnabledForTier(tier)} />

        <EsteiraPainel
          leads={esteira.leads}
          metaAds={metaAds}
          agora={Date.parse(esteira.geradoEm)}
          dias={diasDoPeriodo(range, esteira.leads)}
          periodo={periodo}
          truncado={esteira.truncado}
          hmac={{ workspace_id: hmac.workspace_id, user_id: hmac.user_id, timestamp: hmac.timestamp, signature: hmac.signature }}
        />

        <RetargetPainel
          retomadas={esteira.retomadas}
          meta={retarget}
          periodo={periodo}
          custoMqlCaptacao={custoMqlCaptacao}
          hmac={{ workspace_id: hmac.workspace_id, user_id: hmac.user_id, timestamp: hmac.timestamp, signature: hmac.signature }}
        />

        <footer className="es-rodape">
          <span>Minha Casa Minha Vida · esteira do agente</span>
          <span>Aton IA</span>
        </footer>
      </div>
    </main>
  );
}
