-- Expediente semanal das profissionais (DP1): vários intervalos por dia da semana.
-- É a fonte dos "horários livres" (EN13); sem linhas, a profissional não tem horário livre.
-- Não restringe a agenda: agendar fora do expediente continua permitido.
-- Horários em minutos desde a meia-noite (0 a 1440): o CHECK compara início e fim como
-- números e a API converte para "HH:MM". A filial é a da profissional (`professionals.branch_id`,
-- uma por profissional), lida por junção: guardá-la aqui duplicaria o dado.
-- Salvar substitui todo o expediente da profissional numa transação.
CREATE TABLE `professional_availability` (
  `id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  `clinic_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `professional_id` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `weekday` TINYINT NOT NULL,
  `start_minute` SMALLINT NOT NULL,
  `end_minute` SMALLINT NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY professional_availability_professional_idx (`clinic_id`, `professional_id`, `weekday`, `start_minute`),
  CONSTRAINT professional_availability_weekday_check CHECK (((weekday >= 0) AND (weekday <= 6))),
  CONSTRAINT professional_availability_minutes_check CHECK (((start_minute >= 0) AND (end_minute <= 1440) AND (start_minute < end_minute))),
  CONSTRAINT professional_availability_clinic_id_fkey FOREIGN KEY (clinic_id) REFERENCES clinics(id),
  CONSTRAINT professional_availability_professional_id_fkey FOREIGN KEY (clinic_id, professional_id) REFERENCES professionals(clinic_id, id)
);
