const providers = {
  openai: {
    endpoint: 'https://api.openai.com/v1/chat/completions',
    keyVariable: 'OPENAI_API_KEY',
    modelVariable: 'OPENAI_MODEL',
  },
  groq: {
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    keyVariable: 'GROQ_API_KEY',
    modelVariable: 'GROQ_MODEL',
  },
};

const getProviderConfig = (env) => {
  const name = env.WORD_PROVIDER?.trim() || 'openai';
  if (!Object.hasOwn(providers, name)) {
    throw new Error('Use openai ou groq em WORD_PROVIDER.');
  }

  const { endpoint, keyVariable, modelVariable } = providers[name];
  const apiKey = env[keyVariable]?.trim();
  const model = env[modelVariable]?.trim();
  if (!apiKey || !model) {
    throw new Error(`Configure ${keyVariable} e ${modelVariable} no ambiente.`);
  }
  return { endpoint, apiKey, model };
};

module.exports = { getProviderConfig };
