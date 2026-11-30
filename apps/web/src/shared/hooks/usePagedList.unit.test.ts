import type { ListPage } from "@crm/contracts";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { pagedResponse } from "../../test-support/paged-list";
import { type PagedListQuery, usePagedList } from "./usePagedList";

interface Filter {
  status: "all" | "even";
}

const numbers = Array.from({ length: 30 }, (_, index) => index);

/** Servidor falso: filtra, aplica a busca e pagina como a API (`offset`/`limit` na URL). */
function server() {
  const queries: Array<PagedListQuery<Filter>> = [];
  const fetchPage = vi.fn(async (query: PagedListQuery<Filter>) => {
    queries.push(query);
    const visible = numbers.filter(
      (value) =>
        (query.filter.status === "all" || value % 2 === 0) &&
        String(value).includes(query.search),
    );
    return pagedResponse(
      `/items/page?offset=${query.offset}&limit=${query.limit}`,
      visible,
    );
  });
  return { fetchPage, queries };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe("usePagedList (PG1)", () => {
  it("pede 25 por página, informa o total e a próxima página pede offset=25", async () => {
    const { fetchPage, queries } = server();
    const { result } = renderHook(() =>
      usePagedList({ fetchPage, filter: { status: "all" } as Filter }),
    );
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toHaveLength(25);
    expect(result.current).toMatchObject({
      total: 30,
      page: 1,
      pageCount: 2,
      error: "",
      empty: false,
    });
    expect(queries.at(-1)).toEqual({
      filter: { status: "all" },
      search: "",
      offset: 0,
      limit: 25,
    });

    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.page).toBe(2));
    expect(queries.at(-1)?.offset).toBe(25);
    expect(result.current.items).toEqual([25, 26, 27, 28, 29]);
    expect(result.current.page).toBe(2);
  });

  it("mantém a página atual e o menu até chegarem os itens do novo tamanho", async () => {
    const next = deferred<ListPage<number>>();
    const { fetchPage } = server();
    const { result } = renderHook(() =>
      usePagedList({ fetchPage, filter: { status: "all" } as Filter }),
    );
    await waitFor(() => expect(result.current.items).toHaveLength(25));
    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.page).toBe(2));
    fetchPage.mockImplementationOnce(() => next.promise);
    act(() => result.current.setPage(1, 10));
    expect(result.current).toMatchObject({
      loading: false,
      page: 2,
      offset: 25,
      pageSize: 25,
    });
    expect(result.current.items).toHaveLength(5);
    await act(async () =>
      next.resolve({
        items: numbers.slice(0, 10),
        total: 30,
        offset: 0,
        limit: 10,
      }),
    );
    expect(result.current).toMatchObject({
      page: 1,
      offset: 0,
      pageSize: 10,
      pageCount: 3,
    });
    expect(result.current.items).toHaveLength(10);
  });

  it("mudar o filtro volta à página 1 e muda o total", async () => {
    const { fetchPage, queries } = server();
    const { result, rerender } = renderHook(
      ({ filter }: { filter: Filter }) => usePagedList({ fetchPage, filter }),
      { initialProps: { filter: { status: "all" } as Filter } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.setPage(2));
    await waitFor(() => expect(queries.at(-1)?.offset).toBe(25));
    await waitFor(() => expect(result.current.loading).toBe(false));

    // Mesmo conteúdo em outro objeto não conta como filtro novo.
    rerender({ filter: { status: "all" } });
    expect(result.current.page).toBe(2);

    rerender({ filter: { status: "even" } });
    expect(result.current.page).toBe(1);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(queries.at(-1)).toMatchObject({
      filter: { status: "even" },
      offset: 0,
    });
    expect(result.current.total).toBe(15);
    expect(result.current.pageCount).toBe(1);
  });

  it("espera a digitação parar antes de buscar e volta à página 1", async () => {
    const { fetchPage, queries } = server();
    const { result, rerender } = renderHook(
      ({ search }: { search: string }) =>
        usePagedList({
          fetchPage,
          filter: { status: "all" } as Filter,
          search,
          debounceMs: 30,
        }),
      { initialProps: { search: "" } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.setPage(2));
    await waitFor(() => expect(queries.at(-1)?.offset).toBe(25));
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ search: "1" });
    rerender({ search: "1 " });
    rerender({ search: "2" });
    expect(result.current.search).toBe("");
    await waitFor(() => expect(result.current.search).toBe("2"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const searches = queries.map((query) => query.search);
    expect(searches).not.toContain("1");
    expect(queries.at(-1)).toMatchObject({ search: "2", offset: 0 });
    expect(result.current.page).toBe(1);
    expect(result.current.items).toEqual([
      2, 12, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29,
    ]);
  });

  it("descarta a resposta de uma consulta já trocada", async () => {
    const pending = new Map<
      string,
      ReturnType<typeof deferred<ListPage<string>>>
    >();
    const fetchPage = vi.fn((query: PagedListQuery<Filter>) => {
      const next = deferred<ListPage<string>>();
      pending.set(query.filter.status, next);
      return next.promise;
    });
    const { result, rerender } = renderHook(
      ({ filter }: { filter: Filter }) => usePagedList({ fetchPage, filter }),
      { initialProps: { filter: { status: "all" } as Filter } },
    );
    await waitFor(() => expect(pending.has("all")).toBe(true));
    rerender({ filter: { status: "even" } });
    await waitFor(() => expect(pending.has("even")).toBe(true));

    await act(async () => {
      pending
        .get("even")!
        .resolve({ items: ["nova"], total: 1, offset: 0, limit: 25 });
    });
    await act(async () => {
      pending
        .get("all")!
        .resolve({ items: ["velha"], total: 9, offset: 0, limit: 25 });
    });
    expect(result.current.items).toEqual(["nova"]);
    expect(result.current.total).toBe(1);
    expect(result.current.loading).toBe(false);
  });

  it("informa erro e lista vazia, e recarrega sob pedido", async () => {
    let fail = true;
    const fetchPage = vi.fn(async () => {
      if (fail) throw new Error("Falha ao carregar.");
      return { items: [], total: 0, offset: 0, limit: 25 } as ListPage<number>;
    });
    const { result } = renderHook(() =>
      usePagedList({ fetchPage, filter: {} }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("Falha ao carregar.");
    expect(result.current.empty).toBe(false);

    fail = false;
    act(() => result.current.reload());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ error: "", empty: true, total: 0 });
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
