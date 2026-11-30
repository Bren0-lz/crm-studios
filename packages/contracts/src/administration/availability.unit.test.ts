import { describe, expect, it } from "vitest";
import {
  availabilityMinutes,
  availabilityTime,
  professionalAvailabilityInputSchema,
} from "./availability.js";

const parse = (intervals: unknown[]) =>
  professionalAvailabilityInputSchema.safeParse({ intervals });
const messages = (intervals: unknown[]) => {
  const result = parse(intervals);
  return result.success ? [] : result.error.issues.map((item) => item.message);
};

describe("expediente semanal das profissionais", () => {
  it("aceita vários intervalos no mesmo dia e devolve em ordem de dia e início", () => {
    expect(
      professionalAvailabilityInputSchema.parse({
        intervals: [
          { weekday: 2, start: "14:00", end: "18:00" },
          { weekday: 1, start: "14:00", end: "18:00" },
          { weekday: 1, start: "08:00", end: "12:00" },
        ],
      }).intervals,
    ).toEqual([
      { weekday: 1, start: "08:00", end: "12:00" },
      { weekday: 1, start: "14:00", end: "18:00" },
      { weekday: 2, start: "14:00", end: "18:00" },
    ]);
  });

  it("aceita expediente vazio (sem horários livres) e intervalos que só se encostam", () => {
    expect(parse([]).success).toBe(true);
    expect(
      parse([
        { weekday: 3, start: "08:00", end: "12:00" },
        { weekday: 3, start: "12:00", end: "13:00" },
        { weekday: 0, start: "20:00", end: "24:00" },
      ]).success,
    ).toBe(true);
  });

  it("recusa sobreposição no mesmo dia, mas não entre dias diferentes", () => {
    expect(
      messages([
        { weekday: 1, start: "08:00", end: "12:00" },
        { weekday: 1, start: "11:30", end: "13:00" },
      ]),
    ).toEqual(["Segunda: os intervalos se sobrepõem."]);
    expect(
      parse([
        { weekday: 1, start: "08:00", end: "12:00" },
        { weekday: 2, start: "11:30", end: "13:00" },
      ]).success,
    ).toBe(true);
  });

  it("exige início antes do fim, passo de 5 minutos e dia de 0 a 6", () => {
    expect(messages([{ weekday: 1, start: "12:00", end: "12:00" }])).toEqual([
      "O fim precisa ser depois do início.",
    ]);
    expect(parse([{ weekday: 1, start: "08:07", end: "12:00" }]).success).toBe(
      false,
    );
    expect(parse([{ weekday: 1, start: "8:00", end: "12:00" }]).success).toBe(
      false,
    );
    expect(parse([{ weekday: 1, start: "24:00", end: "24:00" }]).success).toBe(
      false,
    );
    expect(parse([{ weekday: 7, start: "08:00", end: "12:00" }]).success).toBe(
      false,
    );
    expect(
      parse([{ weekday: 1.5, start: "08:00", end: "12:00" }]).success,
    ).toBe(false);
  });

  it("limita a quantidade de intervalos por dia", () => {
    const intervals = Array.from({ length: 7 }, (_, index) => ({
      weekday: 4,
      start: availabilityTime(index * 60),
      end: availabilityTime(index * 60 + 30),
    }));
    expect(messages(intervals)).toEqual([
      "Quinta: use no máximo 6 intervalos.",
    ]);
  });

  it("converte horários e minutos do dia", () => {
    expect(availabilityMinutes("08:30")).toBe(510);
    expect(availabilityMinutes("24:00")).toBe(1440);
    expect(availabilityTime(510)).toBe("08:30");
    expect(availabilityTime(1440)).toBe("24:00");
  });
});
