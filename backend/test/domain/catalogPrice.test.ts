import { describe, expect, it } from 'vitest';
import { isUnlikelyPrice, readPriceText, type CatalogCurrency } from '../../src/domain/catalogPrice.ts';

// The price rules of catalog-lab/src/catalog_lab/prices.py, ported (add-catalog-api design D-4).
// The cases come from the business-catalog spec and from catalog-lab/tests/test_prices.py, named with
// the PRICE ids of catalog-lab/SPEC.md, so a rule changed there can be found here (risks R-1 and R-2).
// Every expected value was checked against the Python module on 2026-12-02.

type Row = [text: string, currency: CatalogCurrency, amount: number | null];

function rows(currency: CatalogCurrency, cases: Record<string, number | null>): Row[] {
  return Object.entries(cases).map(([text, amount]) => [text, currency, amount]);
}

function inBothCurrencies(cases: Record<string, number | null>): Row[] {
  return [...rows('COP', cases), ...rows('EUR', cases)];
}

describe('business-catalog spec, "Reading a price text"', () => {
  describe('scenario "Price texts and their amounts"', () => {
    it.each<Row>([
      ...rows('COP', { '12.000': 12000, '12,000': 12000, '12000': 12000, '12 mil': 12000, '12k': 12000, '12.000,00': 12000 }),
      ...rows('COP', { '12,5 mil': 12500, '12.5k': 12500 }),
      ...rows('COP', { '1.250.000': 1250000, "1'250.000": 1250000 }),
      ...rows('COP', { '12': 12000, '12.5': 12500 }),
      ...rows('EUR', { '9.50': 9.5, '9,5 €': 9.5, '1.200,50': 1200.5 }),
      ...rows('COP', { '2x20.000': 20000, '2 por 20 mil': 20000, '2 en 20k': 20000 }),
      ...inBothCurrencies({ gratis: 0, 'sin costo': 0, '0': 0 }),
      ...inBothCurrencies({ '$ 12.000 c/u': 12000, '12.000 pesos': 12000, '+ 2.000': 2000 }),
      ['9 € por persona', 'COP', 9000],
      ['9 € por persona', 'EUR', 9],
    ])('reads %j in %s as %j', (text, currency, amount) => {
      expect(readPriceText(text, currency)).toBe(amount);
    });
  });

  describe('scenario "Texts with no clear amount"', () => {
    it.each<Row>(
      inBothCurrencies({
        '': null,
        '12.000 - 15.000': null,
        'desde 12.000': null,
        'hasta 9 €': null,
        'un millón': null,
        '2x1': null,
        '3x2': null,
      }),
    )('reads no amount from %j in %s', (text, currency, amount) => {
      expect(readPriceText(text, currency)).toBe(amount);
    });
  });
});

describe('catalog-lab cases of prices.py', () => {
  function checkEach(name: string, cases: Row[]): void {
    describe(name, () => {
      it.each<Row>(cases)('reads %j in %s as %j', (text, currency, amount) => {
        expect(readPriceText(text, currency)).toBe(amount);
      });
    });
  }

  checkEach(
    'PRICE-1 to PRICE-3 (test_clear_prices)',
    rows('COP', {
      '12.000': 12000,
      '$12.000': 12000,
      '$ 12,000 c/u': 12000,
      '12000': 12000,
      '1.200': 1200,
      '12 mil': 12000,
      '12mil': 12000,
      '12k': 12000,
      '12K': 12000,
      '12,5 mil': 12500,
      '12.5k': 12500,
      '45 mil pesos': 45000,
      '1.250.000': 1250000,
      "1'250.000": 1250000,
      '12.000,00': 12000,
      '$12,000.00': 12000,
      '12.000.': 12000,
    }),
  );

  checkEach(
    'PRICE-4 (test_short_pesos_are_thousands)',
    rows('COP', { '12': 12000, 'a 5': 5000, '$99': 99000, '$300': 300000, '12.5': 12500, '8,5': 8500 }),
  );

  checkEach(
    'PRICE-5 (test_euros_have_decimals_and_are_never_thousands)',
    rows('EUR', {
      '9.50': 9.5,
      '9,50 €': 9.5,
      '€2,5': 2.5,
      '12': 12,
      '99 €': 99,
      '0,10': 0.1,
      '+1,00 €': 1,
      '150': 150,
      '1.200,50 €': 1200.5,
      '1.200': 1200,
      '2 x 9,90 €': 9.9,
    }),
  );

  checkEach(
    'PRICE-6 (test_multi_buy_reads_the_total)',
    rows('COP', { '2x20.000': 20000, '2 x $20.000': 20000, '2 por 20 mil': 20000, '2 en 20k': 20000 }),
  );

  checkEach('PRICE-7 (test_doubtful_text_is_none)', [
    ...rows('COP', { '10.000 - 15.000': null, 'x6 28.000': null, '12.000 mil': null, '1500.5': null }),
    ...rows('EUR', { '9 - 12 €': null, '12k': null, '12 mil': null, '1.2.3': null }),
  ]);

  checkEach(
    'PRICE-8 (test_free_is_zero_and_no_price_is_none)',
    inBothCurrencies({ Gratis: 0, 'toppings GRATIS': 0, 'sin costo': 0, '0': 0, '': null, 'precio por encargo': null }),
  );

  checkEach('PRICE-9 (test_words_or_signs_that_could_change_the_amount_are_none)', [
    ...rows('COP', {
      'desde 20.000': null,
      'Desde $20': null,
      'a partir de 20.000': null,
      'hasta 20.000': null,
      '12 mil quinientos': null,
      '1 millón': null,
      '1.5 millones': null,
      '-5.000': null,
      '20.000+': null,
      'aprox 20.000': null,
    }),
    ...rows('EUR', { 'desde 9,50': null, '-5': null }),
  ]);

  checkEach('PRICE-10 (test_words_and_signs_that_do_not_change_the_amount_are_ignored)', [
    ...rows('COP', {
      '20.000 pesos': 20000,
      'COP 12.000': 12000,
      'COP12.000': 12000,
      '8.000 por persona': 8000,
      '$5.000 cada uno': 5000,
      '+5.000': 5000,
    }),
    ...rows('EUR', { '9,50 euros': 9.5, 'EUR 9,50': 9.5 }),
  ]);

  checkEach(
    'PRICE-11 (test_an_offer_is_not_a_multi_buy_price)',
    rows('COP', { '2x1': null, '3x2': null, '2 por 1': null, '2x20': 20000, '2x2k': 2000 }),
  );
});

describe('risk R-2: where JavaScript and Python regular expressions differ', () => {
  it.each<Row>([
    ['ágratis', 'COP', null],
    ['gratisñ', 'EUR', null],
    ['sin costoé', 'COP', null],
  ])('treats an accented letter as part of a word, as Python does: %j in %s', (text, currency, amount) => {
    expect(readPriceText(text, currency)).toBe(amount);
  });

  it('reads no amount from digits other than 0 to 9, which Python would read', () => {
    expect(readPriceText('１２.０００', 'COP')).toBeNull();
  });
});

describe('isUnlikelyPrice (catalog-lab test_implausible, SCORE-7)', () => {
  it.each<[price: number, currency: CatalogCurrency, unlikely: boolean]>([
    [0, 'COP', false],
    [500, 'COP', true],
    [1000, 'COP', false],
    [9.5, 'COP', true],
    [0, 'EUR', false],
    [0.1, 'EUR', false],
    [9.55, 'EUR', false],
    [9.555, 'EUR', true],
    [501, 'EUR', true],
  ])('%d %s is unlikely: %s', (price, currency, unlikely) => {
    expect(isUnlikelyPrice(price, currency)).toBe(unlikely);
  });

  it('follows the spec\'s "unlikely" rule at its edges', () => {
    expect(isUnlikelyPrice(999, 'COP')).toBe(true);
    expect(isUnlikelyPrice(12000.5, 'COP')).toBe(true);
    expect(isUnlikelyPrice(500, 'EUR')).toBe(false);
    expect(isUnlikelyPrice(500.01, 'EUR')).toBe(true);
  });
});
