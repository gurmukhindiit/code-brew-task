import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { Dataset } from './models/Dataset.js';
import { parseCsvBuffer } from './services/csvIngest.js';
import { executePlan, validatePlan } from './services/queryExecutor.js';
import { planQueryFromQuestion } from './services/llmService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '2mb' }));

const MAX_ROWS = 15000;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mongo: mongoose.connection.readyState === 1 });
});

app.get('/api/datasets', async (_req, res) => {
  const list = await Dataset.find()
    .sort({ createdAt: -1 })
    .select('filename rowCount createdAt')
    .lean();
  res.json(
    list.map((d) => ({
      id: d._id,
      filename: d.filename,
      rowCount: d.rowCount,
      createdAt: d.createdAt,
    })),
  );
});

app.get('/api/datasets/:id', async (req, res) => {
  const doc = await Dataset.findById(req.params.id).lean();
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json({
    id: doc._id,
    filename: doc.filename,
    columns: doc.columns,
    rowCount: doc.rowCount,
    preview: doc.rows.slice(0, 20),
    createdAt: doc.createdAt,
  });
});

app.post('/api/datasets/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Missing file field "file"' });
    }
    const name = req.file.originalname || 'upload.csv';
    const parsed = parseCsvBuffer(req.file.buffer, name);
    if (parsed.rowCount === 0) {
      return res.status(400).json({ error: 'CSV has no data rows' });
    }
    if (parsed.rowCount > MAX_ROWS) {
      return res.status(400).json({
        error: `Too many rows (max ${MAX_ROWS}). Trim the file for this prototype.`,
      });
    }

    const doc = await Dataset.create({
      filename: parsed.filename,
      columns: parsed.columns,
      rows: parsed.rows,
      rowCount: parsed.rowCount,
    });

    res.status(201).json({
      id: doc._id,
      filename: doc.filename,
      rowCount: doc.rowCount,
      columns: doc.columns,
      preview: doc.rows.slice(0, 10),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'Upload failed' });
  }
});

app.post('/api/datasets/:id/ask', async (req, res) => {
  try {
    const { question } = req.body || {};
    if (!question || typeof question !== 'string') {
      return res.status(400).json({ error: 'question is required' });
    }

    const doc = await Dataset.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Dataset not found' });

    const apiKey = process.env.OPENAI_API_KEY;
    const referenceDate = new Date().toISOString().slice(0, 10);

    const { plan, error: planError, notes } = await planQueryFromQuestion({
      question: question.trim(),
      columns: doc.columns,
      rows: doc.rows,
      referenceDate,
      apiKey,
    });

    if (planError && !plan) {
      return res.json({
        ok: false,
        error: planError,
        notes: notes || null,
      });
    }

    const colNames = doc.columns.map((c) => c.name);
    const validationError = validatePlan(plan, colNames);
    if (validationError) {
      return res.json({
        ok: false,
        error: validationError,
        plan,
      });
    }

    const result = executePlan(doc.rows, plan);
    if (result.error) {
      return res.json({ ok: false, error: result.error, plan });
    }

    res.json({
      ok: true,
      notes: notes || plan.notes || null,
      plan,
      result,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'Ask failed' });
  }
});

const PORT = Number(process.env.PORT) || 4000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/logistics_qa';

async function main() {
  await mongoose.connect(MONGO_URI);
  app.listen(PORT, () => {
    console.log(`API http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
