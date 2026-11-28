-- Parcelas de renegociação continuam ligadas ao plano das parcelas renegociadas. Elas têm
-- numeração própria (1 de N), então a chave única por plano passa a separar a renegociação.
ALTER TABLE `receivables`
  ADD COLUMN `renegotiation_key` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin
    AS (COALESCE(`renegotiation_id`, '')) VIRTUAL,
  ADD UNIQUE KEY `receivables_plan_renegotiation_installment_key`
    (`plan_id`, `renegotiation_key`, `installment_number`);

ALTER TABLE `receivables` DROP INDEX `receivables_plan_id_installment_number_key`;

-- Renegociações já feitas: liga as parcelas novas ao plano quando todas as renegociadas eram
-- do mesmo plano. Repetido para alcançar renegociação de renegociação (até 3 níveis).
UPDATE `receivables` r
JOIN (
  SELECT rr.`id` AS `renegotiation_id`, MIN(o.`plan_id`) AS `plan_id`
  FROM `receivable_renegotiations` rr
  JOIN `receivables` o
    ON o.`clinic_id` = rr.`clinic_id`
   AND JSON_CONTAINS(rr.`original_receivable_ids`, JSON_QUOTE(o.`id`))
  GROUP BY rr.`id`
  HAVING COUNT(*) = COUNT(o.`plan_id`) AND COUNT(DISTINCT o.`plan_id`) = 1
) x ON x.`renegotiation_id` = r.`renegotiation_id`
SET r.`plan_id` = x.`plan_id`
WHERE r.`plan_id` IS NULL;

UPDATE `receivables` r
JOIN (
  SELECT rr.`id` AS `renegotiation_id`, MIN(o.`plan_id`) AS `plan_id`
  FROM `receivable_renegotiations` rr
  JOIN `receivables` o
    ON o.`clinic_id` = rr.`clinic_id`
   AND JSON_CONTAINS(rr.`original_receivable_ids`, JSON_QUOTE(o.`id`))
  GROUP BY rr.`id`
  HAVING COUNT(*) = COUNT(o.`plan_id`) AND COUNT(DISTINCT o.`plan_id`) = 1
) x ON x.`renegotiation_id` = r.`renegotiation_id`
SET r.`plan_id` = x.`plan_id`
WHERE r.`plan_id` IS NULL;

UPDATE `receivables` r
JOIN (
  SELECT rr.`id` AS `renegotiation_id`, MIN(o.`plan_id`) AS `plan_id`
  FROM `receivable_renegotiations` rr
  JOIN `receivables` o
    ON o.`clinic_id` = rr.`clinic_id`
   AND JSON_CONTAINS(rr.`original_receivable_ids`, JSON_QUOTE(o.`id`))
  GROUP BY rr.`id`
  HAVING COUNT(*) = COUNT(o.`plan_id`) AND COUNT(DISTINCT o.`plan_id`) = 1
) x ON x.`renegotiation_id` = r.`renegotiation_id`
SET r.`plan_id` = x.`plan_id`
WHERE r.`plan_id` IS NULL;
