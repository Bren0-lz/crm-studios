/**
 * Parte genérica das importações por planilha (clientes, participantes de evento, leads): acha o
 * cabeçalho, a largura útil e as colunas com exemplos para a tela de mapeamento. O que cada
 * importação reconhece e valida fica no próprio módulo.
 */

/** Título comparável: minúsculas, sem acentos, só letras e números ("E-mail" → "email"). */
export function normalizeImportHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isBlankImportRow(row: readonly string[]): boolean {
  return row.every((cell) => cell.trim() === "");
}

export interface ImportSheetColumn {
  index: number;
  title: string;
  samples: string[];
}

export interface ImportSheet {
  /** Posição do cabeçalho (primeira linha não vazia) em `rows`. */
  headerIndex: number;
  /** Título de cada coluna como veio na planilha (vazio na coluna sem título). */
  titles: string[];
  /** Título sem espaços nas pontas e até 3 exemplos (80 caracteres) de cada coluna. */
  columns: ImportSheetColumn[];
}

/**
 * Lê a moldura da planilha: a primeira linha não vazia é o cabeçalho. Linhas de dados podem ter
 * mais células que o cabeçalho (coluna sem título); colunas vazias no fim (comuns em XLSX com
 * formatação) ficam de fora. `null` = arquivo vazio.
 */
export function readImportSheet(
  rows: readonly (readonly string[])[],
): ImportSheet | null {
  const headerIndex = rows.findIndex((row) => !isBlankImportRow(row));
  const header = rows[headerIndex];
  if (headerIndex < 0 || !header) return null;
  const width = rows.reduce((max, row, index) => {
    if (index < headerIndex) return max;
    let last = row.length;
    while (last > max && (row[last - 1] ?? "").trim() === "") last -= 1;
    return Math.max(max, last);
  }, 0);
  const titles = Array.from(
    { length: width },
    (_, index) => header[index] ?? "",
  );
  const data = rows.slice(headerIndex + 1);
  const columns = titles.map((title, index) => {
    const samples: string[] = [];
    for (const row of data) {
      const text = (row[index] ?? "").trim();
      if (text) samples.push(text.slice(0, 80));
      if (samples.length === 3) break;
    }
    return { index, title: title.trim(), samples };
  });
  return { headerIndex, titles, columns };
}
