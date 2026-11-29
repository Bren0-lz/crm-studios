import type { PatientOption } from "@crm/contracts";
import { Search, UsersRound } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { ListPagination } from "../../shared/components/ListPagination";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { usePagedList } from "../../shared/hooks/usePagedList";
import { initials } from "../../shared/lib/formatting";

/**
 * Coluna de clientes da página Prontuários: busca e página no servidor (PG9,
 * `GET /patients/options/page`, em ordem alfabética) e seleção.
 */
export function ClinicalPatientList({
  selectedId,
  onSelect,
}: {
  selectedId: string | undefined;
  onSelect: (patientId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const list = usePagedList<PatientOption, Record<string, never>>({
    fetchPage: ({ search, offset, limit }) =>
      api.patientOptionsPage(search, { offset, limit }),
    filter: {},
    search: query,
  });

  return (
    <section className="panel clinical-patient-list" aria-label="Clientes">
      <div className="clinical-patient-list-head">
        <label className="chart-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar cliente"
            placeholder="Buscar cliente"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {list.error ? (
        <ErrorBanner error={list.error} />
      ) : list.loading && list.items.length === 0 ? (
        <LoadingBlock />
      ) : list.empty ? (
        <EmptyState
          icon={UsersRound}
          title="Nenhum cliente encontrado"
          copy="Confira a busca ou cadastre o cliente em Clientes."
        />
      ) : (
        <ul className="clinical-patient-items">
          {list.items.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                className="clinical-patient-item"
                aria-current={patient.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(patient.id)}
              >
                <span className="clinical-patient-avatar" aria-hidden="true">
                  {initials(patient.fullName)}
                </span>
                <span className="clinical-patient-copy">
                  <strong>{patient.fullName}</strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ListPagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        label="Paginação dos clientes"
        itemLabel={["cliente", "clientes"]}
      />
    </section>
  );
}
