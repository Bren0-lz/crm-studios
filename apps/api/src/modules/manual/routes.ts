import type { FastifyInstance } from "fastify";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import {
  manualAccessFromEnv,
  createManualAccess,
  type ManualAccessConfig,
} from "./access.js";
import { manualInstructions } from "./instructions.js";
import { crmOverview, overviewModules } from "./overview.js";
import {
  listGuides,
  manualAreas,
  manualRevision,
  readGuides,
  searchGuides,
} from "./search.js";

const revisionSchema = z
  .object({
    fontes: z.string().regex(/^[a-f0-9]{40}$/),
    material: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  })
  .optional();

/** Não recebe repository: a única fonte é o material de ajuda empacotado. */
export function registerManualRoutes(
  app: FastifyInstance,
  config: ManualAccessConfig | undefined = manualAccessFromEnv(),
) {
  if (!config) {
    app.route({
      method: ["GET", "POST", "DELETE"],
      url: "/mcp",
      logLevel: "silent",
      onRequest: async (_request, reply) =>
        reply.code(503).send({ code: "MCP_UNAVAILABLE" }),
      handler: async () => undefined,
    });
    return;
  }
  const access = createManualAccess(config);
  app.route({
    method: ["GET", "POST", "DELETE"],
    url: "/mcp",
    logLevel: "silent",
    bodyLimit: 16_384,
    errorHandler: (error, _request, reply) => {
      const status =
        typeof error.statusCode === "number" &&
        error.statusCode >= 400 &&
        error.statusCode < 500
          ? error.statusCode
          : 500;
      return reply.code(status).send({
        code: status === 413 ? "MCP_BODY_TOO_LARGE" : "MCP_REQUEST_ERROR",
      });
    },
    onRequest: async (request, reply) => {
      reply.header("cache-control", "no-store");
      if (
        request.headers.origin &&
        request.headers.origin !== config.MCP_PUBLIC_ORIGIN
      )
        return reply.code(403).send({ code: "ORIGIN_DENIED" });
      if (!access.authenticate(request.headers.authorization))
        return reply
          .code(401)
          .header(
            "www-authenticate",
            'Bearer realm="manual-crm-organiza-studios"',
          )
          .send({ code: "MCP_UNAUTHORIZED" });
      if (!access.allow())
        return reply
          .code(429)
          .header("retry-after", "60")
          .send({ code: "RATE_LIMITED" });
    },
    handler: async (request, reply) => {
      // Sem sessão e sem notificações do servidor: GET e DELETE não abrem streams.
      if (request.method !== "POST")
        return reply.code(405).header("allow", "POST").send();
      const server = new McpServer(
        { name: "manual-crm-organiza-studios", version: "2.0.0" },
        { instructions: manualInstructions },
      );
      const readOnly = {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      };
      const json = (result: Record<string, unknown>) => ({
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result,
      });
      const inRevision = (
        expected: z.infer<typeof revisionSchema>,
        find: () => Record<string, unknown>,
      ) => {
        const current = manualRevision();
        if (
          expected &&
          (expected.fontes !== current.fontes ||
            expected.material !== current.material)
        ) {
          return json({
            status: "revisao_alterada",
            revisao: current,
            orientacao:
              "Descarte os resultados anteriores e refaça a busca na revisão informada. Use os guias da mesma revisão para responder.",
            guias: [],
          });
        }
        return json(find());
      };
      server.registerTool(
        "buscar_guias",
        {
          description:
            "Busca guias por tarefa (até 300 caracteres, sem dados pessoais) ou id. Preserve o objeto e as condições como sem cancelar. Retorna até 8 títulos com aderência. Envie revisao nas buscas de continuação e em ler_guias. Faça a pergunta de confirmacao.pergunta quando faltar uma decisão. Com resultado parcial, refine uma vez antes de perguntar ou apresentar o limite.",
          inputSchema: {
            consulta: z.string().max(300).trim().min(1),
            revisao: revisionSchema,
          },
          annotations: readOnly,
        },
        async ({ consulta, revisao }) =>
          inRevision(revisao, () => searchGuides(consulta)),
      );
      server.registerTool(
        "ler_guias",
        {
          description:
            "Lê até 10 guias completos pelo id, com os passos, condições e referências. Na leitura depois de uma busca, envie a revisao da busca. Se retornar revisao_alterada, refaça a busca antes de orientar.",
          inputSchema: {
            ids: z.array(z.string().trim().min(1)).min(1).max(10),
            revisao: revisionSchema,
          },
          annotations: readOnly,
        },
        async ({ ids, revisao }) => inRevision(revisao, () => readGuides(ids)),
      );
      server.registerTool(
        "listar_guias",
        {
          description:
            "Índice do manual por área. Sem área, devolve as áreas e quantos guias cada uma tem; com a área, devolve id, título e perguntas de exemplo de cada guia. Use para descobrir o que o manual cobre.",
          inputSchema: {
            area: z.enum(manualAreas).optional(),
            revisao: revisionSchema,
          },
          annotations: readOnly,
        },
        async ({ area, revisao }) =>
          inRevision(revisao, () => listGuides(area)),
      );
      server.registerTool(
        "visao_geral_crm",
        {
          description:
            "Mapa do CRM gerado do próprio código: grupos do menu, telas e endereços, o que cada módulo faz, conceitos gerais e, com o módulo, as operações (permissões) que existem nele. Use para situar a pergunta e explicar onde fica cada coisa; os passos estão nos guias.",
          inputSchema: { modulo: z.enum(overviewModules).optional() },
          annotations: readOnly,
        },
        async ({ modulo }) => json(crmOverview(modulo)),
      );
      const transport = new WebStandardStreamableHTTPServerTransport({
        enableJsonResponse: true,
      });
      try {
        await server.connect(transport);
        const headers = new Headers();
        for (const [name, value] of Object.entries(request.headers))
          if (value !== undefined)
            headers.set(name, Array.isArray(value) ? value.join(", ") : value);
        const response = await transport.handleRequest(
          new Request(access.resource, { method: "POST", headers }),
          { parsedBody: request.body },
        );
        response.headers.forEach((value, name) => reply.header(name, value));
        return reply.code(response.status).send(await response.text());
      } finally {
        await server.close();
      }
    },
  });
}
