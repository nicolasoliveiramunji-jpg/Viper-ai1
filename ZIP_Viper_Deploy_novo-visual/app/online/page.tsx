"use client";
import { HunterExperience } from "../../components/HunterExperience";

/** AURORA Online: mesmo motor do Hunter (fontes públicas, Lead
 * Score, ações premium), filtrando só empresas que já estão online
 * (Instagram/Linktree/Facebook/avaliação/listagem) e sem site próprio. */
export default function Online() {
  return <HunterExperience mode="online" />;
}
