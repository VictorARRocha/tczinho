// Codigos de chamado ("#239134") dos casos de teste: usados na lista de casos e nas solicitacoes de teste.
import type { TestcaseHierarchyNode } from "@/services/data";

/** Cartao no Kanboard. O numero da sprint na URL nao importa (qualquer valor abre o cartao). */
export const linkKanboard = (codigo: string) => `https://kanboard.sci.com.br/sprint/0/solicitacao/${codigo}`;

const CODIGO = /#\s?(\d{4,})/g;

/** Chamados do caso: todos os "#codigo" da descricao, na ordem e sem repetir (um caso pode ter o
 *  chamado original e outros que incrementaram o teste). Sem nenhum, o final do nome da procedure
 *  (pConsultaFeriado_245993), que bate com a descricao em quase todos os casos. */
export function codigosDoCaso(n: TestcaseHierarchyNode): string[] {
  const daDescricao = [...new Set(Array.from((n.descricao || "").matchAll(CODIGO), (m) => m[1]))];
  if (daDescricao.length) return daDescricao;
  const daProcedure = (n.procedure_name || "").match(/(?:^|_)(\d{4,})$/)?.[1];
  return daProcedure ? [daProcedure] : [];
}
