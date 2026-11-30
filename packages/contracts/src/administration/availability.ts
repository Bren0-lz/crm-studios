import { z } from "zod";

/**
 * Expediente semanal das profissionais (DP1): dias e intervalos em que cada uma atende.
 * Serve de fonte para os "horários livres" (EN13); sem expediente, não há horário livre.
 * Não restringe a agenda: agendar fora do expediente continua permitido.
 */

/** Dia da semana como em `Date.getUTCDay()`: 0 = domingo … 6 = sábado. */
export const availabilityWeekdaySchema = z.number().int().min(0).max(6);

/** Nomes dos dias, na ordem de `availabilityWeekdaySchema`. */
export const availabilityWeekdayLabels = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
] as const;

/** Passo dos horários do expediente, em minutos. */
export const AVAILABILITY_STEP_MINUTES = 5;

/** Intervalos por dia, no máximo (ex.: manhã, tarde e noite cabem com folga). */
export const AVAILABILITY_MAX_INTERVALS_PER_DAY = 6;

/** "HH:MM" de 00:00 a 24:00, em passos de 5 minutos ("24:00" só vale como fim). */
export const availabilityTimeSchema = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5][05]|24:00)$/, {
    message: "Use o horário no formato HH:MM, em passos de 5 minutos.",
  });

/** Minutos desde a meia-noite de um horário "HH:MM". */
export function availabilityMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** Horário "HH:MM" de um total de minutos desde a meia-noite. */
export function availabilityTime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export const availabilityIntervalSchema = z
  .object({
    weekday: availabilityWeekdaySchema,
    start: availabilityTimeSchema,
    end: availabilityTimeSchema,
  })
  .refine(
    (interval) =>
      availabilityMinutes(interval.start) < availabilityMinutes(interval.end),
    { message: "O fim precisa ser depois do início.", path: ["end"] },
  );

export type AvailabilityInterval = z.infer<typeof availabilityIntervalSchema>;

/** Intervalos em ordem de dia e de início. */
export function sortAvailabilityIntervals<T extends AvailabilityInterval>(
  intervals: readonly T[],
): T[] {
  return [...intervals].sort(
    (left, right) =>
      left.weekday - right.weekday ||
      availabilityMinutes(left.start) - availabilityMinutes(right.start),
  );
}

/**
 * Primeiro dia com intervalos que se sobrepõem (encostar, como 12:00 e 12:00, não é
 * sobrepor), ou `undefined` quando não há sobreposição.
 */
export function availabilityOverlapWeekday(
  intervals: readonly AvailabilityInterval[],
) {
  const sorted = sortAvailabilityIntervals(intervals);
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]!,
      current = sorted[index]!;
    if (
      previous.weekday === current.weekday &&
      availabilityMinutes(current.start) < availabilityMinutes(previous.end)
    )
      return current.weekday;
  }
  return undefined;
}

/** Expediente completo de uma profissional: o salvamento substitui o anterior. */
export const professionalAvailabilityInputSchema = z
  .object({
    intervals: z
      .array(availabilityIntervalSchema)
      .max(AVAILABILITY_MAX_INTERVALS_PER_DAY * 7),
  })
  .superRefine((input, context) => {
    for (const [weekday, label] of availabilityWeekdayLabels.entries())
      if (
        input.intervals.filter((item) => item.weekday === weekday).length >
        AVAILABILITY_MAX_INTERVALS_PER_DAY
      )
        context.addIssue({
          code: "custom",
          path: ["intervals"],
          message: `${label}: use no máximo ${AVAILABILITY_MAX_INTERVALS_PER_DAY} intervalos.`,
        });
    const weekday = availabilityOverlapWeekday(input.intervals);
    if (weekday !== undefined)
      context.addIssue({
        code: "custom",
        path: ["intervals"],
        message: `${availabilityWeekdayLabels[weekday]}: os intervalos se sobrepõem.`,
      });
  })
  .transform((input) => ({
    intervals: sortAvailabilityIntervals(input.intervals),
  }));

export type ProfessionalAvailabilityInput = z.input<
  typeof professionalAvailabilityInputSchema
>;

export interface ProfessionalAvailability {
  professionalId: string;
  /** Em ordem de dia e de início; vazio = sem expediente cadastrado. */
  intervals: AvailabilityInterval[];
}
