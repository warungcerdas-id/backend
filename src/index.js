import fs from 'fs';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import apiRoutes from './routes/index.js';
import {
  requestTimeout,
  notFoundHandler,
  errorHandler,
} from './middlewares/errorHandler.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const openApiSpec = JSON.parse(
  fs.readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8')
);

app.use(cors());
app.use(express.json());
app.use(requestTimeout(14000));

app.get('/openapi.json', (_req, res) => {
  res.status(200).json(openApiSpec);
});

app.get('/docs', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="id">
  <head>
    <title>WarungCerdas API Reference</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <script id="api-reference" data-url="/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`);
});

app.use('/api/v1', apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server WarungCerdas berjalan di http://localhost:${PORT}/api/v1`);
});