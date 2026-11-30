import { usePatientContext } from "../../shared/hooks/usePatientContext";
import { PatientContextNotice } from "../../shared/components/PatientContextNotice";
import {
  type PatientOption,
  type PatientPlan,
  type PatientPlanPageItem,
  type PlanListFilter,
  type PlanMetrics,
  type PlanStatus,
  type Service,
  patientFirstName,
  planPartitionFilters,
  withPrefix,
} from "@crm/contracts";
import { FileClock, Pause, Play, Plus, RefreshCw, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PageHeader } from "../../shared/components/PageHeader";
import { ListPagination } from "../../shared/components/ListPagination";
import { usePagedList } from "../../shared/hooks/usePagedList";
import type { PlanPageParams } from "../../shared/api/domains/plans";
import { currency, formatIsoDate } from "../../shared/lib/formatting";
import { planListFilterLabels, planSubtitle } from "./model";
import { PlanCancelModal } from "./PlanCancelModal";
import { PlanCard } from "./PlanCard";
import { PlanModal } from "./PlanModal";
import { useToast } from "../../shared/feedback/toast-context";
import { PlanPauseModal } from "./PlanPauseModal";
import { usePlanTemplateTypes } from "./usePlanTemplateTypes";
import { SessionMovementsModal } from "./SessionMovementsModal";
import { SendToTrashModal, TrashButton, TrashIconButton } from "../trash";

export function PlansPage({ canManage }: { canManage: boolean }) {
  const { can } = useAuthorization();
  const contextPatientId = usePatientContext();
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState("");
  // Muda depois de criar/alterar/excluir: a página e as métricas são pedidas de novo.
  const [version, setVersion] = useState(0);
  const [metrics, setMetrics] = useState<PlanMetrics | null>(null);
  const [metricsError, setMetricsError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [movementPlan, setMovementPlan] = useState<PatientPlan | null>(null);
  const [renewingPlan, setRenewingPlan] = useState<PatientPlan | null>(null);
  const [pausingPlan, setPausingPlan] = useState<PatientPlan | null>(null);
  const [trashingPlan, setTrashingPlan] = useState<PatientPlan | null>(null);
  const [cancellingPlan, setCancellingPlan] = useState<PatientPlan | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [listFilter, setListFilter] = useState<PlanListFilter>("all");

  // Busca, situação e cliente vão ao servidor (PG5): a tela recebe só a página.
  const list = usePagedList<PatientPlanPageItem, PlanPageParams>({
    fetchPage: ({ filter, search: term, offset, limit }) =>
      api.planPage({ ...filter, search: term }, { offset, limit }),
    filter: {
      status: listFilter,
      ...(contextPatientId ? { patientId: contextPatientId } : {}),
    },
    search,
    version,
  });
  const plans = list.items;
  // O catálogo só é lido quando algum plano veio de um modelo.
  const planTypeOf = usePlanTemplateTypes(
    plans.some((plan) => Boolean(plan.planTemplateId)),
  );

  useEffect(() => {
    let active = true;
    Promise.all([api.patientOptions(), api.services()])
      .then(([patientData, serviceData]) => {
        if (!active) return;
        setPatients(patientData);
        setServices(serviceData);
      })
      .catch((cause: Error) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, []);

  // Cartões do topo (clínica inteira) e contagens dos chips com a busca e o cliente da tela.
  const appliedSearch = list.search.trim();
  useEffect(() => {
    let active = true;
    api
      .planMetrics({
        search: appliedSearch,
        ...(contextPatientId ? { patientId: contextPatientId } : {}),
      })
      .then((data) => {
        if (!active) return;
        setMetrics(data);
        setMetricsError("");
      })
      .catch((cause: Error) => {
        if (active) setMetricsError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [appliedSearch, contextPatientId, version]);

  const toast = useToast();
  function refresh() {
    setVersion((value) => value + 1);
  }

  async function changeStatus(plan: PatientPlan, status: PlanStatus) {
    setError("");
    try {
      const updated = await api.updatePlanStatus(plan.id, status);
      refresh();
      toast.success(
        status === "cancelled"
          ? "Plano cancelado."
          : updated.validUntil && updated.validUntil !== plan.validUntil
            ? `Plano reativado. Nova validade: ${formatIsoDate(updated.validUntil)}.`
            : "Plano reativado.",
      );
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function toggleAutoRenew(plan: PatientPlan) {
    setError("");
    try {
      const updated = await api.setPlanAutoRenew(plan.id, !plan.autoRenew);
      toast.success(
        updated.autoRenew
          ? "Renovação automática ativada."
          : "Renovação automática desativada.",
      );
      refresh();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  const activePlanCount = metrics?.activePlans ?? 0;
  const availableSessions = metrics?.availableSessions ?? 0;
  const lowBalanceCount = metrics?.lowBalance ?? 0;
  const pageError = error || list.error || metricsError;
  const filterButton = (filter: PlanListFilter) => (
    <button
      type="button"
      key={filter}
      className="text-button tag-filter"
      aria-pressed={listFilter === filter}
      onClick={() => setListFilter(filter)}
    >
      {planListFilterLabels[filter]}
      <small>{metrics?.counts[filter] ?? 0}</small>
    </button>
  );

  return (
    <>
      <PatientContextNotice patientId={contextPatientId} patients={patients} />
      <PageHeader
        title="Planos e sessões"
        description="Controle validade, saldo e consumo de cada pacote vendido."
        action={
          <div className="page-actions">
            <TrashButton kind="patient-plans" onChanged={refresh} />
            {canManage && can("plans.create") && (
              <button
                className="primary-button"
                onClick={() => setModalOpen(true)}
              >
                <Plus size={18} />
                Novo plano
              </button>
            )}
          </div>
        }
      />
      {pageError && <ErrorBanner error={pageError} />}
      <section className="plan-metrics">
        <div>
          <strong>{activePlanCount}</strong>
          <span>{activePlanCount === 1 ? "plano ativo" : "planos ativos"}</span>
        </div>
        <div>
          <strong>{availableSessions}</strong>
          <span>
            {availableSessions === 1
              ? "sessão disponível"
              : "sessões disponíveis"}
          </span>
        </div>
        <div>
          <strong>{lowBalanceCount}</strong>
          <span>{lowBalanceCount === 1 ? "saldo baixo" : "saldos baixos"}</span>
        </div>
      </section>
      <section className="panel plans-panel">
        <div className="panel-head">
          <div>
            <h2>Planos dos clientes</h2>
          </div>
        </div>
        {Boolean(metrics?.total) && (
          <div className="list-toolbar plans-toolbar">
            <label className="search-box">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar plano por cliente"
                placeholder="Buscar por cliente"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="filter-group filter-tags">
              <span className="filter-label" id="plans-status-filter">
                Situação
              </span>
              <div
                className="tag-filter-list"
                role="group"
                aria-labelledby="plans-status-filter"
              >
                {filterButton("all")}
                {planPartitionFilters.map((filter) => filterButton(filter))}
                <span className="plans-filter-subset">
                  {filterButton("expiring")}
                </span>
              </div>
            </div>
          </div>
        )}
        {list.loading ? (
          <LoadingBlock />
        ) : list.error ? null : list.total === 0 && metrics?.total === 0 ? (
          <EmptyState
            title="Nenhum plano cadastrado"
            copy="Crie um pacote para gerar o saldo e as parcelas automaticamente."
          />
        ) : list.total === 0 ? (
          <EmptyState
            title="Nenhum plano encontrado"
            copy="Mude a busca ou a situação para ver outros planos."
          />
        ) : (
          <>
            <div className="plans-grid">
              {plans.map((plan) => {
                return (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    renewal={plan.renewal}
                    planType={planTypeOf(plan)}
                    title={plan.patientName}
                    subtitle={planSubtitle(plan)}
                    autoRenewControl={
                      can("plans.auto_renew") &&
                      plan.validUntil &&
                      !plan.renewedByPlanId &&
                      plan.status !== "expired" && (
                        <label className="plan-auto-renew">
                          <input
                            type="checkbox"
                            checked={plan.autoRenew}
                            onChange={() => void toggleAutoRenew(plan)}
                          />
                          Renovar automaticamente
                        </label>
                      )
                    }
                    actions={
                      <>
                        <button
                          className="secondary-button button-sm"
                          onClick={() => setMovementPlan(plan)}
                        >
                          <FileClock size={15} />
                          Extrato
                        </button>
                        {canManage &&
                          !plan.sourceTabId &&
                          plan.status !== "cancelled" &&
                          !plan.renewedByPlanId &&
                          can("plans.renew") && (
                            <button
                              className="secondary-button button-sm"
                              onClick={() => setRenewingPlan(plan)}
                            >
                              <RefreshCw size={15} />
                              Renovar
                            </button>
                          )}
                        {canManage &&
                          !plan.sourceTabId &&
                          plan.status !== "cancelled" && (
                            <>
                              {plan.status === "active"
                                ? can("plans.status") && (
                                    <button
                                      className="secondary-button button-sm"
                                      onClick={() => setPausingPlan(plan)}
                                    >
                                      <Pause size={15} />
                                      Pausar
                                    </button>
                                  )
                                : can("plans.status") && (
                                    <button
                                      className="secondary-button button-sm"
                                      onClick={() =>
                                        void changeStatus(plan, "active")
                                      }
                                    >
                                      <Play size={15} />
                                      Ativar
                                    </button>
                                  )}
                              {can("plans.cancel") && (
                                <button
                                  className="danger-button button-sm"
                                  onClick={() => setCancellingPlan(plan)}
                                >
                                  Cancelar
                                </button>
                              )}
                            </>
                          )}
                        {can("trash.send") && (
                          <TrashIconButton
                            label="Excluir"
                            size="sm"
                            onClick={() => setTrashingPlan(plan)}
                          />
                        )}
                      </>
                    }
                  />
                );
              })}
            </div>
            <ListPagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              onPageChange={list.setPage}
              label="Paginação de planos"
              itemLabel={["plano", "planos"]}
            />
          </>
        )}
      </section>
      {modalOpen && (
        <PlanModal
          fixedPatient={patients.find((item) => item.id === contextPatientId)}
          patients={patients}
          services={services}
          onClose={() => setModalOpen(false)}
          onSaved={(plan) => {
            toast.success(
              `${withPrefix("Plano", plan.name)} vinculado a ${patientFirstName(plan.patientName)}.`,
            );
            refresh();
            setModalOpen(false);
          }}
          onWaitlisted={(message) => {
            toast.success(message);
            setModalOpen(false);
          }}
        />
      )}
      {renewingPlan && (
        <PlanModal
          patients={patients}
          services={services}
          renewing={renewingPlan}
          onClose={() => setRenewingPlan(null)}
          onSaved={(plan) => {
            refresh();
            setRenewingPlan(null);
            toast.success(
              `Plano de ${patientFirstName(plan.patientName)} renovado.`,
            );
          }}
        />
      )}
      {pausingPlan && (
        <PlanPauseModal
          plan={pausingPlan}
          onClose={() => setPausingPlan(null)}
          onConfirm={async (pause) => {
            await api.updatePlanStatus(pausingPlan.id, "paused", pause);
            refresh();
            toast.success("Plano pausado.");
            setPausingPlan(null);
          }}
        />
      )}
      {trashingPlan && (
        <SendToTrashModal
          kind="patient-plans"
          id={trashingPlan.id}
          title={`${trashingPlan.name} · ${trashingPlan.patientName}`}
          onClose={() => setTrashingPlan(null)}
          onDone={() => {
            toast.success(`${trashingPlan.name} foi para a lixeira de Planos.`);
            refresh();
            setTrashingPlan(null);
          }}
        />
      )}
      {cancellingPlan && (
        <PlanCancelModal
          plan={cancellingPlan}
          onClose={() => setCancellingPlan(null)}
          onConfirm={async (cancellation) => {
            await api.updatePlanStatus(
              cancellingPlan.id,
              "cancelled",
              undefined,
              cancellation,
            );
            refresh();
            toast.success(
              cancellation.refundedInCents
                ? `Plano cancelado. Estorno de ${currency.format(cancellation.refundedInCents / 100)} registrado.`
                : "Plano cancelado.",
            );
            setCancellingPlan(null);
          }}
        />
      )}
      {movementPlan && (
        <SessionMovementsModal
          plan={movementPlan}
          onClose={() => setMovementPlan(null)}
        />
      )}
    </>
  );
}
