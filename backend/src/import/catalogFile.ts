import {
  draftProductFromFile,
  MAX_CATALOG_DESCRIPTION_LENGTH,
  MAX_CATALOG_PRICE,
  MAX_CATALOG_TEXT_LENGTH,
  readOptionalCatalogText,
  readRequiredCatalogText,
  type DraftItem,
  type FieldCheck,
  type FileProductInput,
} from '../domain/catalogItem.ts';
import type { CatalogCurrency } from '../domain/catalogPrice.ts';

/**
 * The check of a catalog file exported by catalog-lab, before anything is written (business-catalog spec,
 * "Catalog file" and "All or nothing for catalogs"). Pure: it takes the file's text. The rules of each product
 * are those of `catalogItem.ts`, shared with the admin's product route (add-catalog-api design D-5).
 */

export const SOURCE_KINDS = ['pdf', 'image', 'text'] as const;
export const CATALOG_CURRENCIES = ['COP', 'EUR'] as const;
export const MAX_CATALOG_PRODUCTS = 300;
const MAX_RECORD_TEXT_LENGTH = 100;
const SHA256 = /^[0-9a-f]{64}$/;

export type SourceKind = (typeof SOURCE_KINDS)[number];

/** What a valid file gives: the values of its import record, its currency, and its products under review. */
export interface CatalogFile {
  model: string;
  promptVersion: string;
  sourceKind: SourceKind;
  sourceSha256: string;
  currency: CatalogCurrency;
  /** In file order, at positions 0, 1, 2, ..., none excluded or edited yet. */
  products: DraftItem[];
}

/** One broken rule. It names the place, never the value, since the menu belongs to its owner. */
export interface CatalogFileProblem {
  /** The product's position in the file, from 0, as the draft and the admin routes number it; `null` for the rest. */
  position: number | null;
  field: string;
  rule: string;
}

export type CatalogFileCheck = { valid: true; file: CatalogFile } | { valid: false; problems: CatalogFileProblem[] };

const FILE_FIELDS = ['model', 'promptVersion', 'source', 'extraction'];
const SOURCE_FIELDS = ['kind', 'sha256'];
const EXTRACTION_FIELDS = ['isMenu', 'currency', 'categories'];
const CATEGORY_FIELDS = ['name', 'products'];
const PRODUCT_FIELDS = ['name', 'variant', 'priceText', 'price', 'description'];

const TEXT_RULE = `text of 1 to ${MAX_CATALOG_TEXT_LENGTH} characters`;
const PRODUCT_RULES: Record<string, string> = {
  name: `must be ${TEXT_RULE}`,
  variant: `must be null or ${TEXT_RULE}`,
  priceText: `must be null or ${TEXT_RULE}`,
  price: `must be null or a number from 0 to ${MAX_CATALOG_PRICE} with at most two decimals`,
  description: `must be null or text of 1 to ${MAX_CATALOG_DESCRIPTION_LENGTH} characters`,
};

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A trimmed text that is one of `values`. */
function readOneOf<T extends string>(values: readonly T[], value: unknown): FieldCheck<T> {
  const text = typeof value === 'string' ? value.trim() : undefined;
  return (values as readonly (string | undefined)[]).includes(text) ? { valid: true, value: text as T } : { valid: false };
}

/** Collects every problem of the file, in the order the file is read. */
class ProblemList {
  readonly problems: CatalogFileProblem[] = [];

  add(position: number | null, field: string, rule: string): void {
    this.problems.push({ position, field, rule });
  }

  /** Reports unknown and missing fields, and returns the fields that are present, so each is checked once. */
  checkFields(object: JsonObject, expected: string[], position: number | null, prefix: string): Set<string> {
    for (const key of Object.keys(object)) {
      if (!expected.includes(key)) {
        this.add(position, `${prefix}${key}`, 'is not a known field');
      }
    }
    const present = new Set<string>();
    for (const key of expected) {
      if (Object.hasOwn(object, key)) {
        present.add(key);
      } else {
        this.add(position, `${prefix}${key}`, 'is missing');
      }
    }
    return present;
  }

  /** Reads a present field, and records `rule` when it is invalid. A missing field was already reported. */
  read<T>(present: Set<string>, key: string, field: string, rule: string, check: () => FieldCheck<T>): FieldCheck<T> {
    if (!present.has(key)) {
      return { valid: false };
    }
    const result = check();
    if (!result.valid) {
      this.add(null, field, rule);
    }
    return result;
  }
}

interface SourceCheck {
  kind: FieldCheck<SourceKind>;
  sha256: FieldCheck<string>;
}

const NO_SOURCE: SourceCheck = { kind: { valid: false }, sha256: { valid: false } };

function checkSource(list: ProblemList, value: unknown): SourceCheck {
  if (!isObject(value)) {
    list.add(null, 'source', 'must be an object');
    return NO_SOURCE;
  }
  const present = list.checkFields(value, SOURCE_FIELDS, null, 'source.');
  return {
    kind: list.read(present, 'kind', 'source.kind', `must be one of ${SOURCE_KINDS.join(', ')}`, () =>
      readOneOf(SOURCE_KINDS, value.kind),
    ),
    sha256: list.read(present, 'sha256', 'source.sha256', 'must be 64 lowercase hexadecimal characters', () => {
      const text = typeof value.sha256 === 'string' ? value.sha256.trim() : '';
      return SHA256.test(text) ? { valid: true, value: text } : { valid: false };
    }),
  };
}

/** Checks the categories and their products, and returns the valid products, numbered in file order. */
function checkCategories(list: ProblemList, categories: unknown[]): DraftItem[] {
  const products: DraftItem[] = [];
  let position = 0;
  categories.forEach((category, index) => {
    const prefix = `extraction.categories[${index}]`;
    if (!isObject(category)) {
      list.add(null, prefix, 'must be an object');
      return;
    }
    const present = list.checkFields(category, CATEGORY_FIELDS, null, `${prefix}.`);
    const name = list.read(present, 'name', `${prefix}.name`, `must be null or ${TEXT_RULE}`, () =>
      readOptionalCatalogText(category.name, MAX_CATALOG_TEXT_LENGTH),
    );
    if (!present.has('products')) {
      return;
    }
    if (!Array.isArray(category.products)) {
      list.add(null, `${prefix}.products`, 'must be a list');
      return;
    }
    for (const entry of category.products as unknown[]) {
      const product = checkProduct(list, entry, position, name.valid ? name.value : null);
      if (product !== undefined) {
        products.push(product);
      }
      position += 1;
    }
  });
  if (position < 1 || position > MAX_CATALOG_PRODUCTS) {
    list.add(null, 'extraction.categories', `must hold 1 to ${MAX_CATALOG_PRODUCTS} products in total`);
  }
  return products;
}

function checkProduct(list: ProblemList, value: unknown, position: number, category: string | null): DraftItem | undefined {
  if (!isObject(value)) {
    list.add(position, 'product', 'must be an object');
    return undefined;
  }
  const present = list.checkFields(value, PRODUCT_FIELDS, position, '');
  const result = draftProductFromFile(category, value as unknown as FileProductInput);
  if (!result.valid) {
    for (const field of result.fields) {
      if (present.has(field)) {
        list.add(position, field, PRODUCT_RULES[field] ?? 'is invalid');
      }
    }
    return undefined;
  }
  return { ...result.product, position, excluded: false, edited: false };
}

/** Checks the whole file. Every problem is listed, so one run shows everything to fix. */
export function checkCatalogFile(text: string): CatalogFileCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { valid: false, problems: [{ position: null, field: 'file', rule: 'must be valid JSON' }] };
  }
  if (!isObject(parsed)) {
    return { valid: false, problems: [{ position: null, field: 'file', rule: 'must be a JSON object' }] };
  }

  const list = new ProblemList();
  const present = list.checkFields(parsed, FILE_FIELDS, null, '');
  const recordTextRule = `must be text of 1 to ${MAX_RECORD_TEXT_LENGTH} characters`;
  const model = list.read(present, 'model', 'model', recordTextRule, () =>
    readRequiredCatalogText(parsed.model, MAX_RECORD_TEXT_LENGTH),
  );
  const promptVersion = list.read(present, 'promptVersion', 'promptVersion', recordTextRule, () =>
    readRequiredCatalogText(parsed.promptVersion, MAX_RECORD_TEXT_LENGTH),
  );
  const source = present.has('source') ? checkSource(list, parsed.source) : NO_SOURCE;

  let currency: FieldCheck<CatalogCurrency> = { valid: false };
  let products: DraftItem[] = [];
  if (present.has('extraction')) {
    const extraction = parsed.extraction;
    if (!isObject(extraction)) {
      list.add(null, 'extraction', 'must be an object');
    } else {
      const fields = list.checkFields(extraction, EXTRACTION_FIELDS, null, 'extraction.');
      list.read(fields, 'isMenu', 'extraction.isMenu', 'must be true: the model found no menu in the file', () =>
        extraction.isMenu === true ? { valid: true, value: true } : { valid: false },
      );
      currency = list.read(fields, 'currency', 'extraction.currency', `must be one of ${CATALOG_CURRENCIES.join(', ')}`, () =>
        readOneOf(CATALOG_CURRENCIES, extraction.currency),
      );
      if (fields.has('categories')) {
        if (Array.isArray(extraction.categories)) {
          products = checkCategories(list, extraction.categories as unknown[]);
        } else {
          list.add(null, 'extraction.categories', 'must be a list');
        }
      }
    }
  }

  if (
    list.problems.length > 0 ||
    !model.valid ||
    !promptVersion.valid ||
    !source.kind.valid ||
    !source.sha256.valid ||
    !currency.valid
  ) {
    return { valid: false, problems: list.problems };
  }
  return {
    valid: true,
    file: {
      model: model.value,
      promptVersion: promptVersion.value,
      sourceKind: source.kind.value,
      sourceSha256: source.sha256.value,
      currency: currency.value,
      products,
    },
  };
}

/** One line per problem, for the command's output. It never holds a value of the file. */
export function formatCatalogProblem(problem: CatalogFileProblem): string {
  const place = problem.position === null ? 'File' : `Product at position ${problem.position}`;
  return `${place}, ${problem.field}: ${problem.rule}`;
}
