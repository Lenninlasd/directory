import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { createAssistantDependencies } from '../src/assistant/assistantDependencies.ts';
import { ASSISTANT_PROMPT_VERSION } from '../src/assistant/assistantPrompt.ts';
import { runAssistant, type AssistantDependencies, type AssistantEvent } from '../src/assistant/assistantService.ts';
import type { RunLog } from '../src/assistant/runLog.ts';
import {
  createEvalSearch,
  embeddedRows,
  estimateCost,
  EVAL_MODELS,
  EVAL_NOW,
  findLimits,
  loadEvalCases,
  loadEvalDirectory,
  scoreCase,
  toolLabel,
  type AssistantCase,
  type EvalModel,
  type Similarity,
} from '../src/eval/assistantEval.ts';
import { EmbeddingFailed, type Embed } from '../src/search/voyageClient.ts';
import { readApiKeyWithAwsCli } from './embeddings.ts';

/**
 * Runs the cases of `backend/eval/assistant/` (add-directory-assistant design D-32), with the keys of `dev` read under
 * your own AWS credentials. It is never run by `pnpm -r test` or CI.
 *
 * Usage: node backend/scripts/evalAssistant.ts <sonnet|haiku|retrieval>
 *
 * `sonnet` and `haiku` ask that model every question, which is billed: about US$0.30 and US$0.02. `retrieval` calls
 * only Voyage AI, and prints what `MIN_SIMILARITY` must separate.
 */

const USAGE = 'Usage: node backend/scripts/evalAssistant.ts <sonnet|haiku|retrieval>';

// With no payment method, Voyage AI allows 3 requests per minute.
const VOYAGE_WAIT_MS = 21_000;

const mode = process.argv[2];
if (mode !== 'retrieval' && mode !== 'sonnet' && mode !== 'haiku') {
  console.error(USAGE);
  process.exit(1);
}

const directory = loadEvalDirectory();
const cases = loadEvalCases();
const rows = embeddedRows(directory);

const real = createAssistantDependencies(
  {
    execute: () => Promise.reject(new Error('The eval reads no database')),
    voyageApiKey: await readApiKeyWithAwsCli('dev', 'voyage-api-key'),
    anthropicApiKey: await readApiKeyWithAwsCli('dev', 'anthropic-api-key'),
  },
  new AbortController().signal,
);

/** How long the script has waited for Voyage AI, which is not part of the assistant's time. */
let waitedMs = 0;

/** Embeds the texts, waiting when Voyage AI refuses a request for coming too soon. */
async function embedPatiently(...[texts, inputType]: Parameters<Embed>): Promise<number[][]> {
  for (;;) {
    try {
      return await real.embed(texts, inputType);
    } catch (error) {
      if (!(error instanceof EmbeddingFailed && error.status === 429)) {
        throw error;
      }
      await sleep(VOYAGE_WAIT_MS);
      waitedMs += VOYAGE_WAIT_MS;
    }
  }
}

const questions = cases[mode === 'retrieval' ? 'retrieval' : 'assistant'].map(({ question }) => question);
const rowEmbeddings = await embedPatiently(
  rows.map(({ text }) => text),
  'document',
);
const questionEmbeddings = await embedPatiently(questions, 'query');
const embeddingByRow = new Map(rows.map(({ id }, index) => [id, rowEmbeddings[index] ?? []]));
const embeddingByQuestion = new Map(questions.map((question, index) => [question, questionEmbeddings[index] ?? []]));

/** Embeds a text, unless it is one of the questions. */
const embed: Embed = async (texts, inputType) => {
  const known = embeddingByQuestion.get(texts[0] ?? '');
  return known === undefined ? embedPatiently(texts, inputType) : [known];
};

function runRetrieval(): void {
  const searchable = rows.map((row) => ({ ...row, embedding: embeddingByRow.get(row.id) ?? [] }));
  const show = (row: Similarity | null) => (row === null ? '-' : `${row.similarity.toFixed(3)} ${row.id}`);
  for (const { question, related } of cases.retrieval) {
    const limits = findLimits(searchable, related, embeddingByQuestion.get(question) ?? []);
    console.log(question);
    console.log(`      lowest related: ${show(limits.lowestRelated)}`);
    console.log(`      highest other:  ${show(limits.highestOther)}`);
  }
}

const search = createEvalSearch(directory, embeddingByRow);

/** Runs one case and prints its result. */
async function runCase(model: EvalModel, { kind, question, expected }: AssistantCase) {
  const tools: string[] = [];
  let text = '';
  let hasTextBeforeTool = false;
  let firstTextMs: number | null = null;
  let final: Extract<AssistantEvent, { type: 'answer' | 'fallback' | 'error' }> | null = null;
  let log: RunLog | null = null;
  const waitedBefore = waitedMs;
  const started = performance.now();
  const elapsedMs = () => performance.now() - started - (waitedMs - waitedBefore);

  const dependencies: AssistantDependencies = {
    ...search,
    embed,
    // The model is the only difference with what a visitor gets.
    streamModel: async (request, options) => {
      const message = await real.streamModel({ ...request, model: EVAL_MODELS[model].id }, options);
      tools.push(...message.content.filter((block) => block.type === 'tool_use').map(toolLabel));
      return message;
    },
    // It never advances, so no run reaches its time budget here: the seconds printed tell.
    now: () => EVAL_NOW,
    isClosed: () => false,
    log: (line) => {
      log = line;
    },
  };
  await runAssistant({ question, trigger: 'enter' }, dependencies, (event) => {
    switch (event.type) {
      case 'text':
        firstTextMs ??= elapsedMs();
        text += event.text;
        break;
      case 'status':
        hasTextBeforeTool ||= text !== '';
        break;
      default:
        final = event;
    }
  });
  const totalMs = elapsedMs();

  // TypeScript does not see the assignments inside the callbacks.
  const end = final as AssistantEvent | null;
  const counts = log as RunLog | null;
  if (end === null || counts === null) {
    throw new Error('The run ended with no final event or no log line');
  }
  const cites = 'cards' in end ? end.cards.map(({ id }) => id) : [];
  const problems = scoreCase(expected, { outcome: end.type, tools, cites, text });
  const cost = estimateCost(model, counts);

  const seconds = (ms: number | null) => (ms === null ? '-' : `${(ms / 1000).toFixed(1)} s`);
  console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'}  [${kind}] ${question}`);
  for (const problem of problems) {
    console.log(`      - ${problem}`);
  }
  console.log(`      ${text.trim() || '(no text)'}`);
  console.log(
    `      tools: ${tools.join(', ') || 'none'} · rounds ${counts.rounds} · cites: ${cites.join(', ') || 'none'}` +
      `${counts.reason === null ? '' : ` · stopped: ${counts.reason}`}${hasTextBeforeTool ? ' · TEXT BEFORE A TOOL' : ''}`,
  );
  console.log(
    `      tokens ${counts.inputTokens} in, ${counts.cacheReadTokens} cache read, ${counts.cacheWriteTokens} cache write, ` +
      `${counts.outputTokens} out · US$${cost.toFixed(5)} · first text ${seconds(firstTextMs)}, end ${seconds(totalMs)}\n`,
  );
  return { hasPassed: problems.length === 0, hasTextBeforeTool, cost, firstTextMs };
}

async function runModel(model: EvalModel): Promise<void> {
  console.log(`Eval of ${ASSISTANT_PROMPT_VERSION} on ${EVAL_MODELS[model].id}: ${cases.assistant.length} cases\n`);
  const results = [];
  // One at a time, so the output reads in order.
  for (const evalCase of cases.assistant) {
    results.push(await runCase(model, evalCase));
  }
  const cost = results.reduce((sum, result) => sum + result.cost, 0);
  const firstTexts = results.flatMap(({ firstTextMs }) => firstTextMs ?? []).sort((left, right) => left - right);
  const median = firstTexts[Math.floor(firstTexts.length / 2)] ?? 0;
  console.log(
    `${EVAL_MODELS[model].id}: ${results.filter(({ hasPassed }) => hasPassed).length}/${results.length} passed · ` +
      `US$${cost.toFixed(4)} in all, US$${((cost / results.length) * 1000).toFixed(2)} per 1,000 questions · ` +
      `first text in ${(median / 1000).toFixed(1)} s (median) · ` +
      `${results.filter(({ hasTextBeforeTool }) => hasTextBeforeTool).length} with text before a tool`,
  );
}

if (mode === 'retrieval') {
  runRetrieval();
} else {
  await runModel(mode);
}
