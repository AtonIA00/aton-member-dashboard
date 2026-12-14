/**
 * Prova das contas do painel do retarget do Aton Launch (sem banco e sem rede):
 *   npx tsx scripts/esteira-retarget-teste.mts
 */
import type { RetomadaEsteira } from "../lib/esteira/tipos";
import { contarVoltas, porAnuncioRetarget, porSituacaoDaVolta, separarVoltasDoRetarget, situacaoDaVolta } from "../lib/esteira/retarget";

let falhas = 0;
const ok = (nome: string, cond: boolean, det = "") => {
  if (!cond) falhas++;
  console.log((cond ? "ok   " : "FALHA") + " " + nome + (cond ? "" : " " + det));
};

let n = 0;
function volta(p: Partial<RetomadaEsteira> = {}): RetomadaEsteira {
  n++;
  return {
    id: `r${n}`, nome: `Pessoa ${n}`, telefone_final: "1234", criado_em: "2026-12-01T12:00:00Z", voltou_em: `2026-12-14T1${n % 10}:00:00Z`, voltas: 1,
    por: "anuncio", anuncio_id: "A", horas_parado: 200, boas_vindas: "enviada", etapa_ao_voltar: "E3_documentos", etapa_agora: "E3_documentos",
    docs_ao_voltar: 0, docs_depois: 0, docs_total: 6, completos_antes: false, completos_depois: false, completos_depois_em: null,
    aprovado_depois: false, visita_depois: false, mensagens_depois: 1, estacoes: [], ...p,
  };
}

const rs = [
  volta({ etapa_ao_voltar: "E2_simulacao", docs_total: 0, mensagens_depois: 3, docs_depois: 2 }),
  volta({ docs_ao_voltar: 0 }),
  volta({ docs_ao_voltar: 3, docs_depois: 3, completos_depois: true, mensagens_depois: 5, anuncio_id: "B" }),
  volta({ docs_ao_voltar: 2, mensagens_depois: 2, anuncio_id: "B" }),
  volta({ etapa_ao_voltar: "E5b_pendencia", completos_antes: true, aprovado_depois: true, boas_vindas: "nao" }),
  volta({ etapa_ao_voltar: "vini", completos_antes: true, boas_vindas: "nao", por: "mensagem", anuncio_id: null }),
  volta({ anuncio_id: "X" }),
];

// Situação na volta.
ok("simulação = antes dos documentos", situacaoDaVolta(rs[0]) === "antes_dos_documentos");
ok("E3 sem documento", situacaoDaVolta(rs[1]) === "sem_documento");
ok("E3 com documento = parcial", situacaoDaVolta(rs[2]) === "documentos_parciais");
ok("pendência = completos", situacaoDaVolta(rs[4]) === "completos");
ok("com o Vini vem antes de completos", situacaoDaVolta(rs[5]) === "fora_do_agente");

// Contagem geral.
const c = contarVoltas(rs);
ok("voltaram", c.voltaram === 7);
ok("conversaram (2+ mensagens)", c.conversaram === 3, String(c.conversaram));
ok("mandaram documento", c.docNovo === 2, String(c.docNovo));
ok("MQL recuperado", c.completos === 1);
ok("aprovados", c.aprovados === 1);

// Por situação: só as que têm alguém, na ordem do caminho.
const s = porSituacaoDaVolta(rs);
ok("situações na ordem", s.map((x) => x.situacao).join(",") === "antes_dos_documentos,sem_documento,documentos_parciais,completos,fora_do_agente", s.map((x) => x.situacao).join(","));
ok("sem documento: 2 voltaram (rs[1] e rs[6])", s.find((x) => x.situacao === "sem_documento")?.voltaram === 2);
ok("parciais: 1 MQL", s.find((x) => x.situacao === "documentos_parciais")?.completos === 1);
ok("vazio = sem linhas", porSituacaoDaVolta([]).length === 0);

// Por anúncio: Meta primeiro por gasto, depois só do Core, depois sem anúncio.
const a = porAnuncioRetarget(rs, [
  { id: "A", gasto: 40, impressoes: 900, conversas: 4 },
  { id: "B", gasto: 60, impressoes: 1200, conversas: 6 },
  { id: "C", gasto: 5, impressoes: 100, conversas: 0 },
]);
ok("ordem das linhas", a.map((x) => x.id).join(",") === "B,A,C,X,sem_anuncio", a.map((x) => x.id).join(","));
ok("B: 2 voltas, 1 MQL", a[0].voltaram === 2 && a[0].completos === 1);
ok("A: 3 voltas (rs 0, 1, 4)", a[1].voltaram === 3, String(a[1].voltaram));
ok("C: gasto sem volta", a[2].voltaram === 0 && a[2].gasto === 5);
ok("X: fora da campanha, sem gasto", a[3].gasto === null && a[3].voltaram === 1);
ok("sem anúncio: a volta pela mensagem", a[4].voltaram === 1 && a[4].gasto === null);
ok("soma das voltas bate", a.reduce((t, x) => t + x.voltaram, 0) === rs.length);
ok("sem Meta: só linhas do Core", porAnuncioRetarget(rs, []).every((x) => x.gasto === null));

// Separação: volta pelo retarget x volta por anúncio de captação (14/12/2026, 2 leads de E0 tocaram de novo na captação).
{
  const r1 = volta({ id: "s1", por: "anuncio", anuncio_id: "111" });
  const r2 = volta({ id: "s2", por: "anuncio", anuncio_id: "999" });
  const r3 = volta({ id: "s3", por: "mensagem", anuncio_id: null });
  const r4 = volta({ id: "s4", por: "anuncio", anuncio_id: null });
  const s = separarVoltasDoRetarget([r1, r2, r3, r4], ["111", "222"]);
  ok("separa: anúncio do retarget fica", s.doRetarget.some((x) => x.id === "s1"));
  ok("separa: mensagem pronta fica", s.doRetarget.some((x) => x.id === "s3"));
  ok("separa: anúncio de captação sai", s.outros.some((x) => x.id === "s2") && !s.doRetarget.some((x) => x.id === "s2"));
  ok("separa: cartão sem id de anúncio sai", s.outros.some((x) => x.id === "s4"));
  ok("separa: soma bate", s.doRetarget.length + s.outros.length === 4);
  const sem = separarVoltasDoRetarget([r1, r2], null);
  ok("sem a Meta: tudo fica", sem.doRetarget.length === 2 && sem.outros.length === 0);
}

console.log(falhas ? `\n${falhas} falha(s)` : "\ntudo certo");
if (falhas) process.exit(1);
