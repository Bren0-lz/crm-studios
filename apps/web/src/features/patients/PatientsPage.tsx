import {
  DEFAULT_PATIENT_TAG_COLOR,
  INCOMPLETE_REGISTRATION_TAG,
  INVALID_CPF_TAG,
  MISSING_CPF_TAG,
  MISSING_EMAIL_TAG,
  MISSING_PHONE_TAG,
  OVERDUE_PAYMENT_TAG,
  patientTagDisplayColor,
} from "@crm/contracts";
import { PatientProfileFilters } from "./PatientProfileFilters";
import {
  type Patient,
  type PatientTagCounts,
  formatPhone,
  patientTagKey,
} from "@crm/contracts";
import {
  Eye,
  FileDown,
  FileUp,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { ActionMenu } from "../../shared/components/ActionMenu";
import type { ActionMenuItem } from "../../shared/lib/types";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { usePagedList } from "../../shared/hooks/usePagedList";
import type { PatientPageParams } from "../../shared/api/patient-export";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { ListPagination } from "../../shared/components/ListPagination";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PageHeader } from "../../shared/components/PageHeader";
import { PatientTagBadge } from "../../shared/components/PatientTagBadge";
import { ReadOnlyNotice } from "../../shared/components/ReadOnlyNotice";
import { TagChoice } from "../../shared/components/TagChoice";
import { usePatientTags } from "../../shared/hooks/usePatientTags";
import {
  automaticPatientTagColor,
  initials,
  plural,
  tagColorLookup,
  tagLabelLookup,
} from "../../shared/lib/formatting";
import { defaultPatientFilters } from "./model";
import { PatientExportModal } from "./PatientExportModal";
import { PatientInactivationModal } from "./PatientInactivationModal";
import { PatientImportModal } from "./PatientImportModal";
import { PatientModal } from "./PatientModal";
import { TrashButton } from "../trash";
import type { PatientRecordFilter, PatientSort } from "./types";

const automaticTagHints: Record<string, string> = {
  [OVERDUE_PAYMENT_TAG]:
    "Etiqueta automática: cliente com parcela vencida e em aberto.",
  [MISSING_CPF_TAG]:
    "Etiqueta automática: cliente sem CPF (importado da planilha). Sai sozinha quando o CPF é preenchido.",
  [INVALID_CPF_TAG]:
    "Etiqueta automática: cliente importado da planilha com CPF errado (entrou sem CPF). Sai sozinha quando o CPF correto é preenchido.",
  [MISSING_PHONE_TAG]:
    "Etiqueta automática: cliente sem telefone (importado da planilha). Sai sozinha quando o telefone é preenchido.",
  [INCOMPLETE_REGISTRATION_TAG]:
    "Etiqueta automática: cliente importado da planilha sem WhatsApp ou sem contato de emergência. Sai sozinha quando os dois são preenchidos.",
  [MISSING_EMAIL_TAG]:
    "Etiqueta automática: cliente importado da planilha sem e-mail. Sai sozinha quando o e-mail é preenchido.",
};
export function PatientsPage() {
  const { user, can, canEdit, canView } = useAuthorization();
  const isAdmin = user?.role === "admin";
  const navigate = useNavigate();
  const [filters, setFilters] = useState(defaultPatientFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState("");
  // Muda depois de gravar/importar/inativar: a página e as contagens são pedidas de novo.
  const [version, setVersion] = useState(0);
  const [counts, setCounts] = useState<PatientTagCounts | null>(null);
  const [countsError, setCountsError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [inactivationOpen, setInactivationOpen] = useState(false);
  // Busca efetivamente aplicada na lista (a do campo só vale depois de "Buscar").
  const [appliedSearch, setAppliedSearch] = useState("");
  const [notice, setNotice] = useState("");
  const canManage = canEdit("patients");
  // Sem permissão de editar, a ficha abre só para consulta (QA-R2-02).
  const canUpdate = can("patients.update");
  const canEnroll = can("groups.enroll");
  const canExport = can("patients.export");
  const configuredTags = usePatientTags(true, true);
  const tagColor = tagColorLookup(
    configuredTags.tags,
    configuredTags.automatic,
  );
  // Nome que a clínica deu às etiquetas automáticas (AT1); o filtro segue pelo nome padrão.
  const tagLabel = tagLabelLookup(configuredTags.automatic);

  const searchTimer = useRef<number | undefined>(undefined);
  function refresh() {
    setVersion((value) => value + 1);
  }
  // "Buscar"/Enter aplica a busca na hora (e volta à página 1).
  function applySearch(query = search) {
    window.clearTimeout(searchTimer.current);
    setAppliedSearch(query.trim());
  }
  // Busca enquanto digita (U12): 350 ms depois da última tecla; Enter/Buscar continua.
  const searchTyped = useEffectEvent((value: string) => {
    if (value.trim() === appliedSearch.trim()) return;
    searchTimer.current = window.setTimeout(() => applySearch(value), 350);
  });
  useEffect(() => {
    searchTyped(search);
    return () => window.clearTimeout(searchTimer.current);
  }, [search]);

  // Filtros, segmento e ordenação vão ao servidor (PG2): a tela recebe só a página.
  const pageFilter: PatientPageParams = {
    ...filters.profile,
    search: appliedSearch,
    ...(filters.status !== "all" ? { status: filters.status } : {}),
    ...(filters.record !== "all" ? { record: filters.record } : {}),
    tags: filters.tags,
    withoutGroup: filters.withoutGroup,
    sort: filters.sort,
  };
  const list = usePagedList<Patient, PatientPageParams>({
    fetchPage: ({ filter, offset, limit }) =>
      api.patientPage(filter, { offset, limit }),
    filter: pageFilter,
    version,
  });
  // Contagem dos chips e total sem os filtros da tela (só a busca e "sem turma"), como antes.
  useEffect(() => {
    let active = true;
    api
      .patientTagCounts({
        search: appliedSearch,
        withoutGroup: filters.withoutGroup,
      })
      .then((data) => {
        if (!active) return;
        setCounts(data);
        setCountsError("");
      })
      .catch((cause: Error) => {
        if (active) setCountsError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [appliedSearch, filters.withoutGroup, version]);
  const error = list.error || countsError;
  const tagCountByKey = new Map(
    Object.entries(counts?.tags ?? {}).map(([name, count]) => [
      patientTagKey(name),
      count,
    ]),
  );
  const countTag = (name: string) =>
    tagCountByKey.get(patientTagKey(name)) ?? 0;
  const baseTotal = counts?.total ?? null;
  const tagOptions = configuredTags.tags ?? [];
  // Etiquetas automáticas: "Pagamento atrasado" só para quem vê o Financeiro (a API só calcula
  // para esse perfil); "Falta CPF" (B6-05), "Falta telefone", "Cadastro incompleto" e "Sem e-mail" (CD3) para todos.
  const automaticTagOptions = [
    ...(canView("finance") ? [OVERDUE_PAYMENT_TAG] : []),
    MISSING_CPF_TAG,
    INVALID_CPF_TAG,
    MISSING_PHONE_TAG,
    INCOMPLETE_REGISTRATION_TAG,
    MISSING_EMAIL_TAG,
  ];
  const activeFilterCount =
    (filters.status !== "all" ? 1 : 0) +
    (filters.record !== "all" ? 1 : 0) +
    (filters.withoutGroup ? 1 : 0) +
    filters.tags.length +
    Object.values(filters.profile).filter(Boolean).length;
  // Toda mudança de filtro ou ordenação volta para a primeira página (usePagedList).
  function updateFilters(update: (current: typeof filters) => typeof filters) {
    setFilters(update);
  }
  function toggleTag(tag: string) {
    updateFilters((current) => ({
      ...current,
      tags: current.tags.includes(tag)
        ? current.tags.filter((item) => item !== tag)
        : [...current.tags, tag],
    }));
  }
  function clearFilters() {
    updateFilters((current) => ({
      ...defaultPatientFilters,
      sort: current.sort,
    }));
  }
  function toggleWithoutGroup(withoutGroup: boolean) {
    updateFilters((current) => ({ ...current, withoutGroup }));
  }

  const moreActions: ActionMenuItem[] = [
    ...(canManage && can("patients.import")
      ? [
          {
            label: "Importar",
            icon: <FileDown size={16} aria-hidden="true" />,
            onSelect: () => setImportOpen(true),
          },
        ]
      : []),
    ...(canExport && can("patients.export")
      ? [
          {
            label: "Exportar",
            icon: <FileUp size={16} aria-hidden="true" />,
            onSelect: () => setExportOpen(true),
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            label: "Inativar em lote",
            icon: <UserMinus size={16} aria-hidden="true" />,
            onSelect: () => {
              setNotice("");
              setInactivationOpen(true);
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Clientes"
        description="Cadastros, vínculos e informações essenciais em um só lugar."
        action={
          <div className="page-actions patients-actions">
            {/* V2: ações secundárias no menu "Mais"; só "Novo cliente" fica à vista. */}
            {/* LX3: a lixeira fica exposta (só o ícone), para quem tem a permissão. */}
            <TrashButton kind="patients" onChanged={refresh} />
            {moreActions.length > 0 && (
              <ActionMenu label="Mais" align="end" items={moreActions} />
            )}
            {canManage && can("patients.create") && (
              <button
                className="primary-button"
                onClick={() => {
                  setNotice("");
                  setModalOpen(true);
                }}
              >
                <Plus size={18} />
                Novo cliente
              </button>
            )}
          </div>
        }
      />
      {!canManage && <ReadOnlyNotice module="patients" />}
      {error && <ErrorBanner error={error} />}
      {notice && (
        <div className="success-banner" role="status">
          {notice}
        </div>
      )}
      <section className="panel patients-panel">
        <div className="list-toolbar">
          <form
            className="search-box"
            onSubmit={(event) => {
              event.preventDefault();
              applySearch();
            }}
          >
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome, CPF ou telefone"
            />
            <button className="primary-button button-sm">Buscar</button>
          </form>
          <button
            type="button"
            className={`secondary-button filter-toggle ${filtersOpen ? "active" : ""}`}
            aria-expanded={filtersOpen}
            aria-controls="patient-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filtros
            {activeFilterCount > 0 && (
              <span className="filter-badge">{activeFilterCount}</span>
            )}
          </button>
          <div className="list-count" aria-live="polite">
            <strong>{list.total}</strong>
            <span>
              {baseTotal === null || list.total === baseTotal
                ? "clientes encontrados"
                : `de ${baseTotal} clientes`}
            </span>
          </div>
        </div>
        {filtersOpen && (
          <div className="patient-filters" id="patient-filters">
            <div className="patient-filters-row">
              <div className="filter-group">
                <span className="filter-label" id="patient-status-filter">
                  Situação
                </span>
                <div
                  className="segmented"
                  role="group"
                  aria-labelledby="patient-status-filter"
                >
                  {(
                    [
                      ["all", "Todos"],
                      ["active", "Ativos"],
                      ["inactive", "Inativos"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      className="segment-button"
                      type="button"
                      key={value}
                      aria-pressed={filters.status === value}
                      onClick={() =>
                        updateFilters((current) => ({
                          ...current,
                          status: value,
                        }))
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="filter-group">
                <span className="filter-label">Cadastro</span>
                <select
                  value={filters.record}
                  onChange={(event) =>
                    updateFilters((current) => ({
                      ...current,
                      record: event.target.value as PatientRecordFilter,
                    }))
                  }
                >
                  <option value="all">Todos</option>
                  <option value="with_email">Com e-mail</option>
                  <option value="without_email">Sem e-mail</option>
                  <option value="birthday_month">Aniversariantes do mês</option>
                </select>
              </label>
              <div className="filter-group">
                <span className="filter-label">Turmas</span>
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={filters.withoutGroup}
                    onChange={(event) =>
                      toggleWithoutGroup(event.target.checked)
                    }
                  />
                  Assinantes sem turma vinculada
                </label>
              </div>
              <label className="filter-group">
                <span className="filter-label">Ordenar por</span>
                <select
                  value={filters.sort}
                  onChange={(event) =>
                    updateFilters((current) => ({
                      ...current,
                      sort: event.target.value as PatientSort,
                    }))
                  }
                >
                  <option value="name_asc">Nome (A–Z)</option>
                  <option value="name_desc">Nome (Z–A)</option>
                  <option value="newest">Cadastro mais recente</option>
                  <option value="oldest">Cadastro mais antigo</option>
                </select>
              </label>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="text-button button-sm clear-filters"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </button>
              )}
            </div>
            {configuredTags.error ? (
              <div className="filter-group filter-tags">
                <span className="filter-label">Etiquetas</span>
                <p className="form-error">{`Não foi possível carregar as etiquetas: ${configuredTags.error}`}</p>
              </div>
            ) : (
              tagOptions.length + automaticTagOptions.length > 0 && (
                <div className="filter-group filter-tags">
                  <span className="filter-label" id="patient-tag-filter">
                    Etiquetas
                  </span>
                  <div
                    className="tag-filter-list"
                    role="group"
                    aria-labelledby="patient-tag-filter"
                  >
                    {tagOptions.map((tag) => (
                      <TagChoice
                        key={tag.id}
                        name={tag.name}
                        color={patientTagDisplayColor(tag)}
                        count={countTag(tag.name)}
                        pressed={filters.tags.includes(tag.name)}
                        onToggle={() => toggleTag(tag.name)}
                      />
                    ))}
                    {automaticTagOptions.map((name) => (
                      <TagChoice
                        key={`automatic-${name}`}
                        name={tagLabel(name)}
                        color={
                          automaticPatientTagColor(
                            name,
                            configuredTags.automatic,
                          ) ?? DEFAULT_PATIENT_TAG_COLOR
                        }
                        count={countTag(name)}
                        hint={automaticTagHints[name] ?? ""}
                        pressed={filters.tags.includes(name)}
                        onToggle={() => toggleTag(name)}
                      />
                    ))}
                  </div>
                </div>
              )
            )}
            <PatientProfileFilters
              value={filters.profile}
              onChange={(profile) =>
                updateFilters((current) => ({ ...current, profile }))
              }
            />
          </div>
        )}
        {list.loading ? (
          <LoadingBlock />
        ) : list.error ? null : list.total === 0 &&
          (baseTotal === 0 ||
            (baseTotal === null && activeFilterCount === 0)) ? (
          <EmptyState
            title="Nenhum cliente encontrado"
            copy="Tente uma busca diferente ou crie um novo cadastro."
          />
        ) : list.total === 0 ? (
          <div className="empty-state">
            <Search size={30} />
            <strong>Nenhum cliente com esses filtros</strong>
            <span>Ajuste os filtros para ver mais cadastros.</span>
            <button
              type="button"
              className="secondary-button"
              onClick={clearFilters}
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <>
            <div className="patient-table">
              <div className="table-row table-head">
                <span>Cliente</span>
                <span>Contato</span>
                <span>Etiquetas</span>
                <span>Situação</span>
                <span className="table-actions-head">Ações</span>
              </div>
              {list.items.map((patient) => (
                <div
                  className="table-row patient-row"
                  key={patient.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Abrir ficha de ${patient.fullName}`}
                  // A linha abre a ficha (U13); editar fica no botão da coluna Ações.
                  onClick={(event) => {
                    if (!(event.target as HTMLElement).closest("a, button"))
                      void navigate(`/clientes/${patient.id}`);
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      void navigate(`/clientes/${patient.id}`);
                    }
                  }}
                >
                  <div className="patient-identity">
                    <span className="avatar patient-avatar">
                      {initials(patient.fullName)}
                    </span>
                    <div>
                      <strong>{patient.fullName}</strong>
                      <small>
                        {patient.nickname
                          ? `${patient.recordNumber} · "${patient.nickname}"`
                          : patient.recordNumber}
                      </small>
                    </div>
                  </div>
                  <div className="contact-cell">
                    <span>{formatPhone(patient.phone)}</span>
                    {patient.whatsapp && patient.whatsapp !== patient.phone && (
                      <small>WhatsApp {formatPhone(patient.whatsapp)}</small>
                    )}
                    <small>{patient.email || "E-mail não informado"}</small>
                  </div>
                  <div className="tags-cell">
                    {filters.withoutGroup && (
                      <>
                        <span className="status-pill paused">Sem turma</span>
                        {canEnroll && (
                          <Link
                            className="secondary-button button-sm"
                            to={`/turmas?matricular=${patient.id}`}
                            aria-label={`Matricular ${patient.fullName} em uma turma`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <UserPlus size={14} aria-hidden="true" />
                            Matricular
                          </Link>
                        )}
                      </>
                    )}
                    {patient.tags.length ? (
                      <>
                        {patient.tags.slice(0, 2).map((tag) => (
                          <PatientTagBadge
                            key={tag}
                            name={tagLabel(tag)}
                            color={tagColor(tag)}
                          />
                        ))}
                        {patient.tags.length > 2 && (
                          <span
                            className="tag-more"
                            title={patient.tags
                              .slice(2)
                              .map(tagLabel)
                              .join(", ")}
                            aria-label={`Mais ${patient.tags.length - 2} ${patient.tags.length - 2 === 1 ? "etiqueta" : "etiquetas"}: ${patient.tags.slice(2).map(tagLabel).join(", ")}`}
                          >
                            +{patient.tags.length - 2}
                          </span>
                        )}
                      </>
                    ) : (
                      <small>Sem etiquetas</small>
                    )}
                  </div>
                  <span
                    className={`active-label ${patient.status === "inactive" ? "inactive" : ""}`}
                  >
                    <i />
                    {patient.status === "inactive" ? "Inativo" : "Ativo"}
                  </span>
                  <div className="table-actions">
                    <button
                      type="button"
                      className="secondary-button button-sm"
                      aria-label={`${canUpdate ? "Editar" : "Ver"} ${patient.fullName}`}
                      onClick={() => setEditingPatient(patient)}
                    >
                      {canUpdate ? (
                        <Pencil size={14} aria-hidden="true" />
                      ) : (
                        <Eye size={14} aria-hidden="true" />
                      )}
                      {canUpdate ? "Editar" : "Ver"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <ListPagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              onPageChange={list.setPage}
              label="Paginação de clientes"
              itemLabel={["cliente", "clientes"]}
            />
          </>
        )}
      </section>
      {(modalOpen || editingPatient) && (
        <PatientModal
          patient={editingPatient ?? undefined}
          configuredTags={configuredTags}
          onClose={() => {
            setModalOpen(false);
            setEditingPatient(null);
          }}
          onSaved={(_patient, savedNotice) => {
            refresh();
            setNotice(savedNotice ?? "");
            setModalOpen(false);
            setEditingPatient(null);
          }}
        />
      )}
      {importOpen && (
        <PatientImportModal
          tagLabel={tagLabel}
          onClose={() => setImportOpen(false)}
          onImported={refresh}
        />
      )}
      {isAdmin && inactivationOpen && (
        <PatientInactivationModal
          onClose={() => setInactivationOpen(false)}
          onSaved={({ changed, skipped }) => {
            setInactivationOpen(false);
            setNotice(
              [
                plural(changed, "cliente inativado", "clientes inativados"),
                plural(skipped, "cliente ignorado", "clientes ignorados"),
              ].join(" · "),
            );
            refresh();
          }}
        />
      )}
      {exportOpen && (
        <PatientExportModal
          filters={filters}
          search={appliedSearch}
          tagColor={tagColor}
          onClose={() => setExportOpen(false)}
        />
      )}
    </>
  );
}
