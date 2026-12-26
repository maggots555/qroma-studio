import assert from "node:assert/strict";
import test from "node:test";
import { bulletPrefixRunsAt, hasBulletHangingIndent, textHasBulletParagraph } from "../../src/editor/bulletHangingIndent.ts";
import { sparklineGeometry as reexportedSparklineGeometry } from "../../src/editor/chartGeometry.ts";
import { layer } from "../../src/editor/model.ts";
import { orphanWordWarnings } from "../../src/editor/orphanWordWarning.ts";
import { sparklineGeometry } from "../../src/editor/sparklineGeometry.ts";
import { hasWordText } from "../../src/editor/wordTextLayout.ts";

/**
 * Pruebas unitarias de la Tanda 1:
 * 1) Sangría francesa automática en listas (`• `, `- `, etc.) únicamente cuando corresponde.
 * 2) Sugerencia accionable (`suggestion` con `\u00a0` y `hint`) en `ORPHAN_WORD`.
 * 3) Extracción limpia de `sparklineGeometry.ts` conservando re-export compatible desde `chartGeometry.ts`.
 */

test("bulletHangingIndent detecta viñetas alineadas a la izquierda y descarta casos no elegibles", () => {
  assert.equal(textHasBulletParagraph("• Primer punto importante"), true);
  assert.equal(textHasBulletParagraph("- Segundo punto\nNormal"), true);
  assert.equal(textHasBulletParagraph("– Guion medio"), true);
  assert.equal(textHasBulletParagraph("Solo texto sin viñetas"), false);
  assert.equal(textHasBulletParagraph("- "), false);
  assert.equal(textHasBulletParagraph("---"), false);

  const bulletLeft = layer("text", "Lista", { text: "• Primera idea larga", align: "left" });
  assert.equal(hasBulletHangingIndent(bulletLeft), true);
  assert.equal(hasWordText(bulletLeft), true);

  // Centrado o alineado a la derecha nunca activa sangría francesa.
  assert.equal(hasBulletHangingIndent(layer("text", "Centrada", { text: "• Idea", align: "center" })), false);
  assert.equal(hasBulletHangingIndent(layer("text", "Derecha", { text: "• Idea", align: "right" })), false);
  // Texto curvo y banda repetida tampoco usan sangría francesa.
  assert.equal(hasBulletHangingIndent(layer("text", "Curvo", { text: "• Idea", align: "left", design: { textCurve: 30 } })), false);
  assert.equal(hasBulletHangingIndent(layer("text", "Marquee", { style: "textMarquee", text: "• Idea", align: "left" })), false);

  // bulletPrefixRunsAt identifica el par marcador + espacio solo al inicio de un párrafo válido.
  const runs = [
    { text: "•", index: 0 },
    { text: " ", index: -1 },
    { text: "Primera", index: 1 },
    { text: " ", index: -1 },
    { text: "idea", index: 2 },
  ];
  const prefix = bulletPrefixRunsAt(runs, 0, runs.length);
  assert.equal(prefix?.marker.text, "•");
  assert.equal(prefix?.space.text, " ");
  assert.equal(bulletPrefixRunsAt(runs.slice(2), 0, 3), null);
});

test("ORPHAN_WORD entrega suggestion con espacio inseparable y hint accionable", () => {
  const warnings = orphanWordWarnings("Nota", 1, "Un párrafo largo que deja una palabra", [
    { text: "Un párrafo largo que deja una", width: 320 },
    { text: "palabra", width: 80 },
  ]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "ORPHAN_WORD");
  assert.equal(warnings[0].text, "palabra");
  assert.equal(warnings[0].suggestion, "una\u00a0palabra");
  assert.match(warnings[0].hint, /textBalance/);
});

test("sparklineGeometry extraída conserva la misma referencia re-exportada desde chartGeometry", () => {
  assert.equal(reexportedSparklineGeometry, sparklineGeometry);
  const geo = sparklineGeometry(layer("graphic", "Tendencia", {
    style: "sparkline",
    width: 480,
    height: 180,
    color: "#147d75",
    design: { chartValues: [10, 40, 25, 80], chartShowValues: true, chartValueLabels: ["A", "B", "C", "D"] },
  }));
  assert.equal(geo.points.length, 4);
  assert.deepEqual(geo.points.map((p) => p.valueText), ["A", "B", "C", "D"]);
});
