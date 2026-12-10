import type Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod';
import { normalizeDescription } from '../domain/description.ts';
import { normalizeOpeningHours } from '../domain/openingHours.ts';
import { openStatus, type OpenStatus } from '../domain/openStatus.ts';
import { clockAt, DIRECTORY_TIME_ZONE, type Clock } from '../domain/timeZone.ts';
import type { BusinessDetail, ListedBusiness } from '../repositories/assistantRepository.ts';
import type { BusinessMatch, ProductMatch, ProductOrder, SearchInput } from '../repositories/hybridSearchRepository.ts';
import type { Embed } from '../search/voyageClient.ts';
import { compareBusinessOrder } from '../services/businessService.ts';
import type { References } from './references.ts';
import { isValidQuery } from './runLimits.ts';

/**
 * The assistant's three read-only tools (directory-assistant spec, "Assistant tools"; add-directory-assistant
 * design D-12 and D-17). Each `zod` schema is both the JSON Schema sent to the model and the check of its input.
 */

/** The most businesses or products a tool returns. */
const MAX_RESULTS = 10;

// Strict tools reject `minLength` and `maxLength`. A refinement never reaches the JSON Schema, so the length is
// checked here and the model is told about it only in the description.
const query = z.string().trim().refine(isValidQuery, 'It must have 1 to 100 characters');

const searchBusinessesInput = z.strictObject({
  query: query
    .optional()
    .describe('What to look for, in Spanish, in 1 to 100 characters, such as "comida rápida". Leave out hours and prices.'),
  category: z
    .string()
    .optional()
    .describe('Only businesses of this category, written as in a result, such as "Barbería". Case and accents are ignored.'),
  openNow: z
    .boolean()
    .optional()
    .describe('Whether to return only the businesses that are open right now. False by default.'),
});

const searchProductsInput = z.strictObject({
  query: query.describe('The product to look for, in Spanish, in 1 to 100 characters, such as "pizza hawaiana".'),
  order: z
    .enum(['relevance', 'price'])
    .optional()
    .describe('"relevance", the default, puts the most related first. "price" puts the cheapest first and leaves out products with no price.'),
});

const getBusinessInput = z.strictObject({
  business: z.string().describe('The reference of the business, such as "B2", as given in the directory data or in a result.'),
});

const STATUS_DESCRIPTION =
  '`status` is whether the business is open now, in Colombia time: "open" with its closing time, "closed" or "closedToday" (closed for the whole day) with its next opening, whose `day` is "today", "tomorrow", or a day from 1 (Monday) to 7 (Sunday), or "none" when its hours are unknown.';

function strictTool(name: string, description: string, schema: z.ZodObject): Anthropic.Tool {
  const inputSchema = z.toJSONSchema(schema);
  delete inputSchema.$schema;
  return { name, description, strict: true, input_schema: inputSchema as Anthropic.Tool.InputSchema };
}

/** The tools as sent to the model. Their order never changes, since they start the cached prompt (design D-13). */
export const ASSISTANT_TOOLS: readonly Anthropic.Tool[] = [
  strictTool(
    'search_businesses',
    `Finds businesses of the directory by what they offer, by category, or by whether they are open right now. With neither "query" nor "category", it lists every business, newest first. It returns up to 10 businesses, and "total", the number found. ${STATUS_DESCRIPTION}`,
    searchBusinessesInput,
  ),
  strictTool(
    'search_products',
    'Finds products in the published catalogs of the businesses: who sells something, and for how much. It returns up to 10 products, each with its business. A "price" of null means that the catalog gives no price, and "priceNote" is what it says instead, if anything. Never compare prices of different currencies.',
    searchProductsInput,
  ),
  strictTool(
    'get_business',
    `Reads one business: its description, its weekly opening hours, and whether it is open now. Use it for a question about a schedule or the details of a business. In "openingHours", "dayOfWeek" goes from 1 (Monday) to 7 (Sunday). ${STATUS_DESCRIPTION}`,
    getBusinessInput,
  ),
];

/** What the tools need from outside, already connected to the database and to Voyage AI. */
export interface ToolDependencies {
  embed: Embed;
  searchBusinesses(input: SearchInput & { category: string }): Promise<BusinessMatch[]>;
  listBusinesses(category: string): Promise<ListedBusiness[]>;
  searchProducts(input: SearchInput & { order: ProductOrder }): Promise<ProductMatch[]>;
  findBusiness(id: string): Promise<BusinessDetail | null>;
  now(): Date;
}

export interface ToolCall {
  name: string;
  /** The input as the model wrote it. */
  input: unknown;
}

/** The answer to a tool call: JSON text for the model, and whether the call was invalid. */
export interface ToolResult {
  content: string;
  isError: boolean;
}

function success(result: object): ToolResult {
  return { content: JSON.stringify(result), isError: false };
}

function failure(error: string): ToolResult {
  return { content: JSON.stringify({ error }), isError: true };
}

function statusOf(business: BusinessMatch, clock: Clock): OpenStatus {
  return openStatus(normalizeOpeningHours(business.openingHours), business.closedOn, clock);
}

async function embedQuery(embed: Embed, text: string): Promise<number[]> {
  const [embedding] = await embed([text], 'query');
  if (embedding === undefined) {
    throw new Error('The embedding of the query is missing');
  }
  return embedding;
}

async function findBusinesses(
  { query: text, category = '' }: z.infer<typeof searchBusinessesInput>,
  { embed, searchBusinesses, listBusinesses }: ToolDependencies,
): Promise<BusinessMatch[]> {
  if (text === undefined) {
    return (await listBusinesses(category)).sort(compareBusinessOrder);
  }
  return searchBusinesses({ text, embedding: await embedQuery(embed, text), category });
}

async function runSearchBusinesses(
  input: z.infer<typeof searchBusinessesInput>,
  references: References,
  dependencies: ToolDependencies,
): Promise<ToolResult> {
  const clock = clockAt(dependencies.now(), DIRECTORY_TIME_ZONE);
  const found = (await findBusinesses(input, dependencies))
    .map((business) => ({ business, status: statusOf(business, clock) }))
    .filter(({ status }) => input.openNow !== true || status.kind === 'open');
  return success({
    total: found.length,
    businesses: found.slice(0, MAX_RESULTS).map(({ business, status }) => ({
      reference: references.forBusiness(business.id),
      name: business.name,
      category: business.category,
      locationSummary: business.locationSummary,
      hasPhysicalStore: business.hasPhysicalStore,
      status,
    })),
  });
}

async function runSearchProducts(
  { query: text, order = 'relevance' }: z.infer<typeof searchProductsInput>,
  references: References,
  { embed, searchProducts }: ToolDependencies,
): Promise<ToolResult> {
  const found = await searchProducts({ text, embedding: await embedQuery(embed, text), order });
  return success({
    products: found.slice(0, MAX_RESULTS).map((product) => ({
      reference: references.forProduct(product),
      category: product.category,
      name: product.name,
      variant: product.variant,
      description: product.description,
      price: product.price,
      priceNote: product.priceNote,
      currency: product.currency,
      business: { reference: references.forBusiness(product.business.id), name: product.business.name },
    })),
  });
}

async function runGetBusiness(
  { business: reference }: z.infer<typeof getBusinessInput>,
  references: References,
  { findBusiness, now }: ToolDependencies,
): Promise<ToolResult> {
  const target = references.resolve(reference);
  const business = target === undefined ? null : await findBusiness(target.businessId);
  if (business === null) {
    return failure('Business not found');
  }
  return success({
    reference: references.forBusiness(business.id),
    name: business.name,
    category: business.category,
    description: normalizeDescription(business.description),
    locationSummary: business.locationSummary,
    hasPhysicalStore: business.hasPhysicalStore,
    hasCatalog: business.hasCatalog,
    openingHours: normalizeOpeningHours(business.openingHours),
    status: statusOf(business, clockAt(now(), DIRECTORY_TIME_ZONE)),
  });
}

/** Runs `run` with the input once it is valid. Otherwise it runs nothing and tells the model what is wrong. */
async function withValidInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  run: (input: z.infer<Schema>) => Promise<ToolResult>,
): Promise<ToolResult> {
  const parsed = schema.safeParse(input);
  return parsed.success ? run(parsed.data) : failure(z.prettifyError(parsed.error));
}

/**
 * Runs a tool that the model called. An invalid call gives an error result for the model to correct. A failure of
 * the database or of Voyage AI is thrown, so the run handles it.
 */
export async function runTool(
  { name, input }: ToolCall,
  references: References,
  dependencies: ToolDependencies,
): Promise<ToolResult> {
  switch (name) {
    case 'search_businesses':
      return withValidInput(searchBusinessesInput, input, (valid) =>
        runSearchBusinesses(valid, references, dependencies),
      );
    case 'search_products':
      return withValidInput(searchProductsInput, input, (valid) => runSearchProducts(valid, references, dependencies));
    case 'get_business':
      return withValidInput(getBusinessInput, input, (valid) => runGetBusiness(valid, references, dependencies));
    default:
      return failure('Unknown tool');
  }
}
