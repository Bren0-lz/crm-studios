import type { Patient } from "@crm/contracts";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  decodeCsvText,
  detectPatientImportMapping,
  parseCsv,
  readXlsxRows,
  validatePatientImport,
} from "./patient-import.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

function existingPatient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    clinicId,
    recordNumber: "000001",
    status: "active",
    fullName: "Maria Existente",
    cpf: "123.456.789-09",
    phone: "11988887777",
    tags: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("decodeCsvText", () => {
  it("lê arquivo em UTF-8 com BOM", () => {
    const bytes = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from("nome;observações\nJoão;Conceição", "utf8"),
    ]);
    expect(parseCsv(decodeCsvText(bytes))).toEqual([
      ["nome", "observações"],
      ["João", "Conceição"],
    ]);
  });

  it("lê arquivo Latin-1 (Windows-1252) do Excel com acentos corretos", () => {
    const bytes = Buffer.from(
      "nome;observações\r\nJoão;Conceição\r\n",
      "latin1",
    );
    expect(() =>
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ).toThrow();
    expect(parseCsv(decodeCsvText(bytes))).toEqual([
      ["nome", "observações"],
      ["João", "Conceição"],
    ]);
  });
});

describe("parseCsv", () => {
  it("lê CSV separado por ponto e vírgula com BOM, aspas e CRLF", () => {
    const text =
      '﻿Nome;Telefone;Observações\r\n"Ana; da Silva";(11) 99999-0000;"Disse ""oi""\nem duas linhas"\r\n';
    expect(parseCsv(text)).toEqual([
      ["Nome", "Telefone", "Observações"],
      ["Ana; da Silva", "(11) 99999-0000", 'Disse "oi"\nem duas linhas'],
    ]);
  });

  it("detecta vírgula como separador", () => {
    expect(
      parseCsv(
        'nome,telefone,etiquetas\nBeto Souza,11999990000,"pilates, vip"',
      ),
    ).toEqual([
      ["nome", "telefone", "etiquetas"],
      ["Beto Souza", "11999990000", "pilates, vip"],
    ]);
  });

  it("devolve lista vazia para texto vazio", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("﻿")).toEqual([]);
  });
});

describe("readXlsxRows", () => {
  it("lê a primeira aba de um XLSX gerado em memória", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Clientes");
    workbook.addWorksheet("Outra").addRow(["ignorar"]);
    sheet.addRow([
      "Nome completo",
      "Celular",
      "Data de nascimento",
      "E-mail",
      "Tags",
      "CPF",
    ]);
    sheet.addRow([
      "Carla Mendes",
      11977776666,
      new Date(Date.UTC(1990, 4, 20)),
      { text: "carla@example.com", hyperlink: "mailto:carla@example.com" },
      "pilates",
      "52998224725",
    ]);
    sheet.addRow([]);
    sheet.addRow([
      "Davi Lima",
      "(21) 3333-4444",
      "05/06/1985",
      null,
      null,
      "98765432100",
    ]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const rows = await readXlsxRows(buffer);
    expect(rows[0]).toEqual([
      "Nome completo",
      "Celular",
      "Data de nascimento",
      "E-mail",
      "Tags",
      "CPF",
    ]);
    expect(rows[1]).toEqual([
      "Carla Mendes",
      "11977776666",
      "1990-05-20",
      "carla@example.com",
      "pilates",
      "52998224725",
    ]);
    expect(rows[2]?.every((cell) => cell === "")).toBe(true);
    expect(rows[3]?.slice(0, 3)).toEqual([
      "Davi Lima",
      "(21) 3333-4444",
      "05/06/1985",
    ]);

    const analysis = validatePatientImport(rows, []);
    expect(analysis.errors).toEqual([]);
    expect(analysis.rows.map((row) => [row.line, row.status])).toEqual([
      [2, "valid"],
      [4, "valid"],
    ]);
    expect(analysis.rows[0]?.input).toMatchObject({
      fullName: "Carla Mendes",
      phone: "11977776666",
      birthDate: "1990-05-20",
      email: "carla@example.com",
      tags: ["pilates"],
    });
    expect(analysis.rows[1]?.input).toMatchObject({
      phone: "2133334444",
      birthDate: "1985-06-05",
    });
  });
});

describe("validatePatientImport", () => {
  it("reconhece cabeçalhos sem diferenciar maiúsculas e acentos e monta a entrada", () => {
    const analysis = validatePatientImport(
      [
        [
          "NOME",
          "CPF",
          "Telefone",
          "WhatsApp",
          "Email",
          "Nascimento",
          "Etiquetas",
          "OBSERVAÇÕES",
          "Coluna extra",
        ],
        [
          " Ana Paula ",
          "987.654.321-00",
          "(11) 99999-0000",
          "11 99999-0001",
          "ana@example.com",
          "31/12/1980",
          "pilates, vip , ",
          "Prefere manhã",
          "x",
        ],
        [
          "Bruno Alves",
          "52998224725",
          "1133334444",
          "",
          "",
          "1979-02-03",
          "",
          "",
          "",
        ],
      ],
      [],
    );
    expect(analysis.errors).toEqual([]);
    expect(analysis.totals).toEqual({ valid: 2, error: 0, duplicate: 0 });
    expect(analysis.rows[0]).toEqual({
      line: 2,
      status: "valid",
      fullName: "Ana Paula",
      phone: "(11) 99999-0000",
      input: {
        fullName: "Ana Paula",
        cpf: "98765432100",
        phone: "11999990000",
        whatsapp: "11999990001",
        email: "ana@example.com",
        birthDate: "1980-12-31",
        tags: ["pilates", "vip"],
        notes: "Prefere manhã",
      },
    });
    expect(analysis.rows[1]?.input).toEqual({
      fullName: "Bruno Alves",
      cpf: "52998224725",
      phone: "1133334444",
      birthDate: "1979-02-03",
      tags: [],
    });
  });

  it("aceita sinônimos de cabeçalho com acentos", () => {
    const analysis = validatePatientImport(
      [
        [
          "Nome do cliente",
          "Celular",
          "Data de Nascimento",
          "E-mail",
          "Tags",
          "Obs",
          "CPF",
        ],
        [
          "Célia Rocha",
          "11988880000",
          "01/02/2000",
          "celia@example.com",
          "dança",
          "nota",
          "52998224725",
        ],
      ],
      [],
    );
    expect(analysis.errors).toEqual([]);
    expect(analysis.rows[0]?.status).toBe("valid");
    expect(analysis.rows[0]?.input).toMatchObject({
      birthDate: "2000-02-01",
      email: "celia@example.com",
      tags: ["dança"],
      notes: "nota",
    });
  });

  it("junta DDD e número da planilha exportada pelo CRM", () => {
    const analysis = validatePatientImport(
      [
        [
          "Nome",
          "DDD (Telefone)",
          "Telefone",
          "DDD (WhatsApp)",
          "WhatsApp",
          "CPF",
        ],
        ["Célia Rocha", "11", "98888-0000", "21", "97777-0000", "52998224725"],
      ],
      [],
    );
    expect(analysis.errors).toEqual([]);
    expect(analysis.rows[0]?.status).toBe("valid");
    expect(analysis.rows[0]?.input).toMatchObject({
      phone: "11988880000",
      whatsapp: "21977770000",
    });
  });

  it("gera erro geral só quando falta o nome no cabeçalho", () => {
    // Sem coluna de telefone a planilha é aceita: os clientes entram com "Falta telefone".
    const semTelefone = validatePatientImport(
      [
        ["Nome", "Email"],
        ["Ana Paula", "a@b.com"],
      ],
      [],
    );
    expect(semTelefone.errors).toEqual([]);
    expect(semTelefone.rows).toMatchObject([
      { status: "valid", input: { fullName: "Ana Paula", phone: "" } },
    ]);

    const semNome = validatePatientImport([["Celular"], ["11999990000"]], []);
    expect(semNome.errors).toEqual([expect.stringMatching(/nome/i)]);

    const vazio = validatePatientImport([], []);
    expect(vazio.errors).toHaveLength(1);
  });

  it("aponta erros por linha em pt-BR e ignora linhas vazias", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "Email", "Nascimento", "WhatsApp", "CPF"],
        ["Al", "99999", "sem-arroba", "31/02/1990", "123", "529.982.247-24"],
        ["", "", "", "", "", ""],
        ["Carlos Dias", "", "", "", "", ""],
        ["Diana Luz", "11999990000", "", "1990/01/01", "", ""],
      ],
      [],
    );
    expect(analysis.totals).toEqual({ valid: 1, error: 2, duplicate: 0 });
    const [first, second, third] = analysis.rows;
    expect(first?.line).toBe(2);
    expect(first?.status).toBe("error");
    expect(first?.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Linha 2: nome/),
        "Linha 2: telefone deve ter DDD (10 ou 11 dígitos).",
        expect.stringMatching(/^Linha 2: e-mail/),
        expect.stringMatching(/^Linha 2: data de nascimento/),
        expect.stringMatching(/^Linha 2: WhatsApp/),
      ]),
    );
    // CPF errado não é erro da linha: o cliente entra com a etiqueta "CPF inválido".
    expect(first?.errors?.some((message) => /CPF/.test(message))).toBe(false);
    expect(second?.line).toBe(4);
    // CPF e telefone podem faltar na planilha: a linha entra (etiquetas "Falta CPF" e
    // "Falta telefone"), sem duplicidade pelo telefone vazio.
    expect(second?.status).toBe("valid");
    expect(second?.input).toMatchObject({ fullName: "Carlos Dias", phone: "" });
    expect(third?.errors).toEqual([
      expect.stringMatching(/^Linha 5: data de nascimento/),
    ]);
    expect(first?.input).toBeUndefined();
  });

  it("marca duplicados por CPF ou telefone contra a base e dentro do arquivo", () => {
    const existing = existingPatient();
    const analysis = validatePatientImport(
      [
        ["Nome", "CPF", "Telefone"],
        ["Maria Nova", "12345678909", "11911112222"],
        ["Outra Pessoa", "98765432100", "(11) 98888-7777"],
        ["Pedro Primeiro", "529.982.247-25", "11922223333"],
        ["Pedro Segundo", "11144477735", "11 92222-3333"],
        ["Pedro Terceiro", "52998224725", "11944445555"],
        ["Pessoa Única", "39053344705", "11955556666"],
      ],
      [existing],
    );
    expect(analysis.totals).toEqual({ valid: 2, error: 0, duplicate: 4 });
    expect(analysis.rows.map((row) => row.status)).toEqual([
      "duplicate",
      "duplicate",
      "valid",
      "duplicate",
      "duplicate",
      "valid",
    ]);
    expect(analysis.rows[0]?.duplicateOf).toEqual({
      kind: "existing",
      field: "cpf",
      patientId: existing.id,
      fullName: existing.fullName,
    });
    expect(analysis.rows[1]?.duplicateOf).toEqual({
      kind: "existing",
      field: "phone",
      patientId: existing.id,
      fullName: existing.fullName,
    });
    expect(analysis.rows[3]?.duplicateOf).toEqual({
      kind: "row",
      field: "phone",
      line: 4,
    });
    expect(analysis.rows[4]?.duplicateOf).toEqual({
      kind: "row",
      field: "cpf",
      line: 4,
    });
    expect(analysis.rows[3]?.input?.fullName).toBe("Pedro Segundo");
  });

  it("usa o mapeamento escolhido para colunas com títulos que o sistema não reconhece", () => {
    const rows = [
      ["Aluno", "Documento", "Cel.", "Código interno", "Bairro onde mora"],
      ["Célia Rocha", "529.982.247-25", "(11) 98888-0000", "X-12", "Centro"],
      ["Rui Barbosa", "111.444.777-35", "(21) 97777-0000", "X-13", "Lapa"],
    ];
    const automatic = validatePatientImport(rows, []);
    expect(automatic.rows).toEqual([]);
    expect(automatic.errors).toEqual([
      "Escolha a coluna de nome da planilha.",
    ]);
    expect(automatic.mapping).toEqual([null, null, null, null, null]);
    expect(automatic.columns[2]).toEqual({
      index: 2,
      title: "Cel.",
      samples: ["(11) 98888-0000", "(21) 97777-0000"],
    });

    const analysis = validatePatientImport(rows, [], undefined, [
      "fullName",
      "cpf",
      "phone",
      null,
      "neighborhood",
    ]);
    expect(analysis.errors).toEqual([]);
    expect(analysis.totals).toEqual({ valid: 2, error: 0, duplicate: 0 });
    expect(analysis.mapping).toEqual([
      "fullName",
      "cpf",
      "phone",
      null,
      "neighborhood",
    ]);
    expect(analysis.rows[0]?.input).toMatchObject({
      fullName: "Célia Rocha",
      cpf: "52998224725",
      phone: "11988880000",
      neighborhood: "Centro",
    });
    expect(JSON.stringify(analysis.rows[0]?.input)).not.toContain("X-12");
  });

  it("junta o DDD mapeado em coluna separada e completa mapeamento curto com colunas ignoradas", () => {
    const analysis = validatePatientImport(
      [
        [
          "Cliente",
          "CPF",
          "Prefixo",
          "Número",
          "Contato urgente",
          "Fone urgente",
        ],
        [
          "Célia Rocha",
          "52998224725",
          "11",
          "98888-0000",
          "Paulo",
          "21977770000",
        ],
      ],
      [],
      undefined,
      ["fullName", "cpf", "phoneAreaCode", "phone"],
    );
    expect(analysis.errors).toEqual([]);
    expect(analysis.mapping).toEqual([
      "fullName",
      "cpf",
      "phoneAreaCode",
      "phone",
      null,
      null,
    ]);
    expect(analysis.rows[0]?.input).toMatchObject({ phone: "11988880000" });
    expect(analysis.rows[0]?.input?.emergencyContactName).toBeUndefined();

    const withEmergency = validatePatientImport(
      [
        [
          "Nome",
          "CPF",
          "Telefone",
          "Contato de emergência",
          "Telefone de emergência",
        ],
        ["Célia Rocha", "52998224725", "11988880000", "Paulo", "21977770000"],
      ],
      [],
    );
    expect(withEmergency.rows[0]?.input).toMatchObject({
      emergencyContactName: "Paulo",
      emergencyContactPhone: "21977770000",
    });
  });

  it("detecta o mapeamento pelos títulos, inclusive o DDD separado", () => {
    expect(
      detectPatientImportMapping([
        "Nome",
        "DDD (Telefone)",
        "Telefone",
        "Celular",
        "Coluna extra",
        "Cidade",
      ]),
    ).toEqual(["fullName", "phoneAreaCode", "phone", null, null, "city"]);
  });
});

describe("importação sem CPF (B6-05)", () => {
  it("aceita planilha sem coluna de CPF e linhas com CPF vazio", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone"],
        ["Célia Rocha", "11988880000"],
        ["Paulo Lima", "11977770000"],
      ],
      [existingPatient({ cpf: undefined, phone: "11966660000" })],
    );
    expect(analysis.errors).toEqual([]);
    expect(analysis.totals).toEqual({ valid: 2, error: 0, duplicate: 0 });
    expect(analysis.rows[0]?.input?.cpf).toBeUndefined();

    const withColumn = validatePatientImport(
      [
        ["Nome", "CPF", "Telefone"],
        ["Célia Rocha", "", "11988880000"],
        ["Paulo Lima", "529.982.247-24", "11977770000"],
      ],
      [],
    );
    expect(withColumn.rows.map((row) => row.status)).toEqual(["valid", "valid"]);
    expect(withColumn.rows[0]?.input?.cpf).toBeUndefined();
    expect(withColumn.rows[0]?.input?.invalidCpf).toBeUndefined();
    // CPF errado: entra sem CPF, guardando o que veio para a etiqueta "CPF inválido".
    expect(withColumn.rows[1]?.input).toMatchObject({
      invalidCpf: "529.982.247-24",
    });
    expect(withColumn.rows[1]?.input?.cpf).toBeUndefined();
  });

  it("sem CPF, o telefone continua apontando duplicados na base e no arquivo", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone"],
        ["Maria de Novo", "(11) 98888-7777"],
        ["Célia Rocha", "11988880000"],
        ["Célia R.", "11988880000"],
      ],
      [existingPatient()],
    );
    expect(analysis.rows.map((row) => row.status)).toEqual([
      "duplicate",
      "valid",
      "duplicate",
    ]);
    expect(analysis.rows[0]?.duplicateOf).toMatchObject({
      kind: "existing",
      field: "phone",
    });
    expect(analysis.rows[2]?.duplicateOf).toEqual({
      kind: "row",
      field: "phone",
      line: 3,
    });
  });
});

describe("planilhas reais: CPF numérico, +55 e ano com dois dígitos", () => {
  it("completa com zeros o CPF que o Excel guardou como número", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Clientes");
    sheet.addRow(["Nome", "Telefone", "CPF"]);
    sheet.addRow(["Célia Zero", 11988880000, 1234567890]);
    sheet.addRow(["Rui Dois Zeros", 11977770000, 345678958]);
    const rows = await readXlsxRows(
      Buffer.from(await workbook.xlsx.writeBuffer()),
    );
    const analysis = validatePatientImport(rows, []);
    expect(analysis.rows.map((row) => row.status)).toEqual(["valid", "valid"]);
    expect(analysis.rows.map((row) => row.input?.cpf)).toEqual([
      "01234567890",
      "00345678958",
    ]);
  });

  it("CPF continua opcional e o duplicado é achado com o zero completado", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "CPF"],
        ["Sem Documento", "11966660000", ""],
        ["Ana Repetida", "11955550000", "1234567890"],
      ],
      [existingPatient({ cpf: "012.345.678-90", phone: "11911110000" })],
    );
    expect(analysis.rows.map((row) => row.status)).toEqual([
      "valid",
      "duplicate",
    ]);
    expect(analysis.rows[0]?.input?.cpf).toBeUndefined();
    expect(analysis.rows[1]?.duplicateOf).toMatchObject({ field: "cpf" });
  });

  it("tira o código do Brasil (+55) de telefone, WhatsApp e telefone de emergência", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "WhatsApp", "Telefone de emergência"],
        [
          "Lia Internacional",
          "+55 11 98765-0002",
          "5511987650002",
          "+55 (55) 3222-1111",
        ],
        ["Caio Fixo", "+55 (11) 3333-4444", "", ""],
      ],
      [],
    );
    expect(analysis.rows.map((row) => row.status)).toEqual(["valid", "valid"]);
    expect(analysis.rows[0]?.input).toMatchObject({
      phone: "11987650002",
      whatsapp: "11987650002",
      emergencyContactPhone: "5532221111",
    });
    expect(analysis.rows[1]?.input?.phone).toBe("1133334444");
  });

  it("número com DDD 55 sem o código do país fica como está", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone"],
        ["Santa Maria", "(55) 99876-5432"],
      ],
      [],
    );
    expect(analysis.rows[0]?.input?.phone).toBe("55998765432");
  });

  it("ano com dois dígitos: até o ano atual vira 20aa, depois 19aa", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "Nascimento"],
        ["Luís Noventa", "11987650004", "05/03/90"],
        ["Bia Cinco", "11987650005", "1/2/05"],
        ["Teo Inválido", "11987650006", "31/02/90"],
      ],
      [],
    );
    expect(analysis.rows.map((row) => row.input?.birthDate)).toEqual([
      "1990-03-05",
      "2005-02-01",
      undefined,
    ]);
    expect(analysis.rows[2]?.errors).toEqual([
      expect.stringMatching(/data de nascimento inválida/),
    ]);
  });
});

describe("CPF errado na planilha", () => {
  it("entra sem CPF e guarda o valor; texto sem dígitos conta como sem CPF", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "CPF"],
        ["Errado Um", "11911112222", "123.456.789-00"],
        ["Curto Dois", "11911113333", "1234"],
        ["Sem Tres", "11911114444", "não tem"],
        ["Certo Quatro", "11911115555", "529.982.247-25"],
      ],
      [],
    );
    expect(analysis.totals).toEqual({ valid: 4, error: 0, duplicate: 0 });
    expect(
      analysis.rows.map((row) => [row.input?.cpf, row.input?.invalidCpf]),
    ).toEqual([
      [undefined, "123.456.789-00"],
      [undefined, "1234"],
      [undefined, undefined],
      ["52998224725", undefined],
    ]);
  });

  it("CPF errado não serve para achar duplicado; o telefone continua valendo", () => {
    const analysis = validatePatientImport(
      [
        ["Nome", "Telefone", "CPF"],
        ["Maria Outra", "11900001111", "123.456.789-00"],
        ["Maria Fone", "11988887777", "123.456.789-00"],
      ],
      [existingPatient()],
    );
    expect(analysis.rows.map((row) => row.status)).toEqual([
      "valid",
      "duplicate",
    ]);
    expect(analysis.rows[1]?.duplicateOf).toMatchObject({ field: "phone" });
  });
});
