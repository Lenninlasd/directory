/**
 * The global that the Node.js runtime of Lambda provides for response streaming, with what `assistant.ts` uses of it
 * (add-directory-assistant design D-9).
 */
declare const awslambda: {
  streamifyResponse<Handler extends (event: never, stream: import('node:stream').Writable) => Promise<void>>(
    handler: Handler,
  ): Handler;
  HttpResponseStream: {
    /** Sends the status and the headers before the first write, in the form that API Gateway expects. */
    from(
      stream: import('node:stream').Writable,
      metadata: { statusCode: number; headers: Record<string, string> },
    ): import('node:stream').Writable;
  };
};
