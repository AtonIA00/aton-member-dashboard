import { NextResponse, type NextRequest } from "next/server";
import { validateUchatSignature } from "@/lib/hmac";
import { atualizarWorkspace } from "@/lib/atualizar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Botão "Atualizar" do dash: descarta o que o servidor guardou da workspace
// (ver lib/atualizar.ts). A tela chama router.refresh() depois, e o render
// busca tudo de novo. Mesma janela de 12h do tema e das notas de apoio: o
// iframe fica aberto por horas.
const MAX_AGE_SECONDS = 12 * 60 * 60;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const hmac = validateUchatSignature(
    {
      workspace_id: typeof body.workspace_id === "string" ? body.workspace_id : undefined,
      user_id: typeof body.user_id === "string" ? body.user_id : undefined,
      timestamp: typeof body.timestamp === "string" ? body.timestamp : undefined,
      signature: typeof body.signature === "string" ? body.signature : undefined,
    },
    { maxAgeSeconds: MAX_AGE_SECONDS },
  );
  if (!hmac.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const r = atualizarWorkspace(hmac.workspaceId);
  if (!r.ok) {
    return NextResponse.json(
      { error: "aguarde", esperar_segundos: r.esperarSegundos },
      { status: 429 },
    );
  }
  return NextResponse.json({ ok: true });
}
