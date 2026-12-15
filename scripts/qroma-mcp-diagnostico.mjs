import { fileURLToPath } from "node:url";
import { diagnostic, errorMessage, inPhase } from "./qroma-diagnostics.mjs";

/** Arranca el servidor real y comprueba el transporte, el listado y el renderizador con una llamada de solo lectura. */
async function main() {
  const [{ Client }, { StdioClientTransport }] = await inPhase("cargar cliente de diagnóstico", () => Promise.all([
    import("@modelcontextprotocol/client"), import("@modelcontextprotocol/client/stdio"),
  ]), "Ejecuta pnpm install --frozen-lockfile si faltan dependencias.");
  const client = new Client({ name: "qroma-diagnostico", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./qroma-mcp.mjs", import.meta.url))],
    stderr: "inherit",
    env: process.env.QROMA_CHROMIUM ? { QROMA_CHROMIUM: process.env.QROMA_CHROMIUM } : undefined,
  });
  try {
    diagnostic("prueba", "Abriendo el proceso y esperando el saludo MCP.");
    await inPhase("inicializar conexión MCP", () => client.connect(transport));
    const { tools } = await inPhase("listar herramientas MCP", () => client.listTools());
    const catalog = await inPhase("consultar catálogo con Chromium", async () => {
      const response = await client.callTool({ name: "qroma_catalogo", arguments: {} });
      if (response.isError) throw Error(response.content.find(({ type }) => type === "text")?.text ?? "Qroma no devolvió el catálogo.");
      return response.structuredContent;
    });
    const serverInfo = client.getServerVersion();
    const projectRoot = fileURLToPath(new URL("../", import.meta.url));
    const versionTag = serverInfo?.version ? `v${serverInfo.version}` : "sin versión";
    console.log(
      `Conexión MCP correcta (${serverInfo?.name ?? "qroma"} ${versionTag} en ${projectRoot}). ${tools.length} herramientas y ${catalog.templates.length} plantillas disponibles.`,
    );
  } finally {
    await client.close();
  }
}

try {
  await main();
} catch (error) {
  diagnostic("prueba", errorMessage(error));
  process.exitCode = 1;
}
