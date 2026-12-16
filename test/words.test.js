const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { parseWords, createWordService } = require('../src/services/openai-service');
const { createApp } = require('../src/app');
const { getProviderConfig } = require('../src/services/provider-config');
const words = ['lake', 'tree', 'hill', 'sun', 'wind'].map((word) => ({
  word,
  description: 'Definição.',
  useCase: `I wrote the word ${word}.`,
}));
test('valida o contrato e rejeita conteúdo parcial ou repetido', () => {
  assert.deepEqual(parseWords(JSON.stringify({ words })), words);
  for (const value of [
    'x',
    '[]',
    '{"words":[]}',
    JSON.stringify({ words: [...words.slice(1), words[1]] }),
    JSON.stringify({ words: [{}, ...words.slice(1)] }),
  ]) {
    assert.throws(() => parseWords(value), { status: 502 });
  }
});
test('mapeia erros e timeout do provedor', async () => {
  for (const [code, status] of [
    ['ECONNABORTED', 504],
    ['ERR_BAD_RESPONSE', 502],
  ]) {
    const get = createWordService(
      {},
      {
        post: async () => {
          throw Object.assign(new Error(), { code });
        },
      },
    );
    await assert.rejects(get, { status });
  }
});
test('a rota publica o array e traduz erros da resposta da OpenAI', async (t) => {
  let choice = { finish_reason: 'stop', message: { content: JSON.stringify({ words }) } };
  const getWords = createWordService(
    getProviderConfig({ OPENAI_API_KEY: 'test-key', OPENAI_MODEL: 'test-model' }),
    {
      post: async (url, body, options) => {
        assert.equal(url, 'https://api.openai.com/v1/chat/completions');
        assert.equal(body.model, 'test-model');
        assert.equal(body.response_format.type, 'json_schema');
        assert.equal(body.response_format.json_schema.strict, true);
        assert.deepEqual(body.response_format.json_schema.schema.required, ['words']);
        assert.equal(options.timeout, 25000);
        assert.equal(options.headers.Authorization, 'Bearer test-key');
        return { data: { choices: [choice] } };
      },
    },
  );
  const app = createApp({ origins: ['http://127.0.0.1:4173'], getWords });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/ask`;
  const response = await fetch(url, { headers: { Origin: 'http://127.0.0.1:4173' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), words);

  for (const invalidChoice of [
    { ...choice, finish_reason: 'length' },
    { finish_reason: 'stop', message: { refusal: 'Detalhe interno do provedor' } },
  ]) {
    choice = invalidChoice;
    const failed = await fetch(url);
    assert.equal(failed.status, 502);
    assert.deepEqual(await failed.json(), { error: 'A fonte não concluiu a coleção de palavras.' });
  }
});
test('consulta /ask, aplica CORS e limita buscas sem bloquear /health', async (t) => {
  let calls = 0;
  const app = createApp({
    origins: ['http://localhost:5173'],
    getWords: async () => {
      calls++;
      return words;
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (let i = 0; i < 20; i++) {
    const response = await fetch(base + '/ask', { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.deepEqual(await response.json(), words);
  }
  const limited = await fetch(base + '/ask');
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
  assert.equal(calls, 20);
  assert.deepEqual(await (await fetch(base + '/health')).json(), { status: 'ok' });
});

test('Groq usa a própria chave, modelo e URL em uma requisição estruturada', async () => {
  const env = {
    WORD_PROVIDER: 'groq',
    GROQ_API_KEY: 'groq-test-key',
    GROQ_MODEL: 'openai/gpt-oss-20b',
    OPENAI_API_KEY: 'openai-test-key',
  };
  assert.throws(() => getProviderConfig({ ...env, GROQ_API_KEY: '' }), /GROQ_API_KEY/);
  assert.throws(() => getProviderConfig({ ...env, WORD_PROVIDER: 'constructor' }), /WORD_PROVIDER/);
  const generate = createWordService(getProviderConfig(env), {
    post: async (url, body, options) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      assert.equal(body.model, 'openai/gpt-oss-20b');
      assert.equal(body.response_format.json_schema.strict, true);
      assert.equal(options.headers.Authorization, 'Bearer groq-test-key');
      return {
        data: {
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ words }) } }],
        },
      };
    },
  });
  assert.deepEqual(await generate(), words);
});
