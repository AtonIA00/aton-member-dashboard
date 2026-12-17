"use client";

import { createContext, useContext, type ReactNode } from "react";
import { GRUPO_LABEL, type Grupo } from "./classify";

// Rótulo de exibição dos grupos por assinante. No funil até a venda (Launch e
// Portovelas, 11/11/2026) o produto não usa mais "Convertido": o grupo
// Agendado+ aparece como "Agendado" no filtro, nos gráficos e na tabela de
// leads, e o strip mostra Agendamentos, Reunião acontecida e Venda.
// No só qualifica (iGUi, 17/12/2026) a IA só faz as perguntas e passa o lead à
// consultora: o mesmo grupo aparece como "Qualificado".
export type Nomenclatura = "convertido" | "agendamentos" | "qualifica";
const NomenclaturaContext = createContext<Nomenclatura>("convertido");

export function NomenclaturaProvider({
  agendamentos,
  qualifica = false,
  children,
}: {
  agendamentos: boolean;
  qualifica?: boolean;
  children: ReactNode;
}) {
  const modo: Nomenclatura = qualifica ? "qualifica" : agendamentos ? "agendamentos" : "convertido";
  return <NomenclaturaContext.Provider value={modo}>{children}</NomenclaturaContext.Provider>;
}

export function rotuloGrupo(g: Grupo, modo: Nomenclatura): string {
  if (g !== "Agendado+" || modo === "convertido") return GRUPO_LABEL[g];
  return modo === "qualifica" ? "Qualificado" : "Agendado";
}

/** Nomenclatura do assinante atual. Estável entre renders, para servir de
 *  dependência de useMemo. */
export function useNomenclatura(): Nomenclatura {
  return useContext(NomenclaturaContext);
}

/** GRUPO_LABEL do assinante atual. */
export function useRotuloGrupo(): (g: Grupo) => string {
  const modo = useContext(NomenclaturaContext);
  return (g) => rotuloGrupo(g, modo);
}
