// OP.GG MCP client — Streamable HTTP transport. Server/script-side only.
// Docs/tools: https://github.com/opgginc/opgg-mcp  (endpoint below).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const OPGG_MCP_URL = "https://mcp-api.op.gg/mcp";

/** Open a connection, run `fn`, always close the transport. */
export async function withOpggClient<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const transport = new StreamableHTTPClientTransport(new URL(OPGG_MCP_URL));
  const client = new Client({ name: "lol-draft-assistant", version: "0.1.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    try {
      await transport.close();
    } catch {
      /* ignore close errors */
    }
  }
}

export interface OpggToolResult {
  /** Parsed structured payload (structuredContent, or JSON-parsed text). */
  structured?: unknown;
  /** Raw text content, if any. */
  text?: string;
  isError?: boolean;
}

/** Call a tool and normalize the MCP result into structured/text. */
export async function callOpggTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<OpggToolResult> {
  const res = (await client.callTool({ name, arguments: args })) as {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: unknown;
    isError?: boolean;
  };

  const out: OpggToolResult = { isError: res.isError };
  if (res.structuredContent !== undefined) out.structured = res.structuredContent;

  const textPart = Array.isArray(res.content)
    ? res.content.find((c) => c.type === "text")
    : undefined;
  if (textPart?.text) {
    out.text = textPart.text;
    if (out.structured === undefined) {
      try {
        out.structured = JSON.parse(textPart.text);
      } catch {
        /* leave as text */
      }
    }
  }
  return out;
}
