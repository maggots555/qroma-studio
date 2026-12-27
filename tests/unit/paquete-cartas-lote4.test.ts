import assert from "node:assert/strict";
import { test } from "node:test";
import {
  keepsakeFilmNightPreset,
  keepsakeOvalRingPreset,
  keepsakePhotoboothStripPreset,
  keepsakePolaroidCoverPreset,
} from "../../src/editor/keepsakePresets.ts";
import { cutoutContentOverflowWarnings } from "../../src/editor/cutoutOverflowWarning.ts";
import { decorationBehindTextWarnings } from "../../src/editor/decorationBehindTextWarning.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { layerContentBounds, layerContentZones } from "../../src/editor/shapeContentBox.ts";
import { photoSamples } from "../../src/editor/photoCatalog.ts";
import { presets } from "../../src/editor/presets.ts";

test("las 4 plantillas base de carta/álbum son válidas, están registradas en presets() y usan recursos nativos reales", () => {
  const catalogIds = new Set(photoSamples.map((entry) => entry.id));
  const allPresets = presets();
  const allIds = new Set(allPresets.map((doc) => doc.id));

  const keepsakes = [
    keepsakePolaroidCoverPreset(),
    keepsakeOvalRingPreset(),
    keepsakeFilmNightPreset(),
    keepsakePhotoboothStripPreset(),
  ];

  const expectedIds = [
    "carta-portada-polaroid",
    "carta-ovalo-anillo",
    "carta-noche-pelicula",
    "carta-tira-fotomaton",
  ];
  assert.deepEqual(keepsakes.map((doc) => doc.id), expectedIds);

  for (const doc of keepsakes) {
    assert.equal(documentSchema.safeParse(doc).success, true, `${doc.id} debe validar en documentSchema`);
    assert.equal(allIds.has(doc.id), true, `${doc.id} debe estar registrada en presets()`);
    assert.equal(doc.width, 1080);
    assert.equal(doc.height, 1350);
    for (const layer of doc.layers) {
      if (layer.assetId) {
        assert.equal(catalogIds.has(layer.assetId), true, `${doc.id}: assetId ${layer.assetId} debe existir en photoCatalog`);
      }
    }
  }

  // Una foto photoPolaroid con recorte transparente no debe disparar DECORATION_BEHIND_TEXT sobre su propio pie.
  const polaroidDoc = blank("Polaroid con pie", 1080, 1350);
  polaroidDoc.layers.push(
    layer("photo", "Foto", { style: "photoPolaroid", x: 235, y: 388, width: 610, height: 730, assetId: "studio-garabato-amor" }),
    layer("text", "Pie", { x: 275, y: 988, width: 530, height: 60, text: "tú y yo" }),
  );
  const warnings = decorationBehindTextWarnings(polaroidDoc, [
    {
      index: 1, name: "Foto", kind: "photo",
      bounds: { x: 235, y: 388, width: 610, height: 730 },
      opaqueBounds: { x: 280, y: 440, width: 520, height: 620 },
    },
    {
      index: 2, name: "Pie", kind: "text",
      bounds: { x: 275, y: 988, width: 530, height: 60 },
      text: { bounds: { x: 480, y: 992, width: 120, height: 40 } },
    },
  ]);
  assert.equal(warnings.length, 0);

  // En formas compuestas (ticket), un folio dentro de la zona stub no debe disparar overflow contra main.
  const ticketDoc = blank("Ticket multi-zona", 1080, 1350);
  const ticket = layer("graphic", "Boleto", {
    style: "ticket", x: 90, y: 860, width: 900, height: 230, color: "#f8fafc",
    design: { badgeBorderWidth: 4, badgeBorderColor: "#38d9a9" },
  });
  const stub = layerContentZones(ticket)!.stub!;
  const stubOk = layer("text", "FolioOk", { x: stub.x + 8, y: stub.y + 8, width: stub.width - 16, height: stub.height - 16, text: "#042" });
  const stubWide = layer("text", "FolioAncho", { x: stub.x + 2, y: stub.y + 20, width: stub.width + 60, height: 60, text: "PASE #042" });
  ticketDoc.layers.push(ticket, stubOk, stubWide);
  const ticketOverflow = cutoutContentOverflowWarnings(ticketDoc, [
    { index: 1, name: "Boleto", kind: "graphic", bounds: { x: 90, y: 860, width: 900, height: 230 }, contentBox: layerContentBounds(ticket)! },
    { index: 2, name: "FolioOk", kind: "text", bounds: { x: stubOk.x, y: stubOk.y, width: stubOk.width, height: stubOk.height }, text: { bounds: { x: stubOk.x, y: stubOk.y, width: stubOk.width, height: stubOk.height }, fontSize: 28 } },
    { index: 3, name: "FolioAncho", kind: "text", bounds: { x: stubWide.x, y: stubWide.y, width: stubWide.width, height: stubWide.height }, text: { bounds: { x: stubWide.x, y: stubWide.y, width: stubWide.width, height: stubWide.height }, fontSize: 28 } },
  ]);
  assert.equal(ticketOverflow.length, 1);
  assert.equal(ticketOverflow[0].layer, "FolioAncho");
});
