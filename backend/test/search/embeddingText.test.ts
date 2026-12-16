import { describe, expect, it } from 'vitest';
import {
  BUSINESS_TEXT_FIELDS,
  businessEmbeddingText,
  PRODUCT_TEXT_FIELDS,
  productEmbeddingText,
} from '../../src/search/embeddingText.ts';

// semantic-search spec, "Embedded text"; add-directory-assistant design D-2.
describe('businessEmbeddingText', () => {
  it('holds the name, category, and description, one per line (scenario "A business")', () => {
    const text = businessEmbeddingText({
      name: 'Panadería La Esquina',
      category: 'Panadería',
      description: 'Pan artesanal y tortas por encargo.',
    });

    expect(text).toBe('Panadería La Esquina\nPanadería\nPan artesanal y tortas por encargo.');
  });

  it('skips an empty or blank description', () => {
    expect(businessEmbeddingText({ name: 'Ferretería El Tornillo', category: 'Ferretería', description: null })).toBe(
      'Ferretería El Tornillo\nFerretería',
    );
    expect(businessEmbeddingText({ name: 'Ferretería El Tornillo', category: 'Ferretería', description: '  ' })).toBe(
      'Ferretería El Tornillo\nFerretería',
    );
  });

  // Scenario "Private fields": a full row may be passed, and only the listed fields are read.
  it('never holds the location summary, a contact field, or a private field', () => {
    const row = {
      name: 'Panadería La Esquina',
      category: 'Panadería',
      description: 'Pan artesanal.',
      locationSummary: 'Manzana 7, local 3',
      whatsappNumber: '573001234567',
      latitude: 10.9878,
      longitude: -74.7889,
      sourceType: 'storefront',
      activityScore: 87,
      adminNotes: 'Nota interna',
    };

    const text = businessEmbeddingText(row);

    for (const hidden of ['Manzana 7', '573001234567', '10.9878', '-74.7889', 'storefront', '87', 'Nota interna']) {
      expect(text).not.toContain(hidden);
    }
  });

  // The word search of task 1.3 concatenates the same columns (design D-2).
  it('reads exactly the fields of BUSINESS_TEXT_FIELDS, in their order', () => {
    expect(BUSINESS_TEXT_FIELDS).toEqual(['name', 'category', 'description']);
    const marked = Object.fromEntries(BUSINESS_TEXT_FIELDS.map((field) => [field, `<${field}>`]));

    expect(businessEmbeddingText(marked as Record<(typeof BUSINESS_TEXT_FIELDS)[number], string>)).toBe(
      BUSINESS_TEXT_FIELDS.map((field) => `<${field}>`).join('\n'),
    );
  });
});

describe('productEmbeddingText', () => {
  it('holds the category, name, and variant, and skips the missing description (scenario "A product")', () => {
    const text = productEmbeddingText({
      category: 'Pizzas',
      name: 'Pizza hawaiana',
      variant: 'Mediana',
      description: null,
    });

    expect(text).toBe('Pizzas\nPizza hawaiana\nMediana');
  });

  it('holds the description when there is one, and skips an empty category and variant', () => {
    expect(
      productEmbeddingText({ category: null, name: 'Café con leche', variant: '', description: 'Con leche entera.' }),
    ).toBe('Café con leche\nCon leche entera.');
  });

  it('never holds a price, a price note, or a currency', () => {
    const row = {
      category: 'Pizzas',
      name: 'Pizza hawaiana',
      variant: 'Mediana',
      description: null,
      price: '32000.00',
      priceNote: 'Precio especial',
      currency: 'COP',
    };

    const text = productEmbeddingText(row);

    for (const hidden of ['32000', 'Precio especial', 'COP']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('reads exactly the fields of PRODUCT_TEXT_FIELDS, in their order', () => {
    expect(PRODUCT_TEXT_FIELDS).toEqual(['category', 'name', 'variant', 'description']);
    const marked = Object.fromEntries(PRODUCT_TEXT_FIELDS.map((field) => [field, `<${field}>`]));

    expect(productEmbeddingText(marked as Record<(typeof PRODUCT_TEXT_FIELDS)[number], string>)).toBe(
      PRODUCT_TEXT_FIELDS.map((field) => `<${field}>`).join('\n'),
    );
  });
});
