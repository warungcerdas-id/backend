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

app.use(cors());
app.use(express.json());
app.use(requestTimeout(14000));

app.use('/api/v1', apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server WarungCerdas berjalan di http://localhost:${PORT}/api/v1`);
});