/**
 * Construye en memoria un modelo ONNX mínimo (~160 bytes) válido según ONNX IR v7 / opset 13
 * para las pruebas E2E del editor y del MCP sin descargar 44 MB de internet en CI.
 *
 * El grafo toma `pixel_values` (`float32`, `[1, 3, 4, 4]`) y aplica `ReduceMean` sobre el eje
 * de canales (`axis=1, keepdims=1`) devolviendo `alphas` (`float32`, `[1, 1, 4, 4]`).
 * Así, una foto con fondo oscuro (RGB ≈ 0) y sujeto claro al centro (RGB ≈ 255) produce
 * `0` en el borde y `1` en el sujeto, ejercitando el motor real `onnxruntime-web` de principio a fin.
 */

const enc = new TextEncoder();

/** Codifica un entero no negativo en formato varint de Protobuf. */
function varint(value: number): number[] {
  const out: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

/** Empaqueta un campo varint (wire type 0) en Protobuf. */
function fieldVarint(fieldNumber: number, value: number): Uint8Array {
  return Uint8Array.from([...varint((fieldNumber << 3) | 0), ...varint(value)]);
}

/** Empaqueta un campo delimitado por longitud (wire type 2) en Protobuf. */
function fieldBytes(fieldNumber: number, payload: Uint8Array): Uint8Array {
  const tag = varint((fieldNumber << 3) | 2);
  const len = varint(payload.length);
  const out = new Uint8Array(tag.length + len.length + payload.length);
  out.set(tag, 0);
  out.set(len, tag.length);
  out.set(payload, tag.length + len.length);
  return out;
}

/** Empaqueta una cadena UTF-8 en Protobuf. */
function fieldString(fieldNumber: number, text: string): Uint8Array {
  return fieldBytes(fieldNumber, enc.encode(text));
}

/** Concatena varios fragmentos binarios en un solo `Uint8Array`. */
function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Construye un `ValueInfoProto` para un tensor float32 de forma fija `[n, c, h, w]`. */
function floatTensorInfo(name: string, dims: readonly number[]): Uint8Array {
  const dimMessages = dims.map((dim) => fieldBytes(1, fieldVarint(1, dim)));
  const shape = concat(...dimMessages);
  const tensorType = concat(
    fieldVarint(1, 1), // elem_type = FLOAT (1)
    fieldBytes(2, shape),
  );
  const typeProto = fieldBytes(1, tensorType);
  return concat(fieldString(1, name), fieldBytes(2, typeProto));
}

/**
 * Devuelve los bytes de un modelo ONNX real y determinista con entrada `pixel_values` `[1, 3, size, size]`
 * y salida `alphas` `[1, 1, size, size]`.
 */
export function buildSyntheticSmartBgOnnx(size = 4): Uint8Array {
  // AttributeProto: axes = [1] (field 8 = ints, type INTS = 7)
  const axesAttr = concat(
    fieldString(1, "axes"),
    fieldVarint(8, 1),
    fieldVarint(20, 7),
  );
  // AttributeProto: keepdims = 1 (type INT = 2, field 3 = i)
  const keepdimsAttr = concat(
    fieldString(1, "keepdims"),
    fieldVarint(3, 1),
    fieldVarint(20, 2),
  );
  // NodeProto: ReduceMean(pixel_values) -> alphas
  const node = concat(
    fieldString(1, "pixel_values"),
    fieldString(2, "alphas"),
    fieldString(4, "ReduceMean"),
    fieldBytes(5, axesAttr),
    fieldBytes(5, keepdimsAttr),
  );
  // GraphProto
  const graph = concat(
    fieldBytes(1, node),
    fieldString(2, "qroma_test_matte"),
    fieldBytes(11, floatTensorInfo("pixel_values", [1, 3, size, size])),
    fieldBytes(12, floatTensorInfo("alphas", [1, 1, size, size])),
  );
  // OperatorSetIdProto: domain = "", version = 13
  const opset = concat(fieldString(1, ""), fieldVarint(2, 13));
  // ModelProto: ir_version = 7, graph, opset_import
  return concat(
    fieldVarint(1, 7),
    fieldBytes(7, graph),
    fieldBytes(8, opset),
  );
}
