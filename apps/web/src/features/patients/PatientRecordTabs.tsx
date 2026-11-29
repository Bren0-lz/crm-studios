import {
  type Appointment,
  type IssuedDocument,
  type Patient,
  type PatientPlan,
  type Receivable,
  EXTRA_FIELDS_LABEL,
  LIST_MAX_PAGE_SIZE,
  formatCpf,
  formatPaymentHistoryForWhatsApp,
  formatPhone,
  isTabCreditPlan,
  patientProfileLabels,
  patientProfileValueLabels,
  patientResidenceTypeLabels,
  planHasSessionBalance,
  planUsedSessions,
  withPrefix,
} from "@crm/contracts";
import { ArrowUpRight, Copy, FileClock, Plus, Repeat } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { allBranches, api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PatientTagBadge } from "../../shared/components/PatientTagBadge";
import {
  currency,
  formatIsoDate,
  localIsoDate,
  patientAge,
  statusLabel,
  tagColorLookup,
  tagLabelLookup,
  timeLabel,
  emergencyContactLabel,
} from "../../shared/lib/formatting";
import { usePatientTags } from "../../shared/hooks/usePatientTags";
import { useToast } from "../../shared/feedback/toast-context";
import { useDataVersion } from "../../shared/hooks/useDataVersion";
import type { DataDomain } from "../../shared/api/data-version";
import { ClinicalWorkspacePanel } from "../clinical/index";
import { PatientMessagePreferences } from "../communications/index";
import { SignatureLinkRecord } from "../contracts/index";
import {
  PlanCancelModal,
  PlanCard,
  SessionMovementsModal,
  planSubtitle,
  usePlanTemplateTypes,
  type PlanCatalogKind,
} from "../plans/index";
import { patientDiscountLabel } from "./model";
import { PatientPlanModal } from "./PatientPlanModal";
import { PatientTimelineSection } from "./PatientTimelineSection";

type TabKey =
  "agenda" | "plans" | "finance" | "contracts" | "clinical" | "history";

/**
 * Consulta de dados do cliente com carregando/erro, refeita ao trocar de cliente e, em
 * silêncio (mantendo os dados atuais), quando uma mutação muda o domínio (QC6).
 */
function usePatientData<T>(
  enabled: boolean,
  patientId: string,
  domain: DataDomain,
  load: () => Promise<T>,
  /** Filtros da consulta: mudar refaz a consulta (com carregando). */
  variant = "",
) {
  const version = useDataVersion(domain);
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
  } | null>(null);
  const key = `${patientId}|${variant}`;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    load()
      .then((data) => active && setState({ key, data, error: "" }))
      .catch(
        (cause: Error) =>
          active && setState({ key, data: null, error: cause.message }),
      );
    return () => {
      active = false;
    };
    // `load` muda a cada render; o cliente, os filtros, a permissão e a versão definem a
    // consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, version]);
  const current = state?.key === key ? state : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? "",
    loading: enabled && !current,
  };
}

/** Situação nos filtros da aba Financeiro da ficha (EN12). */
const financeSituations = [
  { key: "all", label: "Todas" },
  { key: "open", label: "Em aberto" },
  { key: "overdue", label: "Vencidas" },
  { key: "paid", label: "Pagas" },
] as const;

interface PatientFinanceFilter {
  situation: (typeof financeSituations)[number]["key"];
  /** Período pelo vencimento (AAAA-MM-DD; vazio = sem limite). */
  from: string;
  to: string;
}

/**
 * Todas as parcelas do cliente com os filtros, de todas as filiais, em ordem de vencimento:
 * pede as páginas de `GET /finance/receivables/page` (100 por vez) até chegar ao total, para a
 * lista e o "Copiar" cobrirem todas as parcelas filtradas, não só a primeira página.
 */
async function loadPatientReceivables(
  patientId: string,
  filter: PatientFinanceFilter,
) {
  const params = {
    patientId,
    situation: filter.situation,
    from: filter.from,
    to: filter.to,
  };
  const items: Receivable[] = [];
  for (;;) {
    const page = await api.receivablePage(
      params,
      { offset: items.length, limit: LIST_MAX_PAGE_SIZE },
      allBranches,
    );
    items.push(...page.items);
    if (!page.items.length || items.length >= page.total) return items;
  }
}

function appointmentWindow() {
  const from = new Date();
  from.setDate(from.getDate() - 120);
  const to = new Date();
  to.setDate(to.getDate() + 120);
  return { from: from.toISOString(), to: to.toISOString() };
}

const appointmentDay = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
});

/** "qui., 09 de nov. · 09:00"; o ano só aparece quando não é o atual. */
function dateTime(value: string) {
  const date = new Date(value);
  const year =
    date.getFullYear() === new Date().getFullYear()
      ? ""
      : ` de ${date.getFullYear()}`;
  return `${appointmentDay.format(date)}${year} · ${timeLabel.format(date)}`;
}

/** Campos do cadastro preenchidos, já formatados: [chave, rótulo, valor]. */
function profileFields(patient: Patient) {
  const fields: [string, string, string][] = [];
  if (patient.birthDate)
    fields.push(["birthDate", "Nascimento", formatIsoDate(patient.birthDate)]);
  const age = patientAge(patient.birthDate || undefined);
  if (age !== undefined)
    fields.push(["age", "Idade", `${age} ${age === 1 ? "ano" : "anos"}`]);
  if (patient.cpf) fields.push(["cpf", "CPF", formatCpf(patient.cpf)]);
  for (const [key, label] of Object.entries(patientProfileLabels)) {
    const value = patient[key as keyof typeof patientProfileLabels];
    if (
      value === undefined ||
      value === "" ||
      (Array.isArray(value) && !value.length)
    )
      continue;
    fields.push([
      key,
      label,
      Array.isArray(value)
        ? value.join(", ")
        : typeof value === "boolean"
          ? value
            ? "Sim"
            : "Não"
          : key === "gender"
            ? (patientProfileValueLabels[
                value as keyof typeof patientProfileValueLabels
              ] ?? value)
            : key === "residenceType"
              ? (patientResidenceTypeLabels[
                  value as keyof typeof patientResidenceTypeLabels
                ] ?? value)
              : key === "clientSince"
                ? formatIsoDate(value)
                : value,
    ]);
  }
  if (patient.discount)
    fields.push([
      "discount",
      "Desconto",
      patientDiscountLabel(patient.discount),
    ]);
  return fields;
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Ficha do cliente: resumo no topo e abas com o conteúdo do próprio cliente (U14). Cada
 * aba tem o atalho para abrir o módulo completo já filtrado pelo cliente.
 */
export function PatientRecordTabs({
  patient,
  canEditClinical,
}: {
  patient: Patient;
  canEditClinical: boolean;
}) {
  const { can, canEdit, canView } = useAuthorization();
  const id = patient.id;
  const tags = usePatientTags(patient.tags.length > 0, true);
  const tagColor = tagColorLookup(tags.tags, tags.automatic);
  const tagLabel = tagLabelLookup(tags.automatic);
  const plans = usePatientData(canView("plans"), id, "plans", () =>
    api.plans(id),
  );
  const appointments = usePatientData(
    canView("agenda"),
    id,
    "agenda",
    async () => {
      const range = appointmentWindow();
      return (await api.appointments(range.from, range.to, allBranches)).filter(
        (item) => item.patientId === id,
      );
    },
  );
  const [financeFilter, setFinanceFilter] = useState<PatientFinanceFilter>({
    situation: "all",
    from: "",
    to: "",
  });
  const invalidPeriod = Boolean(
    financeFilter.from &&
    financeFilter.to &&
    financeFilter.to < financeFilter.from,
  );
  const financeQuery = usePatientData(
    canView("finance") && can("finance.view") && !invalidPeriod,
    id,
    "finance",
    () => loadPatientReceivables(id, financeFilter),
    `${financeFilter.situation}|${financeFilter.from}|${financeFilter.to}`,
  );
  const finance = invalidPeriod
    ? {
        data: null,
        error: "A data final deve ser posterior à inicial.",
        loading: false,
      }
    : financeQuery;
  const financeFiltered =
    financeFilter.situation !== "all" ||
    Boolean(financeFilter.from || financeFilter.to);
  // Copia as parcelas filtradas (canceladas ficam fora do texto).
  const copyableReceivables = (finance.data ?? []).filter(
    (item) => item.status !== "cancelled",
  );
  async function copyPaymentHistory() {
    try {
      await navigator.clipboard.writeText(
        formatPaymentHistoryForWhatsApp(patient, copyableReceivables, {
          today: localIsoDate(),
        }),
      );
      toast.success("Copiado!");
    } catch {
      toast.error("Não foi possível copiar o histórico de pagamentos.");
    }
  }
  const contracts = usePatientData(
    canView("contracts"),
    id,
    "contracts",
    async () => (await api.documents()).filter((item) => item.patientId === id),
  );
  const today = localIsoDate();
  // Instante em que a ficha abriu: referência para o "próximo atendimento".
  const [openedAt] = useState(() => Date.now());
  // Todos os planos vigentes, o que vence primeiro no topo (sem validade por último).
  const currentPlans = (plans.data ?? [])
    .filter(
      (plan) =>
        !isTabCreditPlan(plan) &&
        plan.status === "active" &&
        plan.validFrom <= today &&
        (!plan.validUntil || plan.validUntil >= today),
    )
    .sort((a, b) =>
      (a.validUntil ?? "9999-12-31").localeCompare(
        b.validUntil ?? "9999-12-31",
      ),
    );
  const nextAppointment = appointments.data
    ?.filter(
      (item) =>
        Date.parse(item.startsAt) >= openedAt &&
        (item.status === "scheduled" || item.status === "confirmed"),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];

  const tabs: { key: TabKey; label: string; visible: boolean }[] = [
    { key: "agenda", label: "Agenda", visible: canView("agenda") },
    { key: "plans", label: "Planos", visible: canView("plans") },
    {
      key: "finance",
      label: "Financeiro",
      visible: canView("finance") && can("finance.view"),
    },
    { key: "contracts", label: "Contratos", visible: canView("contracts") },
    { key: "clinical", label: "Prontuário", visible: canView("clinical") },
    { key: "history", label: "Histórico", visible: can("patients.timeline") },
  ];
  const visibleTabs = tabs.filter((tab) => tab.visible);
  const [selected, setSelected] = useState<TabKey | null>(null);
  const [movementPlan, setMovementPlan] = useState<PatientPlan | null>(null);
  const [newPlanKind, setNewPlanKind] = useState<PlanCatalogKind | null>(null);
  const toast = useToast();
  const canCreatePlan = canEdit("plans") && can("plans.create");
  const [cancellingPlan, setCancellingPlan] = useState<PatientPlan | null>(
    null,
  );
  const canCancelPlan = canEdit("plans") && can("plans.cancel");
  const active = selected ?? visibleTabs[0]?.key ?? null;
  // O catálogo só é lido com a aba Planos aberta (é onde ficam os cartões dos planos) e
  // quando algum plano veio de um modelo.
  const planTypeOf = usePlanTemplateTypes(
    active === "plans" &&
      (plans.data ?? []).some((plan) => Boolean(plan.planTemplateId)),
  );
  const moduleLink = (to: string) =>
    `${to}?patientId=${encodeURIComponent(id)}`;

  const emergency = emergencyContactLabel(patient);
  // CD1: o cadastro manual exige WhatsApp e contato de emergência; quem foi cadastrado antes
  // (ou importado) sem eles fica com o aviso até completar.
  const incomplete = [
    !patient.whatsapp && "WhatsApp",
    !(
      patient.emergencyContactName &&
      (patient.emergencyContactPhone || patient.emergencyContactWhatsapp)
    ) && "contato de emergência",
  ].filter(Boolean);
  const patientOption = { id, fullName: patient.fullName, tags: patient.tags };

  return (
    <>
      <section
        className="panel patient-overview"
        aria-label="Resumo do cliente"
      >
        {incomplete.length > 0 && (
          <p className="patient-overview-incomplete">
            {`Cadastro incompleto: falta ${incomplete.join(" e ")}.`}
          </p>
        )}
        <dl className="patient-overview-grid">
          <div>
            <dt>Telefone</dt>
            <dd>{formatPhone(patient.phone)}</dd>
          </div>
          {patient.whatsapp && patient.whatsapp !== patient.phone && (
            <div>
              <dt>WhatsApp</dt>
              <dd>{formatPhone(patient.whatsapp)}</dd>
            </div>
          )}
          <div>
            <dt>E-mail</dt>
            <dd className={patient.email ? undefined : "is-empty"}>
              {patient.email || "Não informado"}
            </dd>
          </div>
          <div className={`emergency-contact${emergency ? "" : " is-missing"}`}>
            <dt>Contato de emergência</dt>
            <dd>{emergency || "Não informado"}</dd>
          </div>
          {profileFields(patient).map(([key, label, value]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {(canView("plans") || canView("agenda")) && (
          <dl className="patient-overview-highlights">
            {canView("plans") && (
              <div>
                <dt>
                  {currentPlans.length > 1
                    ? `Planos ativos (${currentPlans.length})`
                    : "Plano ativo"}
                </dt>
                {plans.loading ? (
                  <dd className="is-empty">Carregando…</dd>
                ) : currentPlans.length ? (
                  <dd>
                    <ul
                      className={`patient-overview-plans${currentPlans.length > 1 ? " is-multiple" : ""}`}
                    >
                      {currentPlans.map((plan) => (
                        <li key={plan.id}>
                          <strong>{plan.name}</strong>
                          <span>
                            {planHasSessionBalance(plan)
                              ? countLabel(
                                  plan.remainingSessions,
                                  "sessão restante",
                                  "sessões restantes",
                                )
                              : countLabel(
                                  planUsedSessions(plan),
                                  "aula feita",
                                  "aulas feitas",
                                )}{" "}
                            de {plan.totalSessions}
                            {plan.validUntil
                              ? ` · até ${formatIsoDate(plan.validUntil)}`
                              : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                ) : (
                  <dd className="is-empty">Sem plano ativo</dd>
                )}
              </div>
            )}
            {canView("agenda") && (
              <div>
                <dt>Próximo atendimento</dt>
                {appointments.loading ? (
                  <dd className="is-empty">Carregando…</dd>
                ) : nextAppointment ? (
                  <dd>
                    <strong>{dateTime(nextAppointment.startsAt)}</strong>
                    <span>
                      {nextAppointment.serviceName} ·{" "}
                      {nextAppointment.professionalName}
                    </span>
                  </dd>
                ) : (
                  <dd className="is-empty">Nenhum agendado</dd>
                )}
              </div>
            )}
          </dl>
        )}
        <div className="patient-overview-tags">
          <span>Etiquetas</span>
          {patient.tags.length ? (
            <div className="patient-overview-tag-list">
              {patient.tags.map((tag) => (
                <PatientTagBadge
                  key={tag}
                  name={tagLabel(tag)}
                  color={tagColor(tag)}
                />
              ))}
            </div>
          ) : (
            <span className="is-empty">Sem etiquetas</span>
          )}
        </div>
        {patient.extraFields && (
          <section
            className="patient-overview-extra"
            aria-labelledby="patient-overview-extra-title"
          >
            <h3 id="patient-overview-extra-title">{EXTRA_FIELDS_LABEL}</h3>
            <dl className="patient-overview-grid">
              {Object.entries(patient.extraFields).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {canView("communications") && (
          <PatientMessagePreferences patientId={id} />
        )}
      </section>
      {visibleTabs.length > 0 && active && (
        <section className="patient-record-tabs">
          <div
            className="settings-tabs patient-record-tablist"
            role="tablist"
            aria-label="Ficha do cliente"
          >
            {visibleTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`patient-tab-${tab.key}`}
                aria-selected={active === tab.key}
                aria-controls="patient-tab-panel"
                className="text-button settings-tab"
                onClick={() => setSelected(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="panel">
            <div
              className="patient-tab-panel"
              id="patient-tab-panel"
              role="tabpanel"
              aria-labelledby={`patient-tab-${active}`}
            >
              {active === "agenda" && (
                <TabList
                  state={appointments}
                  empty="Nenhum atendimento nos últimos ou próximos 4 meses."
                  summary={(items) =>
                    countLabel(
                      items.length,
                      "atendimento nos últimos e próximos 4 meses",
                      "atendimentos nos últimos e próximos 4 meses",
                    )
                  }
                  link={{ to: moduleLink("/agenda"), label: "Abrir na Agenda" }}
                  render={(items: Appointment[]) => {
                    const upcoming = items
                      .filter((item) => Date.parse(item.startsAt) >= openedAt)
                      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                    const past = items
                      .filter((item) => Date.parse(item.startsAt) < openedAt)
                      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
                    const row = (item: Appointment) => (
                      <li key={item.id}>
                        <div className="patient-tab-item-main">
                          <strong>{dateTime(item.startsAt)}</strong>
                          <span>
                            {item.serviceName} · {item.professionalName}
                          </span>
                        </div>
                        <div className="patient-tab-item-side">
                          <span className={`status-pill ${item.status}`}>
                            {statusLabel(item.status)}
                          </span>
                        </div>
                      </li>
                    );
                    return (
                      <>
                        {upcoming.length > 0 && (
                          <TabGroup title="Próximos" count={upcoming.length}>
                            {upcoming.map(row)}
                          </TabGroup>
                        )}
                        {past.length > 0 && (
                          <TabGroup title="Anteriores" count={past.length}>
                            {past.map(row)}
                          </TabGroup>
                        )}
                      </>
                    );
                  }}
                />
              )}
              {active === "plans" && (
                <TabList
                  state={plans}
                  empty="Nenhum plano contratado."
                  summary={(items) =>
                    countLabel(
                      items.length,
                      "plano contratado",
                      "planos contratados",
                    )
                  }
                  link={{ to: moduleLink("/planos"), label: "Abrir em Planos" }}
                  actions={
                    canCreatePlan && (
                      <>
                        <button
                          type="button"
                          className="secondary-button button-sm"
                          onClick={() => setNewPlanKind("recurring")}
                        >
                          <Repeat size={15} aria-hidden="true" />
                          Plano recorrente
                        </button>
                        <button
                          type="button"
                          className="secondary-button button-sm"
                          onClick={() => setNewPlanKind("single")}
                        >
                          <Plus size={15} aria-hidden="true" />
                          Plano avulso
                        </button>
                      </>
                    )
                  }
                  render={(items: PatientPlan[]) => (
                    <div className="plans-grid">
                      {items.map((plan) => (
                        <PlanCard
                          key={plan.id}
                          plan={plan}
                          plans={items}
                          planType={planTypeOf(plan)}
                          title={planSubtitle(plan)}
                          actions={
                            <>
                              <button
                                type="button"
                                className="secondary-button button-sm"
                                onClick={() => setMovementPlan(plan)}
                              >
                                <FileClock size={15} />
                                Extrato
                              </button>
                              {canCancelPlan &&
                                !isTabCreditPlan(plan) &&
                                plan.status !== "cancelled" && (
                                  <button
                                    type="button"
                                    className="danger-button button-sm"
                                    onClick={() => setCancellingPlan(plan)}
                                  >
                                    Cancelar plano
                                  </button>
                                )}
                            </>
                          }
                        />
                      ))}
                    </div>
                  )}
                />
              )}
              {active === "finance" && (
                <>
                  <div
                    className="patient-finance-filters"
                    aria-label="Filtros das parcelas"
                    role="group"
                  >
                    <div className="filter-group">
                      <span
                        className="filter-label"
                        id="patient-finance-situation"
                      >
                        Situação
                      </span>
                      <div
                        className="tag-filter-list"
                        role="group"
                        aria-labelledby="patient-finance-situation"
                      >
                        {financeSituations.map((option) => (
                          <button
                            key={option.key}
                            type="button"
                            className="tag-filter"
                            aria-pressed={
                              financeFilter.situation === option.key
                            }
                            onClick={() =>
                              setFinanceFilter((current) => ({
                                ...current,
                                situation: option.key,
                              }))
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="filter-group">
                      <span className="filter-label">Vencimento de</span>
                      <input
                        type="date"
                        value={financeFilter.from}
                        onChange={(event) =>
                          setFinanceFilter((current) => ({
                            ...current,
                            from: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="filter-group">
                      <span className="filter-label">Vencimento até</span>
                      <input
                        type="date"
                        value={financeFilter.to}
                        onChange={(event) =>
                          setFinanceFilter((current) => ({
                            ...current,
                            to: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <TabList
                    state={finance}
                    empty={
                      financeFiltered
                        ? "Nenhuma parcela com esses filtros."
                        : "Nenhuma parcela registrada."
                    }
                    summary={(items) => {
                      // Total de desconto do cliente já concedido nas cobranças.
                      const discount = items
                        .filter((item) => item.status !== "cancelled")
                        .reduce(
                          (sum, item) =>
                            sum + (item.customerDiscountInCents ?? 0),
                          0,
                        );
                      return discount
                        ? `${countLabel(items.length, "parcela", "parcelas")} · ${currency.format(discount / 100)} em descontos concedidos`
                        : countLabel(items.length, "parcela", "parcelas");
                    }}
                    link={{
                      to: moduleLink("/financeiro"),
                      label: "Abrir no Financeiro",
                    }}
                    actions={
                      <button
                        type="button"
                        className="secondary-button button-sm"
                        disabled={!copyableReceivables.length}
                        onClick={() => void copyPaymentHistory()}
                      >
                        <Copy size={15} aria-hidden="true" />
                        Copiar
                      </button>
                    }
                    render={(items: Receivable[]) => (
                      <ul className="patient-tab-items">
                        {[...items]
                          .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
                          .map((item) => (
                            <li key={item.id}>
                              <div className="patient-tab-item-main">
                                <strong>{item.description}</strong>
                                <span>
                                  Vence em {formatIsoDate(item.dueDate)}
                                  {item.customerDiscountInCents
                                    ? ` · desconto de ${currency.format(item.customerDiscountInCents / 100)}`
                                    : ""}
                                </span>
                              </div>
                              <div className="patient-tab-item-side">
                                <span className="patient-tab-amount">
                                  {currency.format(item.amountInCents / 100)}
                                </span>
                                <span
                                  className={`status-pill ${item.overdue ? "overdue" : item.status}`}
                                >
                                  {item.overdue
                                    ? "Vencida"
                                    : item.status === "paid"
                                      ? "Paga"
                                      : item.status === "cancelled"
                                        ? "Cancelada"
                                        : "Em aberto"}
                                </span>
                              </div>
                            </li>
                          ))}
                      </ul>
                    )}
                  />
                </>
              )}
              {active === "contracts" && (
                <TabList
                  state={contracts}
                  empty="Nenhum contrato emitido."
                  summary={(items) =>
                    countLabel(items.length, "documento", "documentos")
                  }
                  link={{
                    to: moduleLink("/contratos"),
                    label: "Abrir em Contratos",
                  }}
                  render={(items: IssuedDocument[]) => (
                    <ul className="patient-tab-items">
                      {items.map((item) => (
                        <li key={item.id}>
                          <div className="patient-tab-item-main">
                            <strong>{item.title}</strong>
                            <span>{item.templateName}</span>
                            {item.status !== "cancelled" && (
                              <SignatureLinkRecord document={item} />
                            )}
                          </div>
                          <div className="patient-tab-item-side">
                            <span className={`status-pill ${item.status}`}>
                              {item.status === "issued"
                                ? "Emitido"
                                : item.status === "cancelled"
                                  ? "Cancelado"
                                  : "Rascunho"}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                />
              )}
              {active === "clinical" && (
                <ClinicalWorkspacePanel
                  key={id}
                  patientId={id}
                  editable={canEditClinical}
                />
              )}
              {active === "history" && (
                <PatientTimelineSection patientId={id} />
              )}
            </div>
          </div>
        </section>
      )}
      {newPlanKind && (
        <PatientPlanModal
          patient={patientOption}
          kind={newPlanKind}
          onClose={() => setNewPlanKind(null)}
          onSaved={(plan, notice) => {
            setNewPlanKind(null);
            toast.success(
              notice
                ? `${withPrefix("Plano", plan.name)} vinculado. ${notice}`
                : `${withPrefix("Plano", plan.name)} vinculado.`,
            );
          }}
          onWaitlisted={(message) => {
            setNewPlanKind(null);
            toast.success(message);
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

function TabGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <div className="patient-tab-group">
      <h3>
        {title} <span>{count}</span>
      </h3>
      <ul className="patient-tab-items">{children}</ul>
    </div>
  );
}

function TabList<T>({
  state,
  empty,
  summary,
  link,
  actions,
  render,
}: {
  state: { data: T[] | null; error: string; loading: boolean };
  empty: string;
  summary: (items: T[]) => string;
  link: { to: string; label: string };
  actions?: ReactNode;
  render: (items: T[]) => ReactNode;
}) {
  return (
    <div className="patient-tab-list">
      <div className="patient-tab-toolbar">
        <span>{state.data?.length ? summary(state.data) : ""}</span>
        <div className="patient-tab-toolbar-actions">
          {actions}
          <Link className="text-button button-sm" to={link.to}>
            {link.label}
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
      {state.error ? (
        <ErrorBanner error={state.error} />
      ) : state.loading || !state.data ? (
        <LoadingBlock />
      ) : state.data.length === 0 ? (
        <EmptyState title="Nada por aqui" copy={empty} />
      ) : (
        render(state.data)
      )}
    </div>
  );
}
