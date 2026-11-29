import {
  autoFinalizationDelayLabel,
  type Appointment,
  type PendingFinalizationOptions,
} from "@crm/contracts";
import { CheckCheck, CheckCircle2, Search, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { ActionModal } from "../../shared/components/ActionModal";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { ListPagination } from "../../shared/components/ListPagination";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PageHeader } from "../../shared/components/PageHeader";
import { useToast } from "../../shared/feedback/toast-context";
import { usePagedList } from "../../shared/hooks/usePagedList";
import { shortDate, statusLabel, timeLabel } from "../../shared/lib/formatting";
import { PendingFinalizationBadge } from "./PendingFinalizationBadge";
import { useAutoFinalizationSettings } from "./useAutoFinalizationSettings";

type BatchStatus = "completed" | "no_show";

type Filters = {
  search: string;
  professionalId: string;
  serviceId: string;
  status: "" | "scheduled" | "confirmed";
  from: string;
  to: string;
};

const initialFilters: Filters = {
  search: "",
  professionalId: "",
  serviceId: "",
  status: "",
  from: "",
  to: "",
};

const batchCopy: Record<
  BatchStatus,
  { title: string; effect: string; done: (count: number) => string }
> = {
  completed: {
    title: "Marcar como realizados",
    effect:
      "Os atendimentos selecionados passam a contar como realizados: consomem a sessão do plano e entram nos relatórios.",
    done: (count) =>
      count === 1
        ? "1 atendimento marcado como realizado."
        : `${count} atendimentos marcados como realizados.`,
  },
  no_show: {
    title: "Marcar falta",
    effect:
      "Os atendimentos selecionados ficam como falta do cliente. A falta não consome sessão.",
    done: (count) =>
      count === 1 ? "1 falta registrada." : `${count} faltas registradas.`,
  },
};

/** Atendimentos que já terminaram e seguem agendados/confirmados, de qualquer data (QC2). */
export function PendingFinalizationPage() {
  const { can } = useAuthorization();
  const toast = useToast();
  const canFinalize = can("agenda.attendance");
  const autoFinalization = useAutoFinalizationSettings();
  const [options, setOptions] = useState<PendingFinalizationOptions | null>(
    null,
  );
  const [optionsError, setOptionsError] = useState("");
  const [batchError, setBatchError] = useState("");
  // Selecionados (podem ser de mais de uma página); filtro ou busca novos limpam a seleção.
  const [selected, setSelected] = useState<Map<string, Appointment>>(new Map());
  const [confirming, setConfirming] = useState<BatchStatus | null>(null);
  const [reload, setReload] = useState(0);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const { search, ...filter } = filters;
  const list = usePagedList<Appointment, Omit<Filters, "search">>({
    fetchPage: ({ filter: current, search: term, offset, limit }) =>
      api.pendingFinalizationPage(
        { ...current, search: term },
        { offset, limit },
      ),
    filter,
    search,
    version: reload,
  });
  const criteria = JSON.stringify([filter, list.search.trim()]);
  const [selectionCriteria, setSelectionCriteria] = useState(criteria);
  if (selectionCriteria !== criteria) {
    setSelectionCriteria(criteria);
    setSelected(new Map());
  }

  useEffect(() => {
    let active = true;
    api
      .pendingFinalizationOptions()
      .then((data) => {
        if (!active) return;
        setOptions(data);
        setOptionsError("");
      })
      .catch((cause: Error) => {
        if (active) setOptionsError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const error = optionsError || list.error;
  const total = options?.total ?? null;
  const visible = list.items;
  const filtered = Object.values(filters).some(Boolean);
  const selectedCount = selected.size;
  const selectedOnPage = visible.filter((item) => selected.has(item.id));
  const allSelected =
    visible.length > 0 && selectedOnPage.length === visible.length;

  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function toggle(item: Appointment, checked: boolean) {
    setSelected((current) => {
      const next = new Map(current);
      if (checked) next.set(item.id, item);
      else next.delete(item.id);
      return next;
    });
  }

  async function applyBatch(status: BatchStatus) {
    const ids = [...selected.keys()];
    const failures: string[] = [];
    let done = 0;
    // Uma chamada por atendimento na rota de status: mesmas permissões e regras da agenda.
    for (const id of ids) {
      try {
        await api.updateAppointmentStatus(id, status);
        done += 1;
      } catch (cause) {
        failures.push(
          cause instanceof Error
            ? cause.message
            : "Não foi possível alterar o atendimento.",
        );
      }
    }
    if (done === 0 && failures.length > 0) throw new Error(failures[0]);
    setBatchError(
      failures.length === 0
        ? ""
        : `${failures.length === 1 ? "1 atendimento não pôde" : `${failures.length} atendimentos não puderam`} ser atualizado${failures.length === 1 ? "" : "s"}: ${[...new Set(failures)].join(" ")}`,
    );
    toast.success(batchCopy[status].done(done));
    setConfirming(null);
    setSelected(new Map());
    setReload((value) => value + 1);
  }

  return (
    <>
      <PageHeader
        back={{ to: "/agenda", label: "Voltar à agenda" }}
        title="Atendimentos a finalizar"
        description="Atendimentos que já terminaram e ainda estão como agendados ou confirmados. Registre se foram realizados ou se o cliente faltou."
        action={
          autoFinalization && (
            <div className="page-actions">
              <NavLink to="/agenda/concluidos" className="secondary-button">
                <CheckCheck size={16} aria-hidden="true" />
                Ver concluídos
              </NavLink>
            </div>
          )
        }
      />
      {error && <ErrorBanner error={error} />}
      {batchError && <ErrorBanner error={batchError} />}
      <section className="panel pending-finalization-panel">
        <div className="panel-head">
          <div>
            <h2>
              {total === null
                ? "Carregando…"
                : total === 1
                  ? "1 atendimento"
                  : `${total} atendimentos`}
            </h2>
            {total !== null && filtered && !list.loading && (
              <p className="panel-context">
                {list.total === 1
                  ? "1 exibido com os filtros"
                  : `${list.total} exibidos com os filtros`}
              </p>
            )}
            {autoFinalization && (
              <p className="panel-context">
                {autoFinalization.delayMinutes === 0
                  ? "Finalização automática ligada: viram realizados logo após o término."
                  : `Finalização automática ligada: viram realizados ${autoFinalizationDelayLabel(autoFinalization.delayMinutes)} após o término.`}
              </p>
            )}
          </div>
          {canFinalize && total !== null && total > 0 && (
            <div className="page-actions">
              <button
                className="primary-button"
                disabled={selectedCount === 0}
                onClick={() => setConfirming("completed")}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                Marcar como realizados
              </button>
              <button
                className="secondary-button"
                disabled={selectedCount === 0}
                onClick={() => setConfirming("no_show")}
              >
                <UserX size={16} aria-hidden="true" />
                Marcar falta
              </button>
            </div>
          )}
        </div>
        {total === null ? (
          error ? null : (
            <LoadingBlock />
          )
        ) : total === 0 ? (
          <EmptyState
            title="Nada a finalizar"
            copy="Todos os atendimentos passados já têm o desfecho registrado."
          />
        ) : (
          <>
            <div
              className="list-toolbar pending-finalization-filters"
              role="group"
              aria-label="Filtros"
            >
              <label className="pending-finalization-search">
                Cliente
                <span className="pending-finalization-search-input">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar pelo nome"
                    value={filters.search}
                    onChange={(event) =>
                      updateFilter("search", event.target.value)
                    }
                  />
                </span>
              </label>
              <label>
                Profissional
                <select
                  value={filters.professionalId}
                  onChange={(event) =>
                    updateFilter("professionalId", event.target.value)
                  }
                >
                  <option value="">Todos</option>
                  {options?.professionals.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Serviço
                <select
                  value={filters.serviceId}
                  onChange={(event) =>
                    updateFilter("serviceId", event.target.value)
                  }
                >
                  <option value="">Todos</option>
                  {options?.services.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Situação
                <select
                  value={filters.status}
                  onChange={(event) =>
                    updateFilter(
                      "status",
                      event.target.value as Filters["status"],
                    )
                  }
                >
                  <option value="">Todas</option>
                  <option value="scheduled">{statusLabel("scheduled")}</option>
                  <option value="confirmed">{statusLabel("confirmed")}</option>
                </select>
              </label>
              <label>
                De
                <input
                  type="date"
                  value={filters.from}
                  max={filters.to || undefined}
                  onChange={(event) => updateFilter("from", event.target.value)}
                />
              </label>
              <label>
                Até
                <input
                  type="date"
                  value={filters.to}
                  min={filters.from || undefined}
                  onChange={(event) => updateFilter("to", event.target.value)}
                />
              </label>
              {filtered && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setFilters(initialFilters)}
                >
                  Limpar filtros
                </button>
              )}
            </div>
            {list.loading && visible.length === 0 ? (
              <LoadingBlock />
            ) : list.empty ? (
              <EmptyState
                title="Nenhum atendimento encontrado"
                copy="Ajuste a busca ou os filtros para ver outros atendimentos."
              />
            ) : canFinalize ? (
              <div className="pending-finalization-toolbar">
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSelected((current) => {
                        const next = new Map(current);
                        for (const item of visible) {
                          if (checked) next.set(item.id, item);
                          else next.delete(item.id);
                        }
                        return next;
                      });
                    }}
                  />
                  {list.pageCount > 1
                    ? "Selecionar todos desta página"
                    : "Selecionar todos"}
                </label>
                <span>
                  {selectedCount === 1
                    ? "1 selecionado"
                    : `${selectedCount} selecionados`}
                </span>
              </div>
            ) : (
              <p className="pending-finalization-toolbar">
                Seu acesso não permite registrar presença ou falta.
              </p>
            )}
            {visible.length > 0 && (
              <ul
                className="pending-finalization-list"
                aria-label="Atendimentos a finalizar"
              >
                {visible.map((item) => {
                  const startsAt = new Date(item.startsAt);
                  const when = `${shortDate.format(startsAt)} às ${timeLabel.format(startsAt)}`;
                  return (
                    <li className="pending-finalization-row" key={item.id}>
                      {canFinalize && (
                        <input
                          type="checkbox"
                          checked={selected.has(item.id)}
                          onChange={(event) =>
                            toggle(item, event.target.checked)
                          }
                          aria-label={`Selecionar ${item.patientName}, ${when}`}
                        />
                      )}
                      <div className="pending-finalization-info">
                        <strong>{item.patientName}</strong>
                        <span>
                          {when}–{timeLabel.format(new Date(item.endsAt))} ·{" "}
                          {item.serviceName} · {item.professionalName}
                        </span>
                      </div>
                      <span className={`status-pill ${item.status}`}>
                        {statusLabel(item.status)}
                      </span>
                      <PendingFinalizationBadge appointment={item} />
                    </li>
                  );
                })}
              </ul>
            )}
            <ListPagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              onPageChange={list.setPage}
              label="Paginação dos atendimentos a finalizar"
              itemLabel={["atendimento", "atendimentos"]}
            />
          </>
        )}
      </section>
      {confirming && (
        <ActionModal
          eyebrow="Atendimentos a finalizar"
          title={batchCopy[confirming].title}
          subtitle={
            selectedCount === 1
              ? "1 atendimento selecionado"
              : `${selectedCount} atendimentos selecionados`
          }
          effect={batchCopy[confirming].effect}
          confirmLabel={batchCopy[confirming].title}
          danger={confirming === "no_show"}
          onClose={() => setConfirming(null)}
          onConfirm={() => applyBatch(confirming)}
        />
      )}
    </>
  );
}
