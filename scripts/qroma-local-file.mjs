import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { requestSignal } from "./qroma-diagnostics.mjs";

/** Dice si el archivo cambió durante la copia. La lectura puede actualizar la fecha de acceso. */
export function localFileChangedDuringRead(before, after, bytesRead) {
  return bytesRead !== before.size || after.ino !== before.ino || after.mtimeMs !== before.mtimeMs;
}

/** Abre el archivo en modo lectura y evita registrar el acceso cuando el sistema lo permite. */
async function openLocalFile(path) {
  const flags = constants.O_RDONLY | constants.O_NONBLOCK;
  if (constants.O_NOATIME) {
    try {
      return await open(path, flags | constants.O_NOATIME);
    } catch (error) {
      if (error?.code !== "EPERM") throw error;
    }
  }
  return open(path, flags);
}

/** Copia un archivo regular en memoria con un tope de bytes y los mensajes del recurso que se está leyendo. */
export async function readBoundedLocalFile(path, maxBytes, messages) {
  const signal = requestSignal();
  signal?.throwIfAborted();
  const file = await openLocalFile(path);
  try {
    const before = await file.stat();
    if (!before.isFile()) throw Error(messages.notFile);
    if (before.size > maxBytes) throw Error(messages.tooLarge);

    // El byte extra permite detectar que el archivo creció después de consultar su tamaño.
    const bytes = Buffer.allocUnsafe(before.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (localFileChangedDuringRead(before, await file.stat(), offset)) throw Error(messages.changed);
    signal?.throwIfAborted();
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}
