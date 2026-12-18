import { describe, expect, it } from 'vitest';
import { strings } from '../src/strings.ts';

// Expected texts are written literally, so a wording change in strings.ts fails the test (spec 003 section 6).
describe('strings', () => {
  it('uses the singular and plural result count (AC-7.3)', () => {
    expect(strings.resultCount(1)).toBe('1 negocio');
    expect(strings.resultCount(4)).toBe('4 negocios');
    expect(strings.resultCount(0)).toBe('0 negocios');
  });

  it('names the tile button after the business (AC-5.7)', () => {
    expect(strings.viewDetailsLabel('Arepas La Mona')).toBe('Ver detalles de Arepas La Mona');
  });

  it('has the exact texts of spec 003 section 6', () => {
    expect(strings).toMatchObject({
      directoryTitle: 'Negocios en Alameda del Río',
      searchPlaceholder: 'Buscar negocios o categorías',
      searchLabel: 'Buscar negocios',
      clearSearchLabel: 'Borrar búsqueda',
      categoryFilterLabel: 'Categorías',
      allCategories: 'Todos',
      featuredTitle: 'Visítalos en su tienda',
      featuredSubtitle: 'Negocios con local físico',
      allBusinessesTitle: 'Todos los negocios',
      noResultsTitle: 'No encontramos negocios',
      noResultsHint: 'Prueba con otra búsqueda o categoría.',
      closeDialogLabel: 'Cerrar',
      locationLabel: 'Ubicación',
      dialogWhatsappButtonText: 'Escribir por WhatsApp',
      noWhatsapp: 'Este negocio no tiene WhatsApp registrado',
    });
  });

  it('has the exact example questions of the search field, in order (directory spec, "Interface text")', () => {
    expect(strings.searchExamples).toEqual([
      '¿Quién vende pizza hawaiana?',
      '¿Qué barbería está abierta ahora?',
      '¿Dónde hay comida rápida?',
      '¿Quién corta la barba más barato?',
    ]);
  });

  it('has the exact title of the full list while searching (directory spec, "Interface text")', () => {
    expect(strings.resultsTitle).toBe('Resultados');
  });

  it('has the exact texts of the assistant (directory-assistant spec, "Assistant text")', () => {
    expect(strings).toMatchObject({
      assistantLabel: 'Asistente',
      assistantInvitation: 'Buscar con el asistente ↵',
      assistantActivities: {
        searching: 'Buscando en el directorio…',
        checking_hours: 'Revisando horarios…',
        reading_business: 'Revisando los datos del negocio…',
      },
      assistantFallback: 'El asistente no está disponible en este momento. Estos negocios pueden servirte:',
      assistantError: 'No pudimos consultar al asistente. Presiona Enter o Buscar para intentarlo de nuevo.',
    });
    expect(strings.assistantProduct('Pizza hawaiana', 'Gratis')).toBe('Pizza hawaiana · Gratis');
  });

  it('has the exact texts of the opening hours and website rows (directory spec, "Interface text")', () => {
    expect(strings).toMatchObject({
      openingHoursLabel: 'Horario',
      websiteLabel: 'Página web',
      dayNames: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      closedDay: 'Cerrado',
    });
  });

  it('has the exact texts of the Maps link, the Instagram row, and the description button (directory spec, "Interface text")', () => {
    expect(strings).toMatchObject({
      mapsLinkText: 'Ver en Google Maps',
      instagramLabel: 'Instagram',
      showMoreDescription: 'Ver más',
      showLessDescription: 'Ver menos',
    });
  });

  it('has the exact texts of the editing interface (business-editing spec, "Editing interface text")', () => {
    expect(strings).toMatchObject({
      editOpeningHours: 'Editar con IA',
      noOpeningHours: 'Sin horario registrado',
      openingHoursRequestLabel: '¿Qué cambia en el horario?',
      openingHoursRequestPlaceholder: 'Ej.: de lunes a viernes de 8 a. m. a 6 p. m., o el sábado cerramos a las 2 p. m.',
      cancel: 'Cancelar',
      interpreting: 'Interpretando…',
      proposalTitle: 'Nuevo horario',
      noChanges: 'No hay cambios en el horario.',
      save: 'Guardar',
      saving: 'Guardando…',
      saved: 'Horario actualizado',
      notUnderstood: 'No entendí el cambio. Intenta escribirlo de otra forma.',
      interpretationError: 'No pudimos procesar el cambio. Inténtalo de nuevo.',
      saveError: 'No pudimos guardar el horario. Inténtalo de nuevo.',
      adminKeyLabel: 'Clave de administrador',
      adminKeyContinue: 'Continuar',
      wrongAdminKey: 'Clave incorrecta',
    });
  });

  it('has the exact texts of the photo control (business-editing spec, "Editing interface text")', () => {
    expect(strings).toMatchObject({
      addPhoto: 'Agregar foto',
      uploadingPhoto: 'Subiendo…',
      photoSaved: 'Foto guardada',
      unreadablePhoto: 'No pudimos leer esta imagen. Prueba con otra.',
      photoUploadError: 'No pudimos guardar la foto. Inténtalo de nuevo.',
    });
    expect(strings.addPhotoLabel('Napoleón')).toBe('Agregar foto de Napoleón');
    expect(strings.changePhotoLabel('Napoleón')).toBe('Cambiar foto de Napoleón');
  });

  it('has no text for a send button, since Enter sends the request (design D-20)', () => {
    expect(strings).not.toHaveProperty('reviewChange');
  });

  it('lists the changed days after "Días con cambios:"', () => {
    expect(strings.changedDays('lunes, miércoles y sábado')).toBe('Días con cambios: lunes, miércoles y sábado');
  });
});

// Directory spec, "Store page text", scenario "Wording table" (add-store-page), one row after another.
// "Cargando…" and "Reintentar" are the directory's texts, checked above through the shared keys.
describe('store page strings', () => {
  const NBSP = ' ';

  it('has the exact fixed texts of the wording table', () => {
    expect(strings).toMatchObject({
      backToDirectory: 'Volver al directorio',
      catalogBadge: 'Catálogo',
      onlineOrders: 'Pedidos en línea',
      storeIntro: 'Elige con calma, arma tu pedido y envíalo por WhatsApp.',
      businessInfo: 'Información del negocio',
      showMore: 'Más',
      showLess: 'Menos',
      menuHeading: 'Menú',
      categoryBarLabel: 'Categorías del catálogo',
      otherSection: 'Otros',
      free: 'Gratis',
      priceOnRequest: 'Precio a consultar',
      orderTitle: 'Tu pedido',
      clearOrder: 'Vaciar',
      closeOrder: 'Cerrar pedido',
      emptyOrderTitle: 'Aún no has elegido nada.',
      emptyOrderHint: 'Toca + en cualquier producto para empezar tu pedido.',
      lineOnRequest: 'A consultar',
      totalLabel: 'Total',
      orderPending: '+ lo que falta consultar',
      sendOrder: 'Enviar pedido por WhatsApp',
      viewOrder: 'Ver pedido',
      loading: 'Cargando…',
      retry: 'Reintentar',
      catalogLoadError: 'No pudimos cargar el catálogo. Inténtalo de nuevo.',
      storeNotFound: 'No encontramos este negocio',
      viewAllBusinesses: 'Ver todos los negocios',
      noCatalog: 'Este negocio aún no tiene catálogo.',
    });
  });

  it('names a tile that opens a store page and the browser title after the business', () => {
    expect(strings.viewCatalogLabel('Café del Río')).toBe('Ver catálogo de Café del Río');
    expect(strings.storePageTitle('Café del Río')).toBe('Café del Río · Directorio de Alameda del Río');
  });

  it('uses the singular and plural product count', () => {
    expect(strings.productCount(1)).toBe('1 producto');
    expect(strings.productCount(87)).toBe('87 productos');
  });

  it('counts the sections in plural, since a single section shows no count (scenario "One section")', () => {
    expect(strings.sectionCount(14)).toBe('14 categorías');
  });

  it('names the currency of the prices', () => {
    expect(strings.pricesIn).toEqual({ COP: 'Precios en pesos colombianos', EUR: 'Precios en euros' });
  });

  it('writes the hours of today, open or closed', () => {
    expect(strings.todayHours('8:00 a. m. – 2:00 p. m.')).toBe('Hoy · 8:00 a. m. – 2:00 p. m.');
    expect(strings.todayHours('Cerrado')).toBe('Hoy · Cerrado');
  });

  it('names the quantity controls and the remove button after the product', () => {
    expect(strings.addUnitLabel('Jugo natural Mora')).toBe('Agregar Jugo natural Mora');
    expect(strings.removeUnitLabel('Jugo natural Mora')).toBe('Quitar uno: Jugo natural Mora');
    expect(strings.removeLineLabel('Jugo natural Mora')).toBe('Eliminar Jugo natural Mora del pedido');
  });

  it('has the exact texts of the product photos and the product dialog (add-product-photos)', () => {
    expect(strings.addUnit).toBe('Agregar');
    expect(strings.viewPhotoLabel('Napoleón')).toBe('Ver foto de Napoleón');
    expect(strings.photoAlt('Napoleón')).toBe('Foto de Napoleón');
  });

  it('writes the unit price of a line', () => {
    expect(strings.unitPrice(`$${NBSP}8.000`)).toBe(`$${NBSP}8.000 c/u`);
  });

  // Once the order is empty, the status message is `emptyOrderTitle` (design D-22).
  it('announces the order with the singular or plural count and the total on one line', () => {
    expect(strings.orderAnnouncement(1, `$${NBSP}8.000`)).toBe(`Tu pedido: 1 producto, $${NBSP}8.000`);
    expect(strings.orderAnnouncement(3, `$${NBSP}16.000 + lo que falta consultar`)).toBe(
      `Tu pedido: 3 productos, $${NBSP}16.000 + lo que falta consultar`,
    );
  });

  it('has the exact texts of the closed today switch (business-editing spec, "Closed today control")', () => {
    expect(strings).toMatchObject({
      receiveOrdersToday: 'Recibir pedidos hoy',
      receiveOrdersByHours: 'Según el horario',
      closedForTheDay: 'Cerrada por hoy',
      saving: 'Guardando…',
      closedTodaySaved: 'Estado actualizado',
      closedTodayError: 'No pudimos cambiar el estado. Inténtalo de nuevo.',
    });
  });

  it('writes the lines of the order message (directory spec, "Store page order message")', () => {
    expect(strings.orderMessageGreeting('Panadería La Esquina')).toBe(
      'Hola, quiero hacer este pedido en *Panadería La Esquina*:',
    );
    expect(strings.orderMessageLine(2, 'Limonada', `$${NBSP}16.000`)).toBe(`- 2 × Limonada: $${NBSP}16.000`);
    expect(strings.orderMessagePriceOnRequest).toBe('precio a consultar');
    expect(strings.orderMessageTotal(`$${NBSP}16.000`)).toBe(`*Total: $${NBSP}16.000*`);
  });
});
