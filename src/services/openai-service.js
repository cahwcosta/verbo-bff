const axios = require('axios');

const FIELDS = ['word', 'description', 'useCase'];
const WORD_COUNT = 5;
const WORDS_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'vocabulary_collection',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['words'],
      properties: {
        words: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: FIELDS,
            properties: {
              word: { type: 'string' },
              description: { type: 'string' },
              useCase: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

class ProviderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const parseWords = (content) => {
  const invalid = () => new ProviderError(502, 'A fonte retornou uma coleção inválida.');
  let words;
  try {
    words = JSON.parse(content)?.words;
  } catch {
    throw invalid();
  }
  if (!Array.isArray(words) || words.length !== WORD_COUNT) throw invalid();
  const entries = words.map((item) => {
    if (!FIELDS.every((key) => typeof item?.[key] === 'string' && item[key].trim()))
      throw invalid();
    return Object.fromEntries(FIELDS.map((key) => [key, item[key].trim()]));
  });
  if (new Set(entries.map(({ word }) => word.toLowerCase())).size !== entries.length)
    throw invalid();
  return entries;
};
const createWordService =
  ({ endpoint, apiKey, model }, client = axios) =>
  async () => {
    let response;
    try {
      response = await client.post(
        endpoint,
        {
          model,
          response_format: WORDS_FORMAT,
          messages: [
            {
              role: 'system',
              content:
                'Você prepara fichas de estudo de inglês para brasileiros. Responda somente com o JSON solicitado.',
            },
            {
              role: 'user',
              content: `Gere ${WORD_COUNT} palavras distintas em inglês. Em words, use word para a palavra, description para a definição breve em português do Brasil e useCase para uma frase de exemplo em inglês.`,
            },
          ],
        },
        { headers: { Authorization: `Bearer ${apiKey}` }, timeout: 25000 },
      );
    } catch (error) {
      throw new ProviderError(
        ['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code) ? 504 : 502,
        'Falha ao consultar a fonte de palavras.',
      );
    }
    const choice = response.data?.choices?.[0];
    if (choice?.finish_reason !== 'stop' || choice.message?.refusal) {
      throw new ProviderError(502, 'A fonte não concluiu a coleção de palavras.');
    }
    return parseWords(choice.message?.content);
  };
module.exports = { createWordService, parseWords, ProviderError };
