import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { documentSchema } from "../../src/editor/model";

type Example = { name: string; accept: boolean; document: unknown };

/**
 * Lee los casos de prueba de validación del esquema de documentos.
 */
function loadExamples(): Example[] {
  const path = join(dirname(fileURLToPath(import.meta.url)), "document_examples.json");
  const exam = JSON.parse(readFileSync(path, "utf8")) as { examples: Example[] };
  return exam.examples;
}

test("el navegador acepta y rechaza los mismos anuncios que el examen", () => {
  const examples = loadExamples();
  assert.ok(examples.length >= 10, "El examen se quedó corto");
  for (const example of examples) {
    const parsed = documentSchema.safeParse(example.document);
    const detail = parsed.success ? "aceptó" : parsed.error.issues.map((issue) => issue.message).join("; ");
    assert.equal(parsed.success, example.accept, `${example.name}: el navegador ${detail}`);
  }
});
