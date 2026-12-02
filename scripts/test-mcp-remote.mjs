// Smoke do bundle Hostinger em memória (--local) ou de um deploy HTTPS.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import checkout from "../apps/api/src/modules/manual/manual-data.json" with { type: "json" };
import { checkManual } from "./mcp-manual-freshness.mjs";

// O bundle leva só os guias que conferem com o código (ver hostinger-build.mjs).
const root = fileURLToPath(new URL("../", import.meta.url));
const data = checkManual(checkout, (path) =>
  existsSync(root + path) ? readFileSync(root + path, "utf8") : undefined,
).fresh;

const expectedRevision = {
  fontes: data.revisao,
  material: `sha256:${data.material}`,
};
const requestOptions = { timeout: 15_000 };
const bundle = fileURLToPath(
  new URL("../apps/api/dist/site-server.mjs", import.meta.url),
);

// Frases originais da rodada com uma pessoa iniciante. A primeira chamada usa a frase inteira.
const beginnerCases = [
  {
    consulta:
      "Chegou uma aluna nova mas ela só quer deixar os dados. Onde eu ponho ela sem cobrar nada?",
    id: "cadastrar-cliente",
  },
  {
    consulta:
      "Marquei a aula da minha aluna para o dia errado. Quero passar pra amanhã sem fazer outra.",
    id: "AG07",
  },
  { consulta: "Quero trocar minha aluna de turma", id: "GR13" },
  {
    consulta:
      "Ela me mandou um Pix de uma mensalidade que eu tinha anotado. Como faço sumir o atraso?",
    question: /valor inteiro da parcela ou só uma parte/,
    clarified: "Recebi o Pix da mensalidade, o valor inteiro.",
    id: "registrar-o-pagamento-de-uma-parcela-ja-recebida",
    step: "**Pagas**",
  },
  { consulta: "Cadê os recibos que ainda tão sem assinatura?", id: "FI35" },
  {
    consulta:
      "Tenho uma lista de gente que veio no aulão e tá numa planilha. Como coloco a lista aqui?",
    id: "EV07",
  },
  {
    consulta:
      "Quero marcar uma avaliação pra moça que veio no evento sem tirar ela da lista.",
    id: "EV12",
    incompatible: /^(LX|EV11$)/,
  },
  {
    consulta:
      "Quero baixar aquele Excel com as turmas, horários livres e a fila.",
    id: "RL12",
    step: "**Atualizar**",
  },
  {
    consulta: "Preciso mandar o link para a pessoa assinar.",
    question: /contrato ou recibo/,
    clarified: "Como gerar e compartilhar um link de assinatura de contrato?",
    id: "CT08",
  },
  { consulta: "Como faço uma nota fiscal aqui dentro?" },
  {
    consulta:
      "A aluna já veio mas eu escrevi a observação errada. Dá pra acertar isso no cartão antigo sem remarcar?",
    question: /Agendado, Confirmado ou Finalizado/,
    clarified:
      "Como corrigir a observação de um atendimento que aparece como Finalizado?",
    id: "AG06",
    step: "**Finalizado**",
  },
];

async function verifyBeginnerCases(call, packaged) {
  const summary = {
    guiaDireto: 0,
    esclarecimento: 0,
    limiteExplicito: 0,
    foraDoPacote: 0,
    buscas: 0,
    leituras: 0,
  };
  for (const {
    consulta,
    id,
    question,
    clarified,
    step,
    incompatible,
  } of beginnerCases) {
    if (id && !packaged.has(id)) {
      summary.foraDoPacote++;
      continue;
    }
    let found = await call("buscar_guias", { consulta });
    summary.buscas++;
    if (!id) {
      assert.equal(found.status, "nenhum_guia", consulta);
      assert.deepEqual(found.guias, [], consulta);
      assert.equal(found.confirmacao.necessaria, false, consulta);
      assert.match(
        found.orientacao,
        /registrar um documento já emitido/,
        consulta,
      );
      summary.limiteExplicito++;
      continue;
    }
    const revisao = found.revisao;
    if (question) {
      assert.equal(found.confirmacao.necessaria, true, consulta);
      assert.match(found.confirmacao.pergunta, question, consulta);
      assert(
        found.confirmacao.opcoes.some((option) => option.id === id),
        consulta,
      );
      found = await call("buscar_guias", { consulta: clarified, revisao });
      summary.buscas++;
      summary.esclarecimento++;
    } else {
      summary.guiaDireto++;
    }
    assert.equal(found.guias[0]?.id, id, consulta);
    assert.equal(found.guias[0]?.aderencia, "alta", consulta);
    assert.equal(found.confirmacao.necessaria, false, consulta);
    if (incompatible)
      assert(
        !found.guias.some((guide) => incompatible.test(guide.id)),
        consulta,
      );
    const read = await call("ler_guias", { ids: [id], revisao });
    assert.equal(read.guias[0]?.id, id, consulta);
    if (step) assert(read.guias[0].trecho.includes(step), consulta);
    summary.leituras++;
  }
  return summary;
}

function postWithoutToken(url) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
}

async function verifyManual(url, token) {
  const unauthenticated = await postWithoutToken(url);
  assert.equal(
    unauthenticated.status,
    401,
    "Acesso sem credencial deve retornar 401 (503 indica piloto desligado).",
  );

  const client = new Client({
    name: "verificacao-manual-crm",
    version: "1.0.0",
  });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: {
          headers: { Authorization: `Bearer ${token}` },
          redirect: "error",
        },
      }),
      requestOptions,
    );
    const { tools } = await client.listTools(undefined, requestOptions);
    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["buscar_guias", "ler_guias", "listar_guias", "visao_geral_crm"],
    );
    assert.match(
      client.getInstructions() ?? "",
      /base de conhecimento/,
      "O servidor não enviou as instruções de uso dos guias.",
    );

    const call = async (name, args) => {
      const result = await client.callTool(
        { name, arguments: args },
        undefined,
        requestOptions,
      );
      assert.notEqual(result.isError, true, `${name} retornou um erro.`);
      if (result.structuredContent?.revisao)
        assert.deepEqual(
          result.structuredContent.revisao,
          expectedRevision,
          "A revisão ou o hash do manual servido difere do corpus deste checkout.",
        );
      return result.structuredContent;
    };
    // Guia com fonte alterada sai do pacote (hostinger-build): a prova só exige os que entraram,
    // senão um PR do CRM que muda PatientModal deixaria o CI vermelho.
    const packaged = new Set(data.capitulos.map((chapter) => chapter.id));
    assert(packaged.size > 0, "Nenhum guia entrou no pacote.");
    const index = await call("listar_guias", {});
    assert.equal(
      index.areas.reduce((total, area) => total + area.guias, 0),
      packaged.size,
      "O índice servido não corresponde ao corpus deste checkout.",
    );
    const skipped = [];
    if (packaged.has("cadastrar-cliente")) {
      const found = await call("buscar_guias", {
        consulta: "Como cadastrar um novo cliente?",
      });
      assert.equal(found.status, "guias_relacionados");
      assert.equal(found.guias[0]?.id, "cadastrar-cliente");
      const read = await call("ler_guias", { ids: ["cadastrar-cliente"] });
      assert(
        read.guias[0]?.trecho.includes("Salvar cliente") &&
          read.guias[0].referencias.length > 0,
      );
    } else skipped.push("cadastrar-cliente");
    if (packaged.has("GR04")) {
      const enrollment = await call("buscar_guias", {
        consulta: "Como matricular um aluno quando tem vaga?",
      });
      assert.equal(enrollment.guias[0]?.id, "GR04");
      const read = await call("ler_guias", { ids: ["GR04"] });
      assert.match(read.guias[0].trecho, /\*\*Matricular\*\*/);
    } else skipped.push("GR04");
    const newFlows = [
      ["EV12", "Como marcar uma avaliação pelo evento?", "Marcar avaliação"],
      [
        "CO12",
        "Como mandar mensagem de WhatsApp para a lista de um evento?",
        "Participantes de eventos",
      ],
      [
        "CO13",
        "Como automatizar uma mensagem para quem entrou na lista do evento?",
        "Lead novo",
      ],
      ["PL12", "Como copiar só as parcelas pagas de uma aluna?", "Copiar"],
      [
        "FI35",
        "Como abrir as pendências de assinatura de recibo pelo sino?",
        "Recibo não assinado",
      ],
      [
        "LX04",
        "Onde excluo um plano de cliente para a lixeira?",
        "Enviar para a lixeira",
      ],
      [
        "CF25",
        "Como cadastrar a disponibilidade semanal da profissional?",
        "Editar expediente",
      ],
      [
        "RL12",
        "Como baixar o backup do dashboard em Excel?",
        "Baixar backup (Excel)",
      ],
    ];
    const validatedFlows = [];
    for (const [id, consulta, label] of newFlows) {
      if (!packaged.has(id)) continue;
      const found = await call("buscar_guias", { consulta });
      assert.equal(found.guias[0]?.id, id);
      assert.equal(found.guias[0]?.aderencia, "alta");
      assert.equal(found.confirmacao.necessaria, false);
      const read = await call("ler_guias", { ids: [id] });
      assert(read.guias[0]?.trecho.includes(`**${label}**`));
      assert(read.guias[0].referencias.length > 0);
      validatedFlows.push(id);
    }
    const missing = await call("buscar_guias", {
      consulta: "Como emitir nota fiscal eletrônica?",
    });
    assert.notEqual(missing.status, "guias_relacionados");
    const overview = await call("visao_geral_crm", {});
    assert(overview.menu.length > 0, "Visão geral sem menu.");
    const beginner = await verifyBeginnerCases(call, packaged);

    console.log(
      JSON.stringify(
        {
          inicializacao: "OK",
          ferramentas: tools.map((tool) => tool.name),
          guiasNoIndice: packaged.size,
          novosGuiasValidados: validatedFlows,
          cadastroCliente: skipped.includes("cadastrar-cliente")
            ? "fora do pacote"
            : "OK",
          matriculaComVaga: skipped.includes("GR04") ? "fora do pacote" : "OK",
          semResultado: "OK",
          visaoGeral: "OK",
          rodadaIniciante: beginner,
          semCredencial: 401,
          revisao: expectedRevision,
        },
        null,
        2,
      ),
    );
  } finally {
    await client.close();
  }
}

async function withLocalBundle(token, verify) {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  const released = once(probe, "close");
  probe.close();
  await released;

  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [bundle], {
    env: {
      ...process.env,
      NODE_ENV: "test",
      API_PORT: String(port),
      STORAGE_MODE: "memory",
      SEED_DEMO_DATA: "false",
      MCP_PUBLIC_ORIGIN: "https://crm.example.test",
      MCP_ACCESS_TOKEN_SHA256: token
        ? createHash("sha256").update(token).digest("hex")
        : "",
    },
    stdio: "inherit",
  });
  const closed = once(child, "close");
  try {
    const deadline = Date.now() + 15_000;
    while (
      Date.now() < deadline &&
      child.exitCode === null &&
      child.signalCode === null
    ) {
      const response = await fetch(`${origin}/api/health`, {
        signal: AbortSignal.timeout(1_000),
      }).catch(() => null);
      if (response?.ok) {
        await verify(origin);
        return;
      }
      await delay(100);
    }
    throw new Error("O bundle Hostinger não respondeu em /api/health.");
  } finally {
    child.kill();
    await closed;
  }
}

if (process.argv.includes("--local")) {
  const token = randomBytes(32).toString("base64url");
  await withLocalBundle(token, async (origin) => {
    const url = new URL("/api/mcp", origin);
    await verifyManual(url, token);
    const patients = await fetch(`${origin}/api/patients`);
    assert.equal(patients.status, 401);
    const web = await fetch(`${origin}/clientes`);
    assert.equal(web.status, 200);
    assert.match(web.headers.get("content-type"), /^text\/html/);
  });
  await withLocalBundle(undefined, async (origin) => {
    const disabled = await postWithoutToken(new URL("/api/mcp", origin));
    assert.equal(disabled.status, 503);
    assert.deepEqual(await disabled.json(), { code: "MCP_UNAVAILABLE" });
    console.log("MCP desativado: 503. CRM disponível.");
  });
} else {
  const endpoint = process.env.MCP_TEST_URL;
  const token = process.env.MCP_TEST_TOKEN;
  assert(
    endpoint && token,
    "Defina MCP_TEST_URL e MCP_TEST_TOKEN somente no ambiente do teste.",
  );
  const url = new URL(endpoint);
  assert(
    url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(url.hostname)),
    "Use HTTPS fora de localhost.",
  );
  try {
    await verifyManual(url, token);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message.replaceAll(token, "[credencial omitida]"));
    process.exitCode = 1;
  }
}
