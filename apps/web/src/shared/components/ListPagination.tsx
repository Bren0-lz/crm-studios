import { LIST_MAX_PAGE_SIZE, LIST_PAGE_SIZE } from "@crm/contracts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useId } from "react";
import { pageCountOf } from "../hooks/usePagedList";
import { plural } from "../lib/formatting";

/** Mantém as extremidades e uma janela de páginas ao redor da atual. */
function visiblePages(current: number, count: number) {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const start = Math.max(1, Math.min(current - 1, count - 2));
  const pages = new Set([1]);
  for (let page = start; page <= Math.min(start + 2, count); page++) {
    pages.add(page);
  }
  pages.add(count);
  return [...pages];
}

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
  onPageChange: (page: number, pageSize?: number) => void;
  label: string;
  itemLabel: readonly [string, string];
}) {
  const jumpId = useId();
  if (total === 0) return null;
  const pageCount = pageCountOf(total, pageSize);
  const current = Math.min(Math.max(1, page), pageCount);
  const pages = visiblePages(current, pageCount);
  return (
    <nav className="list-pagination" aria-label={label}>
      <span
        className="list-pagination-status"
        aria-live="polite"
        aria-atomic="true"
      >
        {`Página ${current} de ${pageCount} · ${plural(total, itemLabel[0], itemLabel[1])}`}
      </span>
      <div className="list-pagination-pages">
        <button
          type="button"
          className="text-button"
          aria-label="Anterior"
          title="Página anterior"
          disabled={current === 1}
          onClick={() => onPageChange(current - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {pages.map((number, index) => (
          <Fragment key={number}>
            {index > 0 && number - pages[index - 1]! > 1 && (
              <button
                type="button"
                className="text-button list-pagination-gap"
                popoverTarget={jumpId}
                aria-label="Ir para outra página"
                title="Ir para outra página"
              >
                …
              </button>
            )}
            <button
              type="button"
              className="text-button"
              aria-label={`Página ${number}`}
              aria-current={number === current ? "page" : undefined}
              onClick={() => onPageChange(number)}
            >
              {number}
            </button>
          </Fragment>
        ))}
        <button
          type="button"
          className="text-button"
          aria-label="Próxima"
          title="Próxima página"
          disabled={current === pageCount}
          onClick={() => onPageChange(current + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      {pages.length < pageCount && (
        <form
          id={jumpId}
          popover="auto"
          className="list-pagination-jump"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const target = Number(new FormData(form).get("page"));
            form.hidePopover();
            form.reset();
            onPageChange(target);
          }}
        >
          <label>
            Ir para página{" "}
            <input
              name="page"
              type="number"
              inputMode="numeric"
              min={1}
              max={pageCount}
              required
              autoFocus
            />
          </label>
          <button className="primary-button button-sm" type="submit">
            Ir
          </button>
        </form>
      )}
      <label className="list-pagination-size">
        Por página
        <select
          aria-label="Itens por página"
          value={pageSize}
          onChange={(event) => onPageChange(1, Number(event.target.value))}
        >
          {[10, LIST_PAGE_SIZE, 50, LIST_MAX_PAGE_SIZE].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
