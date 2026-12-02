import { usePatientContext } from "../../shared/hooks/usePatientContext";
import { PatientContextNotice } from "../../shared/components/PatientContextNotice";
import { GroupDetailsModal } from "./GroupDetailsModal";
import { ActionModal } from "../../shared/components/ActionModal";
import { WaitlistContactModal } from "./WaitlistContactModal";
import {
  type GroupClass,
  type GroupEnrollment,
  type GroupWorkspace,
  type PatientOption,
  type Professional,
  type Room,
  type Service,
  describeGroupSchedule,
  groupClassName,
  groupClassRenameSchema,
  patientFirstName,
  saoPauloToday,
  serviceAvailableFor,
  withPrefix,
} from "@crm/contracts";
import { useToast } from "../../shared/feedback/toast-context";
import {
  LayoutList,
  Plus,
  Table2,
  UserMinus,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { EmptyState } from "../../shared/components/EmptyState";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { PatientPicker } from "../../PatientPicker";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PageHeader } from "../../shared/components/PageHeader";
import { ReadOnlyNotice } from "../../shared/components/ReadOnlyNotice";
import {
  clinicIsoDate,
  groupEnrollmentToast,
  groupVacancyLabel,
  groupOperationRange,
  groupSeatsLabel,
  groupSlotLabel,
  plural,
} from "../../shared/lib/formatting";
import { useClinicTimezone } from "../../shared/hooks/useClinicTimezone";
import { useFormDirty } from "../../shared/workflows/useDirtyGuard";
import { GroupModal } from "./GroupModal";
import { GroupSlotsEditor } from "./GroupSlotsEditor";
import { GroupsOverviewTab } from "./GroupsOverviewTab";
import { groupCalendarRange } from "./model";
import {
  missingLabels,
  useMissingFields,
} from "../../shared/components/MissingFields";

const groupTabs = [
  { key: "turmas", label: "Turmas", icon: LayoutList },
  { key: "visao-geral", label: "Visão geral", icon: Table2 },
] as const;
type GroupTabKey = (typeof groupTabs)[number]["key"];

/** Lotação da sala na edição da turma: "1 pessoa", "6 pessoas" ("— pessoas" sem sala). */
const roomCapacityLabel = (capacity: number | undefined) =>
  capacity === undefined ? "— pessoas" : plural(capacity, "pessoa", "pessoas");

/**
 * Consultas independentes: se o workspace falhar, serviços, profissionais, salas e clientes
 * continuam disponíveis para "Nova turma" e "Matricular cliente".
 */
function fetchGroupsData(month: string) {
  const dates = groupCalendarRange(month);
  return Promise.allSettled([
    api.groupWorkspace(dates.from, dates.to),
    api.patientOptions(),
    api.professionals(),
    api.rooms(),
    api.services(),
  ]);
}

export function GroupsPage() {
  const { can, canEdit, canView } = useAuthorization();
  const tabsId = useId();
  const [activeTab, setActiveTab] = useState<GroupTabKey>("turmas");
  // "Visão geral" tem permissão própria; sem ela, a página mostra só a lista de turmas, sem abas.
  const tabs = groupTabs.filter(
    (tab) => tab.key !== "visao-geral" || can("groups.overview"),
  );
  const showTabs = tabs.length > 1;
  function moveTabFocus(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(tabs[next]!.key);
    document.getElementById(`${tabsId}-${tabs[next]!.key}-tab`)?.focus();
  }
  const toast = useToast();
  const contextPatientId = usePatientContext();
  const weekDayNames = [
    "Domingo",
    "Segunda",
    "Terça",
    "Quarta",
    "Quinta",
    "Sexta",
    "Sábado",
  ];
  const [workspace, setWorkspace] = useState<GroupWorkspace | null>(null);
  /** Matrícula à espera da confirmação de cancelamento. */
  const [cancelTarget, setCancelTarget] = useState<GroupEnrollment | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<GroupClass | null>(null);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const canManage = canEdit("groups");
  // Atalho de Clientes ("Assinantes sem turma vinculada"): `?matricular=<cliente>` abre a matrícula.
  const [searchParams, setSearchParams] = useSearchParams();
  const offerId = canView("patients") ? searchParams.get("oferecer") : null;
  function closeOffer() {
    const next = new URLSearchParams(searchParams);
    next.delete("oferecer");
    setSearchParams(next, { replace: true });
  }
  const enrollPatientId = canManage
    ? (searchParams.get("matricular") ?? "")
    : "";
  const [groupDialog, setGroupDialog] = useState<"create" | "enroll" | null>(
    () => (enrollPatientId ? "enroll" : null),
  );
  const [saving, setSaving] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const timezone = useClinicTimezone();
  // Mês do calendário de aulas e mês cujo período está carregado no workspace.
  const [calendarMonth, setCalendarMonth] = useState(() =>
    saoPauloToday().slice(0, 7),
  );
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [monthError, setMonthError] = useState<{
    month: string;
    message: string;
  } | null>(null);
  const [monthAttempt, setMonthAttempt] = useState(0);
  // Só a consulta mais recente do workspace é aplicada (navegação rápida entre meses).
  const workspaceRequest = useRef(0);
  const [initialSessionId, setInitialSessionId] = useState<
    string | undefined
  >();
  const [handledSessionId, setHandledSessionId] = useState<
    string | undefined
  >();
  const linkedSessionId = searchParams.get("sessionId") ?? undefined;
  const [editingName, setEditingName] = useState("");
  const [renameError, setRenameError] = useState("");
  const [editingCapacity, setEditingCapacity] = useState(1);
  const [editingSlots, setEditingSlots] = useState<GroupClass["weeklySlots"]>(
    [],
  );
  const [groupForm, setGroupForm] = useState({
    name: "",
    serviceId: "",
    professionalId: "",
    roomId: "",
    capacity: 1,
    weeklySlots: [] as GroupClass["weeklySlots"],
  });
  const [enrollmentForm, setEnrollmentForm] = useState({
    groupId: "",
    patientId: enrollPatientId || contextPatientId,
    startsOn: saoPauloToday(),
  });
  const createDirty = useFormDirty(groupForm, groupDialog === "create");
  const createMissing = useMissingFields(
    [
      ...missingLabels([
        ["Serviço", groupForm.serviceId],
        ["Profissional", groupForm.professionalId],
        ["Sala", groupForm.roomId],
      ]),
      ...(groupForm.weeklySlots.length ? [] : ["Horários semanais"]),
    ],
    "field-hint",
  );
  const editMissing = useMissingFields(
    editingSlots.length ? [] : ["Horários semanais"],
    "field-hint",
  );
  const enrollDirty = useFormDirty(enrollmentForm, groupDialog === "enroll");
  const enrollMissing = useMissingFields(
    missingLabels([
      ["Turma", enrollmentForm.groupId],
      ["Cliente", enrollmentForm.patientId],
    ]),
    "field-hint",
  );
  function applyGroupsData(
    results: Awaited<ReturnType<typeof fetchGroupsData>>,
    month: string,
    request: number,
  ) {
    const [data, patientData, professionalData, roomData, serviceData] =
      results;
    if (data.status === "fulfilled" && request === workspaceRequest.current) {
      setWorkspace(data.value);
      setLoadedMonth(month);
    }
    if (patientData.status === "fulfilled") setPatients(patientData.value);
    if (professionalData.status === "fulfilled")
      setProfessionals(professionalData.value);
    if (roomData.status === "fulfilled") setRooms(roomData.value);
    if (serviceData.status === "fulfilled") setServices(serviceData.value);
    const failure = results.find((result) => result.status === "rejected");
    if (failure) setError((failure.reason as Error).message);
  }
  /** Recarrega tudo no período do mês visível, preservando mês e dia escolhidos. */
  async function load() {
    setLoading(true);
    setError("");
    const request = ++workspaceRequest.current;
    try {
      applyGroupsData(
        await fetchGroupsData(calendarMonth),
        calendarMonth,
        request,
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    const month = saoPauloToday().slice(0, 7);
    const request = ++workspaceRequest.current;
    void fetchGroupsData(month).then((results) => {
      if (!active) return;
      applyGroupsData(results, month, request);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);
  // Navegação do calendário: consulta o período do novo mês; respostas antigas são descartadas.
  useEffect(() => {
    if (loadedMonth === null || calendarMonth === loadedMonth) return;
    let active = true;
    const request = ++workspaceRequest.current;
    const dates = groupCalendarRange(calendarMonth);
    api.groupWorkspace(dates.from, dates.to).then(
      (data) => {
        if (!active || request !== workspaceRequest.current) return;
        setWorkspace(data);
        setLoadedMonth(calendarMonth);
      },
      (cause: unknown) => {
        if (!active || request !== workspaceRequest.current) return;
        setMonthError({
          month: calendarMonth,
          message: (cause as Error).message,
        });
      },
    );
    return () => {
      active = false;
    };
  }, [calendarMonth, loadedMonth, monthAttempt]);
  function changeCalendarMonth(month: string) {
    setMonthError(null);
    setCalendarMonth(month);
  }
  function retryCalendarMonth() {
    setMonthError(null);
    setMonthAttempt((value) => value + 1);
  }
  const calendarError =
    monthError?.month === calendarMonth ? monthError.message : "";
  const calendarLoading =
    loadedMonth !== null && calendarMonth !== loadedMonth && !calendarError;
  // Indicadores gerais seguem o recorte operacional, qualquer que seja o mês visível.
  const operationRange = groupOperationRange();
  /** Executa a gravação; o texto devolvido pela ação vira o aviso de sucesso. */
  async function run(action: () => Promise<string>) {
    setError("");
    setSaving(true);
    try {
      toast.success(await action());
      await load();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const activeEnrollments =
    workspace?.enrollments.filter((item) => item.status === "active") ?? [];
  const activeGroups = workspace?.groups.filter((group) => group.active);
  const selectedGroup = workspace?.groups.find(
    (item) => item.id === selectedGroupId,
  );
  const enrollmentGroup = workspace?.groups.find(
    (item) => item.id === enrollmentForm.groupId,
  );
  const enrollmentGroupFull =
    enrollmentGroup &&
    enrollmentGroup.activeEnrollments >= enrollmentGroup.capacity;
  const newGroupService = services.find(
    (item) => item.id === groupForm.serviceId,
  );
  // Só quem atende o serviço escolhido (Configurações → "Profissionais que atendem").
  const groupProfessionals = professionals.filter(
    (item) =>
      !newGroupService || serviceAvailableFor(newGroupService, item.id, ""),
  );
  const nextGroupSequence =
    Math.max(
      0,
      ...(workspace?.groups ?? [])
        .filter((item) => item.serviceId === groupForm.serviceId)
        .map((item) => item.sequence),
    ) + 1;
  const suggestedName = newGroupService
    ? groupClassName(newGroupService.name, nextGroupSequence)
    : "Selecione o serviço para ver o nome da turma";
  // Turma cheia avisa no seletor: a matrícula vai para a lista de espera (TW1).
  const groupOptionLabel = (group: GroupClass) =>
    `${group.name} — ${describeGroupSchedule(group.weeklySlots ?? [])}${
      group.activeEnrollments >= group.capacity
        ? ` · ${groupVacancyLabel(group)}`
        : ""
    }`;
  const editDirty = useFormDirty(
    { editingName, editingCapacity, editingSlots },
    Boolean(selectedGroup),
  );
  // Sincroniza uma nova URL com os dados carregados, sem reabrir após gravações.
  if (linkedSessionId !== handledSessionId) {
    const session = workspace?.sessions.find(
      (item) => item.id === linkedSessionId,
    );
    const group = workspace?.groups.find(
      (item) => item.id === session?.groupId,
    );
    if (!linkedSessionId || group) {
      setHandledSessionId(linkedSessionId);
      if (group && session) {
        changeCalendarMonth(
          clinicIsoDate(session.startsAt, timezone).slice(0, 7),
        );
        setGroupDialog(null);
        setInitialSessionId(linkedSessionId);
        setSelectedGroupId(group.id);
        setEditingCapacity(group.capacity);
        setEditingName(group.name);
        setRenameError("");
        setEditingSlots(group.weeklySlots ?? []);
      }
    }
  }
  function openGroup(group: GroupClass) {
    changeCalendarMonth(clinicIsoDate(new Date(), timezone).slice(0, 7));
    setInitialSessionId(undefined);
    setSelectedGroupId(group.id);
    setEditingCapacity(group.capacity);
    setEditingName(group.name);
    setRenameError("");
    setEditingSlots(group.weeklySlots ?? []);
  }
  /** Cada abertura de "Nova matrícula" começa sem o cliente nem a turma da anterior. */
  function openEnrollment(groupId = "") {
    setEnrollmentForm({
      groupId,
      patientId: contextPatientId,
      startsOn: saoPauloToday(),
    });
    setGroupDialog("enroll");
  }
  function closeGroupDialogs() {
    setGroupDialog(null);
    setSelectedGroupId(null);
  }
  return (
    <>
      {deleteTarget &&
        createPortal(
          <ActionModal
            eyebrow="Turmas"
            title="Excluir turma"
            subtitle={`Excluir a turma “${deleteTarget.name}”?`}
            effect="As matrículas serão encerradas, a lista de espera será esvaziada e as aulas futuras pendentes serão canceladas. O histórico e as vendas serão preservados."
            confirmLabel="Excluir turma"
            danger
            onClose={() => setDeleteTarget(null)}
            onConfirm={async () => {
              const { name } = await api.deleteGroupClass(deleteTarget.id);
              setDeleteTarget(null);
              closeGroupDialogs();
              toast.success(`Turma “${name}” excluída.`);
              await load();
            }}
          />,
          document.body,
        )}
      {cancelTarget &&
        createPortal(
          <ActionModal
            eyebrow="Turmas"
            title="Cancelar matrícula"
            subtitle={
              cancelTarget.status === "active"
                ? `Cancelar a matrícula de ${cancelTarget.patientName} nesta turma?`
                : `Tirar ${cancelTarget.patientName} da lista de espera desta turma?`
            }
            effect={
              cancelTarget.status === "active"
                ? "A matrícula termina hoje e a vaga na turma fica livre. Ninguém da lista de espera é matriculado automaticamente: a vaga é oferecida pela Lista de espera."
                : `O cliente sai da lista de espera (posição ${cancelTarget.queuePosition ?? "-"}) e quem vem depois sobe uma posição na fila.`
            }
            confirmLabel="Cancelar matrícula"
            danger
            onClose={() => setCancelTarget(null)}
            onConfirm={async () => {
              setError("");
              await api.cancelGroupEnrollment(cancelTarget.id);
              setCancelTarget(null);
              toast.success(
                `Matrícula de ${patientFirstName(cancelTarget.patientName)} cancelada.`,
              );
              await load();
            }}
          />,
          document.body,
        )}
      {offerId && workspace && (
        <WaitlistContactModal
          enrollment={workspace.enrollments.find((item) => item.id === offerId)}
          group={workspace.groups.find(
            (item) =>
              item.id ===
              workspace.enrollments.find(
                (enrollment) => enrollment.id === offerId,
              )?.groupId,
          )}
          canConfirm={can("groups.enroll")}
          onClose={closeOffer}
          onConfirmed={async () => {
            await load();
            toast.success("Matrícula confirmada após aceite do cliente.");
            closeOffer();
          }}
        />
      )}
      <PatientContextNotice patientId={contextPatientId} patients={patients} />
      <PageHeader
        title="Turmas"
        description="Capacidade, lista de espera e horários fixos reservados na agenda."
        action={
          canManage && (
            <div className="page-actions">
              {can("groups.enroll") && (
                <button
                  className="secondary-button"
                  onClick={() => openEnrollment()}
                >
                  <UserPlus size={18} /> Matricular cliente
                </button>
              )}
              {can("groups.create") && (
                <button
                  className="primary-button"
                  onClick={() => setGroupDialog("create")}
                >
                  <Plus size={18} /> Nova turma
                </button>
              )}
            </div>
          )
        }
      />
      {!canManage && !can("groups.rename") && !can("groups.delete") && (
        <ReadOnlyNotice module="groups" />
      )}
      {error && !selectedGroup && !groupDialog && <ErrorBanner error={error} />}
      {loading && !workspace ? (
        <LoadingBlock />
      ) : (
        <div className="groups-layout">
          <div className="group-overview">
            <div>
              <span>Turmas</span>
              <strong>{activeGroups?.length ?? 0}</strong>
              <small>ativas</small>
            </div>
            <div>
              <span>Matrículas ativas</span>
              <strong>{activeEnrollments.length}</strong>
              <small>clientes inscritos</small>
            </div>
            <div>
              <span>Encontros</span>
              <strong>
                {workspace?.sessions.filter(
                  (item) =>
                    item.status === "scheduled" &&
                    new Date(item.startsAt) >= new Date(operationRange.from) &&
                    new Date(item.startsAt) <= new Date(operationRange.to),
                ).length ?? 0}
              </strong>
              <small>agendados</small>
            </div>
          </div>
          {groupDialog === "create" && (
            <GroupModal
              title="Nova turma"
              subtitle="Configure os dados e horários fixos."
              initialFocus="select"
              busy={saving}
              dirty={createDirty}
              onClose={closeGroupDialogs}
            >
              <section className="group-modal-sections group-form-panel">
                {error && <ErrorBanner error={error} />}
                {can("groups.create") && (
                  <form
                    className="group-modal-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run(async () => {
                        const { name, ...input } = groupForm;
                        const created = await api.createGroupClass({
                          ...input,
                          ...(can("groups.rename") && name.trim()
                            ? { name: name.trim() }
                            : {}),
                        });
                        setGroupForm({
                          name: "",
                          serviceId: "",
                          professionalId: "",
                          roomId: "",
                          capacity: 1,
                          weeklySlots: [],
                        });
                        closeGroupDialogs();
                        return `${withPrefix("Turma", created.name)} criada.`;
                      });
                    }}
                  >
                    <section className="group-modal-section">
                      <h3>Dados da turma</h3>
                      <p>
                        Escolha o serviço, quem conduz a turma, a sala e o
                        número de vagas.
                      </p>
                      <div className="group-modal-field-grid">
                        {can("groups.rename") && (
                          <label>
                            Nome da turma
                            <input
                              value={groupForm.name}
                              maxLength={120}
                              placeholder={suggestedName}
                              disabled={saving}
                              onChange={(event) =>
                                setGroupForm({
                                  ...groupForm,
                                  name: event.target.value,
                                })
                              }
                            />
                            <span className="field-hint">
                              Opcional. Deixe vazio para usar o nome automático.
                            </span>
                          </label>
                        )}
                        <label>
                          Serviço
                          <select
                            required
                            value={groupForm.serviceId}
                            onChange={(event) => {
                              const service = services.find(
                                (item) => item.id === event.target.value,
                              );
                              setGroupForm({
                                ...groupForm,
                                serviceId: event.target.value,
                                professionalId:
                                  service &&
                                  !serviceAvailableFor(
                                    service,
                                    groupForm.professionalId,
                                    "",
                                  )
                                    ? ""
                                    : groupForm.professionalId,
                              });
                            }}
                          >
                            <option value="">Selecione</option>
                            {services.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Profissional
                          <select
                            required
                            value={groupForm.professionalId}
                            onChange={(event) =>
                              setGroupForm({
                                ...groupForm,
                                professionalId: event.target.value,
                              })
                            }
                          >
                            <option value="">Selecione</option>
                            {groupProfessionals.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.fullName}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Sala
                          <select
                            required
                            value={groupForm.roomId}
                            onChange={(event) =>
                              setGroupForm({
                                ...groupForm,
                                roomId: event.target.value,
                              })
                            }
                          >
                            <option value="">Selecione</option>
                            {rooms.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ({item.capacity})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Vagas
                          <input
                            type="number"
                            min={1}
                            max={
                              rooms.find((item) => item.id === groupForm.roomId)
                                ?.capacity ?? 100
                            }
                            value={groupForm.capacity}
                            onChange={(event) =>
                              setGroupForm({
                                ...groupForm,
                                capacity: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                    </section>
                    <section className="group-modal-section">
                      <h3>Horários semanais</h3>
                      <p>
                        Adicione os dias e horários em que a turma se reúne.
                      </p>
                      <GroupSlotsEditor
                        slots={groupForm.weeklySlots}
                        onChange={(weeklySlots) =>
                          setGroupForm({ ...groupForm, weeklySlots })
                        }
                        weekDayNames={weekDayNames}
                      />
                    </section>
                    <section className="group-modal-section">
                      <h3>Resumo da turma</h3>
                      <div className="group-next-session" aria-live="polite">
                        <strong>
                          {can("groups.rename") && groupForm.name.trim()
                            ? groupForm.name.trim()
                            : suggestedName}
                        </strong>
                        <br />
                        {describeGroupSchedule(groupForm.weeklySlots)}
                      </div>
                    </section>
                    {createMissing.hint}
                    <div className="modal-actions group-modal-actions">
                      <button
                        className="primary-button"
                        disabled={createMissing.blocked}
                        aria-describedby={createMissing.describedBy}
                      >
                        Criar turma
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </GroupModal>
          )}
          {groupDialog === "enroll" && (
            <GroupModal
              title="Nova matrícula"
              subtitle="Escolha a turma e o cliente."
              busy={saving}
              dirty={enrollDirty}
              onClose={closeGroupDialogs}
            >
              <section className="group-modal-sections group-form-panel">
                {error && <ErrorBanner error={error} />}
                {can("groups.enroll") && (
                  <form
                    className="group-modal-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (saving || enrollMissing.blocked) return;
                      void run(async () => {
                        const enrollment =
                          await api.createGroupEnrollment(enrollmentForm);
                        closeGroupDialogs();
                        return groupEnrollmentToast(
                          enrollment,
                          enrollmentGroup?.name,
                        );
                      });
                    }}
                  >
                    <section className="group-modal-section">
                      <h3>Dados da matrícula</h3>
                      <p>
                        Escolha uma turma ativa e o cliente que deseja
                        matricular.
                      </p>
                      <div className="group-modal-field-grid">
                        <label>
                          Turma
                          <select
                            required
                            disabled={saving}
                            value={enrollmentForm.groupId}
                            onChange={(event) =>
                              setEnrollmentForm({
                                ...enrollmentForm,
                                groupId: event.target.value,
                              })
                            }
                          >
                            <option value="">Selecione</option>
                            {workspace?.groups
                              .filter((item) => item.active)
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {groupOptionLabel(item)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <PatientPicker
                          required
                          patients={patients}
                          value={enrollmentForm.patientId}
                          disabled={saving}
                          onChange={(patientId) =>
                            setEnrollmentForm({ ...enrollmentForm, patientId })
                          }
                        />
                        <label>
                          Início da matrícula
                          <input
                            type="date"
                            required
                            disabled={saving}
                            value={enrollmentForm.startsOn}
                            onChange={(event) =>
                              setEnrollmentForm({
                                ...enrollmentForm,
                                startsOn: event.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                    </section>
                    {enrollMissing.hint}
                    <div className="modal-actions group-modal-actions">
                      <button
                        className="primary-button"
                        disabled={saving || enrollMissing.blocked}
                        aria-describedby={enrollMissing.describedBy}
                      >
                        {enrollmentGroupFull
                          ? "Colocar na lista de espera"
                          : "Matricular"}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </GroupModal>
          )}

          {showTabs && (
            <div
              className="settings-tabs groups-tabs"
              role="tablist"
              aria-label="Seções de turmas"
            >
              {tabs.map((tab, index) => (
                <button
                  key={tab.key}
                  id={`${tabsId}-${tab.key}-tab`}
                  type="button"
                  role="tab"
                  className="text-button settings-tab"
                  aria-selected={activeTab === tab.key}
                  aria-controls={`${tabsId}-${tab.key}-panel`}
                  tabIndex={activeTab === tab.key ? 0 : -1}
                  onClick={() => setActiveTab(tab.key)}
                  onKeyDown={(event) => moveTabFocus(event, index)}
                >
                  <tab.icon size={18} aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          {showTabs && activeTab === "visao-geral" && workspace && (
            <GroupsOverviewTab
              id={`${tabsId}-visao-geral-panel`}
              labelledBy={`${tabsId}-visao-geral-tab`}
              workspace={workspace}
              weekDayNames={weekDayNames}
              showRevenue={canView("plans")}
            />
          )}
          <section
            className="panel groups-wide"
            id={`${tabsId}-turmas-panel`}
            role={showTabs ? "tabpanel" : undefined}
            aria-labelledby={showTabs ? `${tabsId}-turmas-tab` : undefined}
            hidden={showTabs && activeTab !== "turmas"}
          >
            <h2>Turmas</h2>
            <p className="group-panel-copy">
              Acompanhe ocupação, participantes e lista de espera.
            </p>
            {activeGroups?.length === 0 && (
              <EmptyState
                icon={UsersRound}
                title="Nenhuma turma cadastrada"
                copy="Crie a primeira turma para matricular clientes e controlar a ocupação."
                action={
                  can("groups.create") ? (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setGroupDialog("create")}
                    >
                      <Plus size={18} /> Criar primeira turma
                    </button>
                  ) : undefined
                }
              />
            )}
            <div className="group-card-grid">
              {activeGroups?.map((group) => (
                <article className="group-card" key={group.id}>
                  <div>
                    <strong>{group.name}</strong>
                    <span className="group-card-schedule">
                      {describeGroupSchedule(group.weeklySlots ?? [])}
                    </span>
                    <small>
                      {group.professionalName} · {group.roomName}
                    </small>
                  </div>
                  <span>
                    {groupSeatsLabel(group.activeEnrollments, group.capacity)}
                  </span>
                  <small>{group.waitlistCount} em espera</small>
                  <div className="group-slot-summary">
                    {(group.weeklySlots ?? []).length ? (
                      group.weeklySlots.map((slot) => (
                        <span key={`${slot.weekday}-${slot.startTime}`}>
                          {groupSlotLabel(slot, weekDayNames)}
                        </span>
                      ))
                    ) : (
                      <small>Horários ainda não definidos</small>
                    )}
                  </div>
                  <button
                    className="secondary-button button-sm"
                    onClick={() => openGroup(group)}
                  >
                    Abrir turma
                  </button>
                </article>
              ))}
            </div>
          </section>

          {selectedGroup && workspace && (
            <GroupDetailsModal
              key={`${selectedGroup.id}-${initialSessionId ?? ""}`}
              group={selectedGroup}
              workspace={workspace}
              professionals={professionals}
              service={services.find(
                (item) => item.id === selectedGroup.serviceId,
              )}
              initialSessionId={initialSessionId}
              nested={Boolean(cancelTarget || deleteTarget)}
              calendar={{
                month: calendarMonth,
                loading: calendarLoading,
                error: calendarError,
                onMonthChange: changeCalendarMonth,
                onRetry: retryCalendarMonth,
              }}
              onChanged={load}
              busy={saving}
              dirty={editDirty}
              error={error}
              onClose={closeGroupDialogs}
            >
              <div className="group-modal-sections">
                <section className="group-modal-section group-summary">
                  <h3>Dados da turma</h3>
                  {selectedGroup.active && can("groups.rename") ? (
                    <form
                      className="group-modal-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const parsed = groupClassRenameSchema.safeParse({
                          name: editingName,
                        });
                        if (!parsed.success) {
                          setRenameError(parsed.error.issues[0]!.message);
                          return;
                        }
                        setRenameError("");
                        setSaving(true);
                        void api
                          .renameGroupClass(selectedGroup.id, parsed.data)
                          .then(async (updated) => {
                            toast.success(
                              `Nome da turma alterado para ${updated.name}.`,
                            );
                            closeGroupDialogs();
                            await load();
                          })
                          .catch((cause: unknown) => {
                            setRenameError((cause as Error).message);
                          })
                          .finally(() => setSaving(false));
                      }}
                    >
                      <label>
                        Nome da turma
                        <input
                          required
                          maxLength={120}
                          value={editingName}
                          disabled={saving}
                          aria-invalid={Boolean(renameError)}
                          aria-describedby={
                            renameError ? `${tabsId}-rename-error` : undefined
                          }
                          onChange={(event) =>
                            setEditingName(event.target.value)
                          }
                        />
                      </label>
                      {renameError && (
                        <p
                          className="form-error"
                          role="alert"
                          id={`${tabsId}-rename-error`}
                        >
                          {renameError}
                        </p>
                      )}
                      <div className="modal-actions">
                        <button
                          className="primary-button"
                          disabled={
                            saving || editingName.trim() === selectedGroup.name
                          }
                        >
                          Salvar nome
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="group-summary-fields">
                      <div>
                        <dt>Nome da turma</dt>
                        <dd>{selectedGroup.name}</dd>
                      </div>
                    </dl>
                  )}
                  <dl className="group-summary-fields">
                    <div>
                      <dt>Serviço</dt>
                      <dd>{selectedGroup.serviceName}</dd>
                    </div>
                    <div>
                      <dt>Profissional</dt>
                      <dd>{selectedGroup.professionalName}</dd>
                    </div>
                    <div>
                      <dt>Sala</dt>
                      <dd>{selectedGroup.roomName}</dd>
                    </div>
                  </dl>
                  <dl className="group-summary-details">
                    <div>
                      <dt>Horário</dt>
                      <dd>
                        {(selectedGroup.weeklySlots ?? []).length ? (
                          <ul className="group-summary-slots">
                            {selectedGroup.weeklySlots.map((slot) => (
                              <li key={`${slot.weekday}-${slot.startTime}`}>
                                <span>{weekDayNames[slot.weekday]}</span>{" "}
                                <span>
                                  {slot.startTime}–{slot.endTime}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          "Horários ainda não definidos"
                        )}
                      </dd>
                    </div>
                    <div className="group-summary-occupancy">
                      <dt>Matriculados</dt>
                      <dd>
                        <strong>
                          {groupSeatsLabel(
                            selectedGroup.activeEnrollments,
                            selectedGroup.capacity,
                          )}
                        </strong>
                        <span className="group-summary-capacity">
                          Capacidade: {selectedGroup.capacity}{" "}
                          {selectedGroup.capacity === 1 ? "pessoa" : "pessoas"}
                        </span>
                      </dd>
                    </div>
                  </dl>
                </section>
                {selectedGroup.active && canManage && (
                  <>
                    <div className="group-modal-quick-actions">
                      {can("groups.enroll") && (
                        <button
                          className="secondary-button"
                          onClick={() => {
                            setSelectedGroupId(null);
                            openEnrollment(selectedGroup.id);
                          }}
                        >
                          Matricular cliente
                        </button>
                      )}
                    </div>
                    <section className="group-modal-section">
                      <h3>Capacidade e horários</h3>
                      <p>
                        Ao salvar, os próximos encontros são refeitos nos novos
                        horários. Encontros com presença registrada são
                        mantidos.
                      </p>
                      {can("groups.update") && (
                        <form
                          className="group-modal-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void run(async () => {
                              await api.updateGroupClass(selectedGroup.id, {
                                capacity: editingCapacity,
                                weeklySlots: editingSlots,
                              });
                              closeGroupDialogs();
                              return `${withPrefix("Turma", selectedGroup.name)} atualizada.`;
                            });
                          }}
                        >
                          <div className="group-modal-capacity">
                            <label>
                              Máximo de pessoas
                              <input
                                type="number"
                                min={selectedGroup.activeEnrollments}
                                max={
                                  rooms.find(
                                    (item) => item.id === selectedGroup.roomId,
                                  )?.capacity ?? 100
                                }
                                required
                                value={editingCapacity}
                                onChange={(event) =>
                                  setEditingCapacity(Number(event.target.value))
                                }
                              />
                            </label>
                            <div className="group-modal-note">
                              {selectedGroup.activeEnrollments}{" "}
                              {selectedGroup.activeEnrollments === 1
                                ? "matriculado"
                                : "matriculados"}{" "}
                              · {withPrefix("Sala", selectedGroup.roomName)}{" "}
                              comporta até{" "}
                              {roomCapacityLabel(
                                rooms.find(
                                  (item) => item.id === selectedGroup.roomId,
                                )?.capacity,
                              )}
                            </div>
                          </div>
                          <GroupSlotsEditor
                            slots={editingSlots}
                            onChange={setEditingSlots}
                            weekDayNames={weekDayNames}
                          />
                          {editMissing.hint}
                          <div className="modal-actions group-modal-actions">
                            <button
                              className="primary-button"
                              disabled={editMissing.blocked}
                              aria-describedby={editMissing.describedBy}
                            >
                              Salvar alterações
                            </button>
                          </div>
                        </form>
                      )}
                    </section>
                  </>
                )}
                <section className="group-modal-section">
                  <h3>Participantes</h3>
                  <div className="group-members">
                    {workspace?.enrollments
                      .filter(
                        (item) =>
                          item.groupId === selectedGroup.id &&
                          item.status !== "cancelled",
                      )
                      .map((item) => (
                        <div key={item.id}>
                          <span>
                            {item.patientName} ·{" "}
                            {item.status === "active"
                              ? "Matriculado"
                              : `Espera ${item.queuePosition}`}
                          </span>
                          {canManage && can("groups.cancel_enrollment") && (
                            <button
                              type="button"
                              className="danger-button button-sm"
                              aria-label={`Cancelar matrícula de ${item.patientName}`}
                              onClick={() => setCancelTarget(item)}
                            >
                              <UserMinus size={14} aria-hidden="true" />
                              Cancelar matrícula
                            </button>
                          )}
                        </div>
                      ))}
                    {!workspace?.enrollments.some(
                      (item) =>
                        item.groupId === selectedGroup.id &&
                        item.status !== "cancelled",
                    ) && <p>Nenhum participante matriculado.</p>}
                  </div>
                </section>
                {selectedGroup.active && can("groups.delete") && (
                  <div className="modal-actions group-modal-actions">
                    <button
                      type="button"
                      className="danger-button"
                      disabled={saving}
                      onClick={() => setDeleteTarget(selectedGroup)}
                    >
                      Excluir turma
                    </button>
                  </div>
                )}
              </div>
            </GroupDetailsModal>
          )}
        </div>
      )}
    </>
  );
}
