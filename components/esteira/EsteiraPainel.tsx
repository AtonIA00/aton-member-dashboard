"use client";

import { useMemo, useState } from "react";
import { AdIdentity, type HmacParams } from "@/components/dashboard/AdsPerformanceTable";
// Client-safe: tipos e réguas de vídeo vêm do meta-ads-kpi, nunca do meta-ads (server-only).
import { adRow, bodyThresholds, duracaoStatus, VIDEO_KPI, VIDEO_MIN_PLAYS, type MetaAdsForTable } from "@/lib/meta-ads-kpi";
import { COR_FASE, E, ESTACOES, FAIXAS_RENDA, FILA, FILTROS_VAZIOS, METAS, ROTULO_MIDIA_TOQUE, ROTULO_ORIGEM, ROTULO_SITUACAO_LEMBRETE, type FaseEsteira, type FiltrosEsteira, type LeadEsteira, type OrigemEsteira } from "@/lib/esteira/tipos";
import { diaHora, duracao, filtrar, filtroRecortaCusto, inteiro, pct, pontoDoLead, porAnuncio, reais, regua, resumir, type GastoPorAnuncio, type PontoEsteira } from "@/lib/esteira/resumo";

type Props = {
  leads: LeadEsteira[];
  metaAds: MetaAdsForTable | null;
  /** Instante em que o Core gerou os dados: base de "parado há" e dos lembretes agendados. */
  agora: number;
  dias: number;
  periodo: string;
  truncado: boolean;
  hmac: HmacParams;
};

/** Menos leads que isto na base: a célula de % fica cinza, sem cor de julgamento. */
const AMOSTRA_MIN = 5;
const LINHAS_INICIAIS = 50;

const COR_ESTADO = { acima: "#10B981", entre: "#F59E0B", abaixo: "#E5484D" } as const;
const PILULA: Record<PontoEsteira["grupo"], [string, string]> = {
  Atendimento: ["#E4EEFF", "#0047D6"],
  Documentos: ["#E0F6FD", "#0077A3"],
  Venda: ["#DDF5EA", "#067A52"],
  Corretor: ["#E0F6FD", "#0077A3"],
  Saída: ["#FDE4E4", "#C0262D"],
};

function calor(v: number, base: number, [t1, t2]: [number, number] = [25, 50]): [string, string] {
  if (base < AMOSTRA_MIN) return ["#F2F4F8", "#5B6573"];
  return v >= t2 ? ["#DDF5EA", "#067A52"] : v >= t1 ? ["#FDF0D5", "#9A5B00"] : ["#FDE4E4", "#C0262D"];
}

function Taxa({ a, b }: { a: number; b: number }) {
  if (!b) return <td className="es-num es-mu">sem lead</td>;
  const v = (a / b) * 100;
  const [bg, fg] = calor(v, b);
  return (
    <td className="es-num">
      <span className="es-heat" style={{ background: bg, color: fg }}>
        {v.toFixed(1).replace(".", ",")}
      </span>
    </td>
  );
}

function Regua({ v, min, ideal }: { v: number; min: number; ideal: number }) {
  const r = regua(v, min, ideal);
  return (
    <div className="es-regua">
      <span className="es-regua-t" />
      <span className="es-regua-p" style={{ width: `${r.pos.toFixed(1)}%`, background: COR_ESTADO[r.estado] }} />
      <span className="es-regua-m" style={{ left: "50%" }} />
      <span className="es-regua-m es-regua-i" style={{ left: "75%" }} />
    </div>
  );
}

export function EsteiraPainel({ leads, metaAds, agora, dias, periodo, truncado, hmac }: Props) {
  const [f, setF] = useState<FiltrosEsteira>(FILTROS_VAZIOS);
  const [todasAsLinhas, setTodasAsLinhas] = useState(false);

  const nomeDoAnuncio = (id: string) => (metaAds?.ads[id] ? adRow(metaAds.ads[id]).adName : null) ?? `Anúncio ${id}`;
  const anuncios = useMemo(() => [...new Set(leads.map((l) => l.anuncio_id).filter((x): x is string => !!x))], [leads]);
  const origens = useMemo(() => [...new Set(leads.map((l) => l.origem))], [leads]);

  const visiveis = useMemo(() => filtrar(leads, f), [leads, f]);
  const r = useMemo(() => resumir(visiveis, dias, agora), [visiveis, dias, agora]);
  const filtroAtivo = Object.values(f).some(Boolean);

  // Gasto: só dos anúncios que o filtro de origem ou de anúncio deixa passar.
  const custo = useMemo(() => {
    if (!metaAds) return null;
    const idsVisiveis = new Set(leads.filter((l) => (!f.origem || l.origem === f.origem) && (!f.anuncio || l.anuncio_id === f.anuncio)).map((l) => l.anuncio_id));
    const gastos: GastoPorAnuncio[] = Object.entries(metaAds.ads)
      .map(([id, t]) => ({ id, row: adRow(t) }))
      .filter((x) => (!f.origem && !f.anuncio) || idsVisiveis.has(x.id))
      .map((x) => ({ id: x.id, nome: x.row.adName ?? `Anúncio ${x.id}`, gasto: x.row.spend, impressoes: x.row.impressions, cliques: x.row.linkClicks }));
    const somaAds = Object.values(metaAds.ads).reduce((a, t) => a + adRow(t).spend, 0);
    const semLead = f.origem || f.anuncio ? 0 : Math.max(0, metaAds.totalSpend - somaAds);
    const gasto = gastos.reduce((a, g) => a + g.gasto, 0) + semLead;
    return { gasto, linhas: porAnuncio(visiveis, gastos, semLead) };
  }, [metaAds, leads, visiveis, f.origem, f.anuncio]);

  // Retenção de vídeo: mesma conta e mesmas réguas do dashboard padrão.
  const video = useMemo(() => {
    if (!metaAds) return null;
    const linhas = Object.entries(metaAds.ads)
      .map(([id, t]) => ({ id, ...adRow(t) }))
      .filter((x) => x.format === "video" && x.plays > 0 && (!f.anuncio || x.id === f.anuncio))
      .map((x) => {
        const ls = visiveis.filter((l) => l.anuncio_id === x.id);
        return { ...x, hook: (x.views3s / x.plays) * 100, body: (x.p75 / x.plays) * 100, bodyT: bodyThresholds(x.duracaoSeg), dur: duracaoStatus(x.duracaoSeg), baixa: x.plays < VIDEO_MIN_PLAYS, leads: ls.length, simulacoes: ls.filter((l) => l.estacoes[E.simulacao]).length };
      })
      .sort((a, b) => b.plays - a.plays);
    if (!linhas.length) return null;
    const plays = linhas.reduce((a, x) => a + x.plays, 0);
    const v3 = linhas.reduce((a, x) => a + x.views3s, 0);
    const p75 = linhas.reduce((a, x) => a + x.p75, 0);
    return { linhas, plays, v3, p75, hook: (v3 / plays) * 100, body: (p75 / plays) * 100, leads: linhas.reduce((a, x) => a + x.leads, 0) };
  }, [metaAds, visiveis, f.anuncio]);

  // Visitas (04/12/2026): bloco próprio com agendamento, comparecimento e falta. Por anúncio, só quem teve visita.
  const v = r.visitas;
  const visitasPorAnuncio = useMemo(() => (custo?.linhas ?? porAnuncio(visiveis, [], 0)).filter((a) => a.visitasAgendadas + a.visitasFeitas + a.faltas > 0), [custo, visiveis]);
  const baseDaTaxa = v.compareceram + v.faltas;
  const corDaTaxa = v.taxa === null || baseDaTaxa < AMOSTRA_MIN ? "#9aa6b2" : COR_ESTADO[regua(v.taxa, METAS.comparecimento.min, METAS.comparecimento.ideal).estado];
  const tantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  const maxPonto = Math.max(1, ...r.pontos.map((p) => p.n));
  const maiorFaixa = Math.max(1, ...r.faixas.map((x) => x.n));
  const linhasDaTabela = [...visiveis].sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
  const de10 = (n: number) => (r.total ? ((n / r.total) * 10).toFixed(1).replace(".", ",") : "0");
  const set = <K extends keyof FiltrosEsteira>(k: K, v: FiltrosEsteira[K]) => setF((x) => ({ ...x, [k]: v }));
  const calorVideo = (v: number, [t0, t1, t2]: [number, number, number]): [string, string] => (v >= t2 ? ["#DDF5EA", "#067A52"] : v >= t1 ? ["#FDF0D5", "#9A5B00"] : v >= t0 ? ["#FFE8D6", "#B4470A"] : ["#FDE4E4", "#C0262D"]);

  return (
    <>
      <section className="es-card es-filtros">
        <div className="es-fl">
          <label>
            <span className="es-rot">Origem</span>
            <select className="es-sel" value={f.origem} onChange={(e) => set("origem", e.target.value as OrigemEsteira | "")}>
              <option value="">Todas</option>
              {origens.map((o) => (
                <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="es-rot">Anúncio</span>
            <select className="es-sel" value={f.anuncio} onChange={(e) => set("anuncio", e.target.value)}>
              <option value="">Todos</option>
              {anuncios.map((id) => (
                <option key={id} value={id}>{nomeDoAnuncio(id)}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="es-rot">Renda da família</span>
            <select className="es-sel" value={f.renda} onChange={(e) => set("renda", e.target.value)}>
              <option value="">Todas as faixas</option>
              {FAIXAS_RENDA.map((x) => (
                <option key={x.chave} value={x.chave}>{x.rotulo}</option>
              ))}
              <option value="nao_disse">Ainda não disse</option>
            </select>
          </label>
        </div>
        <div className="es-chips">
          <div>
            <span className="es-rot">Fase</span>
            <div>
              {(["", "Atendimento", "Documentos", "Venda"] as (FaseEsteira | "")[]).map((x) => (
                <button key={x || "todas"} type="button" className={`es-chip${f.fase === x ? " es-on" : ""}`} onClick={() => set("fase", x)}>{x || "Todas"}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="es-rot">Situação</span>
            <div>
              {([["", "Todos"], ["esteira", "Na esteira"], ["corretor", "Com o corretor"], ["saiu", "Saiu"]] as [FiltrosEsteira["situacao"], string][]).map(([k, t]) => (
                <button key={k || "todos"} type="button" className={`es-chip${f.situacao === k ? " es-on" : ""}`} onClick={() => set("situacao", k)}>{t}</button>
              ))}
            </div>
          </div>
          {filtroAtivo && (
            <button type="button" className="es-limpar" onClick={() => setF(FILTROS_VAZIOS)}>Limpar filtros</button>
          )}
        </div>
      </section>

      {truncado && <p className="es-aviso">O período tem mais leads do que a tela carrega de uma vez. Escolha um período menor para ver todos.</p>}

      {leads.length === 0 ? (
        <section className="es-card es-vazio">
          <h2>Nenhum lead entrou nesse período</h2>
          <p className="es-sub">Escolha um período maior no seletor acima.</p>
        </section>
      ) : (
        <>
          <section className="es-card es-kpis">
            {r.kpis.map((k) => (
              <div className="es-kpi" key={k.rotulo}>
                <span className="es-kpi-r">{k.rotulo}</span>
                <span className="es-kpi-v">{k.valor}</span>
                <span className="es-kpi-a">{k.apoio}</span>
                {/* Leads e Conversa sem a linha: o espaço fica, para as réguas da linha alinharem. */}
                <span className="es-kpi-t">{k.doTotal ?? " "}</span>
                <Regua v={k.v} min={k.min} ideal={k.ideal} />
                <div className="es-leg">
                  <span>Mín {inteiro(k.min)}{k.unidade}</span>
                  <b>Ideal {inteiro(k.ideal)}{k.unidade}</b>
                </div>
              </div>
            ))}
          </section>

          <div className="es-duas">
            <section className="es-card">
              <div className="es-cab">
                <div>
                  <h2>A esteira</h2>
                  <p className="es-sub">Quantos leads chegaram a cada estação. Em vermelho: quem chegou à anterior e ainda não chegou a esta. Da análise de crédito em diante, conta a coluna do lead no quadro</p>
                </div>
              </div>
              {(["Atendimento", "Documentos", "Venda"] as FaseEsteira[]).map((fase) => (
                <div key={fase}>
                  <div className="es-fase"><i style={{ background: COR_FASE[fase] }} />{fase}</div>
                  {FILA.map((k, i) => {
                    const e = ESTACOES[k];
                    if (e.fase !== fase) return null;
                    const n = r.chegou[k];
                    const antes = i > 0 ? r.chegou[FILA[i - 1]] : 0;
                    const perda = i > 0 && n > 0 ? antes - n : 0;
                    return (
                      <div className="es-et" key={e.nome}>
                        <span className="es-et-n">{e.nome}</span>
                        <div className="es-et-tr">
                          <div className={`es-et-b${n ? "" : " es-z"}`} style={{ width: `${Math.max(n ? 8 : 0, r.total ? (n / r.total) * 100 : 0).toFixed(1)}%`, background: n ? COR_FASE[fase] : undefined }}>{n}</div>
                        </div>
                        <span className="es-et-pc">{pct(n, r.total)}</span>
                        <span className="es-et-pd">{perda ? `−${perda} (${pct(perda, antes)})` : ""}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
              {r.total > 0 && (
                <div className="es-insight">
                  <span>
                    De cada 10 leads, <b>{de10(r.chegou[E.simulacao])}</b> recebem a simulação e <b>{de10(r.chegou[E.documento])}</b> enviam o primeiro documento.
                    {r.maiorPerda && (
                      <> A maior perda em quantidade está entre <b>{r.maiorPerda.de.toLowerCase()}</b> e <b>{r.maiorPerda.para.toLowerCase()}</b>: {r.maiorPerda.n} de {r.maiorPerda.base} leads.</>
                    )}
                  </span>
                </div>
              )}
            </section>

            <section className="es-card">
              <div className="es-cab">
                <div>
                  <h2>Onde os leads estão parados agora</h2>
                  <p className="es-sub">Cada lead aparece em um ponto só. A soma fecha nos {r.total} leads</p>
                </div>
              </div>
              {r.pontos.map((p, i) => {
                const [bg, fg] = PILULA[p.grupo];
                const acao = p.grupo === "Saída" || p.grupo === "Corretor" || p.chave === "p10" ? "sem lembrete automático" : p.comLembrete ? `${p.comLembrete} com lembrete agendado` : "lembretes encerrados";
                return (
                  <div className={`es-pt${i === 0 ? " es-top" : ""}`} key={p.chave}>
                    <span className="es-pt-q">{p.n}</span>
                    <div>
                      <div className="es-pt-tx">{p.texto}</div>
                      <div className="es-pt-ln">
                        <span className="es-pil" style={{ background: bg, color: fg }}>{p.grupo.toUpperCase()}</span>
                        <span className="es-pt-bar"><i style={{ width: `${((p.n / maxPonto) * 100).toFixed(0)}%` }} /></span>
                        <span className="es-pt-ac">{acao}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          <section className="es-card">
            <div className="es-cab">
              <div>
                <h2>Visitas</h2>
                <p className="es-sub">Agendamento, comparecimento e falta dos leads desse período</p>
              </div>
              <span className="es-lado">{tantos(v.agendadas, "agendada", "agendadas")} · {tantos(v.feitas, "feita", "feitas")} · {tantos(v.faltas, "falta", "faltas")}</span>
            </div>
            {v.agendadas + v.feitas === 0 ? (
              <p className="es-nota">Nenhuma visita agendada ou feita para esses leads.</p>
            ) : (
              <>
                <div className="es-resumo">
                  <div><div className="es-r">Visitas agendadas</div><div className="es-v es-az">{v.agendadas}</div><div className="es-a">{v.peloCorretor} pelo corretor · {v.peloAgente} pelo agente</div></div>
                  <div><div className="es-r">Compareceram</div><div className="es-v">{v.compareceram}</div><div className="es-a">{v.semAgendar ? `mais ${v.semAgendar} sem agendamento` : "com hora marcada"}</div></div>
                  <div><div className="es-r">Não compareceram</div><div className="es-v">{v.faltas}</div><div className="es-a">{tantos(v.leadsQueFaltaram, "lead faltou", "leads faltaram")} · {tantos(v.remarcacoes, "remarcação", "remarcações")}</div></div>
                  <div>
                    <div className="es-r">Taxa de comparecimento</div>
                    <div className="es-v">{v.taxa === null ? "sem dado" : `${v.taxa.toFixed(1).replace(".", ",")}%`}</div>
                    {v.taxa !== null && (
                      <div className="es-mini"><i style={{ width: `${Math.min(100, v.taxa).toFixed(0)}%`, background: corDaTaxa }} /><b style={{ left: `${METAS.comparecimento.ideal}%` }} /></div>
                    )}
                    <div className="es-a">{v.taxa === null ? "nenhuma visita com resultado ainda" : `${v.compareceram} de ${baseDaTaxa} · meta ${METAS.comparecimento.ideal}%`}</div>
                  </div>
                  <div><div className="es-r">Aguardando a visita</div><div className="es-v">{v.aguardando}</div><div className="es-a">{[v.semRegistro ? `${tantos(v.semRegistro, "passou", "passaram")} da data sem resultado` : "", v.desmarcadas ? tantos(v.desmarcadas, "desmarcada", "desmarcadas") : ""].filter(Boolean).join(" · ") || "nenhuma passou da data"}</div></div>
                </div>
                {v.feitas > 0 && (
                  <div className="es-insight">
                    <span>
                      Visitas feitas: <b>{v.feitas}</b>, com {tantos(v.vendas, "venda", "vendas")}. Com o crédito já aprovado na visita: <b>{v.comCredito.visitas}</b> ({tantos(v.comCredito.vendas, "venda", "vendas")}). Antes do crédito aprovado: <b>{v.semCredito.visitas}</b> ({tantos(v.semCredito.vendas, "venda", "vendas")}).
                    </span>
                  </div>
                )}
                {v.agenda.length > 0 && (
                  <>
                    <div className="es-fase">Agenda de visitas</div>
                    <div className="es-rol">
                      <table className="es-tb">
                        <thead>
                          <tr><th>Lead</th><th>Visita</th><th>Situação</th><th>Crédito</th><th className="es-num">Faltas</th><th>Agendada por</th></tr>
                        </thead>
                        <tbody>
                          {v.agenda.map((x) => {
                            const [bg, fg] = x.passou ? ["#FDF0D5", "#9A5B00"] : ["#E4EEFF", "#0047D6"];
                            return (
                              <tr key={x.id}>
                                <td className="es-forte">{x.nome ?? "Sem nome"}{x.telefone_final && <small>final {x.telefone_final}</small>}</td>
                                <td>{x.para ? diaHora(x.para) : <span className="es-mu">sem data</span>}</td>
                                <td><span className="es-pil" style={{ background: bg, color: fg }}>{x.passou ? "PASSOU DA DATA, SEM RESULTADO" : "AGUARDANDO"}</span></td>
                                <td>{x.credito ? "Aprovado" : <span className="es-mu">ainda não aprovado</span>}</td>
                                <td className="es-num">{x.faltas || ""}</td>
                                <td>{x.por === "agente" ? "Agente" : "Corretor"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                {visitasPorAnuncio.length > 0 && (
                  <>
                    <div className="es-fase">Visitas por anúncio</div>
                    <div className="es-rol">
                      <table className="es-tb">
                        <thead>
                          <tr><th>Anúncio</th><th className="es-num">Leads</th><th className="es-num">Agendadas</th><th className="es-num">Feitas</th><th className="es-num">Faltas</th><th className="es-num">Vendas</th><th className="es-num">R$ por visita feita</th></tr>
                        </thead>
                        <tbody>
                          {visitasPorAnuncio.map((a) => (
                            <tr key={a.id}>
                              <td className="es-forte">
                                {metaAds?.ads[a.id] ? (
                                  <div className="es-ident"><AdIdentity idAnuncio={a.id} meta={metaAds.ads[a.id]} hmac={hmac} /></div>
                                ) : (
                                  <>{a.nome}<small>{a.apoio}</small></>
                                )}
                              </td>
                              <td className="es-num">{a.leads}</td>
                              <td className="es-num">{a.visitasAgendadas}</td>
                              <td className="es-num">{a.visitasFeitas}</td>
                              <td className="es-num">{a.faltas || ""}</td>
                              <td className="es-num">{a.vendas || ""}</td>
                              {/* O gasto é do anúncio inteiro: com filtro de renda, fase ou situação a conta não vale. */}
                              <td className="es-num">{a.gasto === null || filtroRecortaCusto(f) ? "" : a.visitasFeitas ? reais(a.gasto / a.visitasFeitas) : <span className="es-mu">sem visita feita</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}
          </section>

          {custo && (
            <section className="es-card">
              <div className="es-cab">
                <div>
                  <h2>Custo por estação e por anúncio</h2>
                  <p className="es-sub">Meta Ads · {periodo.toLowerCase()} · célula cinza: menos de {AMOSTRA_MIN} leads</p>
                </div>
              </div>
              {filtroRecortaCusto(f) ? (
                <p className="es-nota">O custo por estação aparece sem filtro de renda, fase ou situação: o gasto é do anúncio inteiro, não só dos leads filtrados.</p>
              ) : (
                <div className="es-resumo es-resumo-6">
                  <div><div className="es-r">Investimento</div><div className="es-v es-az">{reais(custo.gasto)}</div><div className="es-a">Meta Ads no período</div></div>
                  <div><div className="es-r">Custo por lead</div><div className="es-v">{r.total ? reais(custo.gasto / r.total) : "sem lead"}</div><div className="es-a">{r.total} leads na esteira</div></div>
                  <div><div className="es-r">Custo por simulação</div><div className="es-v">{r.chegou[E.simulacao] ? reais(custo.gasto / r.chegou[E.simulacao]) : "sem dado"}</div><div className="es-a">{r.chegou[E.simulacao]} simulações entregues</div></div>
                  <div><div className="es-r">Custo por aceite</div><div className="es-v">{r.chegou[E.aceite] ? reais(custo.gasto / r.chegou[E.aceite]) : "sem dado"}</div><div className="es-a">{r.chegou[E.aceite]} aceitaram enviar documentos</div></div>
                  <div><div className="es-r">Custo por 1º documento</div><div className="es-v">{r.chegou[E.documento] ? reais(custo.gasto / r.chegou[E.documento]) : "sem dado"}</div><div className="es-a">{r.chegou[E.documento]} enviaram o primeiro</div></div>
                  {/* MQL = documentos completos (reunião de 07/12/2026). */}
                  <div><div className="es-r">Custo por MQL</div><div className="es-v">{r.chegou[E.completos] ? reais(custo.gasto / r.chegou[E.completos]) : "sem dado"}</div><div className="es-a">{r.chegou[E.completos]} com documentos completos</div></div>
                </div>
              )}
              <div className="es-rol">
                <table className="es-tb">
                  <thead>
                    <tr><th>Anúncio</th><th className="es-num">Invest.</th><th className="es-num">Leads</th><th className="es-num">Custo por lead</th><th className="es-num">% conversa</th><th className="es-num">% simulação</th><th className="es-num">% aceite</th><th className="es-num">% documento</th><th className="es-num">R$ por simulação</th><th className="es-num">R$ por MQL</th></tr>
                  </thead>
                  <tbody>
                    {custo.linhas.map((a) => (
                      <tr key={a.id}>
                        <td className="es-forte">
                          {metaAds?.ads[a.id] ? (
                            <div className="es-ident">
                              <AdIdentity idAnuncio={a.id} meta={metaAds.ads[a.id]} hmac={hmac} />
                              <small>{a.apoio}</small>
                            </div>
                          ) : (
                            <>{a.nome}<small>{a.apoio}</small></>
                          )}
                        </td>
                        <td className="es-num es-forte">{a.gasto !== null ? reais(a.gasto) : ""}</td>
                        <td className="es-num">{a.leads}</td>
                        <td className="es-num">{a.gasto === null ? "" : a.leads ? reais(a.gasto / a.leads) : <span className="es-mu">sem lead</span>}</td>
                        <Taxa a={a.conversa} b={a.leads} />
                        <Taxa a={a.simulacao} b={a.leads} />
                        <Taxa a={a.aceite} b={a.leads} />
                        <Taxa a={a.documento} b={a.leads} />
                        <td className="es-num">{a.gasto === null ? "" : a.simulacao ? reais(a.gasto / a.simulacao) : <span className="es-mu">sem simulação</span>}</td>
                        <td className="es-num">
                          {a.gasto === null ? (a.completos ? <span className="es-mu">{a.completos} MQL</span> : "") : a.completos ? <>{reais(a.gasto / a.completos)}<small>{a.completos} MQL</small></> : <span className="es-mu">sem MQL</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {video && (
            <section className="es-card">
              <div className="es-cab">
                <div>
                  <h2>Retenção de vídeo</h2>
                  <p className="es-sub">Como a pessoa assiste ao criativo antes de virar lead</p>
                </div>
                <span className="es-lado">{video.linhas.length} {video.linhas.length === 1 ? "criativo em vídeo" : "criativos em vídeo"}</span>
              </div>
              <div className="es-resumo es-resumo-4">
                <div><div className="es-r">Reproduções</div><div className="es-v">{inteiro(video.plays)}</div><div className="es-a">base das taxas</div></div>
                <div>
                  <div className="es-r">Passaram do hook (3 s)</div>
                  <div className="es-v">{video.hook.toFixed(1).replace(".", ",")}%</div>
                  <div className="es-mini"><i style={{ width: `${Math.min(100, (video.hook / (VIDEO_KPI.retHook.t[2] * 1.5)) * 100).toFixed(0)}%`, background: video.hook >= VIDEO_KPI.retHook.t[2] ? "#10B981" : "#F59E0B" }} /><b style={{ left: `${(100 / 1.5).toFixed(1)}%` }} /></div>
                  <div className="es-a">{inteiro(video.v3)} de {inteiro(video.plays)} · meta {VIDEO_KPI.retHook.meta}</div>
                </div>
                <div>
                  <div className="es-r">Viram a mensagem (75%)</div>
                  <div className="es-v">{video.body.toFixed(1).replace(".", ",")}%</div>
                  <div className="es-mini"><i style={{ width: `${Math.min(100, (video.body / (VIDEO_KPI.retBody.t[2] * 1.5)) * 100).toFixed(0)}%`, background: video.body >= VIDEO_KPI.retBody.t[2] ? "#10B981" : "#F59E0B" }} /><b style={{ left: `${(100 / 1.5).toFixed(1)}%` }} /></div>
                  <div className="es-a">{inteiro(video.p75)} de {inteiro(video.plays)} · meta {VIDEO_KPI.retBody.meta}</div>
                </div>
                <div><div className="es-r">Leads na esteira</div><div className="es-v">{video.leads}</div><div className="es-a">vindos dos vídeos</div></div>
              </div>
              <div className="es-rol">
                <table className="es-tb">
                  <thead>
                    <tr><th>Criativo</th><th className="es-num">Duração</th><th className="es-num">Reprod.</th><th className="es-num">Ret. hook</th><th className="es-num">Ret. body</th><th className="es-num">Leads</th><th className="es-num">Simulações</th></tr>
                  </thead>
                  <tbody>
                    {video.linhas.map((x) => {
                      const [hb, hf] = x.baixa ? ["#F2F4F8", "#5B6573"] : calorVideo(x.hook, VIDEO_KPI.retHook.t);
                      const [bb, bf] = x.baixa ? ["#F2F4F8", "#5B6573"] : calorVideo(x.body, x.bodyT);
                      const corDur = x.dur === "ideal" ? "#067A52" : x.dur === "aceitavel" ? "#9A5B00" : x.dur ? "#C0262D" : "#5B6573";
                      return (
                        <tr key={x.id}>
                          <td className="es-forte">
                            <div className="es-ident">
                              <AdIdentity idAnuncio={x.id} meta={metaAds?.ads[x.id]} hmac={hmac} />
                              {x.baixa && <small>amostra baixa: menos de {VIDEO_MIN_PLAYS} reproduções</small>}
                            </div>
                          </td>
                          <td className="es-num" style={{ color: corDur }}>{x.duracaoSeg ? `${Math.round(x.duracaoSeg)} s` : <span className="es-mu">sem dado</span>}</td>
                          <td className="es-num">{inteiro(x.plays)}</td>
                          <td className="es-num"><span className="es-heat" style={{ background: hb, color: hf }}>{x.hook.toFixed(1).replace(".", ",")}%</span></td>
                          <td className="es-num"><span className="es-heat" style={{ background: bb, color: bf }}>{x.body.toFixed(1).replace(".", ",")}%</span></td>
                          <td className="es-num">{x.leads}</td>
                          <td className="es-num">{x.simulacoes}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="es-card">
            <div className="es-cab">
              <div>
                <h2>Trabalho da automação</h2>
                <p className="es-sub">Lembretes que o agente mandou sozinho, por tipo de toque: quantos leads responderam e quantos mandaram documento antes do toque seguinte</p>
              </div>
              <span className="es-lado">{r.totalLembretes} lembretes · {r.totalRetomadas} retomadas · {r.totalDocumentos} com documento</span>
            </div>
            {r.lembretes.length === 0 ? (
              <p className="es-nota">Nenhum lembrete saiu para esses leads.</p>
            ) : (
              <div className="es-rol">
                <table className="es-tb">
                  <thead>
                    <tr><th>Onde o lead tinha parado</th><th>Toque</th><th className="es-num">Envios</th><th className="es-num">Leads</th><th className="es-num">Responderam</th><th className="es-num">% resposta</th><th className="es-num">Mandaram documento</th><th className="es-num">% documento</th><th className="es-num">Tempo até responder</th></tr>
                  </thead>
                  <tbody>
                    {r.lembretes.map((x, i) => {
                      const primeira = i === 0 || r.lembretes[i - 1].situacao !== x.situacao;
                      const linhas = r.lembretes.filter((y) => y.situacao === x.situacao).length;
                      return (
                        <tr key={`${x.situacao}|${x.midia}`}>
                          {primeira && <td className="es-forte" rowSpan={linhas}>{ROTULO_SITUACAO_LEMBRETE[x.situacao] ?? x.situacao}</td>}
                          <td>{ROTULO_MIDIA_TOQUE[x.midia] ?? x.midia}{x.comBanner ? <span className="es-mu"> · {x.comBanner} com banner</span> : null}</td>
                          <td className="es-num">{x.lembretes}</td>
                          <td className="es-num">{x.leads}</td>
                          <td className="es-num">{x.voltaram}</td>
                          <Taxa a={x.voltaram} b={x.lembretes} />
                          {/* Documento só se mede de quem já aceitou mandar; antes disso, só aparece se aconteceu. */}
                          {x.documentos || x.situacao === "primeiro_documento" || x.situacao === "documentos" ? (
                            <>
                              <td className="es-num">{x.documentos}</td>
                              <Taxa a={x.documentos} b={x.lembretes} />
                            </>
                          ) : (
                            <td className="es-num es-mu" colSpan={2}>antes dos documentos</td>
                          )}
                          <td className="es-num">{x.respostaMin === null ? <span className="es-mu">sem resposta</span> : duracao(x.respostaMin)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="es-divisor">ANÁLISE</div>

          <div className="es-tres">
            <section className="es-card">
              <div className="es-cab"><div><h2>Tempo de produção</h2><p className="es-sub">Mediana entre uma estação e a seguinte</p></div></div>
              {r.ciclo.map((c) => (
                <div className="es-tile" key={c.rotulo}><div className="es-r">{c.rotulo}</div><div className="es-v">{duracao(c.minutos)}</div><div className="es-a">{c.n} {c.n === 1 ? "lead medido" : "leads medidos"}</div></div>
              ))}
            </section>
            <section className="es-card">
              <div className="es-cab"><div><h2>Renda declarada</h2><p className="es-sub">{r.comRenda} {r.comRenda === 1 ? "lead disse" : "leads disseram"} a renda da família</p></div></div>
              {r.faixas.map((x) => (
                <div className={`es-hb${x.n === maiorFaixa && x.n > 0 ? " es-top" : ""}`} key={x.rotulo}>
                  <span>{x.rotulo}</span>
                  <span className="es-hb-tr"><i style={{ width: `${((x.n / maiorFaixa) * 100).toFixed(0)}%` }} /></span>
                  <span className="es-hb-q">{x.n}</span>
                </div>
              ))}
              <div className="es-tile es-tile-esp"><div className="es-r">Crédito simulado (mediana)</div><div className="es-v">{r.creditoMediano ? `R$ ${inteiro(r.creditoMediano)}` : "sem dado"}</div><div className="es-a">{r.chegou[E.simulacao]} simulações</div></div>
            </section>
            <section className="es-card">
              <div className="es-cab"><div><h2>Atendimento da IA</h2><p className="es-sub">Como o agente trabalhou com esses leads</p></div></div>
              <div className="es-tile"><div className="es-r">Tempo de resposta (mediana)</div><div className="es-v">{r.ia.latenciaMs ? `${(r.ia.latenciaMs / 1000).toFixed(1).replace(".", ",")} s` : "sem dado"}</div><div className="es-a">para montar cada resposta</div></div>
              <div className="es-tile"><div className="es-r">Dúvidas levadas ao corretor</div><div className="es-v">{r.ia.duvidas}</div><div className="es-a">em {r.ia.leadsComDuvida} {r.ia.leadsComDuvida === 1 ? "lead" : "leads"} · {r.ia.comCorretor} {r.ia.comCorretor === 1 ? "conversa assumida" : "conversas assumidas"} pelo corretor</div></div>
              <div className="es-tile"><div className="es-r">Custo de IA por lead atendido</div><div className="es-v">US$ {(r.ia.atendidos ? r.ia.custoUsd / r.ia.atendidos : 0).toFixed(2).replace(".", ",")}</div><div className="es-a">US$ {r.ia.custoUsd.toFixed(2).replace(".", ",")} em {r.ia.atendidos} leads</div></div>
            </section>
          </div>

          <section className="es-card">
            <div className="es-cab">
              <div><h2>Leads na esteira</h2><p className="es-sub">Um por linha, do mais recente ao mais antigo</p></div>
              <span className="es-lado">{r.total} leads</span>
            </div>
            <div className="es-rol">
              <table className="es-tb">
                <thead>
                  <tr><th>Lead</th><th>Entrada</th><th>Origem</th><th>Ponto atual</th><th className="es-num">Renda</th><th className="es-num">Documentos</th><th className="es-num">Parado há</th><th>Próximo lembrete</th></tr>
                </thead>
                <tbody>
                  {(todasAsLinhas ? linhasDaTabela : linhasDaTabela.slice(0, LINHAS_INICIAIS)).map((l) => {
                    const p = pontoDoLead(l);
                    const [bg, fg] = PILULA[p.grupo];
                    const prox = l.proximo_lembrete_em && Date.parse(l.proximo_lembrete_em) > agora ? diaHora(l.proximo_lembrete_em) : null;
                    return (
                      <tr key={l.id}>
                        <td className="es-forte">{l.nome ?? "Sem nome"}{l.telefone_final && <small>final {l.telefone_final}</small>}</td>
                        <td>{diaHora(l.criado_em)}</td>
                        <td>{ROTULO_ORIGEM[l.origem]}</td>
                        <td><span className="es-pil" style={{ background: bg, color: fg }}>{p.texto.toUpperCase()}</span></td>
                        <td className="es-num">{l.renda !== null ? `R$ ${inteiro(l.renda)}` : <span className="es-mu">não disse</span>}</td>
                        <td className="es-num">{l.docs_total ? `${l.docs_aceitos} de ${l.docs_total}` : ""}</td>
                        <td className="es-num">{duracao((agora - Date.parse(l.ultima_entrada_em ?? l.criado_em)) / 60000)}</td>
                        <td>{prox ?? <span className="es-mu">sem lembrete</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!todasAsLinhas && linhasDaTabela.length > LINHAS_INICIAIS && (
              <button type="button" className="es-mais" onClick={() => setTodasAsLinhas(true)}>Mostrar os {linhasDaTabela.length} leads</button>
            )}
          </section>
        </>
      )}
    </>
  );
}
