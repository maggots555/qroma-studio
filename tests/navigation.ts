import { expect, type Page } from "@playwright/test";

/** Abre el último documento desde la galería inicial, igual que al pulsar Editor en Qroma. */
export async function openCurrentEditor(page: Page) {
  await page.getByRole("navigation").getByRole("button", { name: "Editor", exact: true }).click();
}

/** Confirma el borrador abierto para que quede en la biblioteca. */
export async function saveCurrentTemplate(page: Page) {
  const save = page.getByRole("button", { name: "Guardar plantilla", exact: true });
  await save.click();
  await expect(save).toHaveCount(0);
}

/** Cambia a Todas para probar las acciones de tarjetas y ver juntas las plantillas y las piezas. */
export async function showAllDocuments(page: Page) {
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca", exact: true }).click();
  await page.getByRole("button", { name: "Todas", exact: true }).click();
}
