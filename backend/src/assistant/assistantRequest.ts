import * as z from 'zod';

// directory-assistant spec, "Assistant route". Shared by the Lambda and the local server (add-directory-assistant
// design D-9 and D-33).

const MIN_QUESTION_LENGTH = 3;
const MAX_QUESTION_LENGTH = 300;

/** Counts an emoji or any other character as one. */
function isValidQuestion(question: string): boolean {
  const length = [...question].length;
  return length >= MIN_QUESTION_LENGTH && length <= MAX_QUESTION_LENGTH;
}

const bodySchema = z.strictObject({
  messages: z.tuple([
    z.strictObject({ role: z.literal('user'), content: z.string().trim().refine(isValidQuestion) }),
  ]),
  trigger: z.enum(['pause', 'enter']),
});

export interface AssistantRequest {
  /** What the visitor typed, trimmed. */
  question: string;
  /** What started the run: a pause in the typing, or Enter. */
  trigger: 'pause' | 'enter';
}

/** Reads the body of `POST /assistant`, or returns `null` when it is not valid. */
export function parseAssistantRequest(body: string): AssistantRequest | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return null;
  }
  const { messages, trigger } = parsed.data;
  return { question: messages[0].content, trigger };
}
