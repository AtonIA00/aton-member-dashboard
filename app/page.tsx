import { checkDashboardAccess, isSuperAdmin } from "@/lib/access";
import { validateUchatSignature } from "@/lib/hmac";
import { parsePeriodKey, resolvePeriod } from "@/lib/period";
import { parseFilters } from "@/lib/filters";
import { InvalidAccess } from "@/components/InvalidAccess";
import { UpsellScreen } from "@/components/UpsellScreen";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { parseTab } from "@/lib/tabs";
import { isRetornoComercialEnabled } from "@/lib/retorno-comercial/source";
import { isLeadExcludeAllowed } from "@/lib/lead-exclusions";
import { isTrisulWorkspace } from "@/lib/trisul";
import { TrisulView } from "@/components/trisul/TrisulView";
import { getEsteira, isEsteiraWorkspace } from "@/lib/esteira/fonte";
import { EsteiraView } from "@/components/esteira/EsteiraView";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type RawSearchParams = Record<string, string | string[] | undefined>;

function firstString(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const sp = await searchParams;

  const params = {
    workspace_id: firstString(sp.workspace_id),
    user_id: firstString(sp.user_id),
    timestamp: firstString(sp.timestamp),
    signature: firstString(sp.signature),
  };

  // Janela de 12h pra freshness do HMAC. A assinatura HMAC continua sendo a
  // barreira real contra forge — sem a UCHAT_PRIVATE_KEY ninguém produz
  // signature válida. O timestamp só protege contra REPLAY de URLs antigas;
  // 5min era curto demais pro uso real: usuário deixa o iframe Uchat aberto
  // por horas e cada clique de filtro/período re-renderiza server-side e
  // re-valida HMAC. Com 300s, qualquer navegação após 5min cai em
  // InvalidAccess. 12h cobre uma sessão de trabalho inteira e mantém a
  // proteção contra replay de longa data.
  const hmac = validateUchatSignature(params, { maxAgeSeconds: 12 * 60 * 60 });
  if (!hmac.ok) {
    console.warn("[page] hmac failed", { reason: hmac.reason });
    return <InvalidAccess />;
  }

  const workspaceName = firstString(sp.workspace_name) ?? "";

  const access = await checkDashboardAccess(hmac.workspaceId, hmac.userId);
  if (!access.granted) {
    return <UpsellScreen workspaceName={workspaceName || undefined} />;
  }

  const periodKey = parsePeriodKey(firstString(sp.period));
  const customFrom = firstString(sp.from);
  const customTo = firstString(sp.to);
  const filters = parseFilters(sp);
  const tab = parseTab(firstString(sp.tab));

  // Params HMAC repassados pro Client Component do TonChat — ele usa pra
  // autenticar /api/ton/chat e /api/ton/threads. Signature original já foi
  // validada server-side; o client só replica nos requests subsequentes.
  const hmacForClient = {
    workspace_id: params.workspace_id!,
    user_id: params.user_id!,
    timestamp: params.timestamp!,
    signature: params.signature!,
    user_name: firstString(sp.user_name),
    workspace_name: workspaceName || undefined,
  };

  // Trisul Parcerias tem fluxo outbound próprio e tela dedicada (atrás da flag
  // MEMBER_DASHBOARD_TRISUL_ENABLED). Não é workspace terrace360 — renderiza a
  // TrisulView em vez do Dashboard padrão. Gate de acesso já passou acima.
  if (isTrisulWorkspace(hmac.workspaceId)) {
    return (
      <TrisulView
        workspaceName={workspaceName || "Trisul Parcerias"}
        periodKey={periodKey}
        customFrom={customFrom}
        customTo={customTo}
        filters={{
          campanha: firstString(sp.campanha),
          coordenador: firstString(sp.coordenador),
        }}
        hmac={hmacForClient}
        adminView={access.superadminBypass}
      />
    );
  }

  // Aton Launch (agente Minha Casa Minha Vida): a aba Dashboard é a esteira do
  // agente, lida do Aton Core, no lugar de MQL, agendamento e reunião, que não
  // existem nesse processo. A aba TON segue no dashboard padrão. Se o Core não
  // responder, a página cai no dashboard padrão em vez de mostrar esteira vazia.
  if (tab !== "ton" && isEsteiraWorkspace(hmac.workspaceId)) {
    const esteira = await getEsteira(hmac.workspaceId, resolvePeriod(periodKey, customFrom, customTo));
    if (esteira) {
      return (
        <EsteiraView
          workspaceId={hmac.workspaceId}
          workspaceName={workspaceName || "Aton Launch"}
          tier={access.tier}
          periodKey={periodKey}
          customFrom={customFrom}
          customTo={customTo}
          esteira={esteira}
          hmac={hmacForClient}
          adminView={access.superadminBypass}
        />
      );
    }
  }

  return (
    <Dashboard
      workspaceId={hmac.workspaceId}
      workspaceName={workspaceName || `Workspace ${hmac.workspaceId}`}
      tier={access.tier}
      daysUntilExpiry={access.daysUntilExpiry}
      hoursUntilExpiry={access.hoursUntilExpiry}
      habilitadoAt={access.habilitadoAt}
      expiresAt={access.expiresAt}
      periodKey={periodKey}
      customFrom={customFrom}
      customTo={customTo}
      filters={filters}
      tab={tab}
      hmac={hmacForClient}
      retornoComercialEnabled={isRetornoComercialEnabled()}
      retornoComercialVisible={access.mostrarRetornoComercial !== false}
      canExcludeLeads={isLeadExcludeAllowed(hmac.userId)}
      canEditLeads={isSuperAdmin(hmac.userId)}
      adminView={access.superadminBypass}
    />
  );
}
