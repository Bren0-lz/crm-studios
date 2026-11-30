import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Identidade do comando da API em curso (QM16). O `onRequest` abre um contexto com um id por
 * requisição e tudo o que o armazenamento grava durante ela (registro de histórico, atendimento,
 * pagamento…) leva esse id (`operationId`). O histórico agrupa por ele: registros de comandos
 * diferentes nunca se juntam, mesmo concorrentes ou sobre o mesmo registro. Fora de requisição
 * (seeds, rotinas, testes que chamam o repositório direto) não há id e o registro fica solto.
 */
const storage = new AsyncLocalStorage<{ operationId: string }>();

export const operationScope = {
  /** Executa `callback` (e tudo o que ele disparar) no comando `operationId`. */
  run<T>(operationId: string, callback: () => T) {
    return storage.run({ operationId }, callback);
  },
};

/** Id do comando em curso, ou `null` fora de requisição. */
export function currentOperationId(): string | null {
  return storage.getStore()?.operationId ?? null;
}
