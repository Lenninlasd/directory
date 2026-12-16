// Stock photos that stand in for the business's own. Files and credits: public/product-photos/.
// The first pattern that matches the product's name wins; a product with no match has no photo, as will happen
// in a real catalog.
const PHOTOS: readonly [pattern: RegExp, file: string][] = [
  [/helado.*(chocolate|milo|cookies|macadamia)/, 'chocolate-ice-cream'],
  [/helado.*(maracu|mango|limon|mora|lulo)/, 'fruit-sorbet'],
  [/helado/, 'ice-cream'],
  [/napoleon/, 'napoleon'],
  [/selva negra/, 'black-forest'],
  [/red velvet/, 'red-velvet'],
  [/tiramisu/, 'tiramisu'],
  [/tarta de queso|cheesecake/, 'cheesecake'],
  [/pionono|brazo/, 'swiss-roll'],
  [/mousse|maracuya/, 'passion-mousse'],
  [/tres leches/, 'tres-leches'],
  [/zanahoria/, 'carrot-cake'],
  [/alfajor/, 'alfajor'],
  [/brookie|bruky|brownie/, 'brownie'],
  [/galleta/, 'cookies'],
  [/merengu/, 'meringue'],
  [/magdalena|muffin/, 'muffin'],
  [/^pan\b|almojabana|croissant|rosquita/, 'sweet-bread'],
  [/postre|copa|cremoso|cuchareable|tentacion/, 'dessert-cup'],
  [/ingles|melocoton|fresa|manjar/, 'fruit-cake'],
  [/choco|fantasia|moka/, 'chocolate-cake'],
  [/pudin|caserita|ponque|torta|vainilla/, 'sponge-cake'],
  [/pepsi|colombiana/, 'cola'],
  [/^hit |jugo/, 'juice'],
  [/^vela/, 'candle'],
];

/** The address of a product's photo, or `null` when it has none. */
export function productPhoto(productName: string): string | null {
  const name = productName.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const file = PHOTOS.find(([pattern]) => pattern.test(name))?.[1];
  return file === undefined ? null : `/product-photos/${file}.jpg`;
}
