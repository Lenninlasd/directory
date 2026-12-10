import express from 'express';
import { createAssistantDependencies } from '../src/assistant/assistantDependencies.ts';
import { parseAssistantRequest } from '../src/assistant/assistantRequest.ts';
import { runAssistant } from '../src/assistant/assistantService.ts';
import { connectWithDataApi, readApiKeyWithAwsCli } from './embeddings.ts';
import { readStackSettingsWithAwsCli } from './migrate.ts';

/**
 * Runs the assistant on the developer's machine, over the data of `dev` (add-directory-assistant design D-33).
 *
 * Usage: node backend/scripts/assistantLocal.ts
 */

const PORT = 3001;

const connections = {
  execute: connectWithDataApi(await readStackSettingsWithAwsCli('alameda-dev')),
  voyageApiKey: await readApiKeyWithAwsCli('dev', 'voyage-api-key'),
  anthropicApiKey: await readApiKeyWithAwsCli('dev', 'anthropic-api-key'),
};

const app = express();

app.post('/assistant', express.text({ type: () => true }), async (request, response) => {
  const question = parseAssistantRequest(request.body ?? '');
  if (question === null) {
    response.status(400).json({ error: 'invalid_request' });
    return;
  }
  const visitorLeft = new AbortController();
  response.on('close', () => visitorLeft.abort());
  const dependencies = createAssistantDependencies(connections, visitorLeft.signal);
  response.type('application/x-ndjson');
  await runAssistant(question, dependencies, (event) => response.write(`${JSON.stringify(event)}\n`));
  response.end();
});

app.listen(PORT, '127.0.0.1', (error) => {
  if (error) throw error;
  console.log(`Listening on http://localhost:${PORT}/assistant`);
});
