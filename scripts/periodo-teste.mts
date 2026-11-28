/**
 * Prova dos períodos do dashboard no fuso de Brasília (sem banco):
 *   node scripts/periodo-teste.mts
 *
 * Caso de origem (27/11/2026, 21h04 de Brasília): "Hoje" mostrava 0 leads com 6 leads do dia
 * no banco, porque o dia corrente era calculado em UTC e já era 28/11.
 */
import { fimDoDiaBrasilia, hojeEmBrasilia, inicioDoDiaBrasilia, previousRange, resolvePeriod } from "../lib/period.ts";

let falhas = 0;
const ok = (nome: string, cond: boolean, det = "") => {
  if (!cond) falhas++;
  console.log((cond ? "ok   " : "FALHA") + " " + nome + (cond ? "" : " " + det));
};
const r = (k: Parameters<typeof resolvePeriod>[0], agora: Date) => resolvePeriod(k, undefined, undefined, agora);
const eh = (x: { from: string | null; to: string | null }, from: string | null, to: string | null) => x.from === from && x.to === to;

// 21h04 de Brasília em 27/11 = 00h04 UTC de 28/11.
const noite = new Date("2026-11-28T00:04:00Z");
ok("21h04 de Brasília: hoje é 27/11", hojeEmBrasilia(noite) === "2026-11-27", hojeEmBrasilia(noite));
ok("Hoje = 27/11", eh(r("today", noite), "2026-11-27", "2026-11-27"), JSON.stringify(r("today", noite)));
ok("Ontem = 26/11", eh(r("yesterday", noite), "2026-11-26", "2026-11-26"));
ok("7 dias = 21 a 27/11", eh(r("7d", noite), "2026-11-21", "2026-11-27"));
ok("14 dias = 14 a 27/11", eh(r("14d", noite), "2026-11-14", "2026-11-27"));
ok("30 dias = 29/10 a 27/11", eh(r("30d", noite), "2026-10-29", "2026-11-27"));
ok("90 dias = 30/08 a 27/11", eh(r("90d", noite), "2026-08-30", "2026-11-27"));
ok("Mês atual = 01 a 27/11", eh(r("this_month", noite), "2026-11-01", "2026-11-27"));
ok("Mês passado = outubro inteiro", eh(r("last_month", noite), "2026-10-01", "2026-10-31"));
ok("Todo período sem limites", eh(r("all", noite), null, null));

// Durante o dia nada muda.
const tarde = new Date("2026-11-27T17:00:00Z"); // 14h de Brasília
ok("14h de Brasília: Hoje = 27/11", eh(r("today", tarde), "2026-11-27", "2026-11-27"));
// 23h59 e a virada.
ok("23h59 de Brasília ainda é 27/11", hojeEmBrasilia(new Date("2026-11-28T02:59:00Z")) === "2026-11-27");
ok("meia-noite de Brasília vira 28/11", hojeEmBrasilia(new Date("2026-11-28T03:00:00Z")) === "2026-11-28");

// Última noite do mês e do ano: o mês e o ano também são os de Brasília.
const fimDoMes = new Date("2026-12-01T01:30:00Z"); // 30/11, 22h30
ok("30/11 às 22h30: Mês atual é novembro", eh(r("this_month", fimDoMes), "2026-11-01", "2026-11-30"), JSON.stringify(r("this_month", fimDoMes)));
ok("30/11 às 22h30: Mês passado é outubro", eh(r("last_month", fimDoMes), "2026-10-01", "2026-10-31"));
const reveillon = new Date("2027-01-01T02:00:00Z"); // 31/12/2026, 23h
ok("31/12 às 23h: Hoje é 31/12/2026", eh(r("today", reveillon), "2026-12-31", "2026-12-31"));
ok("31/12 às 23h: Mês passado é novembro", eh(r("last_month", reveillon), "2026-11-01", "2026-11-30"));

// Personalizado não depende do relógio.
ok("Personalizado passa direto", eh(resolvePeriod("custom", "2026-11-01", "2026-11-10", noite), "2026-11-01", "2026-11-10"));
ok("Personalizado inválido vira sem limite", eh(resolvePeriod("custom", "ontem", undefined, noite), null, null));

// Comparativo segue coerente com o dia de Brasília.
const ant = previousRange(r("today", noite), "today");
ok("anterior de Hoje é Ontem (26/11)", !!ant && eh(ant, "2026-11-26", "2026-11-26"));

// A coluna `data` guarda o dia nos dois formatos; os 10 primeiros caracteres são o dia de Brasília.
const doBuilder = "2026-11-27T00:00:00+00:00";
const doCore = "2026-11-27T03:00:00+00:00";
const hoje = r("today", noite);
const dentro = (data: string) => data.slice(0, 10) >= (hoje.from as string) && data.slice(0, 10) <= (hoje.to as string);
ok("lead gravado à meia-noite UTC entra em Hoje", dentro(doBuilder));
ok("lead gravado à meia-noite de Brasília entra em Hoje", dentro(doCore));
// E a borda que vai ao banco (data >= <dia>T00:00:00Z e <= <dia>T23:59:59.999Z) pega os dois.
const de = Date.parse(`${hoje.from}T00:00:00Z`);
const ate = Date.parse(`${hoje.to}T23:59:59.999Z`);
ok("a borda do banco pega os dois formatos", [doBuilder, doCore].every((d) => Date.parse(d) >= de && Date.parse(d) <= ate));

// Coluna com horário de verdade (disparo_at): o dia vai das 03h UTC às 02h59 UTC do dia seguinte.
ok("início do dia de Brasília em UTC", new Date(inicioDoDiaBrasilia("2026-11-27")).toISOString() === "2026-11-27T03:00:00.000Z");
ok("fim do dia de Brasília em UTC", new Date(fimDoDiaBrasilia("2026-11-27")).toISOString() === "2026-11-28T02:59:59.999Z");
const disparo22h = Date.parse("2026-11-28T01:00:00Z"); // 27/11, 22h de Brasília
ok("disparo das 22h de Brasília fica no dia 27", disparo22h >= Date.parse(inicioDoDiaBrasilia("2026-11-27")) && disparo22h <= Date.parse(fimDoDiaBrasilia("2026-11-27")));

console.log(falhas ? `\n${falhas} FALHA(S)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
