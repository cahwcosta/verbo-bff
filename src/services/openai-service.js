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
const TOPICS = [
  'viagens de trem',
  'cozinha caseira',
  'tecnologia',
  'relações pessoais',
  'trabalho em equipe',
  'compras',
  'esportes',
  'jardinagem',
  'cinema',
  'vida na cidade',
  'música',
  'natureza',
  'estudos',
  'ofícios e reparos',
  'animais de estimação',
  'moda',
  'fotografia',
  'festas',
  'clima',
  'arte',
];
const LEVELS = ['básico (A1–A2)', 'intermediário (B1–B2)', 'avançado (C1–C2)'];
const HISTORY_SIZE = 100;

const createWordService = ({ endpoint, apiKey, model }, client = axios) => {
  const recent = new Set();
  const remainingTopics = [];
  let levelIndex = Math.floor(Math.random() * LEVELS.length);

  const generate = async (timeout) => {
    if (!remainingTopics.length) remainingTopics.push(...TOPICS);
    const topicIndex = Math.floor(Math.random() * remainingTopics.length);
    const [topic] = remainingTopics.splice(topicIndex, 1);
    const level = LEVELS[levelIndex];
    levelIndex = (levelIndex + 1) % LEVELS.length;
    const prompt = [
      `Gere ${WORD_COUNT} palavras distintas em inglês sobre ${topic}, de nível ${level}.`,
      'Inclua um substantivo, um verbo, um adjetivo, um advérbio e mais uma palavra de qualquer dessas classes.',
      'Prefira vocabulário útil em situações reais. Varie as iniciais e evite variantes da mesma raiz.',
      'Em words, use word para a palavra isolada, description para uma definição breve em português do Brasil e useCase para uma frase natural em inglês que exemplifique o sentido indicado.',
    ];
    if (recent.size) prompt.push(`Evite estes termos recentes: ${JSON.stringify([...recent])}.`);

    let response;
    try {
      response = await client.post(
        endpoint,
        {
          model,
          ...(model === 'openai/gpt-oss-20b' && { temperature: 1.1 }),
          response_format: WORDS_FORMAT,
          messages: [
            {
              role: 'system',
              content:
                'Você prepara fichas de estudo de inglês para brasileiros. Responda somente com o JSON solicitado.',
            },
            {
              role: 'user',
              content: prompt.join(' '),
            },
          ],
        },
        { headers: { Authorization: `Bearer ${apiKey}` }, timeout },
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
  return async () => {
    const deadline = Date.now() + 25000;
    let entries = await generate(25000);
    if (entries.some(({ word }) => recent.has(word.toLowerCase()))) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new ProviderError(504, 'Falha ao consultar a fonte de palavras.');
      entries = entries.concat(await generate(remaining));
    }

    // Recheck after the last await because another request may have finished first.
    const fresh = new Map();
    for (const entry of entries) {
      const key = entry.word.toLowerCase();
      if (!recent.has(key)) fresh.set(key, entry);
      if (fresh.size === WORD_COUNT) break;
    }
    if (fresh.size < WORD_COUNT) throw new ProviderError(502, 'A fonte repetiu palavras recentes.');
    for (const key of fresh.keys()) recent.add(key);
    while (recent.size > HISTORY_SIZE) recent.delete(recent.values().next().value);
    return [...fresh.values()];
  };
};

module.exports = { createWordService, parseWords, ProviderError };
