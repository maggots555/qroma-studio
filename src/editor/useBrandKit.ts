import { useEffect, useState } from "react";
import { currentBrandKit, readBrandKit, subscribeBrandKit, type BrandKit } from "./brandKit";

/**
 * Mantiene sincronizado el Brand Kit local de IndexedDB con cualquier componente que lo lea.
 * Permite que los selectores de color del inspector reflejen de inmediato cambios hechos en el panel.
 */
export function useBrandKit(): BrandKit {
  const [kit, setKit] = useState<BrandKit>(() => currentBrandKit());

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeBrandKit((next) => {
      if (active) setKit(next);
    });
    void readBrandKit().then((loaded) => {
      if (active) setKit(loaded);
    }).catch(() => {});
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return kit;
}
