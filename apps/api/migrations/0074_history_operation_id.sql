-- Histórico agrupado por ação (QM16): cada registro guarda o comando da API que o gravou
-- (`operation_id`, um id por requisição). O histórico junta os registros do mesmo comando e
-- nunca registros de comandos diferentes. Registros antigos (NULL) continuam soltos.
-- Só as tabelas que formam o resumo das ações; os registros de operação (`audit_events`)
-- levam o id nos metadados.
ALTER TABLE `appointments`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `appointments_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `appointment_reschedules`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `appointment_reschedules_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `patients`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `patients_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `patient_plans`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `patient_plans_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `financial_events`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `financial_events_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `session_movements`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `session_movements_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `stock_movements`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `stock_movements_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `group_enrollments`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `group_enrollments_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `group_attendance`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `group_attendance_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `outbound_messages`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `outbound_messages_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `issued_documents`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `issued_documents_operation_id_idx` (`clinic_id`, `operation_id`);

ALTER TABLE `commission_entries`
  ADD COLUMN `operation_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD KEY `commission_entries_operation_id_idx` (`clinic_id`, `operation_id`);
