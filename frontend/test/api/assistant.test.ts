import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { streamAssistant, type AssistantEvent } from '../../src/api/assistant.ts';

// directory-assistant spec, "Assistant route" and "Assistant stream"; add-directory-assistant design D-27.
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const request = { question: '¿Dónde venden pizza?', trigger: 'pause' } as const;

const STATUS = '{"type":"status","activity":"searching"}\n';
const TEXT = '{"type":"text","text":"Panadería Peña "}\n';
const ANSWER = '{"type":"answer","cards":[]}\n';
const FALLBACK = '{"type":"fallback","cards":[]}\n';
const ERROR = '{"type":"error","error":"assistant_unavailable"}\n';

/** A `200` whose body arrives in these chunks. */
function streamOf(chunks: readonly Uint8Array[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

function streamOfText(text: string): Response {
  return streamOf([new TextEncoder().encode(text)]);
}

async function readAll(signal = new AbortController().signal): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  for await (const event of streamAssistant(request, signal)) {
    events.push(event);
  }
  return events;
}

const allEvents: AssistantEvent[] = [
  { type: 'status', activity: 'searching' },
  { type: 'text', text: 'Panadería Peña ' },
  { type: 'answer', cards: [] },
];

describe('streamAssistant', () => {
  it('posts the question and the trigger, with the abort signal', async () => {
    fetchMock.mockResolvedValue(streamOfText(ANSWER));
    const { signal } = new AbortController();

    await readAll(signal);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/assistant');
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' }, signal });
    expect(JSON.parse(String(init?.body))).toEqual({
      messages: [{ role: 'user', content: '¿Dónde venden pizza?' }],
      trigger: 'pause',
    });
  });

  it('posts to the origin of VITE_ASSISTANT_URL', async () => {
    vi.stubEnv('VITE_ASSISTANT_URL', 'https://assistant.example.com');
    fetchMock.mockResolvedValue(streamOfText(ANSWER));

    await readAll();

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://assistant.example.com/assistant');
  });

  it('yields each event of the stream, in order', async () => {
    fetchMock.mockResolvedValue(streamOfText(STATUS + TEXT + ANSWER));

    expect(await readAll()).toEqual(allEvents);
  });

  it('yields an event as soon as its line arrives, before the stream ends', async () => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(new TextEncoder().encode(TEXT)),
    });
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));

    const first = await streamAssistant(request, new AbortController().signal).next();

    expect(first.value).toEqual({ type: 'text', text: 'Panadería Peña ' });
  });

  it('yields whole events wherever the chunks are cut, even inside a letter with an accent', async () => {
    // One byte per chunk cuts the stream in every possible place.
    const bytes = [...new TextEncoder().encode(STATUS + TEXT + ANSWER)].map((byte) => Uint8Array.of(byte));
    fetchMock.mockResolvedValue(streamOf(bytes));

    expect(await readAll()).toEqual(allEvents);
  });

  it('accepts a last line without a line break', async () => {
    fetchMock.mockResolvedValue(streamOfText(FALLBACK.trim()));

    expect(await readAll()).toEqual([{ type: 'fallback', cards: [] }]);
  });

  it.each([400, 403, 429, 500, 503])('throws on a %i answer', async (status) => {
    fetchMock.mockResolvedValue(new Response(ANSWER, { status }));

    await expect(readAll()).rejects.toThrow(String(status));
  });

  it('throws when the request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(readAll()).rejects.toThrow('Failed to fetch');
  });

  it('throws on a final error event', async () => {
    fetchMock.mockResolvedValue(streamOfText(TEXT + ERROR));

    await expect(readAll()).rejects.toThrow();
  });

  it.each([
    ['nothing', ''],
    ['only a text', TEXT],
    ['a final event cut in half', TEXT + ANSWER.slice(0, 12)],
  ])('throws when the stream ends without a final event: %s', async (_case, body) => {
    fetchMock.mockResolvedValue(streamOfText(body));

    await expect(readAll()).rejects.toThrow();
  });

  it.each([
    'Internal server error',
    'null',
    '[]',
    '{"type":"unknown"}',
    '{"type":"status","activity":"thinking"}',
    '{"type":"text"}',
    '{"type":"answer"}',
    '{"type":"fallback","cards":"none"}',
  ])('throws on a line that is not an event: %s', async (line) => {
    fetchMock.mockResolvedValue(streamOfText(`${line}\n${ANSWER}`));

    await expect(readAll()).rejects.toThrow();
  });
});
