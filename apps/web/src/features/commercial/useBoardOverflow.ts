import { type RefObject, useCallback, useEffect, useState } from "react";

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * QV9: diz se o funil tem etapas escondidas à esquerda/direita (rolagem horizontal) e rola
 * uma coluna por vez. A barra de rolagem some em sistemas com barra sobreposta (macOS,
 * celular), então os botões "Etapas anteriores"/"Próximas etapas" indicam que há mais
 * colunas. `layoutKey` muda quando as colunas mudam (etapas, "Ocultar perdidos").
 */
export function useBoardOverflow(
  boardRef: RefObject<HTMLDivElement | null>,
  layoutKey: string,
) {
  const [overflow, setOverflow] = useState({ before: false, after: false });

  useEffect(() => {
    const board = boardRef.current;
    if (!board) {
      setOverflow({ before: false, after: false });
      return;
    }
    const update = () => {
      const max = board.scrollWidth - board.clientWidth;
      const before = max > 1 && board.scrollLeft > 1;
      const after = max > 1 && board.scrollLeft < max - 1;
      setOverflow((current) =>
        current.before === before && current.after === after
          ? current
          : { before, after },
      );
    };
    update();
    board.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(board);
    return () => {
      board.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [boardRef, layoutKey]);

  const scrollByColumn = useCallback(
    (direction: 1 | -1) => {
      const board = boardRef.current;
      if (!board) return;
      const column = board.querySelector<HTMLElement>(".kanban-column");
      const gap = Number.parseFloat(getComputedStyle(board).columnGap) || 0;
      const step = (column?.offsetWidth || board.clientWidth) + gap;
      const left = direction * step;
      if (typeof board.scrollBy === "function") {
        board.scrollBy({
          left,
          behavior: reducedMotion() ? "auto" : "smooth",
        });
      } else {
        board.scrollLeft += left;
      }
    },
    [boardRef],
  );

  return { ...overflow, scrollByColumn };
}
