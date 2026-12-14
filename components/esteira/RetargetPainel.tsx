import { AdIdentity, type HmacParams } from "@/components/dashboard/AdsPerformanceTable";
import type { RetargetMeta } from "@/lib/meta-ads";
import { ROTULO_ETAPA, type RetomadaEsteira } from "@/lib/esteira/tipos";
import { contarVoltas, porAnuncioRetarget, porSituacaoDaVolta, ROTULO_SITUACAO_VOLTA, separarVoltasDoRetarget, situacaoDaVolta } from "@/lib/esteira/retarget";
import { diaHora, duracao, inteiro, pct, reais } from "@/lib/esteira/resumo";

// Painel do retarget do Aton Launch (14/12/2026, Murillo): quem já é lead e
// voltou pelo anúncio de retomada, e o que fez depois. O retarget não traz lead
// novo, então o gasto dele fica fora do custo da esteira e é medido aqui, contra
// o MQL recuperado (documentação completa depois da volta).

type Props = {
  retomadas: RetomadaEsteira[];
  meta: RetargetMeta | null;
  periodo: string;
  /** Custo por MQL da captação no período (gasto da esteira ÷ documentos completos), para comparar. */
  custoMqlCaptacao: number | null;
  hmac: HmacParams;
};

const PIL_DEPOIS = { doc: ["#E0F6FD", "#0077A3"], mql: ["#DDF5EA", "#067A52"], aprovado: ["#DDF5EA", "#067A52"], visita: ["#E4EEFF", "#0047D6"] } as const;

function Pilula({ cor, texto }: { cor: readonly [string, string]; texto: string }) {
  return (
    <span className="es-pil" style={{ background: cor[0], color: cor[1], marginRight: 6 }}>
      {texto}
    </span>
  );
}

const etapa = (e: string | null) => (e ? ROTULO_ETAPA[e] ?? e : "sem dado");
/** Último trecho do nome do anúncio ("... | SEM FUNDO"): o que separa as versões quando o nome é cortado. */
const versao = (nome: string | null) => (nome && nome.includes("|") ? nome.split("|").pop()?.trim() ?? "" : "");

export function RetargetPainel({ retomadas: todas, meta, periodo, custoMqlCaptacao, hmac }: Props) {
  const { doRetarget: retomadas, outros } = separarVoltasDoRetarget(todas, meta ? meta.anuncioIds : null);
  if (!meta && retomadas.length === 0) return null;
  const c = contarVoltas(retomadas);
  const situacoes = porSituacaoDaVolta(retomadas);
  const gastos = meta
    ? Object.entries(meta.anuncios.ads).map(([id, t]) => ({ id, gasto: t[0], impressoes: t[8], conversas: meta.conversasPorAnuncio[id] ?? 0 }))
    : [];
  const anuncios = porAnuncioRetarget(retomadas, gastos);
  const lista = [...retomadas].sort((a, b) => (a.voltou_em < b.voltou_em ? 1 : -1));
  const gasto = meta?.gasto ?? null;

  return (
    <section className="es-card">
      <div className="es-cab">
        <div>
          <h2>Retarget de documentos</h2>
          <p className="es-sub">Quem já é lead e voltou pelo anúncio de retomada · {periodo.toLowerCase()}</p>
        </div>
        {meta && meta.campanhas.length > 0 && (
          <span className="es-lado">{meta.campanhas.length === 1 ? "1 campanha" : `${meta.campanhas.length} campanhas`} · fora do custo da esteira</span>
        )}
      </div>

      <div className="es-resumo es-resumo-6">
        <div>
          <div className="es-r">Investimento</div>
          <div className="es-v es-az">{gasto !== null ? reais(gasto) : "sem dado"}</div>
          <div className="es-a">Meta Ads no período</div>
        </div>
        <div>
          <div className="es-r">Alcance</div>
          <div className="es-v">{meta ? inteiro(meta.alcance) : "sem dado"}</div>
          <div className="es-a">{meta && meta.alcance ? `pessoas · frequência ${(meta.impressoes / meta.alcance).toFixed(1).replace(".", ",")}` : "pessoas da lista"}</div>
        </div>
        <div>
          <div className="es-r">Conversas iniciadas</div>
          <div className="es-v">{meta ? inteiro(meta.conversas) : "sem dado"}</div>
          <div className="es-a">contagem da Meta</div>
        </div>
        <div>
          <div className="es-r">Voltaram</div>
          <div className="es-v">{inteiro(c.voltaram)}</div>
          <div className="es-a">{gasto !== null && c.voltaram ? `${reais(gasto / c.voltaram)} por volta` : "reconhecidas pelo agente"}</div>
        </div>
        <div>
          <div className="es-r">Mandaram documento</div>
          <div className="es-v">{inteiro(c.docNovo)}</div>
          <div className="es-a">{c.voltaram ? `${pct(c.docNovo, c.voltaram)} de quem voltou` : "documento novo depois da volta"}</div>
        </div>
        <div>
          <div className="es-r">MQL recuperado</div>
          <div className="es-v">{inteiro(c.completos)}</div>
          <div className="es-a">
            {gasto !== null && c.completos ? `${reais(gasto / c.completos)} cada` : "documentos completos depois da volta"}
            {custoMqlCaptacao !== null ? ` · captação ${reais(custoMqlCaptacao)}` : ""}
          </div>
        </div>
      </div>

      {retomadas.length === 0 ? (
        <p className="es-nota">Ninguém voltou pelo anúncio de retomada neste período.</p>
      ) : (
        <>
          <div className="es-rol">
            <table className="es-tb">
              <thead>
                <tr><th>Onde estava ao voltar</th><th className="es-num">Voltaram</th><th className="es-num">Conversaram</th><th className="es-num">Mandaram documento</th><th className="es-num">MQL recuperado</th><th className="es-num">Aprovados</th></tr>
              </thead>
              <tbody>
                {situacoes.map((s) => (
                  <tr key={s.situacao}>
                    <td className="es-forte">{ROTULO_SITUACAO_VOLTA[s.situacao]}</td>
                    <td className="es-num">{s.voltaram}</td>
                    <td className="es-num">{s.conversaram}<small>{pct(s.conversaram, s.voltaram)}</small></td>
                    <td className="es-num">{s.docNovo}<small>{pct(s.docNovo, s.voltaram)}</small></td>
                    <td className="es-num">{s.completos}<small>{pct(s.completos, s.voltaram)}</small></td>
                    <td className="es-num">{s.aprovados}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {anuncios.length > 0 && (
        <div className="es-rol" style={{ marginTop: 18 }}>
          <table className="es-tb">
            <thead>
              <tr><th>Anúncio</th><th className="es-num">Invest.</th><th className="es-num">Impressões</th><th className="es-num">Conversas (Meta)</th><th className="es-num">Voltas</th><th className="es-num">Mandaram documento</th><th className="es-num">MQL recuperado</th><th className="es-num">R$ por volta</th><th className="es-num">R$ por MQL</th></tr>
            </thead>
            <tbody>
              {anuncios.map((a) => (
                <tr key={a.id}>
                  <td className="es-forte">
                    {meta?.anuncios.ads[a.id] ? (
                      <div className="es-ident">
                        <AdIdentity idAnuncio={a.id} meta={meta.anuncios.ads[a.id]} hmac={hmac} />
                        <small>{versao(meta.anuncios.ads[a.id][4])}</small>
                      </div>
                    ) : a.id === "sem_anuncio" ? (
                      <>Mensagem pronta, sem o cartão<small>a volta não trouxe o anúncio</small></>
                    ) : (
                      <>Anúncio {a.id}<small>fora da campanha cadastrada</small></>
                    )}
                  </td>
                  <td className="es-num es-forte">{a.gasto !== null ? reais(a.gasto) : ""}</td>
                  <td className="es-num">{a.impressoes !== null ? inteiro(a.impressoes) : ""}</td>
                  <td className="es-num">{a.conversas !== null ? inteiro(a.conversas) : ""}</td>
                  <td className="es-num">{a.voltaram}</td>
                  <td className="es-num">{a.docNovo}</td>
                  <td className="es-num">{a.completos}</td>
                  <td className="es-num">{a.gasto === null ? "" : a.voltaram ? reais(a.gasto / a.voltaram) : <span className="es-mu">sem volta</span>}</td>
                  <td className="es-num">{a.gasto === null ? "" : a.completos ? reais(a.gasto / a.completos) : <span className="es-mu">sem MQL</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lista.length > 0 && (
        <div className="es-rol" style={{ marginTop: 18 }}>
          <table className="es-tb">
            <thead>
              <tr><th>Quem voltou</th><th>Voltou</th><th>Parado</th><th>Ao voltar</th><th>Agora</th><th>Depois da volta</th><th>Boas-vindas</th></tr>
            </thead>
            <tbody>
              {lista.map((r) => {
                const nada = r.docs_depois === 0 && !r.completos_depois && !r.aprovado_depois && !r.visita_depois;
                return (
                  <tr key={r.id}>
                    <td className="es-forte">{r.nome ?? "Sem nome"}<small>final {r.telefone_final} · lead desde {diaHora(r.criado_em).slice(0, 5)}</small></td>
                    <td>{diaHora(r.voltou_em)}<small>{r.por === "mensagem" ? "pela mensagem pronta" : "pelo anúncio"}{r.voltas > 1 ? ` · ${r.voltas} vezes` : ""}</small></td>
                    <td>{r.horas_parado !== null ? duracao(r.horas_parado * 60) : "sem dado"}</td>
                    <td>{etapa(r.etapa_ao_voltar)}<small>{ROTULO_SITUACAO_VOLTA[situacaoDaVolta(r)]}{r.etapa_ao_voltar === "E3_documentos" && r.docs_total ? ` · ${r.docs_ao_voltar} de ${r.docs_total} documentos` : ""}</small></td>
                    <td>{etapa(r.etapa_agora)}</td>
                    <td>
                      {r.docs_depois > 0 && <Pilula cor={PIL_DEPOIS.doc} texto={r.docs_depois === 1 ? "+1 DOCUMENTO" : `+${r.docs_depois} DOCUMENTOS`} />}
                      {r.completos_depois && <Pilula cor={PIL_DEPOIS.mql} texto="MQL" />}
                      {r.aprovado_depois && <Pilula cor={PIL_DEPOIS.aprovado} texto="APROVADO" />}
                      {r.visita_depois && <Pilula cor={PIL_DEPOIS.visita} texto="VISITA" />}
                      {nada && <span className="es-mu">{r.mensagens_depois <= 1 ? "só tocou no anúncio" : "conversou, sem documento novo"}</span>}
                    </td>
                    <td>
                      {r.boas_vindas === "enviada" ? "Enviada" : r.boas_vindas === "sem_texto" ? "Sem texto para a etapa" : "Não enviada"}
                      {r.boas_vindas === "nao" && <small>com o Vini, encerrada ou parado há menos de 12 h</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="es-nota">
        Voltaram: o agente reconhece a volta pelo cartão do anúncio ou pela mensagem pronta do anúncio. Conversas iniciadas é a contagem da própria Meta e pode
        diferir. MQL recuperado: completou os documentos depois da volta; quem já estava completo não conta.
        {outros.length > 0 && (
          <>
            {" "}
            {outros.length === 1 ? "1 lead antigo voltou" : `${outros.length} leads antigos voltaram`} por anúncio de captação no período e fica{outros.length === 1 ? "" : "m"} fora desta conta.
          </>
        )}
        {!meta && " Sem a Meta agora: as voltas por qualquer anúncio aparecem aqui."}
      </p>
    </section>
  );
}
