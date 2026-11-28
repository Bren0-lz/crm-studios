import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageCountOf } from "../hooks/usePagedList";
import { plural } from "../lib/formatting";

/**
 * Navegação Anterior/Próxima de uma lista paginada, com "Página X de Y · N itens" (`total`
 * é o total da lista com os filtros, contado no servidor ou no navegador). `page` começa em 1.
 * Com uma página só, não aparece.
 */
export function ListPagination({
  page,
  pageSize,
  total,
  onPageChange,
  label,
  itemLabel,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  /** Nome acessível da navegação (ex.: "Paginação de clientes"). */
  label: string;
  /** Nome dos itens no singular e no plural (ex.: ["cliente", "clientes"]). */
  itemLabel: readonly [string, string];
}) {
  const pageCount = pageCountOf(total, pageSize);
  if (pageCount <= 1) return null;
  const current = Math.min(Math.max(1, page), pageCount);
  return (
    <nav className="list-pagination" aria-label={label}>
      <button
        type="button"
        className="secondary-button"
        disabled={current === 1}
        onClick={() => onPageChange(current - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
        Anterior
      </button>
      <span className="list-pagination-status" aria-live="polite">
        {`Página ${current} de ${pageCount} · ${plural(total, itemLabel[0], itemLabel[1])}`}
      </span>
      <button
        type="button"
        className="secondary-button"
        disabled={current === pageCount}
        onClick={() => onPageChange(current + 1)}
      >
        Próxima
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
