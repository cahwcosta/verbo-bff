# Verbo BFF

API de palavras para o caderno de vocabulário Verbo. A rota GET /ask pede ao provedor configurado cinco palavras distintas em inglês, valida a presença da definição e do exemplo de uso e envia os dados no formato esperado pelo frontend. Implementação em Node.js, Express e Axios baseada no [tutorial da disciplina](https://github.com/jaisonschmidt/fiap-bff/tree/a12b7c18e2fb8071b1ff408b08738488cc6237a8).

Frontend no [repositório verbo](https://github.com/cahwcosta/verbo).

## Variedade entre coleções

Cada geração sorteia um tema entre 20 opções, sem reposição até encerrar o ciclo. O serviço alterna entre os níveis básico, intermediário e avançado e pede ao modelo exemplos com substantivos, verbos, adjetivos e advérbios. Com `openai/gpt-oss-20b`, a temperatura é 1,1. O modelo escolhe as palavras e os exemplos. A classificação gramatical e o nível são orientações do prompt.

Cada processo guarda em memória as últimas 100 palavras entregues, compartilhadas entre os visitantes. A comparação ignora maiúsculas e minúsculas. Reiniciar ou republicar o serviço limpa o histórico. Instâncias diferentes têm históricos independentes.

Se houver coincidência, o BFF aproveita as fichas inéditas e pode solicitar mais uma coleção dentro dos mesmos 25 segundos. Se ainda faltarem palavras, retorna 502. O frontend continua recebendo cinco fichas em cada resposta bem-sucedida de `GET /ask`.

## Rodar localmente

Use a versão de Node de .nvmrc. Execute npm ci, copie .env.example para .env e preencha OPENAI_API_KEY e OPENAI_MODEL com uma chave do servidor e um modelo de Chat Completions com Structured Outputs habilitado na conta, caso use o provedor OpenAI. Para usar Groq, siga a seção abaixo. O exemplo usa gpt-6.1-terra. Execute npm start. GET http://localhost:3000/health indica disponibilidade do processo; GET http://localhost:3000/ask faz uma geração real, sujeita à cobrança do provedor.

npm test executa os testes de contrato sem credencial. Cada sucesso de /ask é um array de cinco objetos com word, description e useCase. Falhas de geração devolvem 502, timeout do provedor devolve 504 e o limite de 20 consultas por IP em 15 minutos devolve 429 com Retry-After. A rota de saúde fica fora desse limite. Por padrão, o CORS local aceita localhost e 127.0.0.1 nas portas 5173 e 4173. Quando ALLOWED_ORIGINS estiver definida, a lista configurada passa a valer.

## Usar o modelo da OpenAI hospedado na Groq

Configure WORD_PROVIDER=groq, GROQ_API_KEY com uma chave da Groq e GROQ_MODEL=openai/gpt-oss-20b. Reinicie o BFF. A rota /ask preserva o mesmo array de fichas e usa a API compatível com Chat Completions da Groq. O plano gratuito está sujeito aos limites do provedor. [Documentação do modelo](https://console.groq.com/docs/model/openai/gpt-oss-20b)

## Publicar no Render

O Blueprint em `render.yaml` configura o serviço Free, a rota de saúde e o modelo. Ao importar o repositório pelo painel, informe a origem HTTPS do frontend em `ALLOWED_ORIGINS` e a chave da Groq em `GROQ_API_KEY`. A chave é inserida no painel do Render. [Importação de Blueprint](https://render.com/docs/infrastructure-as-code)

Criar o repositório público na conta GitHub cahwcosta. Conectar main a um Web Service Node no plano Free, com build npm ci, início npm start e health check /health. Configurar WORD_PROVIDER=groq, GROQ_MODEL=openai/gpt-oss-20b e GROQ_API_KEY no ambiente do serviço. Configurar ALLOWED_ORIGINS com as origens exatas do frontend separadas por vírgula e TRUST_PROXY_HOPS de acordo com o número de proxies confiáveis na hospedagem. Render fornece PORT. Em um serviço Free inativo, a primeira chamada pode levar cerca de um minuto para iniciar. Confirme /health antes de testar /ask. [Limites do Render Free](https://render.com/docs/free#spinning-down-on-idle) Conferir o IP de cliente na topologia antes de liberar o serviço.

Para deploy via GitHub Actions, adicionar RENDER_DEPLOY_HOOK aos secrets do repositório e desligar o deploy automático duplicado por push no Render. O workflow testa todo PR e aciona o hook somente em main quando configurado. Conferir o SHA publicado no Render, /health e /ask antes de apontar VITE_API_URL para esse domínio. As mudanças sobre a aula incluem validação dos cinco itens, CORS por origem, timeout e preservação do contrato público em falhas.
