import type Anthropic from '@anthropic-ai/sdk';
import { normalizeDescription } from '../domain/description.ts';
import { SYSTEM_PROMPT } from './assistantPrompt.ts';
import { ASSISTANT_TOOLS } from './assistantTools.ts';
import type { References } from './references.ts';
import type { RetrievedBusiness } from './retrieval.ts';

/** What a run sends to the model (add-directory-assistant design D-12, D-13, and D-15). */

/** The one model of the assistant. Changing it needs an eval run. */
const MODEL = 'claude-sonnet-5-5';

// Leaves room for the model's thinking and a few sentences.
const MAX_TOKENS = 4000;

/** The request of one call. With no `thinking`, the model decides how much to think, and the low effort keeps it short. */
export function buildModelRequest(messages: Anthropic.MessageParam[]): Anthropic.MessageStreamParams {
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: 'low' },
    tools: [...ASSISTANT_TOOLS],
    // This one caches the tools and the instructions, and the one below, the whole conversation.
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' },
    messages,
  };
}

/** What the model sees of a retrieved business: no id, hours, or contact details. */
function describeBusiness({ business, product }: RetrievedBusiness, references: References): object {
  return {
    reference: references.forBusiness(business.id),
    name: business.name,
    category: business.category,
    locationSummary: business.locationSummary,
    description: normalizeDescription(business.description),
    hasPhysicalStore: business.hasPhysicalStore,
    product: product && {
      reference: references.forProduct(product),
      category: product.category,
      name: product.name,
      variant: product.variant,
      description: product.description,
      price: product.price,
      priceNote: product.priceNote,
      currency: product.currency,
    },
  };
}

/** The message that asks the question, with what was retrieved for it. It gives each business and product its reference. */
export function buildQuestionMessage(
  question: string,
  retrieved: readonly RetrievedBusiness[],
  references: References,
): Anthropic.MessageParam {
  const directoryData = retrieved.map((found) => describeBusiness(found, references));
  return {
    role: 'user',
    content: [
      '<question>',
      question,
      '</question>',
      '<directory_data>',
      JSON.stringify(directoryData),
      '</directory_data>',
    ].join('\n'),
  };
}
