import {
  availabilityMinutes,
  availabilityTime,
  availabilityWeekdayLabels,
  professionalAvailabilityInputSchema,
  type AvailabilityInterval,
} from "@crm/contracts";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../../api";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { Modal, ModalCancelButton } from "../../shared/components/Modal";
import { useToast } from "../../shared/feedback/toast-context";

/** Semana começando na segunda (0 = domingo fica por último). */
const weekdays = [1, 2, 3, 4, 5, 6, 0] as const;

type Row = AvailabilityInterval & { key: number };

/** Chave estável de cada linha (o índice muda ao remover um intervalo). */
const withKeys = (
  counter: { current: number },
  intervals: AvailabilityInterval[],
): Row[] => intervals.map((item) => ({ ...item, key: (counter.current += 1) }));

/** Próximo intervalo do dia: começa no fim do último (ou às 08:00) e dura 4 horas. */
function nextInterval(rows: Row[], weekday: number) {
  const last = rows.filter((row) => row.weekday === weekday).at(-1);
  const start = last ? availabilityMinutes(last.end) : 8 * 60;
  if (start >= 24 * 60 - 5) return { weekday, start: "08:00", end: "12:00" };
  return {
    weekday,
    start: availabilityTime(start),
    end: availabilityTime(Math.min(start + 4 * 60, 24 * 60 - 5)),
  };
}

/** Mensagem do primeiro erro, com o dia quando o erro é de um intervalo. */
function issueMessage(
  rows: Row[],
  issue: { message: string; path: PropertyKey[] },
) {
  const index = issue.path[1];
  const row = typeof index === "number" ? rows[index] : undefined;
  if (!row) return issue.message;
  return `${availabilityWeekdayLabels[row.weekday]}: ${
    issue.path[2] === "end" || issue.path[2] === "start"
      ? issue.message.charAt(0).toLowerCase() + issue.message.slice(1)
      : issue.message
  }`;
}

/** Expediente semanal da profissional (DP1): vários intervalos por dia. */
export function ProfessionalAvailabilityModal({
  professionalId,
  professionalName,
  onClose,
}: {
  professionalId: string;
  professionalName: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const nextKey = useRef(0);
  const [saved, setSaved] = useState<Row[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .professionalAvailability(professionalId)
      .then((availability) => {
        if (!active) return;
        const loaded = withKeys(nextKey, availability.intervals);
        setSaved(loaded);
        setRows(loaded);
      })
      .catch((cause: Error) => active && setLoadError(cause.message));
    return () => {
      active = false;
    };
  }, [professionalId, attempt]);

  const intervals = rows.map(({ weekday, start, end }) => ({
    weekday,
    start,
    end,
  }));
  const dirty =
    saved !== null &&
    JSON.stringify(intervals) !==
      JSON.stringify(
        saved.map(({ weekday, start, end }) => ({ weekday, start, end })),
      );

  function update(key: number, patch: Partial<AvailabilityInterval>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = professionalAvailabilityInputSchema.safeParse({
      intervals,
    });
    if (!parsed.success) {
      setError(issueMessage(rows, parsed.error.issues[0]!));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.saveProfessionalAvailability(professionalId, {
        intervals: parsed.data.intervals,
      });
      toast.success("Expediente salvo.");
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Expediente de ${professionalName}`}
      subtitle="Dias e horários em que atende. A agenda continua aceitando atendimentos fora do expediente."
      eyebrow="Usuários"
      busy={busy}
      dirty={dirty}
      onClose={onClose}
    >
      {loadError ? (
        <div className="availability-editor">
          <ErrorBanner
            error={`Não foi possível carregar o expediente: ${loadError}`}
          />
          <div className="modal-actions">
            <ModalCancelButton>Voltar</ModalCancelButton>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setLoadError("");
                setAttempt((value) => value + 1);
              }}
            >
              Tentar novamente
            </button>
          </div>
        </div>
      ) : saved === null ? (
        <LoadingBlock />
      ) : (
        <form
          className="availability-editor"
          onSubmit={(event) => void submit(event)}
        >
          {rows.length === 0 && (
            <EmptyState
              title="Sem expediente cadastrado"
              copy="Sem expediente, a profissional não tem horários livres nos relatórios. Adicione os intervalos de cada dia em que ela atende."
            />
          )}
          <fieldset className="availability-days" disabled={busy}>
            <legend className="sr-only">Expediente da semana</legend>
            {weekdays.map((weekday) => {
              const label = availabilityWeekdayLabels[weekday];
              const dayRows = rows.filter((row) => row.weekday === weekday);
              return (
                <div
                  className="availability-day"
                  key={weekday}
                  role="group"
                  aria-label={label}
                >
                  <strong>{label}</strong>
                  <div className="availability-intervals">
                    {dayRows.length === 0 && (
                      <span className="muted-copy">Não atende</span>
                    )}
                    {dayRows.map((row, index) => (
                      <div className="availability-interval" key={row.key}>
                        <label>
                          Início
                          <input
                            type="time"
                            step={300}
                            required
                            aria-label={`${label}: início do ${index + 1}º intervalo`}
                            value={row.start}
                            onChange={(event) =>
                              update(row.key, { start: event.target.value })
                            }
                          />
                        </label>
                        <label>
                          Fim
                          <input
                            type="time"
                            step={300}
                            required
                            aria-label={`${label}: fim do ${index + 1}º intervalo`}
                            value={row.end}
                            onChange={(event) =>
                              update(row.key, { end: event.target.value })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remover o ${index + 1}º intervalo de ${label}`}
                          onClick={() =>
                            setRows((current) =>
                              current.filter((item) => item.key !== row.key),
                            )
                          }
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="secondary-button"
                      aria-label={`Adicionar intervalo em ${label}`}
                      onClick={() =>
                        setRows((current) => [
                          ...current,
                          ...withKeys(nextKey, [
                            nextInterval(current, weekday),
                          ]),
                        ])
                      }
                    >
                      <Plus size={16} aria-hidden="true" />
                      Adicionar intervalo
                    </button>
                  </div>
                </div>
              );
            })}
          </fieldset>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <ModalCancelButton disabled={busy}>Cancelar</ModalCancelButton>
            <button className="primary-button" disabled={busy}>
              {busy ? "Salvando…" : "Salvar expediente"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
