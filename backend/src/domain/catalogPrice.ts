/**
 * Reads the amount of a menu's price text in Colombian pesos or euros, with no model (business-catalog spec,
 * "Reading a price text"). Ported from catalog-lab/src/catalog_lab/prices.py (add-catalog-api design D-4); the
 * tests carry the PRICE ids of catalog-lab/SPEC.md, so a rule changed there can be found here (risk R-1).
 *
 * The extractor returns a number and the text it came from. Reading the text again catches a conversion
 * mistake ("12 mil" returned as 12). It cannot catch a misread image, where the text is wrong too (risk R-4).
 *
 * Two differences between Python's regular expressions and JavaScript's (risk R-2):
 * - Python's `\b` counts accented letters as word characters, and JavaScript's does not, even with the `u`
 *   flag. The word boundaries here use Unicode letters and numbers, as Python's do, so "ágratis" is not free.
 * - Python's `\d` reads any decimal digit, such as "１２". Here only 0 to 9 are digits, so a text with other
 *   digits gives no amount: its price is then `unverified`, and a person checks it.
 */

export type CatalogCurrency = 'COP' | 'EUR';

const WORD_CHARACTER = String.raw`[\p{L}\p{N}_]`;
/** Python's `\b` before a word that starts with a letter. */
const WORD_START = `(?<!${WORD_CHARACTER})`;
/** Python's `\b` after a word that ends with a letter. */
const WORD_END = `(?!${WORD_CHARACTER})`;

// "2x20.000", "2 x $20.000", "2 por 20.000", "2 en 20.000": the price is what follows.
const MULTI_BUY = /^\s*(\d+)\s*(?:x|por|en)\s*[$€]?\s*(?=\d)/iu;
const AMOUNTS = new RegExp(String.raw`(\d[\d.,'’]*)\s*(mil${WORD_END}|k${WORD_END})?`, 'giu');
const FREE = new RegExp(String.raw`${WORD_START}(?:gratis|sin costo|free)${WORD_END}`, 'iu');
// What can stand next to an amount without changing it. Anything else ("desde", "millón", "-") is a doubt.
const HARMLESS = new RegExp(
  String.raw`^\s*\+|[$€\s.]|c/u|${WORD_START}(?:a|cop|eur|euros?|pesos?|cada uno|por persona)${WORD_END}`,
  'giu',
);
const GROUPED = /^\d{1,3}(?:[.,'’]\d{3})+$/u;
const GROUPED_WITH_CENTS = /^(\d{1,3}(?:([.,])\d{3})+)(?!\2)[.,](\d{2})$/u;
const DECIMAL = /^\d+(?:[.,]\d{1,2})?$/u;
const TRAILING_SEPARATORS = /[.,'’]+$/u;

/**
 * The amount of a price text in the catalog's currency, or `null` when the text does not hold exactly one
 * clear amount, or holds a word or sign that is not known to be harmless. Free is `0`.
 *
 * A bare number under 1000 in pesos means thousands: "12" is 12000 (PRICE-4). In euros, a number is never
 * read as thousands (PRICE-5).
 */
export function readPriceText(text: string, currency: CatalogCurrency): number | null {
  const multiBuy = MULTI_BUY.exec(text);
  const rest = text.replace(MULTI_BUY, '');
  const amounts = [...rest.matchAll(AMOUNTS)];
  if (amounts.length === 0 && FREE.test(rest)) {
    return 0;
  }
  const [amount] = amounts;
  if (amounts.length !== 1 || amount === undefined || rest.replace(AMOUNTS, '#').replace(HARMLESS, '') !== '#') {
    return null;
  }
  const number = (amount[1] ?? '').replace(TRAILING_SEPARATORS, '');
  const unit = amount[2] ?? '';
  // "2x1" and "3x2" are offers, not prices (PRICE-11).
  if (multiBuy !== null && unit === '' && /^\d+$/u.test(number) && Number(number) <= Number(multiBuy[1])) {
    return null;
  }
  return currency === 'COP' ? readPesos(number, unit) : readEuros(number, unit);
}

/**
 * Whether a price is possible but should be looked at again (business-catalog spec, "Price doubts",
 * `unlikely`): in pesos, above 0 and under 1000, or with decimals; in euros, above 500. As in catalog-lab, a
 * euro price with more than two decimals is unlikely too, although the field rules never let one be stored.
 */
export function isUnlikelyPrice(price: number, currency: CatalogCurrency): boolean {
  if (currency === 'COP') {
    return (price > 0 && price < 1000) || !Number.isInteger(price);
  }
  return price > 500 || Math.round(price * 100) / 100 !== price;
}

function readPesos(number: string, unit: string): number | null {
  const withCents = GROUPED_WITH_CENTS.exec(number);
  if (withCents !== null) {
    return unit === '' ? digitsOf(withCents[1] ?? '') : null;
  }
  if (GROUPED.test(number)) {
    return unit === '' ? digitsOf(number) : null;
  }
  if (!DECIMAL.test(number)) {
    return null;
  }
  const value = Number(number.replaceAll(',', '.'));
  const short = unit !== '' || value < 1000;
  if (!short && !Number.isInteger(value)) {
    return null;
  }
  // The number has at most two decimals, so `value * 1000` is never halfway between two whole numbers, and
  // Math.round gives what Python's round-half-to-even gives.
  return short ? Math.round(value * 1000) : value;
}

function readEuros(number: string, unit: string): number | null {
  if (unit !== '') {
    return null;
  }
  const withCents = GROUPED_WITH_CENTS.exec(number);
  if (withCents !== null) {
    return digitsOf(withCents[1] ?? '') + Number(withCents[3]) / 100;
  }
  if (GROUPED.test(number)) {
    return digitsOf(number);
  }
  return DECIMAL.test(number) ? Number(number.replaceAll(',', '.')) : null;
}

function digitsOf(number: string): number {
  return Number(number.replace(/\D/gu, ''));
}
