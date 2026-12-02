import { withQuotedPrefix } from "@crm/contracts";
import type { TrashImpact, TrashItem, TrashKind } from "@crm/contracts";
import type { EventPageQuery } from "@crm/contracts";
import type {
  WaitlistEntry,
  WaitlistEntryData,
  WaitlistEntryUpdate,
  WaitlistPageQuery,
  WaitlistPageRow,
  WaitlistSummary,
} from "@crm/contracts";
import type {
  PendingFinalizationOptions,
  PendingFinalizationPageQuery,
} from "@crm/contracts";
import type {
  AgendaConflict,
  AgendaNote,
  AgendaNoteInput,
  AgendaNoteUpdate,
  AgendaNoteScope,
} from "@crm/contracts";
import type {
  DocumentContent,
  DocumentDraftInput,
  DocumentPreview,
} from "@crm/contracts";
import type { Branch, BranchInput } from "@crm/contracts";
import type { OwnProfile, OwnProfileUpdate } from "@crm/contracts";
import type { LeadAudienceFilter } from "@crm/contracts";
import type {
  AutoCampaign,
  AutoCampaignDelivery,
  AutoCampaignDeliveryInput,
  AutoCampaignPromotion,
  AutoCampaignRedemption,
  AutoCampaignTrigger,
} from "@crm/contracts";
import type { AutoCampaignSourceData } from "./modules/communications/auto-campaigns.js";
import type {
  CampaignRecipientStatus,
  CampaignRecipientUpdate,
  MessageImageMimeType,
  MessageTemplate,
  MessageTemplateImageContent,
  WhatsappCampaign,
  WhatsappCampaignDetail,
  WhatsappCampaignPromotion,
  WhatsappCampaignRecipientDraft,
} from "@crm/contracts";
import type { BranchScopeStore } from "./storage/branch-scope.js";
import type {
  ExternalOperation,
  ExternalOperationInput,
  ExternalOperationContent,
  PaymentProof,
  PaymentProofContent,
  PaymentProofEntity,
  PaymentProofInput,
} from "@crm/contracts";
import type { PlanPurchaseInput, PlanPurchaseResult } from "@crm/contracts";
import type {
  PaymentTiming,
  FinancialDatesInput,
  SettlementAdjustments,
} from "@crm/contracts";
import type {
  AdministrativeRegistryInput,
  AdministrativeRegistryWorkspace,
} from "@crm/contracts";
import type {
  DocumentSignatureInput,
  DocumentSignatureContent,
  DocumentSignatureLinkDetails,
  DocumentSignatureLinkShare,
  PublicDocumentSignInput,
  PublicSignatureInput,
  PublicRequestMetadata,
  PublicSignatureDocument,
  PublicSignatureOpenDocument,
} from "@crm/contracts";
import type {
  ProductUpdateInput,
  PatientTabItemUpdate,
  Supplier,
  SupplierInput,
  SupplierOrder,
  SupplierOrderInput,
  ManualReceivableInput,
  FinancialClassification,
  DreGroup,
  DreReport,
  Receivable,
  ReceivableCounts,
  ReceivablePageFilter,
  ReceivablePageQuery,
  CommissionListItem,
  CommissionPageQuery,
  PayableListSummary,
  PayablePageFilter,
  PayablePageQuery,
} from "@crm/contracts";
import type { ClinicalSource } from "@crm/contracts";
import type { ClinicalResource, ClinicalResourceInput } from "@crm/contracts";
import type { PatientMergeInput, PatientMergePreview } from "@crm/contracts";
import type {
  ClinicCatalogEntry,
  ClinicCatalogInput,
  ClinicCatalogKind,
} from "@crm/contracts";
import type {
  AdminAuditEvent,
  AdminAuditPage,
  AdminUser,
  AdminUserCommissionInput,
  AdminUserInput,
  AdminUserUpdate,
  AppModule,
  Appointment,
  AppointmentInput,
  AppointmentRescheduleEvent,
  AppointmentRescheduleInput,
  AppointmentStatus,
  AppointmentUpdateInput,
  AssessmentTemplate,
  AssessmentTemplateInput,
  AuditHistoryFilters,
  BirthdayEntry,
  BroadcastMessageDraft,
  ClinicalAccessEvent,
  ClinicalAddendum,
  ClinicalAddendumInput,
  ClinicalAlert,
  ClinicalAlertInput,
  ClinicalAssessment,
  ClinicalAssessmentInput,
  ClinicalAttachment,
  ClinicalAttachmentContent,
  ClinicalAttachmentInput,
  ClinicalMeasurement,
  ClinicalMeasurementInput,
  ClinicalRecord,
  ClinicalRecordInput,
  ClinicalRecordRevision,
  ClinicalWorkspace,
  ClinicSettings,
  PublicBranding,
  ClinicSettingsInput,
  AutoFinalizationSettings,
  AutoFinalizationSettingsInput,
  PaymentMethodSettings,
  PaymentMethodSettingsInput,
  NavTabLabel,
  NavTabLabelsInput,
  NotificationPreferences,
  IntegrationKey,
  IntegrationKeyInput,
  TelegramGroupLink,
  TelegramSettings,
  TelegramSettingsInput,
  TelegramTopic,
  CommissionEntry,
  CommissionRule,
  CommissionRuleInput,
  CommunicationCenter,
  CommunicationPreference,
  CommunicationPreferenceInput,
  ContactActivity,
  ContactActivityInput,
  ContactSuggestion,
  CostCenter,
  CostCenterInput,
  CashMovement,
  DailyCash,
  ProLaboreSettings,
  ProLaboreSettingsInput,
  DashboardSummary,
  DocumentStatus,
  DocumentTemplate,
  DocumentTemplateInput,
  FinancialCategory,
  FinancialCategoryInput,
  FinancialSummary,
  FinancialWorkspace,
  GroupAttendance,
  GroupAttendanceInput,
  GroupClass,
  GroupClassInput,
  GroupClassUpdateInput,
  GroupEnrollment,
  GroupEnrollmentInput,
  GroupSession,
  GroupWorkspace,
  GuidedPatientInput,
  GuidedPatientResult,
  HistoryActor,
  ListPage,
  PatientFilterOptions,
  PatientListContext,
  PatientPageFilter,
  PatientPageQuery,
  PatientTagCounts,
  Holiday,
  HolidayInput,
  InventoryWorkspace,
  IssuedDocument,
  IssuedDocumentSummary,
  DocumentFilterOptions,
  DocumentPageFilter,
  DocumentPageQuery,
  IssuedDocumentInput,
  CommercialEvent,
  CommercialEventDetail,
  PatientLeadOrigin,
  EventInput,
  EventListQuery,
  Lead,
  LeadActivity,
  LeadAppointmentInput,
  LeadContact,
  LeadContactInput,
  LeadConversion,
  LeadConversionInput,
  ContactDuplicateCandidate,
  LeadDuplicateMatch,
  LeadFilter,
  LeadFilterOptions,
  LeadStageConfig,
  LeadStagesInput,
  LeadInsights,
  LeadPage,
  LeadStagePage,
  LeadDuplicateQuery,
  LeadInput,
  LeadStage,
  LeadTask,
  LeadTaskInput,
  LeadTaskStatus,
  ManagementReport,
  TeamProductionSources,
  ManualMessageInput,
  OutboundMessage,
  Patient,
  PatientImportInput,
  ExtraFields,
  PatientUpdateInput,
  PatientPlan,
  PatientPlanInput,
  PatientPlanPageItem,
  PlanMetrics,
  PlanPageFilter,
  PlanPageQuery,
  PatientTab,
  PatientTabCloseInput,
  PatientTabPayment,
  PatientTabInput,
  PatientTabItemInput,
  PatientTag,
  AutomaticPatientTag,
  AutomaticPatientTagKey,
  AutomaticPatientTagUpdate,
  PatientTagInput,
  PatientTagUpdate,
  PatientTimelineEntry,
  Payable,
  PayableInput,
  PaymentMethod,
  PaymentPart,
  PaymentReceipt,
  ReceiptSignature,
  PlanCatalogEntry,
  PlanCatalogInput,
  PlanRenewalInput,
  PlanCancellationDetails,
  PlanPauseDetails,
  PlanStatus,
  PlanTemplate,
  PlanTemplateInput,
  PlanTemplateUpdate,
  Product,
  ProductInput,
  Professional,
  ProfessionalAvailability,
  ProfessionalAvailabilityInput,
  ProfessionalInput,
  ReceivableRenegotiation,
  ReceivableRenegotiationInput,
  ReceivedPayment,
  RecurringAppointmentInput,
  RecurringPayable,
  RecurringPayableInput,
  RelationshipSettings,
  ReminderGenerationResult,
  ReplacementBookingInput,
  ReplacementCredit,
  Room,
  RoomInput,
  SaleMovement,
  SalesReport,
  SalesPeriodReport,
  SatisfactionSurvey,
  SatisfactionSurveyInput,
  ScheduleBlock,
  ScheduleBlockInput,
  Service,
  ServiceInput,
  SessionMovement,
  StockMovement,
  StockMovementInput,
  TherapeuticGoal,
  TherapeuticGoalInput,
  TherapeuticGoalStatus,
  TreatmentClosure,
  TreatmentClosureInput,
  UserSummary,
} from "@crm/contracts";

export interface AuthenticatedUser extends UserSummary {
  sessionVersion?: number;
  /** Acessa todas as filiais (admin: sempre). */
  allBranches?: boolean;
  /** Filiais do usuário quando `allBranches` é `false`. */
  branchIds?: string[];
  /** Acesso ao painel de vendas (permissão especial: nem o admin a tem sem marcar). */
  dashboardAccess?: boolean;
  clinicId: string;
  /** `true` quando há módulos ou edição gravados para o usuário comum (admin: `false`). */
  customModules: boolean;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Chat do Telegram vinculado a um usuário (TG1); `topics`: o que recebe (TG7). */
export interface TelegramLink {
  clinicId: string;
  userId: string;
  chatId: string;
  linkedAt: string;
  topics: TelegramTopic[];
}

/** Grupo do Telegram vinculado (TG7), com a clínica. */
export type TelegramClinicGroupLink = TelegramGroupLink & { clinicId: string };

/** Tipo do chat que mandou `/vincular`: privado ou grupo (grupo e supergrupo). */
export type TelegramChatKind = "private" | "group";

/**
 * Resultado de `/vincular <código>`: o vínculo gravado ou o motivo da recusa.
 * `needs_group`/`needs_private`: código de grupo enviado no privado, ou o contrário (o
 * código continua valendo).
 */
export type TelegramLinkAttempt =
  | {
      status: "linked";
      kind: TelegramChatKind;
      clinicId: string;
      userId: string;
      userName: string;
      topics: TelegramTopic[];
    }
  | {
      status:
        | "invalid"
        | "expired"
        | "used"
        | "forbidden"
        | "needs_group"
        | "needs_private";
    };

export interface TelegramOutgoingMessage {
  chatId: string;
  message: string;
  /** Avisos do CRM preservam o assunto até a entrega. Respostas do bot não têm assunto. */
  topic?: TelegramTopic;
}

/** Mensagem da fila de saída do Telegram. `clinicId` null: resposta a chat sem vínculo. */
export interface TelegramOutboxMessage extends TelegramOutgoingMessage {
  id: string;
  clinicId: string | null;
  attempts: number;
  nextAttemptAt: string;
  lastError?: string;
  sentAt?: string;
  failedAt?: string;
  createdAt: string;
}

/** Resultado de uma tentativa de envio: enviada, nova tentativa marcada ou desistência. */
export type TelegramDeliveryResult =
  | { sentAt: string }
  | { error: string; nextAttemptAt: string }
  | { error: string; failedAt: string };

/**
 * Pedido de recálculo retroativo ao gravar regras de comissão. `expectedDigest` (da prévia
 * confirmada na tela) recusa a gravação se as comissões mudaram desde a prévia.
 */
export interface CommissionRecalculationRequest {
  expectedDigest?: string;
}

/** Origens alteradas (atendimentos, presenças ou encontros) cujas comissões serão conferidas. */
export interface CommissionSourceScope {
  appointmentIds?: string[];
  groupAttendanceIds?: string[];
  groupSessionIds?: string[];
}

/** Atendimento de lead gravado: a rota só cria experimental; avaliação é histórico (antes da AP3). */
export type LeadAppointmentRecord = Omit<LeadAppointmentInput, "visitType"> & {
  visitType: "trial" | "evaluation";
};

export interface ClinicRepository {
  /**
   * Lixeira por tópico (cliente, lead, atendimento, plano do cliente): o item fica marcado e
   * fora das listas até ser restaurado (volta como estava) ou excluído em definitivo.
   */
  listTrash(clinicId: string, kind: TrashKind): Promise<TrashItem[]>;
  /** 409 `TRASH_FUTURE_APPOINTMENTS` para cliente/plano com atendimento agendado à frente. */
  sendToTrash(
    clinicId: string,
    actorUserId: string,
    kind: TrashKind,
    id: string,
  ): Promise<TrashItem>;
  /** 409 quando o cliente/lead dono está na lixeira ou o horário do atendimento foi ocupado. */
  restoreFromTrash(
    clinicId: string,
    actorUserId: string,
    kind: TrashKind,
    id: string,
  ): Promise<void>;
  /** O que a exclusão definitiva apaga junto, por tipo de registro. */
  trashImpact(
    clinicId: string,
    kind: TrashKind,
    id: string,
  ): Promise<TrashImpact>;
  /** Apaga o item da lixeira e tudo ligado a ele; ponteiros de origem viram vazios. */
  purgeFromTrash(
    clinicId: string,
    actorUserId: string,
    kind: TrashKind,
    id: string,
  ): Promise<void>;
  /** Lista de espera das filiais da leitura, da entrada mais antiga para a mais nova. */
  listWaitlist(clinicId: string): Promise<WaitlistEntry[]>;
  /**
   * Lista de espera paginada (PG8): entradas das filiais da leitura e a espera das turmas
   * cheias (RE14), com busca, item e situação no banco (`filterWaitlistPage`).
   */
  listWaitlistPage(
    clinicId: string,
    query: WaitlistPageQuery,
  ): Promise<ListPage<WaitlistPageRow>>;
  /** "Maior procura", opções do filtro "Item" e total da lista de espera, agregados no banco. */
  getWaitlistSummary(clinicId: string): Promise<WaitlistSummary>;
  createWaitlistEntry(
    clinicId: string,
    actorUserId: string,
    input: WaitlistEntryData,
  ): Promise<WaitlistEntry>;
  updateWaitlistEntry(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: WaitlistEntryUpdate,
  ): Promise<WaitlistEntry | null>;
  deleteWaitlistEntry(clinicId: string, id: string): Promise<boolean>;

  listAgendaNotes(
    clinicId: string,
    from: string,
    to: string,
    professionalScope?: string,
  ): Promise<AgendaNote[]>;
  createAgendaNotes(
    clinicId: string,
    actorUserId: string,
    input: AgendaNoteInput,
  ): Promise<AgendaNote[]>;
  updateAgendaNote(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: AgendaNoteUpdate,
    scope: AgendaNoteScope,
    professionalScope?: string,
  ): Promise<AgendaNote[] | null>;
  deleteAgendaNote(
    clinicId: string,
    actorUserId: string,
    id: string,
    scope: AgendaNoteScope,
    professionalScope?: string,
  ): Promise<boolean>;

  /** Filial da requisição em curso (ver `storage/branch-scope.ts`). */
  readonly branchScope: BranchScopeStore;
  /** Todas as filiais da clínica (ativas e inativas), a padrão primeiro. */
  listBranches(clinicId: string): Promise<Branch[]>;
  /**
   * Cria (`id` ausente) ou altera a filial. `null` = filial inexistente; BRANCH_NAME_DUPLICATE
   * (409) e BRANCH_DEFAULT_INACTIVE (409, a padrão não pode ser desativada).
   */
  saveBranch(
    clinicId: string,
    actorUserId: string,
    input: BranchInput,
    id?: string,
  ): Promise<Branch | null>;
  getCommissionReconciliationPreview(
    clinicId: string,
    id: string,
  ): Promise<import("@crm/contracts").CommissionReconciliationPreview>;
  reconcileCommission(
    clinicId: string,
    actorId: string,
    id: string,
    input: import("@crm/contracts").CommissionReconciliationInput,
  ): Promise<import("@crm/contracts").CommissionReconciliation>;
  /**
   * Concilia sozinha as comissões das origens alteradas que divergem do cálculo atual: grava
   * a conciliação e os ajustes em nome de `actorId` (quem alterou a origem), com auditoria
   * `commission.auto_reconciled`. Devolve quantas comissões foram ajustadas.
   */
  autoReconcileCommissions(
    clinicId: string,
    actorId: string,
    scope: CommissionSourceScope,
    reason: string,
  ): Promise<number>;
  settleCommissionAccount(
    clinicId: string,
    actorId: string,
    id: string,
    professionalId: string,
    expectedAmountInCents: number,
  ): Promise<import("@crm/contracts").CommissionAccountPayment>;
  /** `reason`: motivo do estorno (D4), gravado no evento do estorno. */
  reverseCommissionAccountPayment(
    clinicId: string,
    actorId: string,
    paymentId: string,
    reason?: string,
  ): Promise<import("@crm/contracts").CommissionAccountPayment>;
  updateProduct(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: ProductUpdateInput,
  ): Promise<Product | null>;
  updatePatientTabItem(
    clinicId: string,
    actorUserId: string,
    tabId: string,
    itemId: string,
    input: PatientTabItemUpdate | null,
  ): Promise<PatientTab>;
  removePatientTabService(
    clinicId: string,
    actorUserId: string,
    tabId: string,
    itemId: string,
  ): Promise<PatientTab>;
  listSuppliers(clinicId: string): Promise<Supplier[]>;
  saveSupplier(
    clinicId: string,
    actorUserId: string,
    input: SupplierInput,
    id?: string,
  ): Promise<Supplier | null>;
  /** Histórico de pedidos do fornecedor, mais recentes primeiro; `null` se ele não existe. */
  listSupplierOrders(
    clinicId: string,
    supplierId: string,
  ): Promise<SupplierOrder[] | null>;
  /**
   * Registra o pedido: cadastra os produtos novos (sem preço de venda) e dá entrada dos itens
   * no estoque da filial em uso, tudo de uma vez; `null` se o fornecedor não existe.
   */
  createSupplierOrder(
    clinicId: string,
    actorUserId: string,
    supplierId: string,
    input: SupplierOrderInput,
  ): Promise<SupplierOrder | null>;
  createManualReceivable(
    clinicId: string,
    actorUserId: string,
    input: ManualReceivableInput,
  ): Promise<Receivable>;
  classifyFinancialEntry(
    clinicId: string,
    actorUserId: string,
    kind: "receivable" | "payable",
    id: string,
    input: FinancialClassification,
  ): Promise<Receivable | Payable>;
  setFinancialDates(
    clinicId: string,
    actorUserId: string,
    kind: "receivable" | "payable",
    id: string,
    input: FinancialDatesInput,
  ): Promise<Receivable | Payable>;
  setCategoryDreGroup(
    clinicId: string,
    actorUserId: string,
    id: string,
    dreGroup: DreGroup,
  ): Promise<FinancialCategory | null>;
  getDreReport(
    clinicId: string,
    from: string,
    to: string,
    costCenterId?: string,
    detailCategoryId?: string,
  ): Promise<DreReport>;
  listClinicalSources(
    clinicId: string,
    patientId?: string,
  ): Promise<ClinicalSource[]>;
  listClinicalResources(
    clinicId: string,
    actorUserId: string,
    patientId?: string,
    action?: "read" | "export",
    catalogOnly?: boolean,
  ): Promise<ClinicalResource[]>;
  saveClinicalResource(
    clinicId: string,
    actorUserId: string,
    input: ClinicalResourceInput,
    id?: string,
  ): Promise<ClinicalResource>;
  finalizeClinicalResource(
    clinicId: string,
    actorUserId: string,
    id: string,
  ): Promise<ClinicalResource>;
  completeManualMessage(
    clinicId: string,
    actorUserId: string,
    messageId: string,
    status: "sent" | "cancelled",
  ): Promise<OutboundMessage>;
  revokeUserSessions(
    clinicId: string,
    actorUserId: string,
    userId: string,
  ): Promise<void>;
  recordReplacementAttendance(
    clinicId: string,
    actorUserId: string,
    attendanceId: string,
    status: Exclude<GroupAttendance["outcome"], undefined | "scheduled">,
  ): Promise<GroupAttendance>;
  updateGroupSessionProfessional(
    clinicId: string,
    actorUserId: string,
    sessionId: string,
    professionalId: string,
  ): Promise<GroupSession>;
  getPatient(clinicId: string, patientId: string): Promise<Patient | null>;
  setPatientStatus(
    clinicId: string,
    actorUserId: string,
    patientId: string,
    status: Patient["status"],
  ): Promise<Patient | null>;
  previewInactivePatients(clinicId: string, months: number): Promise<Patient[]>;
  inactivatePatients(
    clinicId: string,
    actorUserId: string,
    months: number,
    patientIds: string[],
  ): Promise<{ changed: number; skipped: number }>;
  previewPatientMerge(
    clinicId: string,
    sourceId: string,
    targetId: string,
  ): Promise<PatientMergePreview>;
  mergePatients(
    clinicId: string,
    actorUserId: string,
    input: PatientMergeInput,
  ): Promise<Patient>;
  getAdministrativeRegistry(
    clinicId: string,
  ): Promise<AdministrativeRegistryWorkspace>;
  /** Serviço com o nome de outro da clínica (inclui inativos): 409 `SERVICE_NAME_TAKEN`. */
  updateAdministrativeRegistry(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: AdministrativeRegistryInput,
  ): Promise<Professional | Room | Service>;
  listClinicCatalog(
    clinicId: string,
    kind: ClinicCatalogKind,
  ): Promise<ClinicCatalogEntry[]>;
  saveClinicCatalog(
    clinicId: string,
    actorUserId: string,
    kind: ClinicCatalogKind,
    input: ClinicCatalogInput,
    id?: string,
  ): Promise<ClinicCatalogEntry | null>;
  findUserByEmail(email: string): Promise<AuthenticatedUser | null>;
  findUserById(
    clinicId: string,
    userId: string,
  ): Promise<AuthenticatedUser | null>;
  listAdminUsers(clinicId: string): Promise<AdminUser[]>;
  /** Cria o usuário e, se `input.commission` vier, a regra de comissão dele (mesma transação). */
  createAdminUser(
    clinicId: string,
    actorUserId: string,
    input: AdminUserInput,
    /** Par de `preparePassword`; texto puro = só o hash, sem cópia consultável (testes e seeds). */
    password: PasswordToStore,
    /** Recalcula as comissões alcançadas pelas regras gravadas (mesma transação). */
    recalculation?: CommissionRecalculationRequest,
  ): Promise<AdminUser>;
  updateAdminUser(
    clinicId: string,
    actorUserId: string,
    userId: string,
    input: AdminUserUpdate,
    /** Recalcula as comissões alcançadas pelas regras gravadas (mesma transação). */
    recalculation?: CommissionRecalculationRequest,
  ): Promise<AdminUser | null>;
  /** Troca a senha (hash e cópia cifrada), derruba as sessões e audita `user.password_reset`. */
  resetAdminUserPassword(
    clinicId: string,
    actorUserId: string,
    userId: string,
    password: PasswordToStore,
  ): Promise<boolean>;
  /**
   * Só para `POST /admin/users/:id/reveal-password`: a cópia cifrada da senha do usuário da
   * clínica. `found: false` = usuário inexistente; `encrypted: null` = sem cópia (senha antiga).
   */
  findUserPasswordEncrypted(
    clinicId: string,
    userId: string,
  ): Promise<{ found: boolean; encrypted: string | null }>;
  /** Audita `user.password_viewed` (sem nenhum valor de senha), antes de a senha ser exibida. */
  recordUserPasswordViewed(
    clinicId: string,
    actorUserId: string,
    userId: string,
  ): Promise<void>;
  /** Perfil do próprio usuário (foto e profissional ligado); `null` = usuário inexistente. */
  getOwnProfile(clinicId: string, userId: string): Promise<OwnProfile | null>;
  /**
   * O usuário altera o próprio nome e foto e, com profissional ligado, o nome e a cor dele na
   * agenda (mesma transação). `null` = usuário inexistente.
   */
  updateOwnProfile(
    clinicId: string,
    userId: string,
    input: OwnProfileUpdate,
  ): Promise<OwnProfile | null>;
  /**
   * Liga o usuário a um profissional da agenda (`professionals.user_id`) ou desliga (`null`).
   * Um usuário tem no máximo um profissional: ligar outro desliga o anterior. `null` = usuário
   * inexistente; PROFESSIONAL_NOT_FOUND (404) e PROFESSIONAL_ALREADY_LINKED (409, de outro usuário).
   */
  setAdminUserProfessional(
    clinicId: string,
    actorUserId: string,
    userId: string,
    professionalId: string | null,
  ): Promise<AdminUser | null>;
  /**
   * Nova regra de comissão do próprio usuário (`commission_rules.user_id`); não exige profissional
   * ligado. Na geração, prevalece sobre a regra do profissional ligado ao usuário. `null` =
   * usuário inexistente. Vigência já existente = correção do percentual dela (mesmo valor não muda
   * nada); COMMISSION_RULE_DUPLICATE (409) se essa regra já tem lançamentos de comissão.
   */
  setAdminUserCommission(
    clinicId: string,
    actorUserId: string,
    userId: string,
    input: AdminUserCommissionInput,
    /** Recalcula as comissões alcançadas pela regra (mesma transação). */
    recalculation?: CommissionRecalculationRequest,
  ): Promise<AdminUser | null>;
  getClinicSettings(clinicId: string): Promise<ClinicSettings | null>;
  /** Nome e logotipo do único estúdio do banco (tela de login); `null` se não houver exatamente um. */
  getPublicBranding(): Promise<PublicBranding | null>;
  updateClinicSettings(
    clinicId: string,
    actorUserId: string,
    input: ClinicSettingsInput,
  ): Promise<ClinicSettings>;
  /** Finalização automática da clínica (nunca configurada = desligada, 60 min). */
  getAutoFinalizationSettings(
    clinicId: string,
  ): Promise<AutoFinalizationSettings>;
  /** Pró-labore do relatório financeiro (padrão: 0% do lucro). */
  getProLaboreSettings(clinicId: string): Promise<ProLaboreSettings>;
  updateProLaboreSettings(
    clinicId: string,
    actorUserId: string,
    input: ProLaboreSettingsInput,
  ): Promise<ProLaboreSettings>;
  updateAutoFinalizationSettings(
    clinicId: string,
    actorUserId: string,
    input: AutoFinalizationSettingsInput,
  ): Promise<AutoFinalizationSettings>;
  /** Parcelamento por forma de pagamento (todas as formas; nunca configurado = até 36x). */
  getPaymentMethodSettings(clinicId: string): Promise<PaymentMethodSettings>;
  updatePaymentMethodSettings(
    clinicId: string,
    actorUserId: string,
    input: PaymentMethodSettingsInput,
  ): Promise<PaymentMethodSettings>;
  /** Nomes das abas do menu da clínica (padrão onde não foram renomeadas), na ordem. */
  listNavTabLabels(clinicId: string): Promise<NavTabLabel[]>;
  /** Renomeia as abas do menu da clínica (vale para todas as filiais). */
  saveNavTabLabels(
    clinicId: string,
    input: NavTabLabelsInput,
  ): Promise<NavTabLabel[]>;
  /** Preferências do sino de notificações do usuário (padrão se nunca salvas). */
  getNotificationPreferences(
    clinicId: string,
    userId: string,
  ): Promise<NotificationPreferences>;
  saveNotificationPreferences(
    clinicId: string,
    userId: string,
    input: NotificationPreferences,
  ): Promise<NotificationPreferences>;
  /** Chaves da API externa da clínica (sem o segredo), as revogadas por último. */
  listIntegrationKeys(clinicId: string): Promise<IntegrationKey[]>;
  /** Grava a chave pelo hash do token; o token em si nunca é guardado. */
  createIntegrationKey(
    clinicId: string,
    actorUserId: string,
    input: IntegrationKeyInput,
    secret: { prefix: string; tokenHash: string },
  ): Promise<IntegrationKey>;
  /** Revoga a chave (sem volta); null se não existe na clínica. */
  revokeIntegrationKey(
    clinicId: string,
    id: string,
  ): Promise<IntegrationKey | null>;
  /**
   * Chave ativa (não revogada) pelo hash do token, em qualquer clínica: é o token que diz a
   * clínica, como o link público de assinatura.
   */
  findIntegrationKeyByTokenHash(
    tokenHash: string,
  ): Promise<{ clinicId: string; key: IntegrationKey } | null>;
  /** Registra o último uso da chave. */
  touchIntegrationKey(clinicId: string, id: string): Promise<void>;
  /** Telegram (TG1): perfis que podem vincular (sem configuração, o padrão provisório). */
  getTelegramSettings(clinicId: string): Promise<TelegramSettings>;
  saveTelegramSettings(
    clinicId: string,
    input: TelegramSettingsInput,
  ): Promise<TelegramSettings>;
  getTelegramLink(
    clinicId: string,
    userId: string,
  ): Promise<TelegramLink | null>;
  /** Chats vinculados de usuários ativos da clínica (destino dos avisos). */
  listTelegramLinks(clinicId: string): Promise<TelegramLink[]>;
  /**
   * Vínculos do chat (TG4), de usuários ativos, do mais recente ao mais antigo, em qualquer
   * clínica: o chat é quem diz a clínica e o usuário dos comandos do bot.
   */
  findTelegramLinksByChat(chatId: string): Promise<TelegramLink[]>;
  /** Dia (aaaa-mm-dd, fuso da clínica) do último aviso de recibos pelo Telegram (TG4). */
  getTelegramReceiptReminderSentOn(clinicId: string): Promise<string | null>;
  /**
   * Reserva o aviso de recibos do dia `sentOn` (aaaa-mm-dd): `true` só para quem gravou
   * primeiro; `false` se o aviso desse dia já saiu (no máximo um por dia, mesmo em paralelo).
   */
  claimTelegramReceiptReminder(
    clinicId: string,
    sentOn: string,
  ): Promise<boolean>;
  /** Desvincula o chat do usuário; `false` se não havia vínculo. */
  deleteTelegramLink(clinicId: string, userId: string): Promise<boolean>;
  /** Assuntos do chat pessoal do usuário (TG7); `null` se não há vínculo. */
  setTelegramLinkTopics(
    clinicId: string,
    userId: string,
    topics: TelegramTopic[],
  ): Promise<TelegramLink | null>;
  /** Grupos vinculados da clínica (TG7), do mais antigo ao mais novo. */
  listTelegramGroupLinks(clinicId: string): Promise<TelegramGroupLink[]>;
  /** Grupos vinculados com este chat, em qualquer clínica (TG7). */
  findTelegramGroupLinksByChat(
    chatId: string,
  ): Promise<TelegramClinicGroupLink[]>;
  /** Troca os assuntos do grupo; `null` se o grupo não é da clínica. */
  updateTelegramGroupLink(
    clinicId: string,
    id: string,
    topics: TelegramTopic[],
  ): Promise<TelegramGroupLink | null>;
  /** Desvincula o grupo; `false` se não era da clínica. */
  deleteTelegramGroupLink(clinicId: string, id: string): Promise<boolean>;
  /**
   * Grava o código (pelo hash) e apaga os códigos ainda não usados do usuário.
   * `groupTopics` (TG7): código de vínculo de grupo com os assuntos escolhidos.
   */
  createTelegramLinkCode(
    clinicId: string,
    userId: string,
    code: {
      codeHash: string;
      expiresAt: string;
      groupTopics?: TelegramTopic[];
    },
  ): Promise<void>;
  /**
   * `/vincular <código>`, em qualquer clínica (o código diz a clínica): confere validade, uso,
   * tipo do chat e perfil do usuário, marca o código como usado e grava o vínculo (do usuário
   * ou do grupo, conforme o código), numa transação. Grupo exige admin ativo.
   */
  linkTelegramChat(input: {
    codeHash: string;
    chatId: string;
    /** Padrão: `private`. */
    chatKind?: TelegramChatKind;
    chatTitle?: string;
    now: string;
  }): Promise<TelegramLinkAttempt>;
  /** Enfileira para envio a partir de `at` (relógio do serviço). */
  enqueueTelegramMessages(
    clinicId: string | null,
    messages: TelegramOutgoingMessage[],
    at: string,
  ): Promise<void>;
  /**
   * Reserva as mensagens vencidas (não enviadas, sem desistência, `nextAttemptAt <= now`) até
   * `leaseUntil`, para dois drenos simultâneos não mandarem a mesma mensagem. Sem `clinicId`,
   * de todas as clínicas.
   */
  claimTelegramOutbox(options: {
    now: string;
    leaseUntil: string;
    limit: number;
    clinicId?: string;
  }): Promise<TelegramOutboxMessage[]>;
  /** Registra a tentativa; a falha soma uma tentativa e guarda o erro. */
  recordTelegramDelivery(
    id: string,
    result: TelegramDeliveryResult,
  ): Promise<void>;
  listTelegramOutbox(clinicId: string): Promise<TelegramOutboxMessage[]>;
  listAdminAuditEvents(clinicId: string): Promise<AdminAuditEvent[]>;
  listAdminAuditPage(
    clinicId: string,
    cursor?: string,
    filters?: AuditHistoryFilters,
  ): Promise<AdminAuditPage>;
  /**
   * Registros do histórico gravados pelos comandos informados (`metadata.operationId`, QM16),
   * na ordem da listagem (mais novo primeiro), com os mesmos filtros de `listAdminAuditPage`
   * e no máximo `HISTORY_OPERATION_LIMIT` registros.
   */
  listHistoryByOperations(
    clinicId: string,
    operationIds: readonly string[],
    filters?: AuditHistoryFilters,
  ): Promise<AdminAuditEvent[]>;
  listHistoryActors(clinicId: string): Promise<HistoryActor[]>;
  /** Registra um evento na auditoria administrativa (ex.: `patients.exported`). */
  recordAdminAuditEvent(
    clinicId: string,
    actorUserId: string,
    action: string,
    entityType: string,
    metadata?: Record<string, unknown>,
    entityId?: string,
  ): Promise<void>;
  /** Devolve os padrões quando a clínica ainda não salvou configurações. */
  getRelationshipSettings(clinicId: string): Promise<RelationshipSettings>;
  updateRelationshipSettings(
    clinicId: string,
    input: RelationshipSettings,
  ): Promise<RelationshipSettings>;
  /** Por data crescente. `from`/`to` (aaaa-mm-dd) são inclusivos e opcionais. */
  listHolidays(
    clinicId: string,
    from?: string,
    to?: string,
  ): Promise<Holiday[]>;
  /** Uma data só pode ter um feriado por clínica (409 `HOLIDAY_DUPLICATE`). */
  createHoliday(clinicId: string, input: HolidayInput): Promise<Holiday>;
  /** `false` quando o feriado não existe na clínica. */
  deleteHoliday(clinicId: string, holidayId: string): Promise<boolean>;
  /**
   * Sugestões de contato do dia (data da clínica), já filtradas pelos módulos que o usuário vê
   * (parcela vencida só para quem vê o Financeiro).
   */
  listContactSuggestions(
    clinicId: string,
    modules: readonly AppModule[],
  ): Promise<ContactSuggestion[]>;
  createContactActivity(
    clinicId: string,
    actorUserId: string,
    input: ContactActivityInput,
  ): Promise<ContactActivity>;
  /**
   * Aniversariantes ativos com aniversário entre `from` e `to` (aaaa-mm-dd, inclusive; pode
   * atravessar a virada do ano), por data.
   */
  listBirthdays(
    clinicId: string,
    period: { from: string; to: string },
  ): Promise<BirthdayEntry[]>;
  /** Mais recentes primeiro. */
  listContactActivities(
    clinicId: string,
    patientId?: string,
  ): Promise<ContactActivity[]>;
  /**
   * Registra a nota NPS. Com atendimento: precisa ser do cliente e estar
   * `completed`; no máximo uma pesquisa por atendimento (409).
   */
  createSatisfactionSurvey(
    clinicId: string,
    actorUserId: string,
    input: SatisfactionSurveyInput,
  ): Promise<SatisfactionSurvey>;
  /**
   * Mais recentes primeiro. `from`/`to` (aaaa-mm-dd, inclusivos) comparam a
   * data de registro no fuso da clínica; sem limite quando omitidos.
   */
  listSatisfactionSurveys(
    clinicId: string,
    filter?: {
      from?: string | undefined;
      to?: string | undefined;
      patientId?: string | undefined;
    },
  ): Promise<SatisfactionSurvey[]>;
  /**
   * Histórico do cliente (mais recentes primeiro), sem conteúdo clínico.
   * `null` quando o cliente não existe na clínica.
   */
  getPatientTimeline(
    clinicId: string,
    patientId: string,
  ): Promise<PatientTimelineEntry[] | null>;
  /** `professionalIds`: só a agenda desses profissionais (ausente = todos). */
  getDashboard(
    clinicId: string,
    date: string,
    professionalIds?: readonly string[],
  ): Promise<DashboardSummary>;
  listPatients(clinicId: string, search?: string): Promise<Patient[]>;
  /**
   * Lista de clientes paginada (PG2): busca, filtros, segmento e ordenação no banco, com o
   * `total` dos mesmos filtros. Itens com as etiquetas gravadas (a rota aplica as automáticas).
   */
  listPatientPage(
    clinicId: string,
    query: PatientPageQuery,
    context: PatientListContext,
  ): Promise<ListPage<Patient>>;
  /** Quantos clientes com os filtros têm cada etiqueta (inclusive as automáticas) e o total. */
  countPatientTags(
    clinicId: string,
    filter: PatientPageFilter,
    context: PatientListContext,
  ): Promise<PatientTagCounts>;
  /** Valores distintos dos campos de perfil dos clientes da clínica (selects de filtro). */
  listPatientFilterOptions(clinicId: string): Promise<PatientFilterOptions>;
  /**
   * O CPF só pode faltar em clientes vindos da importação (B6-05); `POST /patients` valida com
   * `patientInputSchema`, que o exige. Sem CPF, grava `NULL` (nunca `''`, por causa da chave única).
   */
  createPatient(clinicId: string, input: PatientImportInput): Promise<Patient>;
  /**
   * Cadastro guiado (`POST /patients/guided`): cria o cliente e o próximo passo — atendimento
   * experimental, plano (com matrícula opcional em turma de um serviço incluído; `additionalPlans`
   * cria mais planos, cada um com a sua turma) ou avulso — tudo ou nada. Etiquetas e feriados já foram validados na rota; conflitos de agenda, turma
   * (`GROUP_OR_PATIENT_NOT_FOUND`, `GROUP_SERVICE_MISMATCH`) e plano usam as regras dos fluxos
   * existentes.
   */
  createPatientWithNextStep(
    clinicId: string,
    actorUserId: string,
    input: GuidedPatientInput,
  ): Promise<GuidedPatientResult>;
  /**
   * Ids dos assinantes sem turma vinculada: plano ativo (dentro da validade) que não é avulso e
   * sem matrícula ativa em turma ativa do serviço desse plano.
   */
  listSubscriberIdsWithoutGroup(clinicId: string): Promise<string[]>;
  /**
   * Cria os clientes importados de uma vez (tudo ou nada), ignorando os que já existem na base
   * no momento da gravação (mesmo CPF ou telefone, comparando só os dígitos). O CPF pode faltar.
   * Linha de cliente já cadastrado com "Outros" mescla o `extraFields` dele (`updated`).
   */
  importPatients(
    clinicId: string,
    inputs: PatientImportInput[],
  ): Promise<{
    created: number;
    skipped: number;
    updated: number;
    createdPatients: Pick<Patient, "fullName" | "cpf">[];
  }>;
  /** O CPF pode seguir vazio (cliente importado sem CPF); sem CPF, grava `NULL`. */
  updatePatient(
    clinicId: string,
    patientId: string,
    input: PatientUpdateInput,
  ): Promise<Patient | null>;
  /** Etiquetas configuradas da clínica, por nome (pt-BR), com quantos clientes usam cada uma. */
  listPlanCatalog(clinicId: string): Promise<PlanCatalogEntry[]>;
  createPlanCatalogEntry(
    clinicId: string,
    actorUserId: string,
    input: PlanCatalogInput,
  ): Promise<PlanCatalogEntry>;
  updatePlanCatalogEntry(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: PlanCatalogInput,
  ): Promise<PlanCatalogEntry | null>;
  deletePlanCatalogEntry(
    clinicId: string,
    actorUserId: string,
    id: string,
  ): Promise<boolean>;

  listPatientTags(clinicId: string): Promise<PatientTag[]>;
  /** As 5 etiquetas automáticas com o nome e a cor que a clínica configurou (AT1). */
  listAutomaticPatientTags(clinicId: string): Promise<AutomaticPatientTag[]>;
  /**
   * Troca o nome e/ou a cor exibidos de uma etiqueta automática (auditoria
   * `patient_tag.automatic_updated`). Não mexe nos clientes: a etiqueta continua identificada
   * pelo nome padrão. Nome ou cor iguais ao padrão voltam a acompanhar o padrão.
   */
  updateAutomaticPatientTag(
    clinicId: string,
    actorUserId: string,
    key: AutomaticPatientTagKey,
    input: AutomaticPatientTagUpdate,
  ): Promise<AutomaticPatientTag>;
  /** Volta a etiqueta automática ao nome e à cor padrão (mesma auditoria). */
  resetAutomaticPatientTag(
    clinicId: string,
    actorUserId: string,
    key: AutomaticPatientTagKey,
  ): Promise<AutomaticPatientTag>;
  /**
   * Clientes com parcela vencida e em aberto (`status = open` e vencimento antes de `today`),
   * base da etiqueta automática "Pagamento atrasado" (QC7).
   */
  listOverduePatientIds(clinicId: string, today: string): Promise<string[]>;
  /**
   * Cria a etiqueta (auditoria `patient_tag.created`). Nome igual a outro da clínica sem
   * diferenciar maiúsculas/acentos: 409 `PATIENT_TAG_DUPLICATE`.
   */
  createPatientTag(
    clinicId: string,
    actorUserId: string,
    input: PatientTagInput,
  ): Promise<PatientTag>;
  /**
   * Renomeia e/ou troca a cor (auditoria `patient_tag.updated`). Renomear troca o nome nas
   * etiquetas dos clientes, tudo junto. Nome de outra etiqueta: 409 `PATIENT_TAG_DUPLICATE`.
   * `null` quando a etiqueta não existe na clínica.
   */
  updatePatientTag(
    clinicId: string,
    actorUserId: string,
    tagId: string,
    input: PatientTagUpdate,
  ): Promise<PatientTag | null>;
  /**
   * Exclui a etiqueta (auditoria `patient_tag.deleted`); `false` quando não existe. Em uso por
   * algum cliente: 409 `PATIENT_TAG_IN_USE` com `details.patientCount`.
   */
  deletePatientTag(
    clinicId: string,
    actorUserId: string,
    tagId: string,
  ): Promise<boolean>;
  listProfessionals(clinicId: string): Promise<Professional[]>;
  createProfessional(
    clinicId: string,
    input: ProfessionalInput,
  ): Promise<Professional>;
  /** Expediente semanal (DP1) das profissionais ativas nas filiais da leitura. */
  listProfessionalAvailability(
    clinicId: string,
  ): Promise<ProfessionalAvailability[]>;
  /** Expediente de uma profissional; `null` = profissional não encontrada. */
  getProfessionalAvailability(
    clinicId: string,
    professionalId: string,
  ): Promise<ProfessionalAvailability | null>;
  /** Substitui todo o expediente da profissional; `null` = profissional não encontrada. */
  saveProfessionalAvailability(
    clinicId: string,
    actorUserId: string,
    professionalId: string,
    input: ProfessionalAvailabilityInput,
  ): Promise<ProfessionalAvailability | null>;
  listRooms(clinicId: string): Promise<Room[]>;
  createRoom(clinicId: string, input: RoomInput): Promise<Room>;
  listServices(clinicId: string): Promise<Service[]>;
  /** Nome de outro serviço da clínica (inclui inativos): 409 `SERVICE_NAME_TAKEN`. */
  createService(clinicId: string, input: ServiceInput): Promise<Service>;
  /** `patientId` (PG10): só os atendimentos desse cliente (ficha do cliente). */
  listAppointments(
    clinicId: string,
    from: string,
    to: string,
    patientId?: string,
  ): Promise<Appointment[]>;
  /**
   * Aulas experimentais não canceladas do cliente ou do lead (todas as filiais), da mais nova
   * para a mais antiga: alimenta o aviso "Já fez experimental" (EX2).
   */
  listTrialAppointments(
    clinicId: string,
    owner: { patientId: string } | { leadId: string },
  ): Promise<Appointment[]>;
  /** Agendados/confirmados com término antes de `now` (pendentes de finalização). */
  listPendingFinalizationAppointments(
    clinicId: string,
    now: string,
  ): Promise<Appointment[]>;
  /**
   * Pendentes de finalização paginados (PG8), com busca e filtros no banco. `professionalIds`
   * limita aos profissionais visíveis (`undefined` = todos; sem profissional sempre aparece).
   */
  listPendingFinalizationPage(
    clinicId: string,
    now: string,
    query: PendingFinalizationPageQuery,
    professionalIds?: readonly string[],
  ): Promise<ListPage<Appointment>>;
  /** Total dos pendentes de finalização e opções dos filtros (profissionais e serviços). */
  getPendingFinalizationOptions(
    clinicId: string,
    now: string,
    professionalIds?: readonly string[],
  ): Promise<PendingFinalizationOptions>;
  /**
   * Finalização automática: marca como realizados os agendados/confirmados de todas as filiais
   * com término até `cutoff`, gravando `autoCompletedAt = at` e consumindo a sessão do plano.
   * Quem não puder ser finalizado (ex.: sem saldo) segue pendente. Devolve quantos finalizou.
   */
  autoFinalizeAppointments(
    clinicId: string,
    cutoff: string,
    at: string,
  ): Promise<number>;
  /** Com `promotion`, grava o uso da promoção junto do atendimento (mesma transação). */
  createAppointment(
    clinicId: string,
    input: AppointmentInput,
    options?: AppointmentCreateOptions,
  ): Promise<Appointment>;
  rescheduleAppointment(
    clinicId: string,
    actorUserId: string,
    appointmentId: string,
    input: AppointmentRescheduleInput,
  ): Promise<Appointment | null>;
  listAppointmentReschedules(
    clinicId: string,
    appointmentId: string,
  ): Promise<AppointmentRescheduleEvent[] | null>;
  /** Serviço do atendimento (para checar os vínculos ao remarcar); `null` = não encontrado. */
  findAppointmentServiceId(
    clinicId: string,
    appointmentId: string,
  ): Promise<string | null>;
  /** Atendimento da clínica pelo id; `null` = não encontrado. */
  findAppointment(
    clinicId: string,
    appointmentId: string,
  ): Promise<Appointment | null>;
  /**
   * Altera serviço, sala e observação de um atendimento agendado/confirmado (QM6), com a
   * mesma checagem de conflito da criação e auditoria `appointment.updated`; `null` = não
   * encontrado.
   */
  updateAppointment(
    clinicId: string,
    actorUserId: string,
    appointmentId: string,
    input: AppointmentUpdateInput,
  ): Promise<Appointment | null>;
  /**
   * Só leitura: para cada horário planejado, o primeiro conflito com a agenda (atendimento
   * não cancelado, bloqueio ativo ou turma do mesmo profissional ou sala). Sem conflito, o
   * item não aparece. Feriados e conflitos dentro do próprio lote ficam com a rota.
   */
  findAgendaConflicts(
    clinicId: string,
    slots: AgendaSlotProbe[],
  ): Promise<AgendaConflict[]>;
  /** Com `promotion`, o uso fica ligado à 1ª ocorrência. */
  createRecurringAppointments(
    clinicId: string,
    input: RecurringAppointmentInput,
    options?: AppointmentCreateOptions,
  ): Promise<Appointment[]>;
  listScheduleBlocks(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<ScheduleBlock[]>;
  createScheduleBlock(
    clinicId: string,
    input: ScheduleBlockInput,
  ): Promise<ScheduleBlock>;
  cancelScheduleBlock(
    clinicId: string,
    blockId: string,
  ): Promise<ScheduleBlock | null>;
  getGroupWorkspace(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<GroupWorkspace>;
  createGroupClass(
    clinicId: string,
    input: GroupClassInput,
  ): Promise<GroupClass>;
  updateGroupClass(
    clinicId: string,
    groupId: string,
    input: GroupClassUpdateInput,
  ): Promise<GroupClass | null>;
  renameGroupClass(
    clinicId: string,
    groupId: string,
    name: string,
  ): Promise<GroupClass | null>;
  deleteGroupClass(
    clinicId: string,
    groupId: string,
  ): Promise<{ id: string; name: string } | null>;
  /** `actorUserId`: quem matriculou (autor de "Cliente matriculado em turma" no Histórico). */
  createGroupEnrollment(
    clinicId: string,
    input: GroupEnrollmentInput,
    actorUserId?: string,
  ): Promise<GroupEnrollment>;
  confirmGroupEnrollment(
    clinicId: string,
    enrollmentId: string,
    actorUserId?: string,
  ): Promise<GroupEnrollment | null>;
  cancelGroupEnrollment(
    clinicId: string,
    enrollmentId: string,
  ): Promise<GroupEnrollment | null>;
  listGroupSessions(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<GroupSession[]>;
  recordGroupAttendance(
    clinicId: string,
    actorUserId: string,
    sessionId: string,
    patientId: string,
    input: GroupAttendanceInput,
  ): Promise<GroupAttendance>;
  completeGroupSession(
    clinicId: string,
    sessionId: string,
  ): Promise<GroupSession | null>;
  bookReplacement(
    clinicId: string,
    actorUserId: string,
    input: ReplacementBookingInput,
  ): Promise<{ attendance: GroupAttendance; credit: ReplacementCredit }>;
  getInventoryWorkspace(clinicId: string): Promise<InventoryWorkspace>;
  createProduct(
    clinicId: string,
    actorUserId: string,
    input: ProductInput,
  ): Promise<Product>;
  createStockMovement(
    clinicId: string,
    actorUserId: string,
    input: StockMovementInput,
  ): Promise<StockMovement>;
  openPatientTab(
    clinicId: string,
    actorUserId: string,
    input: PatientTabInput,
  ): Promise<PatientTab>;
  addPatientTabItem(
    clinicId: string,
    actorUserId: string,
    tabId: string,
    input: PatientTabItemInput,
  ): Promise<PatientTab | null>;
  closePatientTab(
    clinicId: string,
    actorUserId: string,
    tabId: string,
    input: PatientTabCloseInput,
  ): Promise<PatientTab | null>;
  /**
   * `refundPayment`: estorna antes o pagamento já recebido, na mesma operação.
   * `reason`: motivo do cancelamento, guardado na comanda.
   */
  cancelPatientTab(
    clinicId: string,
    actorUserId: string,
    tabId: string,
    options?: { refundPayment?: boolean; reason?: string | undefined },
  ): Promise<PatientTab | null>;
  /** Pagamento da comanda: `undefined` = comanda inexistente; `null` = sem cobrança. */
  patientTabPayment(
    clinicId: string,
    tabId: string,
  ): Promise<PatientTabPayment | null | undefined>;
  /** Venda de produtos em uma etapa: abre, preenche e fecha a comanda de forma atômica. */
  createProductSale(
    clinicId: string,
    actorUserId: string,
    input: import("@crm/contracts").ProductSaleInput,
  ): Promise<PatientTab>;
  createAbsenceSuccessor(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: AppointmentRescheduleInput,
  ): Promise<Appointment>;
  /** `actorUserId`: autor do movimento de saldo de sessões no Histórico. */
  updateAppointmentStatus(
    clinicId: string,
    appointmentId: string,
    status: AppointmentStatus,
    absenceReason?: string,
    actorUserId?: string,
  ): Promise<Appointment | null>;
  listClinicalRecords(
    clinicId: string,
    patientId?: string,
  ): Promise<ClinicalRecord[]>;
  saveClinicalRecord(
    clinicId: string,
    authorUserId: string,
    input: ClinicalRecordInput,
  ): Promise<ClinicalRecord>;
  finalizeClinicalRecord(
    clinicId: string,
    authorUserId: string,
    recordId: string,
  ): Promise<ClinicalRecord | null>;
  listClinicalRecordRevisions(
    clinicId: string,
    recordId: string,
  ): Promise<ClinicalRecordRevision[]>;
  getClinicalWorkspace(
    clinicId: string,
    patientId: string,
    actorUserId: string,
    accessAction?: "read" | "export",
  ): Promise<ClinicalWorkspace | null>;
  saveAssessmentTemplate(
    clinicId: string,
    actorUserId: string,
    input: AssessmentTemplateInput,
    id?: string,
  ): Promise<AssessmentTemplate>;
  createAssessmentTemplate(
    clinicId: string,
    input: AssessmentTemplateInput,
  ): Promise<AssessmentTemplate>;
  /** Todas as versões de todos os modelos, inclusive arquivados. */
  listAssessmentTemplates(clinicId: string): Promise<AssessmentTemplate[]>;
  /** Arquiva (ou reativa) todas as versões da família; devolve a versão mais recente. */
  setAssessmentTemplateActive(
    clinicId: string,
    actorUserId: string,
    id: string,
    active: boolean,
  ): Promise<AssessmentTemplate | null>;
  createClinicalAssessment(
    clinicId: string,
    authorUserId: string,
    input: ClinicalAssessmentInput,
  ): Promise<ClinicalAssessment>;
  createTherapeuticGoal(
    clinicId: string,
    authorUserId: string,
    input: TherapeuticGoalInput,
  ): Promise<TherapeuticGoal>;
  updateTherapeuticGoalStatus(
    clinicId: string,
    goalId: string,
    status: TherapeuticGoalStatus,
  ): Promise<TherapeuticGoal | null>;
  createClinicalMeasurement(
    clinicId: string,
    authorUserId: string,
    input: ClinicalMeasurementInput,
  ): Promise<ClinicalMeasurement>;
  createTreatmentClosure(
    clinicId: string,
    authorUserId: string,
    input: TreatmentClosureInput,
  ): Promise<TreatmentClosure>;
  createClinicalAttachment(
    clinicId: string,
    authorUserId: string,
    input: ClinicalAttachmentInput,
  ): Promise<ClinicalAttachment>;
  getClinicalAttachmentContent(
    clinicId: string,
    actorUserId: string,
    attachmentId: string,
  ): Promise<ClinicalAttachmentContent | null>;
  createClinicalAddendum(
    clinicId: string,
    authorUserId: string,
    input: ClinicalAddendumInput,
  ): Promise<ClinicalAddendum>;
  createClinicalAlert(
    clinicId: string,
    authorUserId: string,
    input: ClinicalAlertInput,
  ): Promise<ClinicalAlert>;
  /** Tira o alerta do prontuário; `false` se não existe ou já foi removido. */
  archiveClinicalAlert(clinicId: string, alertId: string): Promise<boolean>;
  listClinicalAccessEvents(
    clinicId: string,
    patientId: string,
  ): Promise<ClinicalAccessEvent[]>;
  listPlanTemplates(clinicId: string): Promise<PlanTemplate[]>;
  createPlanTemplate(
    clinicId: string,
    actorUserId: string,
    input: PlanTemplateInput,
  ): Promise<PlanTemplate>;
  updatePlanTemplate(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: PlanTemplateUpdate,
  ): Promise<PlanTemplate | null>;
  listPatientPlans(
    clinicId: string,
    patientId?: string,
  ): Promise<PatientPlan[]>;
  /**
   * Planos paginados (PG5): busca pelo cliente, situação e `patientId` no banco, ordem do mais
   * recente, com o `total` dos mesmos filtros e a renovação de cada linha já resolvida.
   */
  listPatientPlanPage(
    clinicId: string,
    query: PlanPageQuery,
  ): Promise<ListPage<PatientPlanPageItem>>;
  /** Cartões da página Planos (clínica inteira) e contagens dos chips com busca e cliente. */
  getPlanMetrics(
    clinicId: string,
    filter: Pick<PlanPageFilter, "search" | "patientId">,
  ): Promise<PlanMetrics>;
  listExternalOperations(
    clinicId: string,
    patientId?: string,
  ): Promise<ExternalOperation[]>;
  createExternalOperation(
    clinicId: string,
    actorUserId: string,
    input: ExternalOperationInput,
  ): Promise<ExternalOperation>;
  getExternalOperationContent(
    clinicId: string,
    actorUserId: string,
    id: string,
  ): Promise<ExternalOperationContent | null>;
  /** Comprovantes de uma baixa (parcela, despesa ou baixa conciliada), sem o conteúdo. */
  listPaymentProofs(
    clinicId: string,
    entityType: PaymentProofEntity,
    entityId: string,
  ): Promise<PaymentProof[]>;
  /**
   * Parcelas ou despesas (nas filiais da leitura) com algum comprovante não excluído, inclusive
   * os de baixa estornada — a tela usa para manter o acesso aos comprovantes após o estorno.
   */
  listPaymentProofEntityIds(
    clinicId: string,
    entityType: "receivable" | "payable",
  ): Promise<string[]>;
  /** Anexa um comprovante a um registro já pago/recebido. */
  createPaymentProof(
    clinicId: string,
    actorUserId: string,
    entityType: PaymentProofEntity,
    entityId: string,
    input: PaymentProofInput,
  ): Promise<PaymentProof>;
  getPaymentProofContent(
    clinicId: string,
    actorUserId: string,
    id: string,
  ): Promise<PaymentProofContent | null>;
  /**
   * Exclui um comprovante enviado por engano: sai da lista, o registro e o motivo ficam na
   * auditoria. `null` = não encontrado (ou fora das filiais da leitura).
   */
  deletePaymentProof(
    clinicId: string,
    actorUserId: string,
    id: string,
    reason: string,
  ): Promise<PaymentProof | null>;
  /** Tipo do registro de um comprovante visível (para conferir a permissão de excluir). */
  findPaymentProofEntity(
    clinicId: string,
    id: string,
  ): Promise<PaymentProofEntity | null>;
  purchasePatientPlan(
    clinicId: string,
    actorUserId: string,
    input: PlanPurchaseInput,
  ): Promise<PlanPurchaseResult>;
  createPatientPlan(
    clinicId: string,
    actorUserId: string,
    input: PatientPlanInput,
  ): Promise<PatientPlan>;
  updatePatientPlanStatus(
    clinicId: string,
    actorUserId: string,
    planId: string,
    status: PlanStatus,
    pause?: PlanPauseDetails,
    cancellation?: PlanCancellationDetails,
  ): Promise<PatientPlan | null>;
  renewPatientPlan(
    clinicId: string,
    actorUserId: string,
    planId: string,
    input: PlanRenewalInput,
  ): Promise<PatientPlan | null>;
  updatePatientPlanAutoRenew(
    clinicId: string,
    actorUserId: string,
    planId: string,
    autoRenew: boolean,
  ): Promise<PatientPlan | null>;
  /** Cria o período seguinte dos planos com renovação automática já vencidos. */
  renewDuePatientPlans(clinicId: string, actorUserId: string): Promise<number>;
  listSessionMovements(
    clinicId: string,
    planId: string,
  ): Promise<SessionMovement[]>;
  getFinancialSummary(clinicId: string): Promise<FinancialSummary>;
  /**
   * Contas a receber paginadas (PG3): situação, período, origem, busca, cliente e plano no
   * banco, nas filiais da leitura e sem clientes na lixeira, ordenadas por vencimento. Itens
   * como em `getFinancialSummary` (origem e recibo em vigor), com o `total` dos mesmos filtros.
   */
  listReceivablePage(
    clinicId: string,
    query: ReceivablePageQuery,
  ): Promise<ListPage<Receivable>>;
  /** Contagens dos chips da lista de contas a receber, com os mesmos filtros (sem a situação). */
  countReceivables(
    clinicId: string,
    filter: ReceivablePageFilter,
  ): Promise<ReceivableCounts>;
  /**
   * Contas a pagar paginadas (PG4): busca, período, situação, categoria, centro de custo,
   * fornecedor e forma no banco, nas filiais da leitura; sem `allPaid`, as pagas só do mês
   * corrente. Ordem dos grupos da tela (em atraso, a vencer, pagas, canceladas).
   */
  listPayablePage(
    clinicId: string,
    query: PayablePageQuery,
  ): Promise<ListPage<Payable>>;
  /** Resumo do topo e totais dos grupos das contas a pagar, agregados no banco. */
  summarizePayables(
    clinicId: string,
    filter: PayablePageFilter,
  ): Promise<PayableListSummary>;
  /**
   * Comissões paginadas (PG4), por competência (mais recente) e profissional, nas filiais do
   * profissional, com a despesa vinculada e os acertos só das comissões da página.
   */
  listCommissionPage(
    clinicId: string,
    query: CommissionPageQuery,
  ): Promise<ListPage<CommissionListItem>>;
  settleReceivable(
    clinicId: string,
    actorUserId: string,
    receivableId: string,
    paymentMethod: PaymentMethod,
    timing?: PaymentTiming,
    adjustments?: SettlementAdjustments,
  ): Promise<FinancialSummary["receivables"][number] | null>;
  /** `reason`: motivo do estorno (E7c), gravado no evento do estorno. */
  reverseReceivablePayment(
    clinicId: string,
    actorUserId: string,
    receivableId: string,
    reason?: string,
  ): Promise<FinancialSummary["receivables"][number] | null>;
  adjustReceivable(
    clinicId: string,
    actorUserId: string,
    receivableId: string,
    amountInCents: number,
    reason: string,
  ): Promise<FinancialSummary["receivables"][number] | null>;
  getPaymentReceipt(
    clinicId: string,
    receivableId: string,
  ): Promise<PaymentReceipt | null>;
  /**
   * Recibos para assinatura de uma parcela (um por baixa, inclusive os cancelados pelo
   * estorno), do mais antigo ao mais novo. Parcela fora das filiais da leitura = lista vazia.
   */
  listReceiptSignatures(
    clinicId: string,
    receivableId: string,
  ): Promise<ReceiptSignature[]>;
  /** Registra o envio do recibo (o primeiro clique fica). `null` = não encontrado. */
  markReceiptSignatureSent(
    clinicId: string,
    receiptId: string,
  ): Promise<ReceiptSignature | null>;
  /** Link público: registra a visualização do recibo. `null` = token desconhecido. */
  openPublicReceiptSignature(
    token: string,
    metadata: PublicRequestMetadata,
  ): Promise<ReceiptSignature | null>;
  /**
   * Link público: assina o recibo (uma vez; nunca o cancelado). O evento `receipt.signed`
   * sai depois do commit, por `signReceipt()` de `modules/finance/receipt-signatures.ts`.
   */
  signPublicReceiptSignature(
    token: string,
    input: PublicSignatureInput,
    metadata: PublicRequestMetadata,
  ): Promise<ReceiptSignature | null>;
  getFinancialWorkspace(clinicId: string): Promise<FinancialWorkspace>;
  createFinancialCategory(
    clinicId: string,
    input: FinancialCategoryInput,
  ): Promise<FinancialCategory>;
  createCostCenter(
    clinicId: string,
    input: CostCenterInput,
  ): Promise<CostCenter>;
  createPayable(
    clinicId: string,
    actorUserId: string,
    input: PayableInput,
  ): Promise<Payable>;
  settlePayable(
    clinicId: string,
    actorUserId: string,
    payableId: string,
    paymentMethod: PaymentMethod,
    timing?: PaymentTiming,
    /** Pagamento picado: as formas somam o valor da conta. */
    payments?: PaymentPart[],
  ): Promise<Payable | null>;
  /** `reason`: motivo do estorno (E7c), gravado no evento do estorno. */
  reversePayablePayment(
    clinicId: string,
    actorUserId: string,
    payableId: string,
    reason?: string,
  ): Promise<Payable | null>;
  /** Informa o valor do mês de uma conta aberta gerada por despesa fixa. */
  setPayableAmount(
    clinicId: string,
    actorUserId: string,
    payableId: string,
    amountInCents: number,
  ): Promise<Payable | null>;
  listRecurringPayables(clinicId: string): Promise<RecurringPayable[]>;
  createRecurringPayable(
    clinicId: string,
    actorUserId: string,
    input: RecurringPayableInput,
  ): Promise<RecurringPayable>;
  /** Substitui os dados do modelo; reativar marca o mês atual como retomada. */
  updateRecurringPayable(
    clinicId: string,
    actorUserId: string,
    recurringPayableId: string,
    input: RecurringPayableInput,
  ): Promise<RecurringPayable | null>;
  /** Exclui um modelo que ainda não gerou contas a pagar. */
  deleteRecurringPayable(
    clinicId: string,
    recurringPayableId: string,
  ): Promise<boolean>;
  /** Gera, uma única vez, as contas a pagar das competências devidas até o mês atual. */
  generateDueRecurringPayables(
    clinicId: string,
    actorUserId: string,
  ): Promise<number>;
  renegotiateReceivables(
    clinicId: string,
    actorUserId: string,
    input: ReceivableRenegotiationInput,
  ): Promise<ReceivableRenegotiation>;
  /**
   * Com `recalculation`, recalcula na mesma transação as comissões que passam a usar a regra
   * (abertas mudam de valor; pagas ganham ajuste) e registra `commission.recalculated`.
   */
  createCommissionRule(
    clinicId: string,
    input: CommissionRuleInput,
    recalculation?: CommissionRecalculationRequest & { actorId: string },
  ): Promise<CommissionRule>;
  /** Prévia do recálculo retroativo das regras, sem gravar nada. */
  previewCommissionRecalculation(
    clinicId: string,
    input: import("@crm/contracts").CommissionRecalculationPreviewInput,
  ): Promise<import("@crm/contracts").CommissionRecalculationPreview>;
  /** Colaboradores da folha nas filiais da leitura em curso. */
  listPayrollEmployees(
    clinicId: string,
  ): Promise<import("@crm/contracts").PayrollEmployee[]>;
  /**
   * Edita um colaborador cadastrado antes do salário no usuário. O de um usuário só muda pelo
   * cadastro dele: PAYROLL_EMPLOYEE_MANAGED_BY_USER (409). Não há cadastro direto na folha.
   * O salário fixo não muda por aqui: PAYROLL_SALARY_IMMUTABLE (409).
   */
  updatePayrollEmployee(
    clinicId: string,
    actorId: string,
    employeeId: string,
    input: import("@crm/contracts").PayrollEmployeeInput,
  ): Promise<import("@crm/contracts").PayrollEmployee | null>;
  /**
   * Folha da competência por filial (as pedidas, dentro das da leitura em curso; ausente =
   * todas). BRANCH_ACCESS_DENIED (403) para filial fora do acesso.
   */
  getPayroll(
    clinicId: string,
    competence: string,
    branchIds?: string[],
  ): Promise<import("@crm/contracts").PayrollSummary>;
  /**
   * Lança o que está pendente na competência: uma despesa por colaborador com salário +
   * comissões + ajustes; pagar a despesa paga as comissões e os ajustes incluídos.
   * PAYROLL_NOTHING_PENDING (409) quando não há nada a lançar.
   */
  launchPayroll(
    clinicId: string,
    actorId: string,
    input: import("@crm/contracts").PayrollLaunchInput,
  ): Promise<import("@crm/contracts").PayrollLaunchResult>;
  /**
   * Desconto ou recompensa do colaborador na competência (entra a lançar). Porcentagem sem
   * salário fixo: PAYROLL_ENTRY_NO_SALARY (409). `null` = colaborador não encontrado.
   */
  createPayrollEntry(
    clinicId: string,
    actorId: string,
    input: import("@crm/contracts").PayrollEntryInput,
  ): Promise<import("@crm/contracts").PayrollEntry | null>;
  /**
   * Remove um desconto/recompensa ainda a lançar. Já numa despesa da folha:
   * PAYROLL_ENTRY_LAUNCHED (409). `false` = não encontrado.
   */
  deletePayrollEntry(
    clinicId: string,
    actorId: string,
    entryId: string,
  ): Promise<boolean>;
  /**
   * Vale do colaborador: cria a despesa já paga (categoria "Folha de pagamento", competência
   * da DRE = mês do desconto) e o lançamento `advance` que desconta o valor na folha desse mês.
   * Colaborador inativo: PAYROLL_EMPLOYEE_INACTIVE (409). `null` = não encontrado.
   */
  createPayrollAdvance(
    clinicId: string,
    actorId: string,
    input: import("@crm/contracts").PayrollAdvanceInput,
  ): Promise<import("@crm/contracts").PayrollEntry | null>;
  /**
   * Remove um vale ainda a lançar: estorna e cancela a despesa paga. Já numa despesa da
   * folha: PAYROLL_ENTRY_LAUNCHED (409). `false` = não encontrado.
   */
  deletePayrollAdvance(
    clinicId: string,
    actorId: string,
    entryId: string,
  ): Promise<boolean>;
  /** Desfaz o lançamento de uma despesa da folha em aberto (os itens voltam a pendentes). */
  cancelPayrollLaunch(
    clinicId: string,
    actorId: string,
    payableId: string,
  ): Promise<Payable | null>;
  /** `actorUserId`: quem calculou, mostrado em "Comissão gerada" no Histórico. */
  generateCommissions(
    clinicId: string,
    competence: string,
    actorUserId?: string,
  ): Promise<CommissionEntry[]>;
  settleCommission(
    clinicId: string,
    actorUserId: string,
    commissionId: string,
  ): Promise<CommissionEntry | null>;
  /** `reason`: motivo do estorno (D4), gravado no evento do estorno quando houver. */
  reverseCommission(
    clinicId: string,
    commissionId: string,
    actorUserId?: string,
    reason?: string,
  ): Promise<CommissionEntry | null>;
  listLeads(clinicId: string): Promise<Lead[]>;
  /** Uma página de uma coluna do funil (filtros aplicados) + o total da etapa. */
  listLeadStagePage(
    clinicId: string,
    stage: LeadStage,
    filter: LeadFilter,
    page: LeadPage,
    timezone?: string,
  ): Promise<LeadStagePage>;
  /** Indicadores do funil calculados no banco, sem carregar todos os leads. */
  summarizeLeads(
    clinicId: string,
    filter: LeadFilter,
    timezone?: string,
  ): Promise<LeadInsights>;
  /** Valores distintos de origem, interesse, contato, motivo de perda e responsável. */
  listLeadFilterOptions(clinicId: string): Promise<LeadFilterOptions>;
  /** Etapas do funil da clínica, na ordem (padrão enquanto a clínica não editar). */
  listLeadStages(clinicId: string): Promise<LeadStageConfig[]>;
  /**
   * Salva o funil inteiro (vale para todas as filiais): nomes, etapas novas e removidas e a
   * etapa final. Etapa removida ou escolhida como final precisa estar sem leads.
   */
  saveLeadStages(
    clinicId: string,
    input: LeadStagesInput,
  ): Promise<LeadStageConfig[]>;
  /**
   * Clientes (não mesclados) e leads não convertidos com o mesmo telefone, e-mail ou CPF
   * (comparação normalizada, ver `matchingContactFields`). Devolve só id e nome.
   */
  findLeadDuplicates(
    clinicId: string,
    query: LeadDuplicateQuery,
  ): Promise<LeadDuplicateMatch[]>;
  /**
   * Com `eventId` (participante digitado, RE2) segue a regra da importação: contato de cliente
   * entra ligado a ele (`convertedPatientId`, etapa "won"); contato que já participa do evento
   * → `EVENT_PARTICIPANT_EXISTS` (409).
   */
  createLead(clinicId: string, input: LeadInput): Promise<Lead>;
  /**
   * Grava os participantes importados numa transação (EN1): contato que já participa do evento
   * é ignorado; o que já é cliente entra ligado a ele (`convertedPatientId`, etapa "won") e o
   * "Outros" da linha é mesclado no cliente.
   */
  importEventParticipants(
    clinicId: string,
    eventId: string,
    inputs: (LeadInput & { extraFields?: ExtraFields })[],
  ): Promise<{ created: number; linked: number; skipped: number }>;
  /**
   * Clientes (todos, com `canonicalId` seguindo o `merged_into_patient_id`) e participantes do
   * evento, os mesmos dados que `importEventParticipants` usa, para a prévia dos duplicados (EV6).
   */
  listEventImportMatches(
    clinicId: string,
    eventId: string,
  ): Promise<{
    patients: (ContactDuplicateCandidate & { canonicalId: string })[];
    participants: ContactDuplicateCandidate[];
  }>;
  /** Clientes (não mesclados) e leads em aberto da clínica, para os avisos da importação (LI1). */
  listContactImportCandidates(clinicId: string): Promise<{
    patients: ContactDuplicateCandidate[];
    leads: ContactDuplicateCandidate[];
  }>;
  /**
   * Grava os leads importados por planilha numa transação (LI1), todos na etapa aberta `stage`.
   * Etapa inexistente ou de ganhos/perdidos: `LEAD_IMPORT_INVALID_STAGE` (400).
   */
  importLeads(
    clinicId: string,
    stage: string,
    inputs: (LeadInput & { extraFields?: ExtraFields })[],
  ): Promise<{ created: number }>;
  updateLead(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: LeadInput,
  ): Promise<Lead | null>;
  moveLead(
    clinicId: string,
    actorUserId: string,
    leadId: string,
    stage: LeadStage,
    lostReason?: string,
  ): Promise<Lead | null>;
  convertLead(
    clinicId: string,
    actorUserId: string,
    leadId: string,
    input?: LeadConversionInput,
  ): Promise<LeadConversion | null>;
  getLeadActivity(
    clinicId: string,
    leadId: string,
  ): Promise<LeadActivity | null>;
  createLeadContact(
    clinicId: string,
    actorUserId: string,
    leadId: string,
    input: LeadContactInput,
  ): Promise<LeadContact | null>;
  createLeadTask(
    clinicId: string,
    actorUserId: string,
    leadId: string,
    input: LeadTaskInput,
  ): Promise<LeadTask | null>;
  /**
   * Agenda experimental/avaliação para lead ainda não convertido. Mesmas
   * checagens de conflito da agenda (feriado fica na rota). `null` = lead
   * não encontrado; lead convertido dá `LEAD_ALREADY_CONVERTED` (409). A rota só aceita
   * experimental; `evaluation` fica para dados anteriores à AP3 (`LeadAppointmentRecord`).
   */
  createLeadAppointment(
    clinicId: string,
    leadId: string,
    input: LeadAppointmentRecord,
  ): Promise<Appointment | null>;
  updateLeadTaskStatus(
    clinicId: string,
    taskId: string,
    status: LeadTaskStatus,
  ): Promise<LeadTask | null>;
  /** Eventos do comercial visíveis nas filiais da consulta (os da rede sempre), do mais novo. */
  /** Eventos paginados (PG9): mesmo filtro e ordem de `listEvents`, com `total` no banco. */
  listEventPage(
    clinicId: string,
    query: EventPageQuery,
  ): Promise<ListPage<CommercialEvent>>;
  listEvents(
    clinicId: string,
    query?: EventListQuery,
  ): Promise<CommercialEvent[]>;
  /** Evento com os participantes (leads ligados, nas filiais da consulta) e os indicadores. */
  getEvent(clinicId: string, id: string): Promise<CommercialEventDetail | null>;
  createEvent(
    clinicId: string,
    actorUserId: string,
    input: EventInput,
  ): Promise<CommercialEvent>;
  updateEvent(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: EventInput,
  ): Promise<CommercialEvent | null>;
  /** Apaga o evento visível; os participantes continuam como leads, sem evento. */
  deleteEvent(clinicId: string, id: string): Promise<boolean>;
  /** Tira o participante (lead visível) do evento; o lead continua no funil. */
  removeEventParticipant(
    clinicId: string,
    eventId: string,
    leadId: string,
  ): Promise<boolean>;
  /**
   * Leads convertidos em cliente (EN3b, coluna "Origem: evento/lead" da exportação): um item por
   * lead com `converted_patient_id`, do mais antigo (criação do lead, depois id). `patientId`
   * segue a mescla; `eventName` vem do evento atual do lead. Clínica toda, sem filtro de filial
   * (a lista de clientes também não tem).
   */
  listPatientLeadOrigins(clinicId: string): Promise<PatientLeadOrigin[]>;
  getCommunicationCenter(clinicId: string): Promise<CommunicationCenter>;
  setCommunicationPreference(
    clinicId: string,
    input: CommunicationPreferenceInput,
  ): Promise<CommunicationPreference>;
  queueManualMessage(
    clinicId: string,
    input: ManualMessageInput,
  ): Promise<OutboundMessage>;
  /** Enfileira as mensagens `manual` de um comunicado de uma vez; devolve quantas gravou. */
  queueBroadcastMessages(
    clinicId: string,
    drafts: BroadcastMessageDraft[],
  ): Promise<number>;
  generateReminders(
    clinicId: string,
    referenceDate: string,
    options?: import("@crm/contracts").ReminderGenerationOptions,
  ): Promise<ReminderGenerationResult>;
  /** Acervo de mensagens padrão (inclui arquivadas, com `archivedAt`). */
  listMessageTemplates(clinicId: string): Promise<MessageTemplate[]>;
  /** Conteúdo de uma imagem de mensagem padrão (também das trocadas, usadas por campanhas). */
  getMessageTemplateImage(
    clinicId: string,
    imageId: string,
  ): Promise<MessageTemplateImageContent | null>;
  createMessageTemplate(
    clinicId: string,
    actorUserId: string,
    input: MessageTemplateWrite,
  ): Promise<MessageTemplate>;
  /** Imagens com `id` são mantidas (na ordem enviada); as demais do modelo saem. */
  updateMessageTemplate(
    clinicId: string,
    actorUserId: string,
    templateId: string,
    input: MessageTemplateWrite,
  ): Promise<MessageTemplate | null>;
  setMessageTemplateArchived(
    clinicId: string,
    actorUserId: string,
    templateId: string,
    archived: boolean,
  ): Promise<MessageTemplate | null>;
  listWhatsappCampaigns(clinicId: string): Promise<WhatsappCampaign[]>;
  getWhatsappCampaign(
    clinicId: string,
    campaignId: string,
  ): Promise<WhatsappCampaignDetail | null>;
  /** Grava a campanha com o texto e as imagens atuais do modelo (que precisa estar ativo). */
  createWhatsappCampaign(
    clinicId: string,
    actorUserId: string,
    input: {
      templateId: string;
      name: string;
      recipients: WhatsappCampaignRecipientDraft[];
      promotion?: WhatsappCampaignPromotion | undefined;
    },
  ): Promise<WhatsappCampaignDetail>;
  /** Marca enviado/pulado (ou volta a pendente); conclui a campanha quando não sobra pendente. */
  setWhatsappCampaignRecipientStatus(
    clinicId: string,
    actorUserId: string,
    campaignId: string,
    recipientId: string,
    status: CampaignRecipientStatus,
  ): Promise<CampaignRecipientUpdate | null>;
  /** Usos das promoções das campanhas manuais (com o status atual do atendimento). */
  listWhatsappCampaignRedemptions(
    clinicId: string,
  ): Promise<AutoCampaignRedemption[]>;
  /** Campanhas automáticas não excluídas, da mais recente para a mais antiga. */
  listAutoCampaigns(clinicId: string): Promise<AutoCampaign[]>;
  getAutoCampaign(
    clinicId: string,
    campaignId: string,
  ): Promise<AutoCampaign | null>;
  createAutoCampaign(
    clinicId: string,
    actorUserId: string,
    input: AutoCampaignWrite,
  ): Promise<AutoCampaign>;
  /** Mensagens com `id` mantêm o histórico de envios; sem `id` ganham um novo. */
  updateAutoCampaign(
    clinicId: string,
    campaignId: string,
    input: AutoCampaignWrite,
  ): Promise<AutoCampaign | null>;
  /** Exclui a campanha (some da fila e das notificações); devolve `false` se não existe. */
  deleteAutoCampaign(clinicId: string, campaignId: string): Promise<boolean>;
  /** Envios registrados das campanhas não excluídas. */
  listAutoCampaignDeliveries(clinicId: string): Promise<AutoCampaignDelivery[]>;
  /** Registra (ou troca) o envio/não envio de uma mensagem para um evento. */
  saveAutoCampaignDelivery(
    clinicId: string,
    actorUserId: string,
    input: AutoCampaignDeliveryWrite,
  ): Promise<AutoCampaignDelivery>;
  /** Usos de promoção das campanhas não excluídas, com o status atual do atendimento. */
  listAutoCampaignRedemptions(
    clinicId: string,
  ): Promise<AutoCampaignRedemption[]>;
  /** Desfaz o registro: a mensagem volta a pendente. */
  deleteAutoCampaignDelivery(
    clinicId: string,
    deliveryId: string,
  ): Promise<boolean>;
  /** Clientes, planos, atendimentos, parcelas, comandas e pesquisas para as campanhas. */
  getAutoCampaignSourceData(
    clinicId: string,
    surveysFrom: string,
  ): Promise<Omit<AutoCampaignSourceData, "preferences">>;
  recordDocumentSignature(
    clinicId: string,
    actorUserId: string,
    id: string,
    input: DocumentSignatureInput,
  ): Promise<IssuedDocument>;
  getDocumentSignatureContent(
    clinicId: string,
    actorUserId: string,
    id: string,
  ): Promise<DocumentSignatureContent | null>;
  /** Gera (ou reaproveita) o link público de assinatura de um documento emitido. */
  createDocumentSignatureLink(
    clinicId: string,
    actorUserId: string,
    documentId: string,
  ): Promise<DocumentSignatureLinkShare | null>;
  getDocumentSignatureLink(
    clinicId: string,
    documentId: string,
  ): Promise<DocumentSignatureLinkDetails | null>;
  /** Abre o documento pelo link público e registra a visualização. */
  openPublicSignatureDocument(
    token: string,
    metadata: PublicRequestMetadata,
  ): Promise<PublicSignatureDocument | null>;
  signPublicDocument(
    token: string,
    input: PublicDocumentSignInput,
    metadata: PublicRequestMetadata,
  ): Promise<PublicSignatureOpenDocument | null>;
  listDocumentTemplates(clinicId: string): Promise<DocumentTemplate[]>;
  createDocumentTemplate(
    clinicId: string,
    input: DocumentTemplateInput,
    actorId?: string,
  ): Promise<DocumentTemplate>;
  createDocumentTemplateVersion(
    clinicId: string,
    templateId: string,
    body: string,
    content?: DocumentContent,
    options?: DocumentTemplateVersionOptions,
  ): Promise<DocumentTemplate | null>;
  /**
   * Restaura o texto de uma versão antiga como nova versão ativa do mesmo modelo.
   * `null` se a versão não existe; erro 409 se ela já é a ativa.
   */
  restoreDocumentTemplateVersion(
    clinicId: string,
    versionId: string,
    actorId?: string,
  ): Promise<DocumentTemplate | null>;
  /** Exclui o modelo com todas as versões; os contratos já criados guardam a cópia do texto. */
  deleteDocumentTemplate(
    clinicId: string,
    templateId: string,
  ): Promise<boolean>;
  previewDocument(
    clinicId: string,
    input: IssuedDocumentInput,
  ): Promise<DocumentPreview>;
  updateDocumentDraft(
    clinicId: string,
    documentId: string,
    input: DocumentDraftInput,
  ): Promise<IssuedDocument | null>;
  /** Com `patientId`, só os documentos do cliente (ficha, pendências). */
  listIssuedDocuments(
    clinicId: string,
    patientId?: string,
  ): Promise<IssuedDocument[]>;
  /** Documento completo (texto, conteúdo e identidade visual), ao abrir na lista. */
  getIssuedDocument(
    clinicId: string,
    documentId: string,
  ): Promise<IssuedDocument | null>;
  /**
   * Documentos paginados (PG6), sem o texto: busca, situação, modelo e `patientId` no banco,
   * mais recentes primeiro, com o `total` dos mesmos filtros.
   */
  listIssuedDocumentPage(
    clinicId: string,
    query: DocumentPageQuery,
  ): Promise<ListPage<IssuedDocumentSummary>>;
  /** Total sem filtros e nomes de modelo usados (filtro "Modelo"), do cliente se informado. */
  getDocumentFilterOptions(
    clinicId: string,
    filter: Pick<DocumentPageFilter, "patientId">,
  ): Promise<DocumentFilterOptions>;
  createIssuedDocument(
    clinicId: string,
    actorUserId: string,
    input: IssuedDocumentInput,
  ): Promise<IssuedDocument>;
  /** `reason`: motivo do cancelamento (E7c), guardado no documento. */
  updateIssuedDocumentStatus(
    clinicId: string,
    documentId: string,
    status: Exclude<DocumentStatus, "draft">,
    reason?: string,
  ): Promise<IssuedDocument | null>;
  getManagementReport(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<ManagementReport>;
  /**
   * Sessões concluídas no período (atendimentos com cliente e presenças em turma), comissões
   * geradas nas competências que o período toca e a previsão das que faltam gerar.
   */
  listTeamProduction(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<TeamProductionSources>;
  getSalesPeriodReport(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<SalesPeriodReport>;
  getSalesReport(clinicId: string, month: string): Promise<SalesReport>;
  /** Todas as vendas/estornos do cliente, mais recentes primeiro; null se não existir. */
  listPatientSales(
    clinicId: string,
    patientId: string,
  ): Promise<SaleMovement[] | null>;
  /** Caixa do dia `date` (aaaa-mm-dd no fuso da clínica). */
  getDailyCash(clinicId: string, date: string): Promise<DailyCash>;
  /**
   * Movimentos do caixa (recebimentos, estornos, contas e comissões pagas) com data do
   * evento entre `from` e `to` (aaaa-mm-dd no fuso da clínica), com o registro de origem.
   */
  listCashMovements(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<CashMovement[]>;
  /**
   * Eventos de recebimento e estorno cuja data, no fuso da clínica, está entre
   * `from` e `to` (aaaa-mm-dd, inclusive), em ordem cronológica.
   */
  listReceivedPayments(
    clinicId: string,
    from: string,
    to: string,
  ): Promise<ReceivedPayment[]>;
}

/**
 * Senha a gravar: o par `{ passwordHash, passwordEncrypted }` de `preparePassword` ou, em
 * testes e seeds, só o hash (o usuário fica sem cópia consultável).
 */
export type PasswordToStore =
  string | { passwordHash: string; passwordEncrypted: string };

/** Separa o hash e a cópia cifrada (`null` quando só veio o hash). */
export function passwordColumns(password: PasswordToStore) {
  return typeof password === "string"
    ? { passwordHash: password, passwordEncrypted: null }
    : password;
}

/**
 * Máximo de registros lidos por `listHistoryByOperations` (os comandos de uma página do
 * histórico). Uma ação com mais registros que isso mostra só os mais novos.
 */
export const HISTORY_OPERATION_LIMIT = 1000;

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    /** Vai no corpo do erro como `details` (ex.: contagem, lista de itens recusados). */
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

/** 409 ao criar/renomear etiqueta com o nome de outra (sem diferenciar maiúsculas/acentos). */
export function patientTagDuplicateError(name: string) {
  return new DomainError(
    "PATIENT_TAG_DUPLICATE",
    `Já existe uma etiqueta chamada "${name}".`,
    409,
  );
}

/** 409 ao criar/renomear serviço com o nome de outro da clínica (inclui inativos; sem diferenciar maiúsculas/acentos/espaços nas pontas). */
export function serviceNameTakenError() {
  return new DomainError(
    "SERVICE_NAME_TAKEN",
    "Já existe um serviço com esse nome.",
    409,
  );
}

/** 409 ao excluir etiqueta que algum cliente ainda usa. */
export function patientTagInUseError(name: string, patientCount: number) {
  return new DomainError(
    "PATIENT_TAG_IN_USE",
    `A ${withQuotedPrefix("etiqueta", name, ['"', '"'])} está em uso por ${patientCount} ${patientCount === 1 ? "cliente" : "clientes"}. Retire-a desses clientes antes de excluir.`,
    409,
    { patientCount },
  );
}

/** 409 ao rebaixar ou desativar o último admin ativo da clínica (ninguém ficaria sem Administração). */
export function lastAdminError() {
  return new DomainError(
    "LAST_ADMIN",
    "O estúdio precisa de pelo menos um admin ativo. Torne outro usuário admin antes.",
    409,
  );
}

/** Mensagem padrão já validada pela rota: imagens novas chegam com tipo e tamanho conferidos. */
export interface AutoCampaignWrite {
  name: string;
  trigger: AutoCampaignTrigger;
  active: boolean;
  steps: Array<{ id?: string | undefined; offset: number; message: string }>;
  promotion?: AutoCampaignPromotion | undefined;
  includeLeads?: boolean | undefined;
  leadFilter?: LeadAudienceFilter | undefined;
}

export type AutoCampaignDeliveryWrite = AutoCampaignDeliveryInput & {
  /** Mensagem já preenchida, guardada como estava no envio. */
  message: string;
  /** Calculado pela rota quando a campanha é promocional e a mensagem foi enviada. */
  promotionValidUntil?: string | undefined;
};

/** Uso de promoção já validado pela rota (oferta vigente para o cliente). */
export interface AutoCampaignRedemptionWrite {
  /** `manual` = promoção de campanha manual (WhatsApp); ausente = automática. */
  source?: "manual" | undefined;
  campaignId: string;
  occurrenceKey: string;
  redeemedOn: string;
  blockedUntil?: string | undefined;
}

/** Horário planejado (ainda não gravado) para a verificação de conflitos. */
export interface AgendaSlotProbe {
  key: string;
  professionalId: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
}

export interface AppointmentCreateOptions {
  promotion?: AutoCampaignRedemptionWrite | undefined;
}

/** Quem criou a versão do modelo e, na restauração, de qual versão o texto veio. */
export interface DocumentTemplateVersionOptions {
  actorId?: string | undefined;
  restoredFromVersion?: number | undefined;
}

export interface MessageTemplateWrite {
  title: string;
  body: string;
  images: Array<
    | { id: string }
    | {
        fileName: string;
        mimeType: MessageImageMimeType;
        sizeBytes: number;
        dataUrl: string;
      }
  >;
}
