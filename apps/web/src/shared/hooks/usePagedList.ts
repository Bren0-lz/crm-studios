import { LIST_PAGE_SIZE, type ListPage } from "@crm/contracts";
import { useEffect, useEffectEvent, useState } from "react";

/** Quantas páginas cabem `total` itens de `pageSize` (no mínimo 1). */
export function pageCountOf(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

/** O que a tela pede ao servidor: filtros, busca (já com debounce) e a fatia. */
export interface PagedListQuery<F> {
  filter: F;
  search: string;
  offset: number;
  limit: number;
}

export interface PagedListOptions<T, F> {
  /** Busca uma página no servidor (ex.: `GET /<recurso>/page?offset=&limit=`). */
  fetchPage: (query: PagedListQuery<F>) => Promise<ListPage<T>>;
  /** Filtros da tela; qualquer mudança (pelo conteúdo) volta à página 1. */
  filter: F;
  /** Texto do campo de busca; só vale `debounceMs` depois da última tecla. */
  search?: string;
  pageSize?: number;
  debounceMs?: number;
  /** Valor que, ao mudar, refaz a consulta na mesma página (ex.: `useDataVersion(...)`). */
  version?: unknown;
}

interface Settled<T> {
  key: string;
  sourceKey: string;
  page?: ListPage<T>;
  error?: string;
}

/**
 * Lista paginada no servidor: guarda a página (começa em 1), volta à primeira quando o filtro
 * ou a busca mudam, espera a digitação parar antes de buscar e ignora respostas de consultas
 * que já foram trocadas por outras. `loading`, `empty` e `error` alimentam `LoadingBlock`,
 * `EmptyState` e `ErrorBanner`; `items` mantém a última página recebida enquanto a próxima carrega.
 */
export function usePagedList<T, F>({
  fetchPage,
  filter,
  search = "",
  pageSize: defaultPageSize = LIST_PAGE_SIZE,
  debounceMs = 350,
  version,
}: PagedListOptions<T, F>) {
  const [selectedPageSize, setPageSize] = useState<number>();
  const pageSize = selectedPageSize ?? defaultPageSize;
  const [appliedSearch, setAppliedSearch] = useState(search);
  const [page, setPage] = useState(1);
  const [reloads, setReloads] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    if (search === appliedSearch) return;
    const timer = window.setTimeout(() => setAppliedSearch(search), debounceMs);
    return () => window.clearTimeout(timer);
  }, [search, appliedSearch, debounceMs]);

  // Filtro ou busca novos: volta à página 1 (ajuste durante a renderização, sem efeito).
  const filtersKey = JSON.stringify([filter, appliedSearch.trim()]);
  const criteria = JSON.stringify([filtersKey, pageSize]);
  const [pagedCriteria, setPagedCriteria] = useState(criteria);
  if (pagedCriteria !== criteria) {
    setPagedCriteria(criteria);
    setPage(1);
  }

  const offset = (page - 1) * pageSize;
  const sourceKey = JSON.stringify([filtersKey, reloads, version ?? null]);
  const key = JSON.stringify([sourceKey, offset, pageSize]);
  const request = useEffectEvent(() =>
    fetchPage({
      filter,
      search: appliedSearch.trim(),
      offset,
      limit: pageSize,
    }),
  );

  useEffect(() => {
    let current = true;
    request().then(
      (result) => {
        if (current) setSettled({ key, sourceKey, page: result });
      },
      (cause: unknown) => {
        if (current)
          setSettled({
            key,
            sourceKey,
            error:
              cause instanceof Error
                ? cause.message
                : "Não foi possível carregar a lista.",
          });
      },
    );
    // Consulta trocada (página, filtro, busca): a resposta atrasada é descartada.
    return () => {
      current = false;
    };
  }, [key, sourceKey]);

  const result = settled?.page;
  const pending = settled?.key !== key;
  // Ao navegar na mesma lista, as linhas e os controles mudam juntos quando a resposta chega.
  // Uma busca, filtro ou recarga continua usando o estado de carregamento da tela.
  const previousPage =
    pending && settled?.sourceKey === sourceKey ? result : undefined;
  const loading = pending && !previousPage;
  const error = !pending ? (settled?.error ?? "") : "";
  const total = result?.total ?? 0;
  const visibleSize = previousPage?.limit ?? pageSize;
  const visibleOffset = previousPage?.offset ?? offset;
  const pageCount = pageCountOf(total, visibleSize);

  // A página pedida ficou além do fim (ex.: itens removidos): vai para a última.
  if (!pending && result && total > 0 && page > pageCount) setPage(pageCount);

  return {
    items: result?.items ?? [],
    total,
    page: Math.floor(visibleOffset / visibleSize) + 1,
    pageCount,
    pageSize: visibleSize,
    offset: visibleOffset,
    setPage(nextPage: number, nextSize?: number) {
      if (nextSize !== undefined) setPageSize(nextSize);
      setPage(nextPage);
    },
    loading,
    error,
    empty: !loading && !error && total === 0,
    /** Busca efetivamente aplicada (depois do debounce). */
    search: appliedSearch,
    reload: () => setReloads((value) => value + 1),
  };
}
