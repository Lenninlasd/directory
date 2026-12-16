// add-directory-assistant design D-6: Voyage AI over Node's own fetch, with no SDK package.
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from './searchSettings.ts';

const EMBEDDINGS_URL = 'https://api.voyageai.com/v1/embeddings';

// One try only: a failed run costs one run, and the visitor can press Enter again.
const TIMEOUT_MS = 3000;

/** `document` for the stored text of a row, `query` for what the visitor types. */
export type EmbeddingInputType = 'query' | 'document';

/** Embeds each text, and returns the embeddings in the order of the texts. */
export type Embed = (texts: readonly string[], inputType: EmbeddingInputType) => Promise<number[][]>;

/**
 * Voyage AI gave no usable embeddings: it answered with an error status, timed out, could not be reached, or
 * answered in an unexpected shape. The message names the status only, never the response body, which may quote the
 * input, and never the key (design D-6, D-20).
 */
export class EmbeddingFailed extends Error {
  /** The HTTP status of an error answer, or `null` when there was no answer or it was malformed. */
  readonly status: number | null;

  constructor(reason: string, status: number | null = null) {
    super(`Voyage AI embedding failed: ${reason}`);
    this.name = 'EmbeddingFailed';
    this.status = status;
  }
}

function isEmbedding(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === EMBEDDING_DIMENSIONS &&
    value.every((number) => typeof number === 'number' && Number.isFinite(number))
  );
}

/** The embeddings of the answer, in the order of the texts, or `null` when the answer does not hold one per text. */
function readEmbeddings(answer: unknown, count: number): number[][] | null {
  const data = (answer as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length !== count) {
    return null;
  }
  const embeddings: (number[] | undefined)[] = new Array(count);
  for (const item of data as { index?: unknown; embedding?: unknown }[]) {
    const index = item?.index;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count) {
      return null;
    }
    if (embeddings[index] !== undefined || !isEmbedding(item.embedding)) {
      return null;
    }
    embeddings[index] = item.embedding;
  }
  return embeddings as number[][];
}

/** Creates the `embed` function for one API key. `fetchFunction` is replaced in tests. */
export function createVoyageClient(apiKey: string, fetchFunction: typeof fetch = fetch): Embed {
  return async (texts, inputType) => {
    if (texts.length === 0) {
      return [];
    }

    let response: Response;
    try {
      response = await fetchFunction(EMBEDDINGS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: texts,
          model: EMBEDDING_MODEL,
          input_type: inputType,
          output_dimension: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // No cause attached: only the kind of failure is kept.
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      throw new EmbeddingFailed(timedOut ? 'timed out' : 'request failed');
    }

    if (!response.ok) {
      // The body is never read into the error.
      await response.body?.cancel();
      throw new EmbeddingFailed(`HTTP ${response.status}`, response.status);
    }

    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      throw new EmbeddingFailed('malformed answer');
    }
    const embeddings = readEmbeddings(answer, texts.length);
    if (embeddings === null) {
      throw new EmbeddingFailed('malformed answer');
    }
    return embeddings;
  };
}
