import type { CampaignEventOption } from "@crm/contracts";
import { Check } from "lucide-react";
import { EmptyState } from "../../../shared/components/EmptyState";
import { LoadingBlock } from "../../../shared/components/LoadingBlock";
import { shortDate } from "../../../shared/lib/formatting";

/**
 * Público "Participantes de eventos" (EV7): a equipe marca um ou mais eventos. Usado nas
 * campanhas manuais e nas automáticas; os participantes são leads ligados ao evento.
 */
export function EventAudienceFields({
  idPrefix,
  events,
  error,
  selected,
  onChange,
}: {
  idPrefix: string;
  /** `undefined` enquanto carrega. */
  events: readonly CampaignEventOption[] | undefined;
  error?: string | undefined;
  selected: readonly string[];
  onChange: (eventIds: string[]) => void;
}) {
  const labelId = `${idPrefix}-events`;
  if (error)
    return (
      <p className="span-2 form-error" role="alert">
        Não foi possível carregar os eventos: {error}
      </p>
    );
  if (!events)
    return (
      <div className="span-2">
        <LoadingBlock />
      </div>
    );
  if (events.length === 0)
    return (
      <div className="span-2">
        <EmptyState
          title="Nenhum evento cadastrado"
          copy="Cadastre o evento e os participantes em Eventos para mandar a mensagem à lista."
        />
      </div>
    );
  const toggle = (id: string) =>
    onChange(
      selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id],
    );
  return (
    <div className="span-2 form-grid lead-audience-fields">
      <span className="span-2 filter-label" id={labelId}>
        Eventos
      </span>
      <span className="span-2 field-hint">
        Escolha um ou mais eventos. Quem está em mais de um evento recebe uma
        vez só.
      </span>
      <div
        className="span-2 tag-filter-list"
        role="group"
        aria-labelledby={labelId}
      >
        {[...events]
          .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
          .map((event) => {
            const pressed = selected.includes(event.id);
            return (
              <button
                key={event.id}
                type="button"
                className="tag-filter"
                aria-pressed={pressed}
                onClick={() => toggle(event.id)}
              >
                {pressed && (
                  <Check className="tag-check" size={14} aria-hidden="true" />
                )}
                {event.name}
                <small>
                  {shortDate.format(new Date(event.startsAt))} ·{" "}
                  {event.participantCount}{" "}
                  {event.participantCount === 1
                    ? "participante"
                    : "participantes"}
                </small>
              </button>
            );
          })}
      </div>
    </div>
  );
}
