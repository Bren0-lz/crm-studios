-- Etiqueta automática "Falta telefone": cliente importado da planilha sem telefone. Como as
-- demais automáticas, a regra fica na aplicação; aqui só passa a aceitar a personalização dela.
ALTER TABLE `patient_automatic_tags`
  DROP CONSTRAINT patient_automatic_tags_key_check;
ALTER TABLE `patient_automatic_tags`
  ADD CONSTRAINT patient_automatic_tags_key_check
  CHECK (`tag_key` IN ('overdue_payment', 'missing_cpf', 'invalid_cpf', 'missing_phone', 'incomplete_registration', 'missing_email'));
