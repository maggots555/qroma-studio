type PhotoSample = { id: string; label: string; file: string };
type PhotoSampleGroup = { label: string; photos: readonly PhotoSample[] };

// Los grupos ordenan el selector del editor. Cada clave remite al archivo WebP de public/assets.
// Las imágenes de producto sirven para anuncios por familia; sus especificaciones van en capas de texto.
export const photoSampleGroups: readonly PhotoSampleGroup[] = [
  {
    label: "Equipo de cómputo",
    photos: [
      { id: "studio-laptop", label: "Laptop", file: "laptop.webp" },
      { id: "studio-mini-pc", label: "Mini PC", file: "mini-pc.webp" },
      { id: "studio-monitor", label: "Monitor", file: "monitor.webp" },
      { id: "studio-keyboard", label: "Teclado", file: "teclado.webp" },
      { id: "studio-ssd", label: "SSD externo", file: "ssd.webp" },
      { id: "studio-ssd-sata", label: "SSD interno SATA", file: "ssd-sata.webp" },
      { id: "studio-headphones", label: "Audífonos", file: "headphones.webp" },
    ],
  },
  {
    label: "Energía",
    photos: [
      { id: "studio-bateria-laptop", label: "Batería interna de laptop", file: "bateria-laptop.webp" },
      { id: "studio-cargador-laptop", label: "Cargador de laptop", file: "cargador-laptop.webp" },
      { id: "studio-cargador-punta-chica", label: "Cargador de punta chica", file: "cargador-punta-chica.webp" },
      { id: "studio-cargador-punta-grande", label: "Cargador de punta grande", file: "cargador-punta-grande.webp" },
      { id: "studio-cargador-usb-c", label: "Cargador USB-C", file: "cargador-usb-c.webp" },
      { id: "studio-cargador-universal", label: "Cargador universal", file: "cargador-universal.webp" },
      { id: "studio-cable-carga-usb", label: "Cable de carga USB-A a USB-C", file: "cable-carga-usb.webp" },
      { id: "studio-cable-dc-in", label: "Cable DC-in de laptop", file: "cable-dc-in.webp" },
      { id: "studio-fuente-poder-pc", label: "Fuente de poder ATX", file: "fuente-poder-pc.webp" },
    ],
  },
  {
    label: "Accesorios",
    photos: [
      { id: "studio-adaptador-usb", label: "Adaptador USB compacto", file: "adaptador-usb.webp" },
      { id: "studio-mochila-laptop", label: "Mochila para laptop", file: "mochila-laptop.webp" },
      { id: "studio-soporte-laptop", label: "Soporte de escritorio para laptop", file: "soporte-laptop.webp" },
      { id: "studio-camara-web", label: "Cámara web con clip", file: "camara-web.webp" },
      { id: "studio-carcasa-hdd", label: "Carcasa para HDD de 2.5 pulgadas", file: "carcasa-hdd.webp" },
      { id: "studio-convertidor-hdmi-vga", label: "Convertidor HDMI a VGA", file: "convertidor-hdmi-vga.webp" },
      { id: "studio-protector-espiral-usb", label: "Protectores espirales para cable USB", file: "protector-espiral-usb.webp" },
      { id: "studio-funda-tableta", label: "Funda tipo folio para tableta", file: "funda-tableta.webp" },
      { id: "studio-hdd-externo", label: "Disco duro externo portátil", file: "hdd-externo.webp" },
      { id: "studio-hub-usb-c", label: "Hub multipuerto USB-C", file: "hub-usb-c.webp" },
      { id: "studio-mouse", label: "Mouse inalámbrico", file: "mouse.webp" },
      { id: "studio-tapete-mouse-gamer", label: "Mouse pad gamer", file: "tapete-mouse-gamer.webp" },
      { id: "studio-tapete-antiestatico", label: "Tapete antiestático", file: "tapete-antiestatico.webp" },
      { id: "studio-memoria-usb", label: "Memoria USB-A", file: "memoria-usb.webp" },
    ],
  },
  {
    label: "Refacciones",
    photos: [
      { id: "studio-bisel-pantalla", label: "Bisel frontal de pantalla", file: "bisel-pantalla.webp" },
      { id: "studio-bisel-teclado", label: "Bisel de teclado de laptop", file: "bisel-teclado.webp" },
      { id: "studio-bisagras-laptop", label: "Par de bisagras de laptop", file: "bisagras-laptop.webp" },
      { id: "studio-bocina-laptop", label: "Bocinas internas de laptop", file: "bocina-laptop.webp" },
      { id: "studio-placa-encendido", label: "Placa de botón de encendido", file: "placa-encendido.webp" },
      { id: "studio-cubierta-inferior-laptop", label: "Cubierta inferior de laptop", file: "cubierta-inferior-laptop.webp" },
      { id: "studio-hdd-sata", label: "HDD interno SATA de 2.5 pulgadas", file: "hdd-sata.webp" },
      { id: "studio-soporte-ssd", label: "Soporte para SSD de 2.5 pulgadas", file: "soporte-ssd.webp" },
      { id: "studio-cable-pantalla-laptop", label: "Cable de video para laptop", file: "cable-pantalla-laptop.webp" },
      { id: "studio-tarjeta-hija-usb", label: "Tarjeta hija USB de laptop", file: "tarjeta-hija-usb.webp" },
      { id: "studio-disipador-laptop", label: "Disipador de laptop", file: "disipador-laptop.webp" },
      { id: "studio-ensamble-pantalla-laptop", label: "Ensamble de pantalla de laptop", file: "ensamble-pantalla-laptop.webp" },
      { id: "studio-panel-lcd-laptop", label: "Panel LCD de laptop", file: "panel-lcd-laptop.webp" },
      { id: "studio-panel-lcd-escritorio", label: "Panel LCD para monitor", file: "panel-lcd-escritorio.webp" },
      { id: "studio-tarjeta-madre-laptop", label: "Tarjeta madre de laptop", file: "tarjeta-madre-laptop.webp" },
      { id: "studio-reposamanos-laptop", label: "Reposamanos y cubierta superior", file: "reposamanos-laptop.webp" },
      { id: "studio-ram-sodimm", label: "Memoria RAM SO-DIMM", file: "ram-sodimm.webp" },
      { id: "studio-cubrebisagras-laptop", label: "Cubrebisagras de laptop", file: "cubrebisagras-laptop.webp" },
      { id: "studio-tarjeta-wifi", label: "Tarjeta Wi-Fi M.2", file: "tarjeta-wifi.webp" },
      { id: "studio-tapa-pantalla-laptop", label: "Tapa trasera de pantalla de laptop", file: "tapa-pantalla-laptop.webp" },
      { id: "studio-tornillos-laptop", label: "Tornillos de laptop", file: "tornillos-laptop.webp" },
      { id: "studio-trackpad-laptop", label: "Trackpad de laptop", file: "trackpad-laptop.webp" },
      { id: "studio-unidad-optica-laptop", label: "Unidad óptica DVD de laptop", file: "unidad-optica-laptop.webp" },
      { id: "studio-ventilador-laptop", label: "Ventilador de laptop", file: "ventilador-laptop.webp" },
    ],
  },
  // Estas fotos ya tienen fondo transparente para superponerlas en anuncios de servicio técnico.
  {
    label: "Pantallas dañadas",
    photos: [
      { id: "studio-laptop-pantalla-rota", label: "Laptop con pantalla rota", file: "laptop-pantalla-rota.webp" },
      { id: "studio-monitor-pantalla-rota", label: "Monitor con pantalla rota", file: "monitor-pantalla-rota.webp" },
      { id: "studio-panel-lcd-laptop-estrellado", label: "Panel LCD de laptop estrellado", file: "panel-lcd-laptop-estrellado.webp" },
    ],
  },
  {
    label: "Humedad y corrosión",
    photos: [
      { id: "studio-laptop-mojada", label: "Laptop mojada", file: "laptop-mojada.webp" },
      { id: "studio-tarjeta-madre-mojada", label: "Tarjeta madre mojada", file: "tarjeta-madre-mojada.webp" },
      { id: "studio-teclado-mojado", label: "Teclado de laptop mojado", file: "teclado-mojado.webp" },
      { id: "studio-puerto-usb-corroido", label: "Puertos USB corroídos", file: "puerto-usb-corroido.webp" },
    ],
  },
  {
    label: "Polvo y desgaste",
    photos: [
      { id: "studio-laptop-polvo-interno", label: "Laptop con polvo en el interior", file: "laptop-polvo-interno.webp" },
      { id: "studio-ventilador-sucio", label: "Ventilador de laptop con pelusa", file: "ventilador-sucio.webp" },
      { id: "studio-bateria-hinchada", label: "Batería de laptop hinchada", file: "bateria-hinchada.webp" },
    ],
  },
  {
    label: "Personas y manos",
    photos: [
      { id: "studio-tecnica-diagnostico", label: "Técnica revisando una tarjeta", file: "tecnica-diagnostico.webp" },
      { id: "studio-tecnico-laptop", label: "Técnico con laptop", file: "tecnico-laptop.webp" },
      { id: "studio-cliente-laptop", label: "Clienta revisando su laptop", file: "cliente-laptop.webp" },
      { id: "studio-mano-destornillador", label: "Mano con desarmador de precisión", file: "mano-destornillador.webp" },
      { id: "studio-manos-instalando-ram", label: "Manos sosteniendo una memoria RAM", file: "manos-instalando-ram.webp" },
    ],
  },
  // Estos recortes transparentes van al final del catálogo para conservar las opciones de los formularios de cómputo.
  {
    label: "Memes y reacciones",
    photos: [
      { id: "studio-gato-sorprendido", label: "Gato sorprendido", file: "coleccion/gato-sorprendido.webp" },
      { id: "studio-perrito-mirada-lateral", label: "Perrito de reojo", file: "coleccion/perrito-mirada-lateral.webp" },
      { id: "studio-hamster-dramatico", label: "Hámster dramático", file: "coleccion/hamster-dramatico.webp" },
      { id: "studio-gato-gritando", label: "Gato gritando", file: "coleccion/gato-gritando.webp" },
      { id: "studio-zarigueya-en-panico", label: "Tlacuache en pánico", file: "coleccion/zarigueya-en-panico.webp" },
      { id: "studio-rana-confundida", label: "Rana confundida", file: "coleccion/rana-confundida.webp" },
      { id: "studio-mapache-sospechoso", label: "Mapache desconfiado", file: "coleccion/mapache-sospechoso.webp" },
      { id: "studio-capibara-tranquilo", label: "Capibara en calma", file: "coleccion/capibara-tranquilo.webp" },
      // Estas poses recrean reacciones conocidas. El título ayuda a encontrarlas y el texto del meme se puede poner en otra capa.
      { id: "studio-gato-habia-ponido", label: "Gato «Yo lo había ponido aquí»", file: "coleccion/gato-habia-ponido.webp" },
      { id: "studio-gato-ensalada", label: "Gato con ensalada", file: "coleccion/gato-ensalada.webp" },
      { id: "studio-gato-grunon", label: "Gato gruñón", file: "coleccion/gato-grunon.webp" },
      { id: "studio-gato-platano", label: "Gato plátano llorando", file: "coleccion/gato-platano.webp" },
      { id: "studio-shiba-apenado", label: "Shiba apenado", file: "coleccion/shiba-apenado.webp" },
      { id: "studio-foca-incomoda", label: "Foca incómoda", file: "coleccion/foca-incomoda.webp" },
      { id: "studio-bull-terrier-mirada", label: "Bull terrier de mirada fija", file: "coleccion/bull-terrier-mirada.webp" },
      { id: "studio-cabra-trabalenguas", label: "Cabra parlanchina", file: "coleccion/cabra-trabalenguas.webp" },
    ],
  },
  // El personaje se repite con distintos gestos para que los stickers se puedan combinar en un mismo meme.
  {
    label: "Garabatos de reacción",
    photos: [
      { id: "studio-garabato-ok", label: "Garabato de acuerdo", file: "coleccion/garabato-ok.webp" },
      { id: "studio-garabato-llanto", label: "Garabato llorando", file: "coleccion/garabato-llanto.webp" },
      { id: "studio-garabato-amor", label: "Garabato con corazón", file: "coleccion/garabato-amor.webp" },
      { id: "studio-garabato-orgullo", label: "Garabato orgulloso", file: "coleccion/garabato-orgullo.webp" },
      { id: "studio-garabato-flor", label: "Garabato con flor", file: "coleccion/garabato-flor.webp" },
      { id: "studio-garabato-angelito", label: "Garabato angelito", file: "coleccion/garabato-angelito.webp" },
      { id: "studio-garabato-carcajada", label: "Garabato a carcajadas", file: "coleccion/garabato-carcajada.webp" },
      { id: "studio-garabato-susto", label: "Garabato asustado", file: "coleccion/garabato-susto.webp" },
      { id: "studio-garabato-confundido", label: "Garabato confundido", file: "coleccion/garabato-confundido.webp" },
      { id: "studio-garabato-festejo", label: "Garabato celebrando", file: "coleccion/garabato-festejo.webp" },
      { id: "studio-garabato-cafecito", label: "Garabato con cafecito", file: "coleccion/garabato-cafecito.webp" },
      { id: "studio-garabato-sueno", label: "Garabato dormido", file: "coleccion/garabato-sueno.webp" },
    ],
  },
  {
    label: "Comercio y eventos",
    photos: [
      { id: "studio-caja-envio", label: "Caja de envío", file: "coleccion/caja-envio.webp" },
      { id: "studio-bolsa-compras", label: "Bolsa de compras", file: "coleccion/bolsa-compras.webp" },
      { id: "studio-regalo-liston", label: "Regalo con listón", file: "coleccion/regalo-liston.webp" },
      { id: "studio-megafono", label: "Megáfono", file: "coleccion/megafono.webp" },
      { id: "studio-microfono", label: "Micrófono de pie", file: "coleccion/microfono.webp" },
      { id: "studio-reloj-despertador", label: "Reloj despertador", file: "coleccion/reloj-despertador.webp" },
      { id: "studio-taza-cafe", label: "Taza de café", file: "coleccion/taza-cafe.webp" },
      { id: "studio-planta-maceta", label: "Planta en maceta", file: "coleccion/planta-maceta.webp" },
    ],
  },
  {
    label: "Detalles para collage",
    photos: [
      { id: "studio-papel-rasgado", label: "Papel rasgado", file: "coleccion/papel-rasgado.webp" },
      { id: "studio-marco-instantaneo", label: "Marco de foto instantánea", file: "coleccion/marco-instantaneo.webp" },
      { id: "studio-cinta-adhesiva", label: "Cinta de papel índigo", file: "coleccion/cinta-adhesiva.webp" },
      { id: "studio-confeti", label: "Confeti de papel", file: "coleccion/confeti.webp" },
    ],
  },
];

// El MCP y la exportación leen la misma lista, sin depender del orden visual del selector.
export const photoSamples = photoSampleGroups.flatMap(({ photos }) => photos);
