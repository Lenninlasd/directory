import { readFileSync } from 'node:fs';
import type { AssistantDependencies, AssistantEvent } from '../assistant/assistantService.ts';
import type { ToolCall } from '../assistant/assistantTools.ts';
import type { RunCounts } from '../assistant/runLog.ts';
import type { BusinessRow } from '../domain/business.ts';
import type { OpeningHoursRange } from '../domain/openingHours.ts';
import type { BusinessMatch, ProductMatch, SearchInput } from '../repositories/hybridSearchRepository.ts';
import { businessEmbeddingText, productEmbeddingText } from '../search/embeddingText.ts';
import { MIN_SIMILARITY } from '../search/searchSettings.ts';

/**
 * The eval of the assistant (add-directory-assistant design D-32): its invented directory, the search over it in
 * memory, and the score of a case. The script `backend/scripts/evalAssistant.ts` calls Claude and Voyage AI, and no
 * test does.
 */

/** The time of every run: Monday 2026-12-07 at 12:30 in Colombia. */
export const EVAL_NOW = new Date('2026-12-07T17:30:00Z');

export type EvalProduct = Omit<ProductMatch, 'business'>;

export interface EvalBusiness
  extends Pick<
    BusinessRow,
    'id' | 'name' | 'category' | 'locationSummary' | 'hasPhysicalStore' | 'description' | 'closedOn'
  > {
  openingHours: OpeningHoursRange[];
  products: EvalProduct[];
}

/** What a right answer does. */
export interface ExpectedAnswer {
  /** The tools it calls, in order, as `toolLabel` names them: any one of these lists. */
  tools: string[][];
  /** The ids of the businesses it cites. */
  cites: string[];
  /** The ids of those that it may cite too. */
  mayCite?: string[];
  /** A regular expression that its text must match, such as a price or an hour. */
  text?: string;
}

export interface AssistantCase {
  kind: string;
  question: string;
  expected: ExpectedAnswer;
}

export interface RetrievalCase {
  question: string;
  /** The ids of the businesses and products that the minimum similarity must let through. All the others must not. */
  related: string[];
}

export interface EvalCases {
  assistant: AssistantCase[];
  retrieval: RetrievalCase[];
}

function readEvalFile(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../../eval/assistant/${name}`, import.meta.url), 'utf8'));
}

/** Reads `directory.json`, which `test/eval/assistantEval.test.ts` checks. */
export function loadEvalDirectory(): EvalBusiness[] {
  return readEvalFile('directory.json') as EvalBusiness[];
}

/** Reads `cases.json`, which `test/eval/assistantEval.test.ts` checks. */
export function loadEvalCases(): EvalCases {
  return readEvalFile('cases.json') as EvalCases;
}

/** A business or a product as the search sees it. */
export interface SearchableRow {
  id: string;
  text: string;
  embedding: readonly number[];
}

/** The id and the text to embed of every business and product. */
export function embeddedRows(directory: readonly EvalBusiness[]): Omit<SearchableRow, 'embedding'>[] {
  return directory.flatMap((business) => [
    { id: business.id, text: businessEmbeddingText(business) },
    ...business.products.map((product) => ({ id: product.id, text: productEmbeddingText(product) })),
  ]);
}

/** Without accents, case, or outer spaces, as the database compares words and categories. */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

// PostgreSQL's Spanish configuration leaves these out too.
const COMMON_WORDS = new Set(
  'a al algo con cual cuanto de del donde el en es esta este la las lo los mas me mi no o para por que quien se su un una y'.split(' '),
);

function wordsOf(text: string): Set<string> {
  return new Set(
    normalize(text)
      .split(/[^a-z0-9]+/)
      .filter((word) => word !== '' && !COMMON_WORDS.has(word)),
  );
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  const dot = (a: readonly number[], b: readonly number[]) =>
    a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
  return dot(left, right) / Math.sqrt(dot(left, left) * dot(right, right));
}

/** The place, from 1, of the first 50 rows that reach the minimum score. */
function placesOf(
  rows: readonly SearchableRow[],
  minimum: number,
  scoreOf: (row: SearchableRow) => number,
): Map<string, number> {
  const ranked = rows
    .map((row) => ({ id: row.id, score: scoreOf(row) }))
    .filter(({ score }) => score >= minimum)
    .sort((left, right) => right.score - left.score)
    .slice(0, 50);
  return new Map(ranked.map(({ id }, index) => [id, index + 1]));
}

/** The ids of the related rows, most related first: the hybrid search of `hybridSearchRepository.ts`, in memory. */
export function rankRows(rows: readonly SearchableRow[], { text, embedding }: SearchInput): string[] {
  const questionWords = wordsOf(text);
  const byMeaning = placesOf(rows, MIN_SIMILARITY, (row) => cosineSimilarity(row.embedding, embedding));
  const byWords = placesOf(rows, 1, (row) => [...wordsOf(row.text)].filter((word) => questionWords.has(word)).length);
  const scoreOf = (id: string) =>
    [byMeaning, byWords].reduce((score, places) => score + 1 / (60 + (places.get(id) ?? Infinity)), 0);
  return [...new Set([...byMeaning.keys(), ...byWords.keys()])].sort((left, right) => scoreOf(right) - scoreOf(left));
}

function toMatch({ products: _products, openingHours, ...business }: EvalBusiness): BusinessMatch {
  return { ...business, openingHours: JSON.stringify(openingHours) };
}

function toRow(business: EvalBusiness): BusinessRow {
  return {
    ...toMatch(business),
    whatsappNumber: null,
    createdAt: EVAL_NOW,
    websiteUrl: null,
    mapsUrl: null,
    instagramUrl: null,
    hasCatalog: business.products.length > 0,
    storeName: null,
  };
}

/** Prices in pesos first, and then from the lowest. */
function compareByPrice(left: ProductMatch, right: ProductMatch): number {
  return (
    Number(right.currency === 'COP') - Number(left.currency === 'COP') || (left.price ?? 0) - (right.price ?? 0)
  );
}

/** What a run reads from the database, over the invented directory. `embeddings` has one for each row, by its id. */
export function createEvalSearch(
  directory: readonly EvalBusiness[],
  embeddings: ReadonlyMap<string, readonly number[]>,
): Pick<
  AssistantDependencies,
  'searchBusinesses' | 'searchProducts' | 'listBusinesses' | 'findBusiness' | 'findCardRows'
> {
  const rows = embeddedRows(directory).map((row) => ({ ...row, embedding: embeddings.get(row.id) ?? [] }));

  /** Those of `items` related to the input, most related first. */
  function related<Item extends { id: string }>(items: readonly Item[], input: SearchInput): Item[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const ids = rankRows(
      rows.filter(({ id }) => byId.has(id)),
      input,
    );
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  const inCategory = (category: string) =>
    directory.filter((business) => category.trim() === '' || normalize(business.category) === normalize(category));
  const products = directory.flatMap((business) =>
    business.products.map((product): ProductMatch => ({ ...product, business: toMatch(business) })),
  );

  return {
    searchBusinesses: async ({ category, ...input }) => related(inCategory(category).map(toMatch), input),
    searchProducts: async ({ order, ...input }) => {
      const found = related(products, input);
      return order === 'price' ? found.filter(({ price }) => price !== null).sort(compareByPrice) : found;
    },
    listBusinesses: async (category) => inCategory(category).map(toRow),
    findBusiness: async (id) => directory.filter((business) => business.id === id).map(toRow)[0] ?? null,
    findCardRows: async (ids) => directory.filter(({ id }) => ids.includes(id)).map(toRow),
  };
}

/** The name of a tool call in a case, with what matters of its input. */
export function toolLabel({ name, input }: ToolCall): string {
  const { openNow, order } = input as { openNow?: unknown; order?: unknown };
  return `${name}${openNow === true ? ':openNow' : ''}${order === 'price' ? ':price' : ''}`;
}

/** What a run did. */
export interface ActualAnswer {
  /** Its final event. */
  outcome: AssistantEvent['type'];
  tools: readonly string[];
  cites: readonly string[];
  text: string;
}

/** What is wrong with an answer, in a few words each. An empty list passes. */
export function scoreCase(expected: ExpectedAnswer, actual: ActualAnswer): string[] {
  const allowed = [...expected.cites, ...(expected.mayCite ?? [])];
  const missing = expected.cites.filter((id) => !actual.cites.includes(id));
  const unexpected = actual.cites.filter((id) => !allowed.includes(id));
  const checks: [passes: boolean, problem: string][] = [
    [actual.outcome === 'answer', `ended as ${actual.outcome}`],
    [
      expected.tools.some((tools) => tools.join() === actual.tools.join()),
      `called ${actual.tools.join(', ') || 'no tool'}; expected ${expected.tools.map((tools) => tools.join(', ') || 'no tool').join(' / ')}`,
    ],
    [missing.length === 0, `does not cite ${missing.join(', ')}`],
    [unexpected.length === 0, `should not cite ${unexpected.join(', ')}`],
    [new RegExp(expected.text ?? '', 'isu').test(actual.text), `its text does not match /${expected.text}/`],
  ];
  return checks.flatMap(([passes, problem]) => (passes ? [] : [problem]));
}

export interface Similarity {
  id: string;
  similarity: number;
}

/** The two rows that the minimum similarity must separate, for one question. `null` when there is no such row. */
export function findLimits(
  rows: readonly SearchableRow[],
  related: readonly string[],
  question: readonly number[],
): { lowestRelated: Similarity | null; highestOther: Similarity | null } {
  const similarities = rows
    .map(({ id, embedding }) => ({ id, similarity: cosineSimilarity(embedding, question) }))
    .sort((left, right) => right.similarity - left.similarity);
  return {
    lowestRelated: similarities.findLast(({ id }) => related.includes(id)) ?? null,
    highestOther: similarities.find(({ id }) => !related.includes(id)) ?? null,
  };
}

/** The models that the eval compares, with their prices in US dollars per million tokens (design, "Versions checked"). */
export const EVAL_MODELS = {
  sonnet: { id: 'claude-sonnet-5-5', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  haiku: { id: 'claude-haiku-5-5', input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
} as const;

export type EvalModel = keyof typeof EVAL_MODELS;

/** The cost of some tokens, in US dollars. */
export function estimateCost(
  model: EvalModel,
  tokens: Pick<RunCounts, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): number {
  const { input, output, cacheRead, cacheWrite } = EVAL_MODELS[model];
  const cost =
    tokens.inputTokens * input +
    tokens.outputTokens * output +
    tokens.cacheReadTokens * cacheRead +
    tokens.cacheWriteTokens * cacheWrite;
  return cost / 1_000_000;
}
