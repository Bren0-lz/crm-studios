import { withPrefix } from "@crm/contracts";
import {
  EVENT_IMPORT_EXTRA_FIELD,
  eventImportFieldLabels,
  type CommercialEvent,
  type EventImportAnalysis,
  type EventImportField,
  type EventImportFileInput,
  type EventImportResult,
} from "@crm/contracts";
import { Download, FileDown } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { Modal } from "../../shared/components/Modal";
import { plural } from "../../shared/lib/formatting";
import { readFileAsBase64 } from "../../shared/lib/import-file";

const template = `data:text/csv;charset=utf-8,${encodeURIComponent("\uFEFFnome;telefone;whatsapp;email;interesse;observações\r\nMaria da Silva;11999990000;;;;Prefere contato à tarde\r\n")}`;
const mappingKey = "crm.eventImportMapping";

export function EventImportModal({
  event,
  onClose,
  onImported,
}: {
  event: CommercialEvent;
  onClose: () => void;
  onImported: () => void;
}) {
  const [file, setFile] = useState<EventImportFileInput | null>(null);
  const [analysis, setAnalysis] = useState<EventImportAnalysis | null>(null);
  const [mapping, setMapping] = useState<(EventImportField | null)[]>([]);
  const [result, setResult] = useState<EventImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function selectFile(selected?: File) {
    setFile(null);
    setAnalysis(null);
    setResult(null);
    setMapping([]);
    setError("");
    if (!selected) return;
    setLoading(true);
    try {
      const input = {
        fileName: selected.name,
        contentBase64: await readFileAsBase64(selected),
      };
      let preview = await api.previewEventImport(event.id, input);
      const signature = preview.columns.map((column) => column.title).join("|");
      let savedMapping: (EventImportField | null)[] | undefined;
      try {
        const saved = JSON.parse(
          localStorage.getItem(mappingKey) ?? "null",
        ) as { signature: string; mapping: (EventImportField | null)[] } | null;
        if (
          saved?.signature === signature &&
          Array.isArray(saved.mapping) &&
          saved.mapping.length === preview.columns.length &&
          saved.mapping.every(
            (field) =>
              field === null || Object.hasOwn(eventImportFieldLabels, field),
          )
        )
          savedMapping = saved.mapping;
      } catch {
        /* O armazenamento do navegador pode estar indisponível. */
      }
      if (savedMapping)
        preview = await api.previewEventImport(event.id, {
          ...input,
          mapping: savedMapping,
        });
      setFile(input);
      setMapping(preview.mapping);
      setAnalysis(preview);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function changeColumn(index: number, field: EventImportField | null) {
    if (!file) return;
    // "Outros" pode ficar em várias colunas; os demais campos, em uma só.
    const next = mapping.map((current, position) =>
      position === index
        ? field
        : field && field !== EVENT_IMPORT_EXTRA_FIELD && current === field
          ? null
          : current,
    );
    setMapping(next);
    setAnalysis((current) =>
      current
        ? {
            ...current,
            errors: ["Atualize a prévia antes de importar."],
            totals: { valid: 0, error: 0 },
          }
        : null,
    );
    setLoading(true);
    setError("");
    try {
      setAnalysis(
        await api.previewEventImport(event.id, { ...file, mapping: next }),
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function confirmImport() {
    if (!file || !analysis) return;
    setLoading(true);
    setError("");
    try {
      const imported = await api.importEventParticipants(event.id, {
        ...file,
        mapping,
      });
      try {
        localStorage.setItem(
          mappingKey,
          JSON.stringify({
            signature: analysis.columns.map((column) => column.title).join("|"),
            mapping,
          }),
        );
      } catch {
        /* A importação não depende do armazenamento local. */
      }
      setResult(imported);
      setAnalysis(null);
      setFile(null);
      onImported();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // EV6: a prévia já diz quem entra ligado a um cliente e quem será ignorado.
  const linked =
    analysis?.rows.filter((row) => row.plan === "link").length ?? 0;
  const skipped =
    analysis?.rows.filter((row) => row.plan === "skip").length ?? 0;
  const importable = (analysis?.totals.valid ?? 0) - skipped;
  return (
    <Modal
      eyebrow="Importação"
      title="Importar participantes"
      subtitle={event.name}
      busy={loading}
      onClose={onClose}
    >
      <div className="patient-import">
        {error && <ErrorBanner error={error} />}
        {result && (
          <div className="success-banner" role="status">
            {`${plural(result.created, "participante novo", "participantes novos")}, ${plural(result.linked, "já cliente vinculado", "já clientes vinculados")}, ${plural(result.skipped, "ignorado por já estar", "ignorados por já estarem")} no evento e ${result.errors} com erro.`}
          </div>
        )}
        <div className="patient-import-file">
          <div className="field-with-hint">
            <label htmlFor="event-import-file">Planilha de participantes</label>
            <input
              id="event-import-file"
              type="file"
              accept=".csv,.xlsx"
              disabled={loading}
              aria-describedby="event-import-hint"
              onChange={(e) => void selectFile(e.target.files?.[0])}
            />
            <span className="field-hint" id="event-import-hint">
              Envie um arquivo .csv ou .xlsx de até 2 MB, com os títulos na
              primeira linha. Escolha o campo de cada coluna e confira a prévia.
              Nenhum campo é obrigatório. Quem já é cliente (mesmo telefone,
              e-mail ou CPF) entra ligado ao cadastro, e quem já participa do
              evento é ignorado. Linhas vazias ou com dados apenas em colunas
              ignoradas não são importadas.
            </span>
          </div>
          <a
            className="text-link"
            href={template}
            download="modelo-participantes.csv"
          >
            <Download size={16} aria-hidden="true" />
            Baixar modelo CSV
          </a>
        </div>
        {analysis && analysis.columns.length > 0 && (
          <section
            className="patient-import-mapping"
            aria-labelledby="event-import-mapping-title"
          >
            <div className="patient-import-mapping-head">
              <h3 id="event-import-mapping-title">Colunas da planilha</h3>
              <span className="field-hint">
                Escolha o dado do sistema para cada coluna. “Não importar”
                ignora a coluna; “Outros” guarda o valor com o título da coluna.
              </span>
            </div>
            <div className="patient-import-mapping-list">
              {analysis.columns.map((column) => {
                const title = column.title || `Coluna ${column.index + 1}`;
                return (
                  <div
                    className="patient-import-mapping-row"
                    key={column.index}
                  >
                    <div className="patient-import-mapping-column">
                      <strong>{title}</strong>
                      <small>
                        {column.samples.length
                          ? `Ex.: ${column.samples.join(" · ")}`
                          : "Sem valores"}
                      </small>
                    </div>
                    <select
                      aria-label={`Dado do sistema para a ${withPrefix("coluna", title)}`}
                      value={mapping[column.index] ?? ""}
                      disabled={loading}
                      onChange={(e) =>
                        void changeColumn(
                          column.index,
                          (e.target.value || null) as EventImportField | null,
                        )
                      }
                    >
                      <option value="">Não importar</option>
                      {Object.entries(eventImportFieldLabels).map(
                        ([field, label]) => (
                          <option key={field} value={field}>
                            {label}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {loading && <LoadingBlock />}
        {analysis && (
          <>
            {analysis.errors.map((message) => (
              <ErrorBanner key={message} error={message} />
            ))}
            <div className="patient-import-totals" aria-live="polite">
              <span className="status-pill import-valid">
                {plural(analysis.totals.valid, "válida", "válidas")}
              </span>
              {linked > 0 && (
                <span className="status-pill import-duplicate">
                  {plural(linked, "já cliente", "já clientes")}
                </span>
              )}
              {skipped > 0 && (
                <span className="status-pill import-duplicate">
                  {plural(skipped, "repetida", "repetidas")}
                </span>
              )}
              <span className="status-pill import-error">
                {analysis.totals.error} com erro
              </span>
            </div>
            {analysis.rows.length > 0 && (
              <div className="patient-import-table">
                <div className="table-row table-head">
                  <span>Linha</span>
                  <span>Nome</span>
                  <span>Telefone</span>
                  <span>Situação</span>
                  <span>Detalhes</span>
                </div>
                {analysis.rows.map((row) => (
                  <div className="table-row" key={row.line}>
                    <span>{row.line}</span>
                    <strong>{row.fullName || "Não informado"}</strong>
                    <span>{row.phone || "Não informado"}</span>
                    <span
                      className={`status-pill import-${row.status === "valid" && row.warnings?.length ? "duplicate" : row.status}`}
                    >
                      {row.status === "error"
                        ? "Erro"
                        : row.plan === "link"
                          ? "Já cliente"
                          : row.plan === "skip"
                            ? "Repetida"
                            : "Válida"}
                    </span>
                    <small>
                      {row.errors.length
                        ? row.errors.join(" ")
                        : row.warnings?.length
                          ? row.warnings.join(" ")
                          : "Pronta para importar"}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={loading}
            onClick={onClose}
          >
            {result ? "Fechar" : "Cancelar"}
          </button>
          {!result && (
            <button
              type="button"
              className="primary-button"
              disabled={
                loading ||
                !file ||
                !analysis ||
                importable <= 0 ||
                analysis.errors.length > 0
              }
              onClick={() => void confirmImport()}
            >
              <FileDown size={18} aria-hidden="true" />
              Importar{" "}
              {plural(Math.max(importable, 0), "participante", "participantes")}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
