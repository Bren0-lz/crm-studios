import { Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { agendaStatusLegend } from "./model";

/**
 * Legenda das cores de status da agenda (V4), igual em Dia, Semana, Mês e lista.
 * QV9: fica num painel suspenso atrás do botão "Legenda" — a barra da agenda não quebra em
 * várias linhas nem empurra a grade. Fecha com Esc (devolvendo o foco ao botão) ou clique fora.
 */
export function AgendaStatusLegend() {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  return (
    <div className="agenda-legend-popover" ref={wrapperRef}>
      <button
        ref={buttonRef}
        type="button"
        className="secondary-button button-sm"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Info size={16} aria-hidden="true" />
        Legenda
      </button>
      {open && (
        <ul
          id={listId}
          className="agenda-status-legend"
          aria-label="Legenda dos status"
        >
          {agendaStatusLegend.map((item) => (
            <li key={item.status}>
              <i className={`appt-status-swatch appt-status-${item.status}`} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
