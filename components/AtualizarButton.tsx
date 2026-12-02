"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type HmacParams = {
  workspace_id: string;
  user_id: string;
  timestamp: string;
  signature: string;
};

const INTERVALO_S = 60;

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * Busca os dados de novo sem recarregar a página (02/12/2026).
 *
 * Pede ao servidor para descartar o que guardou da workspace e depois chama
 * router.refresh(): só os dados são redesenhados, e filtros, período e
 * rolagem ficam como estavam. Depois de atualizar, o botão espera 1 minuto,
 * a mesma trava do servidor, que protege o acesso ao Meta de todos.
 */
export function AtualizarButton({ hmac, atualizadoEm }: { hmac: HmacParams; atualizadoEm: string }) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [liberaEm, setLiberaEm] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());

  const faltam = Math.max(0, Math.ceil((liberaEm - agora) / 1000));

  useEffect(() => {
    if (liberaEm <= Date.now()) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [liberaEm]);

  const ocupado = enviando || pendente;

  async function atualizar() {
    if (ocupado || faltam > 0) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/me/atualizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(hmac),
      });
      if (r.status === 429) {
        // Outra aba ou outra pessoa da mesma workspace acabou de atualizar.
        const j = (await r.json().catch(() => null)) as { esperar_segundos?: number } | null;
        const s = j?.esperar_segundos ?? INTERVALO_S;
        setAgora(Date.now());
        setLiberaEm(Date.now() + s * 1000);
        return;
      }
      if (!r.ok) return;
      setAgora(Date.now());
      setLiberaEm(Date.now() + INTERVALO_S * 1000);
      startTransition(() => router.refresh());
    } finally {
      setEnviando(false);
    }
  }

  const titulo = ocupado
    ? "Buscando os dados de novo"
    : faltam > 0
      ? `Dá para atualizar de novo em ${faltam}s`
      : "Buscar os dados de novo sem recarregar a página";

  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-[color:var(--muted-foreground)]/80">
        Atualizado às {hora(atualizadoEm)}
      </span>
      <button
        type="button"
        onClick={atualizar}
        disabled={ocupado || faltam > 0}
        title={titulo}
        className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 text-[13px] font-medium text-[color:var(--muted-foreground)] transition-colors hover:border-[color:var(--aton-blue)]/30 hover:text-[color:var(--aton-blue)] disabled:cursor-default disabled:hover:border-[color:var(--border)] disabled:hover:text-[color:var(--muted-foreground)]"
      >
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          className={"h-3.5 w-3.5 " + (ocupado ? "animate-spin" : "")}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9" />
          <path d="M13.5 2.5v3h-3" />
        </svg>
        {ocupado ? "Atualizando" : faltam > 0 ? `Atualizar em ${faltam}s` : "Atualizar"}
      </button>
    </div>
  );
}
