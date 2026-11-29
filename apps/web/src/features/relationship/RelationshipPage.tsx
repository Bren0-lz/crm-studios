import { usePatientContext } from "../../shared/hooks/usePatientContext";
import { PatientContextNotice } from "../../shared/components/PatientContextNotice";
import {
  type ContactReason,
  type ContactSuggestion,
  type ContactSuggestionCounts,
  fillPatientMessage,
  formatPhone,
  type RelationshipSettings,
  whatsappLink,
} from "@crm/contracts";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { ListPagination } from "../../shared/components/ListPagination";
import { PageHeader } from "../../shared/components/PageHeader";
import { usePagedList } from "../../shared/hooks/usePagedList";
import { shortDate } from "../../shared/lib/formatting";
import { BirthdaysMonthPanel } from "./BirthdaysMonthPanel";
import { ClientPendingModal } from "./ClientPendingModal";
import { ContactActivityModal } from "./ContactActivityModal";
import { contactReasonLabels, suggestionKey } from "./model";

export function RelationshipPage() {
  const { can, canEdit } = useAuthorization();
  const contextPatientId = usePatientContext();
  const [view, setView] = useState<"suggestions" | "birthdays">("suggestions");
  const [counts, setCounts] = useState<ContactSuggestionCounts | null>(null);
  const [settings, setSettings] = useState<RelationshipSettings | null>(null);
  const [reasonFilter, setReasonFilter] = useState<ContactReason | "all">(
    "all",
  );
  const [recording, setRecording] = useState<ContactSuggestion[] | null>(null);
  const [details, setDetails] = useState<ContactSuggestion[] | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [reloads, setReloads] = useState(0);
  // Página de clientes (um cartão por cliente) com o motivo e o cliente filtrados no servidor.
  const list = usePagedList<
    ContactSuggestion[],
    { reason: string; patientId: string }
  >({
    fetchPage: ({ filter, offset, limit }) =>
      api.contactSuggestionPage(filter, { offset, limit }),
    filter: {
      reason: reasonFilter === "all" ? "" : reasonFilter,
      patientId: contextPatientId ?? "",
    },
    version: reloads,
  });

  useEffect(() => {
    let active = true;
    api
      .relationshipSettings()
      .then((data) => active && setSettings(data))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .contactSuggestionCounts({})
      .then((data) => {
        if (!active) return;
        setCounts(data);
        // O motivo escolhido acabou (ex.: depois de registrar o contato): volta a "Todas".
        setReasonFilter((current) =>
          current !== "all" && !data.reasons[current] ? "all" : current,
        );
      })
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [reloads]);

  const reasonOptions = (
    Object.keys(contactReasonLabels) as ContactReason[]
  ).filter((reason) => counts?.reasons[reason]);
  const loading = !counts || (list.loading && list.items.length === 0);
  const visibleGroups = list.items;

  function openDetails(group: ContactSuggestion[]) {
    setNotice("");
    setDetails(group);
  }

  function messageFor(suggestion: ContactSuggestion) {
    const template = settings?.messages[suggestion.reason] ?? "";
    return fillPatientMessage(template, suggestion.patientName);
  }

  function recorded(saved: ContactSuggestion[]) {
    const suggestion = saved[0]!;
    // "Não atendeu" só entra no histórico: a sugestão continua na lista (o servidor decide).
    setReloads((value) => value + 1);
    setRecording(null);
    setDetails(null);
    setNotice(`Contato com ${suggestion.patientName} registrado.`);
  }

  return (
    <>
      <PatientContextNotice
        patientId={contextPatientId}
        patients={visibleGroups.flat().map((item) => ({
          id: item.patientId,
          fullName: item.patientName,
          tags: [],
        }))}
      />
      <PageHeader
        title="Contatos sugeridos"
        description="Clientes que merecem um contato agora, com a mensagem pronta para o WhatsApp."
      />
      {error && <ErrorBanner error={error} />}
      {notice && <div className="success-banner">{notice}</div>}
      <div className="segmented" role="group" aria-label="Visão">
        <button
          className="segment-button"
          type="button"
          aria-pressed={view === "suggestions"}
          onClick={() => setView("suggestions")}
        >
          Contatos sugeridos
        </button>
        <button
          className="segment-button"
          type="button"
          aria-pressed={view === "birthdays"}
          onClick={() => setView("birthdays")}
        >
          Aniversários do mês
        </button>
      </div>
      {view === "birthdays" ? (
        <BirthdaysMonthPanel settings={settings} />
      ) : (
        <section className="panel plans-panel">
          <div className="panel-head">
            <div>
              <h2>Quem contatar</h2>
            </div>
          </div>
          {counts && counts.clients > 0 && (
            <div className="filter-group filter-tags">
              <span className="filter-label" id="relationship-reason-filter">
                Situação
              </span>
              <div
                className="tag-filter-list"
                role="group"
                aria-labelledby="relationship-reason-filter"
              >
                <button
                  type="button"
                  className="tag-filter"
                  aria-pressed={reasonFilter === "all"}
                  onClick={() => setReasonFilter("all")}
                >
                  Todas
                  <small>{counts.clients}</small>
                </button>
                {reasonOptions.map((reason) => (
                  <button
                    type="button"
                    key={reason}
                    className="tag-filter"
                    aria-pressed={reasonFilter === reason}
                    onClick={() => setReasonFilter(reason)}
                  >
                    {contactReasonLabels[reason]}
                    <small>{counts.reasons[reason]}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {list.error ? (
            <ErrorBanner error={list.error} />
          ) : loading ? (
            <LoadingBlock />
          ) : list.empty ? (
            <EmptyState
              title="Nenhum contato sugerido"
              copy="Quando algum cliente precisar de atenção, ele aparece aqui."
            />
          ) : (
            <div className="plans-grid">
              {visibleGroups.map((group) => {
                const suggestion = group[0]!;
                return (
                  <article
                    className="plan-card suggestion-card"
                    key={suggestion.patientId}
                    onClick={() => openDetails(group)}
                  >
                    <div className="plan-card-head suggestion-reasons">
                      {group.map((item) => (
                        <span
                          className="status-pill open"
                          key={suggestionKey(item)}
                        >
                          {contactReasonLabels[item.reason]}
                        </span>
                      ))}
                      {suggestion.dueDate && (
                        <span>
                          {shortDate.format(
                            new Date(`${suggestion.dueDate}T12:00:00`),
                          )}
                        </span>
                      )}
                    </div>
                    <h3>
                      <button
                        type="button"
                        className="suggestion-name-button"
                        aria-label={`Ver pendências de ${suggestion.patientName}`}
                      >
                        {suggestion.patientName}
                      </button>
                    </h3>
                    {group.map((item) => (
                      <p key={suggestionKey(item)}>{item.detail}</p>
                    ))}
                    <div className="plan-meta">
                      <span>Telefone</span>
                      <strong>{formatPhone(suggestion.phone)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <ListPagination
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            label="Paginação dos contatos sugeridos"
            itemLabel={["cliente", "clientes"]}
          />
        </section>
      )}
      {details && (
        <ClientPendingModal
          suggestions={details}
          whatsappHref={whatsappLink(
            details[0]!.whatsapp || details[0]!.phone,
            messageFor(details[0]!),
          )}
          onRecord={
            canEdit("relationship") && can("relationship.activities_create")
              ? () => setRecording(details)
              : undefined
          }
          onClose={() => setDetails(null)}
        />
      )}
      {recording && (
        <ContactActivityModal
          suggestions={recording}
          onClose={() => setRecording(null)}
          onSaved={recorded}
        />
      )}
    </>
  );
}
