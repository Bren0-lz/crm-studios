// Recebe a consulta em minúsculas e sem acentos. Uma ação negada não participa
// da busca, mas outras condições (ex.: “sem vaga”, “sem assinatura”) continuam.
const excludedActions = [
  [
    /^(?:excluir|apagar|deletar|remover)\b.*\b(?:de vez|em definitivo|definitivamente)\b/,
    ["definitivo", "definitivamente"],
  ],
  [
    /^(?:excluir|apagar|deletar|remover|mandar para (?:a )?lixeira|tirar(?: \w+){0,3} da (?:lista|fila|turma))\b/,
    ["excluir", "lixeira"],
  ],
  [/^(?:cancelar|desmarcar)\b/, ["cancelar"]],
  [/^(?:remarcar|reagendar)\b/, ["remarcar"]],
  [/^(?:criar|cadastrar|fazer outr[oa])\b/, ["criar"]],
  [
    /^(?:cobrar|gerar (?:uma )?cobranca|contratar|vender)\b/,
    ["cobrar", "contratar", "vender"],
  ],
  [/^(?:emitir|gerar (?:uma )?nota fiscal)\b/, ["emitir"]],
] as const;

export function separateConstraints(text: string) {
  const excluded = new Set<string>();
  const task = text.replace(
    /\b(?:sem|nao(?: quero| vou)?)\s+([^,.!?;\n]+?)(?=\s+(?:mas|e\s+(?:sem|quero))\b|[,.!?;\n]|$)/g,
    (clause: string, action: string) => {
      const constraint = excludedActions.find(([pattern]) =>
        pattern.test(action),
      );
      if (!constraint) return clause;
      for (const verb of constraint[1]) excluded.add(verb);
      return " ";
    },
  );
  return { task, excluded };
}

export interface Clarification {
  question: string;
  ids: string[];
}

// Combina ação e assunto para reconhecer expressões da recepção. Deixe casos
// sem sinais suficientes seguirem para a busca normal, sem escolher por suposição.
export function recognizeTask(text: string): {
  guide?: string;
  clarification?: Clarification;
  unavailable?: string;
} {
  if (
    /\b(?:nota fiscal|notas fiscais|nf[ -]?e)\b/.test(text) &&
    /\b(?:emitir|emissao|gerar|fac[oa]|fazer|criar)\b/.test(text) &&
    !/\b(?:registrar|anexar|importar)\b/.test(text)
  ) {
    return {
      unavailable:
        "O manual não cobre a emissão de nota fiscal no CRM. Para registrar um documento já emitido por fora, consulte FI33, Registrar uma operação externa com comprovante.",
    };
  }

  const appointment =
    /\b(?:agendamento|atendimento|aula|sessao|consulta|horario|cartao)\b/.test(
      text,
    );
  if (
    appointment &&
    /\b(?:observacao|anotacao)\b/.test(text) &&
    /\b(?:errad[oa]|corrigir|acertar|editar|alterar)\b/.test(text)
  ) {
    if (/\b(?:agendad[oa]|confirmad[oa]|finalizad[oa])\b/.test(text))
      return { guide: "AG06" };
    if (/\b(?:ja veio|antig[oa]|realizad[oa]|concluid[oa])\b/.test(text)) {
      return {
        clarification: {
          question:
            "Qual situação aparece no cartão da Agenda: Agendado, Confirmado ou Finalizado?",
          ids: ["AG06"],
        },
      };
    }
  }
  if (
    appointment &&
    !/\b(?:turma|cancelar|desmarcar|apagar|excluir)\b/.test(text) &&
    /\b(?:dia errado|data errada|(?:passar|mudar|jogar) (?:\w+ ){0,3}(?:pra|para) (?:amanha|outro dia|outra data))\b/.test(
      text,
    )
  ) {
    return { guide: "AG07" };
  }

  const event = /\b(?:evento|aulao|workshop)\b/.test(text);
  if (
    event &&
    /\b(?:marcar|agendar)\b/.test(text) &&
    /\bavaliacao\b/.test(text) &&
    !/\b(?:cancelar|desmarcar|reagendar|remarcar)\b/.test(text)
  )
    return { guide: "EV12" };
  if (
    event &&
    /\b(?:planilha|csv|xlsx)\b/.test(text) &&
    /\b(?:colocar|coloco|trazer|carregar|subir|importar)\b/.test(text) &&
    !/\b(?:exportar|baixar)\b/.test(text)
  ) {
    return { guide: "EV07" };
  }
  if (
    /\brecibos?\b/.test(text) &&
    /\b(?:cade|listar|ver|encontrar|filtrar|onde)\b/.test(text) &&
    /\b(?:sem assinatura|(?:nao|ainda nao) assinad[oa]s?|pendentes? de assinatura)\b/.test(
      text,
    )
  ) {
    return { guide: "FI35" };
  }

  if (
    /\b(?:alun[oa]|cliente|paciente) nov[oa]\b/.test(text) &&
    /\b(?:deixar|anotar|guardar|colocar|ponho|coloco)\b/.test(text) &&
    /\b(?:dados|ficha|cadastro)\b/.test(text) &&
    !/\b(?:contratar|vender|agendar|matricular)\b/.test(text)
  ) {
    return { guide: "cadastrar-cliente" };
  }

  if (
    /\bpix\b/.test(text) &&
    /\b(?:me (?:mandou|enviou|pagou|fez)|recebi|caiu|entrou)\b/.test(text) &&
    /\b(?:mensalidade|parcela|cobranca|atraso)\b/.test(text) &&
    !/\b(?:estornar|estorno|devolver|duplicad[oa]|dividid[oa]|dividir|outra forma)\b/.test(
      text,
    )
  ) {
    if (/\b(?:parcial|metade|so uma parte|so parte)\b/.test(text))
      return { guide: "FI03" };
    const fullPayment = "registrar-o-pagamento-de-uma-parcela-ja-recebida";
    if (/\b(?:integral|inteir[oa]|valor todo|tudo|valor total)\b/.test(text))
      return { guide: fullPayment };
    return {
      clarification: {
        question: "O Pix pagou o valor inteiro da parcela ou só uma parte?",
        ids: [fullPayment, "FI03"],
      },
    };
  }

  return {};
}
