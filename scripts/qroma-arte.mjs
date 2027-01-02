import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stat } from "node:fs/promises";
import { composeSeriesWithDeck, exportDeckFromQromaFiles } from "./qroma-deck.mjs";
import { inspectLocalImages } from "./qroma-image-inspect.mjs";
import { hasMotionAudioOptions } from "./qroma-local-audio.mjs";
import { parseCliImageEntries, readLocalImages } from "./qroma-local-images.mjs";
import { readRecipeFile } from "./qroma-recipe-file.mjs";
import {
  inspectQromaFile, readCatalog, readMeasurement, readSeriesMeasurement, writeComposition,
} from "./qroma-render.mjs";

const help = "Uso: pnpm -s qroma:arte catalogo [id-plantilla] | catalogo --recurso <id> [--vista] | catalogo --recursos id,id [--vista] | catalogo --parte <seccion> [--categoria <familia>] [--buscar <texto>] [--limite <n>] [--operaciones op1,op2] [--grupos g1,g2] [--compacto] | catalogo --partes fotos,formas,fuentes [--categoria <familia>] [--buscar <texto>] [--limite <n>] [--operaciones op1,op2] [--grupos g1,g2] [--compacto] | abrir <archivo.qroma> | medir <receta-o-serie.json> [--imagen id=ruta] [--vista] [--vista-animacion] [--compacto] [--solo-avisos] [--sin-paleta] [--laminas 2,4] | medir --imagen id=ruta [--imagen id2=ruta2] [--vista] | componer <receta-o-serie.json> [directorio-de-salida] [--imagen id=ruta] [--laminas 2,4] [--formato pdf|pptx|ambos] [--formato-imagen png|jpeg|webp] [--animacion mp4|webm|gif] [--fps 6-60] [--lado-maximo 240-1920] [--calidad-video ligera|estandar|alta] [--por-lamina [ambos]] [--audio <archivo>] [--audio-preset editorial|tecnologia|calma|dinamico|romantico|curioso|rewind] [--sfx none|sutil|pop] [--volumen-audio 0-1] [--inicio-audio <seg>] [--entrada-audio 0-10] [--desvanecido-audio 0-10] [--sin-bucle-audio] [--calidad 60-100] [--imagen-pptx jpeg|png] [--transicion none|fade|push|wipe|slideUp|slideDown|zoom|zoomOut|fadeBlack] [--actualizar] | presentar <carpeta-o-archivos.qroma...> --formato pdf|pptx|ambos|mp4|webm|gif [--titulo <nombre>] [--salida <carpeta>] [--calidad 60-100] [--imagen-pptx jpeg|png] [--transicion none|fade|push|wipe|slideUp|slideDown|zoom|zoomOut|fadeBlack] [--fps 6-60] [--lado-maximo 240-1920] [--calidad-video ligera|estandar|alta] [--por-lamina [ambos]] [--avance-automatico 0.5-30] [--velocidad 0.5-2] [--audio <archivo>] [--audio-preset editorial|tecnologia|calma|dinamico|romantico|curioso|rewind] [--sfx none|sutil|pop] [--volumen-audio 0-1] [--inicio-audio <seg>] [--entrada-audio 0-10] [--desvanecido-audio 0-10] [--sin-bucle-audio] [--orden auto|serie|archivo|explicito]";

/**
 * Traduce las banderas de audio del CLI a las claves canónicas compartidas con el MCP y el motor.
 * @param {Record<string, unknown>} options Banderas parseadas por `readArgs`.
 */
function cliAudioOptions(options) {
  return {
    audioPath: options.audio,
    audioPreset: options.audioPreset,
    audioSfx: options.sfx,
    audioVolume: options.volumenAudio,
    audioStart: options.inicioAudio,
    audioFadeIn: options.entradaAudio,
    audioFadeOut: options.desvanecidoAudio,
    audioLoop: options.bucleAudio,
  };
}

/** Convierte una lista separada por comas de números de lámina desde 1 (`"2,4"`) en un arreglo de enteros. */
function parseSlideNumbers(raw) {
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) throw Error("Indica al menos un número de lámina en --laminas (ej. --laminas 4 o --laminas 2,4).");
  return parts.map((part) => {
    if (!/^\d+$/.test(part)) throw Error(`Número de lámina inválido en --laminas: ${part}`);
    return Number(part);
  });
}

/**
 * Separa los argumentos posicionales de las banderas de vista, fichas y secciones del catálogo.
 * Acepta tanto `--parte` (una sección) como `--partes` (lista separada por comas) para igualar al MCP.
 */
function readArgs(args) {
  const positional = [];
  const options = {
    vista: false, vistaAnimacion: false, compacto: false, soloAvisos: false, sinPaleta: false, actualizar: false,
    recurso: undefined, recursos: undefined, parte: undefined, partes: undefined,
    categoria: undefined, buscar: undefined, limite: undefined, operaciones: undefined, grupos: undefined, laminas: undefined,
    formato: undefined, formatoImagen: undefined, animacion: undefined, fps: undefined, ladoMaximo: undefined, calidadVideo: undefined, avanceAutomatico: undefined, velocidad: undefined, porLamina: false,
    audio: undefined, audioPreset: undefined, sfx: undefined, volumenAudio: undefined, inicioAudio: undefined, entradaAudio: undefined, desvanecidoAudio: undefined, bucleAudio: undefined,
    titulo: undefined, salida: undefined, calidad: undefined, imagenPptx: undefined, orden: undefined,
    imagenes: [],
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--vista") options.vista = true;
    else if (arg === "--vista-animacion") options.vistaAnimacion = true;
    else if (arg === "--por-lamina") {
      // Acepta `--por-lamina` (solo clips) o `--por-lamina ambos` (video completo + clips en una pasada).
      const nextVal = args[index + 1];
      if (nextVal && nextVal.toLowerCase() === "ambos") {
        options.porLamina = "ambos";
        index += 1;
      } else {
        options.porLamina = true;
      }
    } else if (arg === "--por-lamina=ambos" || arg === "--video-y-clips") options.porLamina = "ambos";
    else if (arg === "--compacto") options.compacto = true;
    else if (arg === "--solo-avisos") options.soloAvisos = true;
    else if (arg === "--sin-paleta") options.sinPaleta = true;
    else if (arg === "--actualizar") options.actualizar = true;
    else if (arg === "--sin-bucle-audio") options.bucleAudio = false;
    else if (arg === "--recurso" || arg === "--recursos" || arg === "--parte" || arg === "--partes" || arg === "--categoria" || arg === "--buscar" || arg === "--limite" || arg === "--operaciones" || arg === "--grupos" || arg === "--laminas" || arg === "--formato" || arg === "--formato-imagen" || arg === "--animacion" || arg === "--fps" || arg === "--lado-maximo" || arg === "--calidad-video" || arg === "--avance-automatico" || arg === "--velocidad" || arg === "--audio" || arg === "--audio-preset" || arg === "--sfx" || arg === "--volumen-audio" || arg === "--inicio-audio" || arg === "--entrada-audio" || arg === "--desvanecido-audio" || arg === "--titulo" || arg === "--salida" || arg === "--calidad" || arg === "--imagen-pptx" || arg === "--transicion" || arg === "--orden" || arg === "--imagen") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw Error(help);
      // La consola separa por comas. El dibujante valida los mismos id, secciones, filtros y láminas que por MCP.
      if (arg === "--partes") options.partes = value.split(",").map((part) => part.trim());
      else if (arg === "--parte") options.parte = value.trim();
      else if (arg === "--categoria") options.categoria = value.trim();
      else if (arg === "--buscar") options.buscar = value.trim();
      else if (arg === "--limite") {
        if (!/^\d+$/.test(value.trim())) throw Error(`Valor inválido en --limite: ${value}`);
        options.limite = Number(value.trim());
      } else if (arg === "--operaciones") options.operaciones = value.split(",").map((item) => item.trim());
      else if (arg === "--grupos") options.grupos = value.split(",").map((item) => item.trim());
      else if (arg === "--recursos") options.recursos = value.split(",").map((item) => item.trim());
      else if (arg === "--laminas") options.laminas = parseSlideNumbers(value);
      else if (arg === "--formato") {
        const normalized = value.trim().toLowerCase();
        if (normalized !== "pdf" && normalized !== "pptx" && normalized !== "ambos" && normalized !== "mp4" && normalized !== "webm" && normalized !== "gif") {
          throw Error("Formato inválido en --formato. Usa pdf, pptx, ambos, mp4, webm o gif.");
        }
        options.formato = normalized;
      } else if (arg === "--formato-imagen") {
        const normalized = value.trim().toLowerCase();
        if (normalized !== "png" && normalized !== "jpeg" && normalized !== "webp") {
          throw Error("Formato de imagen inválido en --formato-imagen. Usa png, jpeg o webp.");
        }
        options.formatoImagen = normalized;
      } else if (arg === "--animacion") {
        const normalized = value.trim().toLowerCase();
        if (normalized !== "mp4" && normalized !== "webm" && normalized !== "gif") {
          throw Error("Formato inválido en --animacion. Usa mp4, webm o gif.");
        }
        options.animacion = normalized;
      } else if (arg === "--fps") {
        if (!/^\d+$/.test(value.trim())) throw Error(`Valor inválido en --fps: ${value}`);
        options.fps = Number(value.trim());
      } else if (arg === "--lado-maximo") {
        if (!/^\d+$/.test(value.trim())) throw Error(`Valor inválido en --lado-maximo: ${value}`);
        options.ladoMaximo = Number(value.trim());
      } else if (arg === "--calidad-video") {
        options.calidadVideo = value.trim().toLowerCase();
      } else if (arg === "--avance-automatico") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0.5 || num > 30) {
          throw Error(`Valor inválido en --avance-automatico: ${value}. Usa un número entre 0.5 y 30.`);
        }
        options.avanceAutomatico = num;
      } else if (arg === "--velocidad") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0.5 || num > 2) {
          throw Error(`Valor inválido en --velocidad: ${value}. Usa un número entre 0.5 y 2.`);
        }
        options.velocidad = num;
      } else if (arg === "--audio") {
        options.audio = value.trim();
      } else if (arg === "--audio-preset") {
        options.audioPreset = value.trim().toLowerCase();
      } else if (arg === "--sfx") {
        options.sfx = value.trim().toLowerCase();
      } else if (arg === "--volumen-audio") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0 || num > 1) {
          throw Error(`Valor inválido en --volumen-audio: ${value}. Usa un número entre 0 y 1.`);
        }
        options.volumenAudio = num;
      } else if (arg === "--inicio-audio") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0 || num > 600) {
          throw Error(`Valor inválido en --inicio-audio: ${value}. Usa un número entre 0 y 600.`);
        }
        options.inicioAudio = num;
      } else if (arg === "--entrada-audio") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0 || num > 10) {
          throw Error(`Valor inválido en --entrada-audio: ${value}. Usa un número entre 0 y 10.`);
        }
        options.entradaAudio = num;
      } else if (arg === "--desvanecido-audio") {
        const num = Number(value.trim());
        if (!Number.isFinite(num) || num < 0 || num > 10) {
          throw Error(`Valor inválido en --desvanecido-audio: ${value}. Usa un número entre 0 y 10.`);
        }
        options.desvanecidoAudio = num;
      } else if (arg === "--titulo") options.titulo = value.trim();
      else if (arg === "--salida") options.salida = value.trim();
      else if (arg === "--calidad") {
        if (!/^\d+$/.test(value.trim())) throw Error(`Valor inválido en --calidad: ${value}`);
        options.calidad = Number(value.trim());
      } else if (arg === "--imagen-pptx") options.imagenPptx = value.trim().toLowerCase();
      // Conserva el casing original de transiciones camelCase (`slideUp`, `zoomOut`, `fadeBlack`); `resolvePptxTransition` normaliza.
      else if (arg === "--transicion") options.transicion = value.trim();
      else if (arg === "--orden") options.orden = value.trim().toLowerCase();
      else if (arg === "--imagen") options.imagenes.push(value);
      else options.recurso = value;
      index += 1;
    } else if (arg.startsWith("--")) throw Error(help);
    else positional.push(arg);
  }
  return { positional, options };
}

/**
 * Imprime el JSON resultante. Si trae miniatura (`preview`) o storyboard de animación (`motionStoryboard`),
 * guarda los PNG en una carpeta temporal y entrega sus rutas (`vista` / `vistaAnimacion`) en lugar de base64.
 */
async function printResult(data) {
  if (!data || typeof data !== "object") {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  const hasPreview = typeof data.preview === "string";
  const hasStoryboard = typeof data.motionStoryboard === "string";
  if (!hasPreview && !hasStoryboard) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), "qroma-vista-"));
  const { preview, motionStoryboard, ...rest } = data;
  const extra = {};
  if (hasPreview) {
    const vista = join(dir, "vista.png");
    await writeFile(vista, Buffer.from(preview, "base64"));
    extra.vista = vista;
  }
  if (hasStoryboard) {
    const vistaAnimacion = join(dir, "storyboard.png");
    await writeFile(vistaAnimacion, Buffer.from(motionStoryboard, "base64"));
    extra.vistaAnimacion = vistaAnimacion;
  }
  console.log(JSON.stringify({ ...rest, ...extra }, null, 2));
}

/** Lee las opciones de la consola y entrega el resultado como JSON para que otro programa pueda usarlo. */
async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === "--help") {
    console.log(help);
    return;
  }
  const { positional, options } = readArgs(rest);
  if ((options.parte || options.partes || options.recursos || options.categoria || options.buscar || options.limite !== undefined || options.operaciones || options.grupos) && command !== "catalogo") throw Error(help);
  if ((options.soloAvisos || options.sinPaleta || options.vistaAnimacion) && command !== "medir") throw Error(help);
  if (options.actualizar && command !== "componer") throw Error(help);
  if (options.laminas && command !== "medir" && command !== "componer") throw Error(help);
  if (options.formato && command !== "componer" && command !== "presentar") throw Error(help);
  if (options.formatoImagen && command !== "componer") throw Error(help);
  if (options.animacion && command !== "componer") throw Error(help);
  if ((options.fps !== undefined || options.ladoMaximo !== undefined || options.calidadVideo !== undefined || options.porLamina) && command !== "componer" && command !== "presentar") throw Error(help);
  const audioOptions = cliAudioOptions(options);
  if (hasMotionAudioOptions(audioOptions) && command !== "componer" && command !== "presentar") throw Error(help);
  if ((options.calidad !== undefined || options.imagenPptx || options.transicion) && command !== "componer" && command !== "presentar") throw Error(help);
  if ((options.titulo || options.salida || options.orden || options.avanceAutomatico !== undefined) && command !== "presentar") throw Error(help);
  if (options.velocidad !== undefined && command !== "presentar" && command !== "componer") throw Error(help);
  if (options.imagenes.length && command !== "medir" && command !== "componer") throw Error(help);
  if (options.compacto && command !== "medir" && command !== "catalogo") throw Error(help);
  // Medir y componer leen la misma receta. El directorio de salida solo aplica a la exportación.
  if (command === "catalogo" && positional.length <= 1) {
    if ((options.recurso || options.recursos || options.parte || options.partes || options.categoria || options.buscar || options.limite !== undefined || options.operaciones || options.grupos || options.compacto) && positional.length) throw Error(help);
    if (options.recursos && (options.recurso || options.parte || options.partes || options.categoria || options.buscar || options.limite !== undefined || options.operaciones || options.grupos || options.compacto)) throw Error(help);
    if (options.compacto && options.recurso) throw Error(help);
    if (options.parte && (options.partes || options.recurso)) throw Error(help);
    if (options.vista && !options.recurso && !options.recursos) throw Error(help);
    await printResult(await readCatalog({
      id: positional[0], resource: options.recurso, resources: options.recursos,
      part: options.parte, parts: options.partes, category: options.categoria, query: options.buscar,
      limit: options.limite, operations: options.operaciones, groups: options.grupos,
      compact: options.compacto, includePreview: options.vista,
    }));
  } else if (command === "abrir" && positional.length === 1 && !options.vista && !options.recurso && !options.recursos) {
    console.log(JSON.stringify(await inspectQromaFile(positional[0]), null, 2));
  } else if (command === "medir" && positional.length === 0 && options.imagenes.length > 0 && !options.recurso) {
    if (options.compacto || options.soloAvisos || options.sinPaleta || options.laminas || options.vistaAnimacion) throw Error(help);
    const images = await readLocalImages(parseCliImageEntries(options.imagenes));
    await printResult(await inspectLocalImages(images, { includePreview: options.vista }));
  } else if (command === "medir" && positional.length === 1 && !options.recurso) {
    const { data: recipe, isSeries } = await readRecipeFile(positional[0]);
    if (options.laminas && !isSeries) throw Error("Usa --laminas solo con un archivo de serie.");
    const images = options.imagenes.length ? await readLocalImages(parseCliImageEntries(options.imagenes)) : undefined;
    // Un archivo con arreglo `slides` se mide como serie usando el mismo motor que el MCP (con hoja de contacto si se pide --vista).
    if (isSeries) {
      await printResult(await readSeriesMeasurement(recipe, {
        includePreview: options.vista, includeMotionStoryboard: options.vistaAnimacion, images,
        compact: options.compacto, warningsOnly: options.soloAvisos, slides: options.laminas, noPalette: options.sinPaleta,
      }));
    } else {
      await printResult(await readMeasurement(recipe, {
        includePreview: options.vista, includeMotionStoryboard: options.vistaAnimacion, images,
        compact: options.compacto, warningsOnly: options.soloAvisos, noPalette: options.sinPaleta,
      }));
    }
  } else if (command === "componer" && positional.length >= 1 && positional.length <= 2 && !options.vista && !options.recurso) {
    if (options.actualizar && !positional[1]) throw Error("Usa --actualizar junto con un directorio de salida existente.");
    const { data: recipe, isSeries } = await readRecipeFile(positional[0]);
    if (options.laminas && !isSeries) throw Error("Usa --laminas solo con un archivo de serie.");
    if (options.formato && !isSeries) throw Error("Usa --formato solo con un archivo de serie.");
    if (options.porLamina && !isSeries) throw Error("Usa --por-lamina solo con un archivo de serie.");
    if (options.formato === "mp4" || options.formato === "webm" || options.formato === "gif") {
      throw Error("En componer usa --animacion mp4|webm|gif en lugar de --formato.");
    }
    if (options.imagenPptx && !options.formato) {
      throw Error("Usa --imagen-pptx junto con --formato.");
    }
    if (options.transicion && !options.formato && !(options.animacion && isSeries)) {
      throw Error("Usa --transicion junto con --formato o --animacion en una serie.");
    }
    if ((options.fps !== undefined || options.ladoMaximo !== undefined || options.porLamina) && !options.animacion) {
      throw Error("Usa --fps, --lado-maximo y --por-lamina junto con --animacion.");
    }
    if (options.calidadVideo !== undefined && options.animacion !== "mp4" && options.animacion !== "webm") {
      throw Error("Usa --calidad-video solo junto con --animacion mp4 o webm.");
    }
    if (options.velocidad !== undefined) {
      throw Error("Usa --velocidad solo con presentar --formato mp4|webm|gif (en recetas fija motion.speed).");
    }
    if (hasMotionAudioOptions(audioOptions) && options.animacion !== "mp4" && options.animacion !== "webm") {
      throw Error("Usa --audio, --audio-preset, --sfx, --volumen-audio, --inicio-audio, --entrada-audio, --desvanecido-audio y --sin-bucle-audio solo junto con --animacion mp4 o webm.");
    }
    const imageUsesQuality = options.formatoImagen === "jpeg" || options.formatoImagen === "webp";
    if (options.calidad !== undefined && !options.formato && !imageUsesQuality) {
      throw Error("Usa --calidad junto con --formato-imagen (jpeg o webp) o con --formato.");
    }
    const images = options.imagenes.length ? await readLocalImages(parseCliImageEntries(options.imagenes)) : undefined;
    const composed = isSeries
      ? await composeSeriesWithDeck(recipe, {
          output: positional[1],
          update: options.actualizar,
          images,
          slides: options.laminas,
          deckFormat: options.formato,
          quality: options.calidad,
          pptxImageFormat: options.imagenPptx,
          transition: options.transicion,
          imageFormat: options.formatoImagen,
          motionFormat: options.animacion,
          motionFps: options.fps,
          motionMaxDimension: options.ladoMaximo,
          motionVideoQuality: options.calidadVideo,
          motionPerSlide: options.porLamina,
          ...audioOptions,
        })
      : await writeComposition(recipe, {
          output: positional[1],
          update: options.actualizar,
          images,
          imageFormat: options.formatoImagen,
          quality: options.calidad,
          motionFormat: options.animacion,
          motionFps: options.fps,
          motionMaxDimension: options.ladoMaximo,
          motionVideoQuality: options.calidadVideo,
          motionPerSlide: options.porLamina,
          ...audioOptions,
        });
    console.log(JSON.stringify(composed, null, 2));
  } else if (command === "presentar" && positional.length >= 1 && !options.vista && !options.recurso) {
    if (!options.formato) throw Error("Indica --formato pdf, pptx, ambos, mp4, webm o gif.");
    const commonOptions = {
      format: options.formato,
      title: options.titulo,
      output: options.salida,
      quality: options.calidad,
      pptxImageFormat: options.imagenPptx,
      transition: options.transicion,
      fps: options.fps,
      maxDimension: options.ladoMaximo,
      videoQuality: options.calidadVideo,
      autoAdvanceSeconds: options.avanceAutomatico,
      speedMultiplier: options.velocidad,
      perSlide: options.porLamina,
      ...audioOptions,
      order: options.orden ?? "auto",
    };
    let result;
    if (positional.length === 1 && (await stat(positional[0]).catch(() => null))?.isDirectory()) {
      result = await exportDeckFromQromaFiles({ directory: positional[0], ...commonOptions });
    } else {
      result = await exportDeckFromQromaFiles({ files: positional, ...commonOptions });
    }
    console.log(JSON.stringify(result, null, 2));
  } else {
    throw Error(help);
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
