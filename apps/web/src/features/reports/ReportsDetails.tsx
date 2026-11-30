import {
  DASHBOARD_BACKUP_MAX_DAYS,
  periodDays,
  type ManagementReport,
} from "@crm/contracts";
import { useState, type ReactNode } from "react";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { useReportQuery, type ReportPeriod } from "./useReportQuery";
import { ClinicIndicators } from "./ClinicIndicators";
import { ProfitTables } from "./ProfitTables";
import { ReportBreakdown } from "./ReportBreakdown";
import { ReportTabs } from "./ReportTabs";
import { SalesInsights } from "./SalesInsights";
import { TeamFinanceTables } from "./TeamFinanceTables";

export function ReportsDetails({ period }: { period: ReportPeriod }) {
  const { can, canView } = useAuthorization();
  const canManagement = can("reports.management");
  const canAgenda =
    canView("agenda") &&
    (canManagement || can("reports.clients") || can("reports.retention"));
  const {
    data: report,
    loading,
    error: loadError,
  } = useReportQuery(period, api.managementReport, canManagement);
  const { data: satisfaction, error: satisfactionError } = useReportQuery(
    period,
    api.satisfaction,
    canAgenda,
  );
  const [exporting, setExporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [exportError, setExportError] = useState({ period, message: "" });
  const filter = period;
  const error =
    loadError || (exportError.period === period ? exportError.message : "");
  async function download(
    load: (from: string, to: string) => Promise<Blob>,
    fileName: string,
    setBusy: (busy: boolean) => void,
  ) {
    setBusy(true);
    setExportError({ period, message: "" });
    try {
      const blob = await load(filter.from, filter.to);
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = `${fileName}-${filter.from}-${filter.to}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setExportError({ period, message: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const backupTooLong =
    periodDays(filter.from, filter.to) > DASHBOARD_BACKUP_MAX_DAYS;

  const canSales = can("reports.sales");
  const views = [
    { key: "sales" as const, label: "Vendas", visible: canSales },
    {
      key: "indicators" as const,
      label: "Indicadores",
      visible: canManagement || canAgenda,
    },
    {
      key: "profitability" as const,
      label: "Rentabilidade",
      visible: canManagement,
    },
    {
      key: "performance" as const,
      label: "Equipe e origens",
      visible: canManagement,
    },
  ].filter((view) => view.visible);
  const managementBody = (
    content: (data: ManagementReport) => ReactNode,
    showError = true,
  ) =>
    loading ? (
      <LoadingBlock />
    ) : report ? (
      content(report)
    ) : showError && loadError ? (
      <ErrorBanner error={loadError} />
    ) : null;

  return (
    <ReportTabs sub label="Seções da visão geral" tabs={views}>
      {(view) =>
        view === "sales" ? (
          <SalesInsights period={period} mode="overview" />
        ) : view === "indicators" ? (
          <section className="reports-management">
            <div className="reports-section-heading">
              <div>
                <h2>Como o estúdio foi no período</h2>
                <p className="panel-context">
                  Atendimentos, comercial, turmas e satisfação dos clientes.
                  Vendas e dinheiro ficam nas abas Vendas e Financeiro.
                </p>
              </div>
              {can("reports.management_export") && (
                <div className="page-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!report || exporting}
                    onClick={() =>
                      void download(
                        api.managementReportXlsx,
                        "relatorio",
                        setExporting,
                      )
                    }
                  >
                    {exporting ? "Exportando…" : "Exportar Excel"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={backupTooLong || backingUp}
                    title={
                      backupTooLong
                        ? `O backup aceita períodos de até ${DASHBOARD_BACKUP_MAX_DAYS} dias.`
                        : "Turmas, calendário das profissionais e lista de espera do período."
                    }
                    onClick={() =>
                      void download(
                        api.dashboardBackupXlsx,
                        "backup-painel",
                        setBackingUp,
                      )
                    }
                  >
                    {backingUp ? "Gerando backup…" : "Baixar backup (Excel)"}
                  </button>
                </div>
              )}
            </div>
            {can("reports.management_export") && backupTooLong && (
              <p className="panel-context">
                O backup em Excel aceita períodos de até{" "}
                {DASHBOARD_BACKUP_MAX_DAYS} dias.
              </p>
            )}
            {error && <ErrorBanner error={error} />}
            <ClinicIndicators
              report={report}
              loading={loading}
              satisfaction={satisfaction}
              satisfactionError={satisfactionError}
              canAgenda={canAgenda}
              canManagement={canManagement}
            />
          </section>
        ) : view === "profitability" ? (
          managementBody((data) => <ProfitTables report={data} />)
        ) : (
          managementBody((data) => (
            <>
              <div className="report-grid">
                {data.teamFinance && can("reports.team_finance") ? (
                  <TeamFinanceTables report={data} team={data.teamFinance} />
                ) : (
                  <>
                    <ReportBreakdown
                      title="Por profissional"
                      items={data.byProfessional}
                      empty="Sem atendimentos de profissionais no período."
                    />
                    <ReportBreakdown
                      title="Por serviço"
                      items={data.byService}
                      empty="Sem serviços realizados no período."
                    />
                  </>
                )}
                <section className="panel report-table source-report">
                  <div className="panel-head">
                    <div>
                      <h2>Conversão por origem</h2>
                    </div>
                  </div>
                  {data.bySource.length === 0 ? (
                    <EmptyState
                      title="Sem leads"
                      copy="Nenhum lead foi criado no período."
                    />
                  ) : (
                    <div className="table-scroll">
                      <table className="dre-table">
                        <caption>Conversão por origem no período</caption>
                        <thead>
                          <tr>
                            <th scope="col">Origem</th>
                            <th scope="col" className="numeric-value">
                              Leads
                            </th>
                            <th scope="col" className="numeric-value">
                              Ganhos
                            </th>
                            <th scope="col" className="numeric-value">
                              Conversão
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.bySource.map((item) => (
                            <tr key={item.source}>
                              <th scope="row">{item.source}</th>
                              <td className="numeric-value">{item.leads}</td>
                              <td className="numeric-value">{item.won}</td>
                              <td className="numeric-value">
                                {item.conversionRate}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
              <p className="report-definition">
                Presença = concluídos ÷ (concluídos + faltas não justificadas).
                Conversão = ganhos atuais ÷ leads criados no período
                selecionado.
                {data.teamFinance && can("reports.team_finance") && (
                  <>
                    {" "}
                    Gerado = sessões concluídas (atendimentos e presenças em
                    turma) pelo valor da sessão no plano do cliente ou, sem
                    plano, pelo preço do serviço. Comissão = comissões geradas
                    nas competências do período mais a previsão das sessões
                    ainda sem comissão (o que já foi pago e o que falta pagar
                    ficam no Financeiro). Turmas: alunos ativos × valor da
                    sessão × aulas por mês (horários semanais × 4); potencial =
                    capacidade × valor médio por vaga.
                  </>
                )}
              </p>
            </>
          ))
        )
      }
    </ReportTabs>
  );
}
