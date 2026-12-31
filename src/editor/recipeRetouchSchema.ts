import { z } from "zod";
import { smartBgQualities } from "./smartBgProfile";

/** Límites numéricos compartidos entre el diálogo Retocar, las recetas, el chat IA y el MCP. */
export const retouchLimits = {
  maxSide: 2000,
  brush: { min: 1, max: 150 },
  tolerance: { min: 5, max: 110 },
} as const;

const coordinate = z.number().min(0).max(1);

/**
 * Esquema Zod de las acciones admitidas dentro de `op: "retouch"` en recetas, chat BYOK y MCP.
 * Vive separado de `Scene.tsx` para validarse también en pruebas unitarias de Node puro.
 */
export const retouchActionSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("clear-light"),
    tolerance: z.number().int().min(retouchLimits.tolerance.min).max(retouchLimits.tolerance.max),
  }),
  z.strictObject({
    op: z.literal("remove-bg"),
    quality: z
      .enum(smartBgQualities)
      .optional()
      .describe("Precisión del modelo ONNX local: auto (según dispositivo), fast (44 MB) o high (88 MB)."),
  }).describe("Quita fondos complejos u oscuros con IA local ONNX (WebGPU con respaldo WASM)."),
  z.strictObject({
    op: z.literal("brush"),
    mode: z.enum(["erase", "restore"]),
    diameter: z.number().int().min(retouchLimits.brush.min).max(retouchLimits.brush.max),
    points: z.array(z.strictObject({ x: coordinate, y: coordinate })).min(1).max(500),
  }),
]);

export type RetouchAction = z.infer<typeof retouchActionSchema>;
