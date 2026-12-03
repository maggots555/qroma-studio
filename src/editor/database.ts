let connection: Promise<IDBDatabase> | undefined;

/** Abre IndexedDB cuando el editor local lo necesita y agrega el archivo en instalaciones anteriores. */
export function localDatabase() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("qroma-studio", 4);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      // Cada versión agrega su almacén. No se vuelve a crear uno que ya existe.
      if (event.oldVersion < 1) {
        db.createObjectStore("documents", { keyPath: "id" });
        db.createObjectStore("assets");
      }
      if (event.oldVersion < 2) {
        db.createObjectStore("templateArchive", { keyPath: "id" });
        request.transaction!.objectStore("documents").createIndex("templateSource", "source.id");
      }
      if (event.oldVersion < 3) db.createObjectStore("conversations", { keyPath: "id" });
      if (event.oldVersion < 4) db.createObjectStore("brandKit", { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Cierra las otras pestañas de Qroma y recarga para actualizar la Biblioteca."));
  });
}

/** Ejecuta una operación de IndexedDB y confirma su resultado solo cuando se completa la transacción. */
export async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, done: (value: T) => void, fail: (error?: Error) => void) => void,
): Promise<T> {
  const db = await localDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let value: T;
    let failure: Error | undefined;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(failure ?? tx.error ?? Error("El documento cambió en otra ventana. Vuelve a abrirlo para continuar."));
    run(tx, (result) => { value = result; }, (error) => {
      failure = error;
      tx.abort();
    });
  });
}
