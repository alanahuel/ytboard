import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";

// MCP sin estado por Streamable HTTP: un servidor y un transporte por petición.
// Solo acepta peticiones locales (protección frente a DNS rebinding).
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

async function handle(req: Request) {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  if (!LOCAL.test(host) || (origin && !LOCAL.test(new URL(origin).host))) {
    return new Response("Forbidden", { status: 403 });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = createMcpServer(`http://${host}`);
  await server.connect(transport);
  return transport.handleRequest(req);
}

export { handle as GET, handle as POST, handle as DELETE };
