import cors from 'cors';
import express from 'express';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'koma-backend' });
});

app.listen(PORT, () => {
  console.log(`Koma backend running on http://localhost:${PORT}`);
});
