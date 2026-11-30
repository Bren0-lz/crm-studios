import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListPagination } from "./ListPagination";

function renderPagination(page: number, total: number) {
  const onPageChange = vi.fn();
  render(
    <ListPagination
      page={page}
      pageSize={25}
      total={total}
      onPageChange={onPageChange}
      label="Paginação de clientes"
      itemLabel={["cliente", "clientes"]}
    />,
  );
  return onPageChange;
}

describe("ListPagination (PG1)", () => {
  it("mostra a página, o total de páginas e o total de itens", () => {
    const onPageChange = renderPagination(1, 30);
    const nav = screen.getByRole("navigation", {
      name: "Paginação de clientes",
    });
    expect(nav).toHaveClass("list-pagination");
    expect(nav).toHaveTextContent("Página 1 de 2 · 30 clientes");
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("na última página desativa Próxima e volta com Anterior", () => {
    const onPageChange = renderPagination(2, 30);
    expect(screen.getByText("Página 2 de 2 · 30 clientes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Próxima" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("limita a página pedida ao total de páginas", () => {
    renderPagination(9, 51);
    expect(screen.getByText("Página 3 de 3 · 51 clientes")).toBeInTheDocument();
  });

  it("permite mudar o tamanho mesmo se tudo couber em uma página", () => {
    renderPagination(1, 25);
    expect(
      screen.getByRole("combobox", { name: "Itens por página" }),
    ).toHaveValue("25");
    expect(screen.getByRole("button", { name: "Próxima" })).toBeDisabled();
  });

  it("mostra a página atual, vizinhas e extremos em listas longas", () => {
    const changePage = renderPagination(40, 2500);
    expect(screen.getByRole("button", { name: "Página 40" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("button", { name: "Página 50" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Página 100" }));
    expect(changePage).toHaveBeenCalledWith(100);
  });
});
