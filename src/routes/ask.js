const express = require('express');
const { ProviderError } = require('../services/openai-service');
const createAskRoute = (getWords) => {
  const router = express.Router();
  router.get('/', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await getWords());
    } catch (error) {
      const status = error instanceof ProviderError ? error.status : 500;
      res
        .status(status)
        .json({ error: status === 500 ? 'Erro interno ao buscar palavras.' : error.message });
    }
  });
  return router;
};
module.exports = { createAskRoute };
