import OpenAI from 'openai';

const PLAN_INSTRUCTION = `You translate a user's English question about a shipment/logistics CSV into a JSON query plan ONLY.
The app executes your plan safely (whitelist). Output strictly valid JSON, no markdown.

Schema:
{
  "title": "short chart/table title",
  "filters": [ { "field": "column_name", "op": "eq"|"ne"|"gt"|"gte"|"lt"|"lte"|"contains", "value": string or number } ],
  "groupBy": "column_name" or omit for raw rows table,
  "aggregations": [ { "op": "count"|"sum"|"avg"|"min"|"max", "field": "column" (omit for count), "as": "alias" } ],
  "sort": [ { "field": "column", "dir": "asc"|"desc" } ],
  "limit": number (default 20, max 100),
  "visualization": { "type": "bar"|"line", "yKey": "aggregation alias from aggregations.as" },
  "notes": "optional short note for the user"
}

Rules:
- Use ONLY column names from the provided list.
- For "last month" / date ranges: use filters on a date column with gte/lte and ISO date strings YYYY-MM-DD if such a column exists.
- For "most delays" / "top routes": groupBy route-like column, sum or avg delay column, sort desc, limit 10-20.
- If the question needs a simple listing without grouping, omit groupBy and use filters only; limit rows.
- If you cannot map the question to columns, return: { "error": "explanation", "title": "Cannot answer" }

Today's reference date for relative phrases: use the REFERENCE_DATE from the user message.`;

function buildColumnSummary(columns, rows) {
  const lines = columns.map((c) => `- ${c.name} (${c.type})`);
  const sample = rows.slice(0, 15);
  return `Columns:\n${lines.join('\n')}\n\nSample rows (JSON):\n${JSON.stringify(sample, null, 0).slice(0, 12000)}`;
}

export async function planQueryFromQuestion({
  question,
  columns,
  rows,
  referenceDate,
  apiKey,
}) {
  if (!apiKey) {
    return {
      plan: null,
      raw: null,
      error: 'OPENAI_API_KEY is not set. Add it to server/.env to enable AI answers.',
    };
  }

  const client = new OpenAI({ apiKey });
  const userContent = `REFERENCE_DATE: ${referenceDate}\n\n${buildColumnSummary(columns, rows)}\n\nQuestion: ${question}`;

  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    temperature: 0.1,
    messages: [
      { role: 'system', content: PLAN_INSTRUCTION },
      { role: 'user', content: userContent },
    ],
    response_format: { type: 'json_object' },
  });

  const text = completion.choices[0]?.message?.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { plan: null, raw: text, error: 'Model returned non-JSON' };
  }

  if (parsed.error) {
    return { plan: null, raw: text, error: parsed.error, notes: parsed.notes };
  }

  return { plan: parsed, raw: text, error: null, notes: parsed.notes };
}
