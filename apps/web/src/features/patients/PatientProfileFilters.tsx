import type {
  PatientFilterOptions,
  PatientProfileFilter,
} from "@crm/contracts";
import { IdCard } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
/**
 * Filtros de perfil e segmento da lista de clientes. As opções dos selects vêm do servidor
 * (`GET /patients/filter-options`, ao abrir) e o segmento é resolvido na API (PG2).
 */
export function PatientProfileFilters({
  value,
  onChange,
}: {
  value: PatientProfileFilter;
  onChange: (value: PatientProfileFilter) => void;
}) {
  const { can } = useAuthorization();
  const activeCount = Object.values(value).filter(Boolean).length;
  const [opened, setOpened] = useState(false),
    [options, setOptions] = useState<PatientFilterOptions | null>(null),
    [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      setOptions(await api.patientFilterOptions());
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <details
      className="profile-filters"
      onToggle={(event) => {
        if (event.currentTarget.open && !opened) {
          setOpened(true);
          void load();
        }
      }}
    >
      <summary>
        <span className="profile-filters-icon" aria-hidden="true">
          <IdCard size={16} />
        </span>
        Dados cadastrais e segmentos
        {activeCount > 0 && <span className="filter-badge">{activeCount}</span>}
      </summary>
      <div className="form-grid profile-filters-grid">
        {(
          [
            ["city", "Cidade"],
            ["neighborhood", "Bairro"],
            ["occupation", "Profissão"],
            ["source", "Origem"],
            ["level", "Nível"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <select
              value={value[key] ?? ""}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value || undefined })
              }
            >
              <option value="">Todos</option>
              {(options?.[key] ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Interesse
          <select
            value={value.interest ?? ""}
            onChange={(event) =>
              onChange({ ...value, interest: event.target.value || undefined })
            }
          >
            <option value="">Todos</option>
            {(options?.interest ?? []).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Gênero
          <select
            value={value.gender ?? ""}
            onChange={(event) =>
              onChange({
                ...value,
                gender: (event.target.value ||
                  undefined) as PatientProfileFilter["gender"],
              })
            }
          >
            <option value="">Todos</option>
            <option value="female">Feminino</option>
            <option value="male">Masculino</option>
            <option value="other">Outro</option>
            <option value="undisclosed">Prefere não informar</option>
          </select>
        </label>
        <label>
          Segmento operacional
          <select
            value={value.segment ?? ""}
            onChange={(event) =>
              onChange({
                ...value,
                segment: (event.target.value ||
                  undefined) as PatientProfileFilter["segment"],
              })
            }
          >
            <option value="">Todos</option>
            <option value="active_plan">Com plano vigente</option>
            <option value="no_plan">Sem plano vigente</option>
            <option value="renewal">Renovação em até 30 dias</option>
            <option value="replacement">Com reposição disponível</option>
            <option value="waiting">Em lista de espera</option>
            {can("finance.view") && (
              <>
                <option value="pending">Com contas pendentes</option>
                <option value="overdue">Com contas atrasadas</option>
              </>
            )}
          </select>
        </label>
        {error && (
          <div className="profile-filters-error">
            <ErrorBanner error={error} />
            <button
              type="button"
              className="secondary-button"
              onClick={() => void load()}
            >
              Tentar novamente
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
