// All Spanish UI text (spec 001 plan D-5, spec 003 section 6). Wording and characters must match the specs exactly.

/** "1 producto" / "{n} productos": the store page header and the order announcement (directory spec, "Store page text"). */
function productCount(count: number): string {
  return `${count} ${count === 1 ? 'producto' : 'productos'}`;
}

/** "a la 1:00 p. m." / "a las 2:00 p. m.": the time of the open status (directory spec, "Store open status"). */
function atTime(time: string): string {
  return `${time.startsWith('1:') ? 'a la' : 'a las'} ${time}`;
}

export const strings = {
  loading: 'Cargando…',
  loadError: 'No pudimos cargar los negocios. Inténtalo de nuevo.',
  retry: 'Reintentar',
  empty: 'Aún no hay negocios disponibles',
  inStore: 'En tienda',
  deliveryOnly: 'Solo domicilios',
  whatsappGreeting:'Hola, te encontré en el directorio de Alameda del Río',
  whatsappButtonLabel: (businessName: string): string => `Contactar a ${businessName} por WhatsApp`,

  directoryTitle: 'Negocios en Alameda del Río',
  /** Shown instead of the example questions while the system asks for reduced motion. */
  searchPlaceholder: 'Buscar negocios o categorías',
  /** Questions for the assistant, typed one after another in the search field's placeholder. */
  searchExamples: [
    '¿Quién vende pizza hawaiana?',
    '¿Qué barbería está abierta ahora?',
    '¿Dónde hay comida rápida?',
    '¿Quién corta la barba más barato?',
  ],
  searchLabel: 'Buscar negocios',
  clearSearchLabel: 'Borrar búsqueda',
  categoryFilterLabel: 'Categorías',
  allCategories: 'Todos',
  featuredTitle: 'Visítalos en su tienda',
  featuredSubtitle: 'Negocios con local físico',
  allBusinessesTitle: 'Todos los negocios',
  resultCount: (count: number): string => `${count} ${count === 1 ? 'negocio' : 'negocios'}`,
  noResultsTitle: 'No encontramos negocios',
  noResultsHint: 'Prueba con otra búsqueda o categoría.',
  /** Title of the full list while searching. */
  resultsTitle: 'Resultados',
  viewDetailsLabel: (businessName: string): string => `Ver detalles de ${businessName}`,
  closeDialogLabel: 'Cerrar',
  locationLabel: 'Ubicación',
  dialogWhatsappButtonText: 'Escribir por WhatsApp',
  noWhatsapp: 'Este negocio no tiene WhatsApp registrado',

  // Directory-assistant spec, "Assistant text".
  /** Accessible name of the section, which shows no title. */
  assistantLabel: 'Asistente',
  /** Before a run starts. */
  assistantInvitation: 'Buscar con el asistente ↵',
  /** What the assistant is doing while no text has arrived. */
  assistantActivities: {
    searching: 'Buscando en el directorio…',
    checking_hours: 'Revisando horarios…',
    reading_business: 'Revisando los datos del negocio…',
  },
  /** Above the results, with the retrieved businesses in them. */
  assistantFallback: 'El asistente no está disponible en este momento. Estos negocios pueden servirte:',
  assistantError: 'No pudimos consultar al asistente. Presiona Enter o Buscar para intentarlo de nuevo.',
  /** The cited product on a tile. `price` comes from the price format of "Store page prices". */
  assistantProduct: (product: string, price: string): string => `${product} · ${price}`,

  // Directory spec, "Interface text" and "Opening hours display" (add-business-hours-and-website).
  openingHoursLabel: 'Horario',
  websiteLabel: 'Página web',
  /** Monday to Sunday, in the order of `dayOfWeek` 1 to 7. */
  dayNames: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
  closedDay: 'Cerrado',
  beforeNoon: 'a. m.',
  afterNoon: 'p. m.',
  /** Joins two days or several ranges: "Sábado y domingo". */
  and: 'y',
  /** Joins the first and last day of a group: "Lunes a viernes". */
  through: 'a',

  // Directory spec, "Interface text" (import-businesses).
  mapsLinkText: 'Ver en Google Maps',
  instagramLabel: 'Instagram',
  showMoreDescription: 'Ver más',
  showLessDescription: 'Ver menos',

  // Business-editing spec, "Editing interface text" (edit-opening-hours-with-natural-language). Admin mode only.
  editOpeningHours: 'Editar con IA',
  noOpeningHours: 'Sin horario registrado',
  openingHoursRequestLabel: '¿Qué cambia en el horario?',
  openingHoursRequestPlaceholder: 'Ej.: de lunes a viernes de 8 a. m. a 6 p. m., o el sábado cerramos a las 2 p. m.',
  /** Accessible name of the panel's close button. Enter sends the request, so there is no send button. */
  cancel: 'Cancelar',
  interpreting: 'Interpretando…',
  proposalTitle: 'Nuevo horario',
  /** `days` comes from `formatDayList`, for example "lunes, miércoles y sábado". */
  changedDays: (days: string): string => `Días con cambios: ${days}`,
  noChanges: 'No hay cambios en el horario.',
  save: 'Guardar',
  saving: 'Guardando…',
  saved: 'Horario actualizado',
  notUnderstood: 'No entendí el cambio. Intenta escribirlo de otra forma.',
  interpretationError: 'No pudimos procesar el cambio. Inténtalo de nuevo.',
  saveError: 'No pudimos guardar el horario. Inténtalo de nuevo.',
  /** Title of the key dialog and accessible name of its field. */
  adminKeyLabel: 'Clave de administrador',
  adminKeyContinue: 'Continuar',
  wrongAdminKey: 'Clave incorrecta',
  // Business-editing spec, "Editing interface text" (add-product-photos): the photo control of the store page.
  // `name` is the product's name without its variant.
  /** The square of a product without a photo. */
  addPhoto: 'Agregar foto',
  addPhotoLabel: (name: string): string => `Agregar foto de ${name}`,
  changePhotoLabel: (name: string): string => `Cambiar foto de ${name}`,
  uploadingPhoto: 'Subiendo…',
  /** Announced to assistive technology once a photo is saved. */
  photoSaved: 'Foto guardada',
  unreadablePhoto: 'No pudimos leer esta imagen. Prueba con otra.',
  photoUploadError: 'No pudimos guardar la foto. Inténtalo de nuevo.',

  // Directory spec, "Store page text" (add-store-page). "Cargando…" and "Reintentar" are shared with the directory.
  // The tiles that open a store page.
  catalogBadge: 'Catálogo',
  viewCatalogLabel: (businessName: string): string => `Ver catálogo de ${businessName}`,
  // Top bar, header, and summary.
  backToDirectory: 'Volver al directorio',
  storePageTitle: (businessName: string): string => `${businessName} · Directorio de Alameda del Río`,
  onlineOrders: 'Pedidos en línea',
  storeIntro: 'Elige con calma, arma tu pedido y envíalo por WhatsApp.',
  productCount,
  /** Only for two sections or more: a single section shows no count. */
  sectionCount: (count: number): string => `${count} categorías`,
  /** By the catalog's currency code. */
  pricesIn: { COP: 'Precios en pesos colombianos', EUR: 'Precios en euros' },
  /** Name of the summary region and text of its button. */
  businessInfo: 'Información del negocio',
  /** `hours` comes from the one-day format of "Opening hours display", or is "Cerrado". */
  todayHours: (hours: string): string => `Hoy · ${hours}`,
  /** The description buttons of the store page, shorter than the dialog's "Ver más" and "Ver menos". */
  showMore: 'Más',
  showLess: 'Menos',
  // Category list and bar, and the catalog.
  menuHeading: 'Menú',
  categoryBarLabel: 'Categorías del catálogo',
  /** The section of the products with no category. */
  otherSection: 'Otros',
  /** A price of 0. */
  free: 'Gratis',
  /** A product with no price and no price note, and the total when no product of the order has a price. */
  priceOnRequest: 'Precio a consultar',
  /** `product` is the product title: the name followed by the variant. */
  addUnitLabel: (product: string): string => `Agregar ${product}`,
  removeUnitLabel: (product: string): string => `Quitar uno: ${product}`,
  // Product photos and the product dialog (add-product-photos). `name` is the product's name without its variant.
  /** The text of the button that adds, in the product dialog; its accessible name is `addUnitLabel`. */
  addUnit: 'Agregar',
  viewPhotoLabel: (name: string): string => `Ver foto de ${name}`,
  /** The text alternative of the large photo of the product dialog. */
  photoAlt: (name: string): string => `Foto de ${name}`,
  // Order panel, side panel, and the bar at the bottom.
  /** Heading of the panel, name of the order column region and of the side panel. */
  orderTitle: 'Tu pedido',
  clearOrder: 'Vaciar',
  closeOrder: 'Cerrar pedido',
  /** Also the status message once the order is empty (design D-22). */
  emptyOrderTitle: 'Aún no has elegido nada.',
  emptyOrderHint: 'Toca + en cualquier producto para empezar tu pedido.',
  removeLineLabel: (product: string): string => `Eliminar ${product} del pedido`,
  /** The amount of a line with no price. */
  lineOnRequest: 'A consultar',
  /** `price` comes from the price format of "Store page prices". */
  unitPrice: (price: string): string => `${price} c/u`,
  totalLabel: 'Total',
  sendOrder: 'Enviar pedido por WhatsApp',
  viewOrder: 'Ver pedido',
  /** The status message after each change of the order. `total` is the total on one line (design D-22). */
  orderAnnouncement: (count: number, total: string): string => `Tu pedido: ${productCount(count)}, ${total}`,
  // States of the store page.
  catalogLoadError: 'No pudimos cargar el catálogo. Inténtalo de nuevo.',
  storeNotFound: 'No encontramos este negocio',
  viewAllBusinesses: 'Ver todos los negocios',
  noCatalog: 'Este negocio aún no tiene catálogo.',

  // Directory spec, "Store open status" (add-store-open-status). The tile shows only the status word.
  openNow: 'Abierto',
  closedNow: 'Cerrado',
  closedForToday: 'Cerrado hoy',
  /** "Abierto · cierra a las 12:00 p. m.": `status` is one of the words above. */
  openStatusLine: (status: string, detail: string): string => `${status} · ${detail}`,
  /** `time` comes from the time format of "Opening hours display". */
  closesAt: (time: string): string => `cierra ${atTime(time)}`,
  /** `day` is `opensToday`, `opensTomorrow`, or `opensOnDay(...)`. */
  opensAt: (day: string, time: string): string => `abre ${day} ${atTime(time)}`,
  opensToday: 'hoy',
  opensTomorrow: 'mañana',
  /** `dayName` is a lowercase day name: "el lunes". */
  opensOnDay: (dayName: string): string => `el ${dayName}`,
  /** Above the disabled send button while the store is closed (directory spec, "Store page while closed"). */
  storeClosedNotice: 'La tienda está cerrada. Podrás enviar tu pedido cuando abra.',

  // Business-editing spec, "Closed today control" (add-store-open-status). Admin mode only; "Guardando…" is `saving`.
  receiveOrdersToday: 'Recibir pedidos hoy',
  /** The hint while the switch is on. */
  receiveOrdersByHours: 'Según el horario',
  /** The hint while the switch is off. */
  closedForTheDay: 'Cerrada por hoy',
  closedTodaySaved: 'Estado actualizado',
  closedTodayError: 'No pudimos cambiar el estado. Inténtalo de nuevo.',

  // Directory spec, "Store page order message": the lines of the WhatsApp message of an order.
  orderMessageGreeting: (businessName: string): string => `Hola, quiero hacer este pedido en *${businessName}*:`,
  orderMessageLine: (units: number, product: string, amount: string): string => `- ${units} × ${product}: ${amount}`,
  orderMessagePriceOnRequest: 'precio a consultar',
  orderMessageTotal: (total: string): string => `*Total: ${total}*`,
  /** After a total that leaves out products with no price, in the message and in the order panel. */
  orderPending: '+ lo que falta consultar',
} as const;
