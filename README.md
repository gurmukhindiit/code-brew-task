# Shipment QA — Interview prototype

Internal-style tool for logistics managers: upload a **CSV** of shipments, ask questions in **plain English**, and get a **chart** (bar/line) and **table** backed by real aggregations on the uploaded rows.

## Stack

- **Frontend:** React (Vite), Recharts  
- **Backend:** Node.js (Express), MongoDB (Mongoose)  
- **AI:** OpenAI Chat Completions (`gpt-4o-mini` by default) returns a **JSON query plan**; the server executes it with a **whitelist** (filters, group-by, aggregations, sort, limit) so answers are grounded in your data.

## Prerequisites

- Node **16.20+** (recommended **18+** for latest tooling)
- **MongoDB Atlas** cluster (or local MongoDB if you override `MONGO_URI`)
- OpenAI API key (optional for UI/upload; required for natural-language answers)

### MongoDB Atlas

1. In Atlas: **Database** → **Connect** → **Drivers** → copy the **SRV** connection string.
2. Replace `<password>` with your database user’s password. If the password contains `@`, `#`, `/`, etc., [URL-encode](https://www.mongodb.com/docs/atlas/troubleshoot-connection/#special-characters-in-connection-string-passwords) it.
3. Set the path to your database name, e.g. `...mongodb.net/logistics_qa?...`
4. **Network Access**: allow your IP (or `0.0.0.0/0` for quick testing only).

## Setup

```bash
cd server
cp .env.example .env
# Edit .env: MONGO_URI (Atlas SRV string), OPENAI_API_KEY

npm install
npm run dev
```

In another terminal:

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` to **http://localhost:4000**.

## Try it

1. Upload `sample-data/shipments.csv`.
2. Ask: *Which routes had the most total delays in March 2026?* or *Show carriers by average delay.*

## Design notes (for interview discussion)

- **Safety:** The model does not run arbitrary code; it only fills a structured plan that the server validates and executes.
- **Scale:** Prototype caps rows per upload; production would use columnar storage, pre-aggregates, or a warehouse.
- **Accuracy:** Relative dates (e.g. “last month”) use a reference date sent to the model plus explicit filter ops on date columns.

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Liveness |
| GET | `/api/datasets` | List uploads |
| GET | `/api/datasets/:id` | Metadata + preview |
| POST | `/api/datasets/upload` | Multipart `file` (CSV) |
| POST | `/api/datasets/:id/ask` | JSON `{ "question": "..." }` |
