const express = require('express');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { randomUUID } = require('node:crypto');
const { createAskRoute } = require('./routes/ask');
const { createWordService } = require('./services/openai-service');
const { getProviderConfig } = require('./services/provider-config');
const LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];
const createApp = ({ origins, getWords, proxyHops = 0 }) => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', proxyHops);
  app.use((req, res, next) => {
    const id = randomUUID(),
      start = Date.now();
    res.set('X-Request-Id', id);
    res.on('finish', () =>
      console.info(
        JSON.stringify({ id, path: req.path, status: res.statusCode, ms: Date.now() - start }),
      ),
    );
    next();
  });
  app.use(cors({ origin: origins, methods: ['GET'], exposedHeaders: ['Retry-After'] }));
  app.get('/health', (_req, res) => {
    if (process.env.RENDER_GIT_COMMIT) res.set('X-Verbo-Revision', process.env.RENDER_GIT_COMMIT);
    res.json({ status: 'ok' });
  });
  app.use(
    '/ask',
    rateLimit({
      windowMs: 900000,
      limit: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Muitas buscas. Aguarde antes de tentar novamente.' },
    }),
    createAskRoute(getWords),
  );
  return app;
};
if (require.main === module) {
  require('dotenv').config();
  const { PORT = 3000, ALLOWED_ORIGINS, TRUST_PROXY_HOPS = '0' } = process.env;
  const app = createApp({
    origins:
      ALLOWED_ORIGINS?.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean) ?? LOCAL_ORIGINS,
    getWords: createWordService(getProviderConfig(process.env)),
    proxyHops: Number(TRUST_PROXY_HOPS),
  });
  app.listen(PORT, () => console.info(`Verbo BFF disponível na porta ${PORT}`));
}
module.exports = { createApp };
