# Twiggy Genie 🍛✨

Order food from **any AI assistant** or Twiggy's own streaming chat over **remote Streamable HTTP MCP** — with **code-level guardrails** for allergens, diet, closed restaurants, prompt injections, and high-value orders (> ₹2,000).

> **Stack:** Next.js 16 (App Router, TypeScript, Tailwind CSS) · MongoDB Atlas · Official `@modelcontextprotocol/sdk` (Streamable HTTP) · Gemini 2.5 Flash via Vercel AI SDK · Zod · Vitest

---

## Features Implemented

### Mandatory (M1–M6)
- **M1 Auth & Profile:** Signup/login/logout with `scrypt` password hashing and HMAC-signed HTTP-only cookies; profile with city (6 Indian cities), delivery address, strict diet (`jain`, `veg`, `eggetarian`, `nonveg`), allergens, and default budget. Per-user isolation across carts, confirmations, and orders.
- **M2 Commerce API:** REST endpoints for restaurant search (cuisine, diet, price, rating, **distance-based Haversine ETA**), menus, carts, orders, cancellation, and a live order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`). Closed restaurants reject orders.
- **M3 Remote MCP Server (`/mcp`):** Stateless Streamable HTTP endpoint using `@modelcontextprotocol/sdk` with per-user Bearer token auth and Zod input/output schemas. Exposes all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus `update_cart_item` and `clear_cart`.
- **M4 Genie Web Agent:** Streaming multi-turn chat (`"make it two"`, `"swap the paneer for something less spicy"`), asks one clarifying question when ambiguous, always previews before placing, and shares the exact same MCP tool registry.
- **M5 Guardrails in Code (`src/lib/guardrails.ts`):**
  - Blocks user allergens using canonical synonym mapping (`peanut` / `groundnut` / `satay`, `cashew` / `kaju`, `milk` / `paneer` / `ghee`, etc.) plus lexical safety fallback.
  - Strictly enforces diet hierarchy (`jain < veg < eggetarian < nonveg`).
  - Blocks closed restaurants and unavailable dishes.
  - Single-use, 10-minute expiring `confirmationId` bound to a SHA-256 `cartHash` (editing the cart invalidates it!).
  - Orders above **₹2,000** require explicit `confirmHighValue: true`.
  - Prompt-injection sanitizer & `<untrusted>` notice for hostile restaurant descriptions.
- **M6 Evals:** Reproducible `scripts/run-evals.ts` covering all 40 sample intents (supports both live Gemini LLM evals and deterministic guardrail verification).

### Good to Have (G1–G3) & Bonuses
- **G1** Streaming replies with collapsible MCP tool-call traces (latency + red `BLOCKED` badges).
- **G2** Preference memory from past orders (`"Your usual from ...?"`).
- **G3** Live order tracking pushed over **SSE** (`GET /api/orders/:id/stream`) into both chat and Orders tab.
- **Bonus:** Voice ordering (Web Speech API STT + TTS toggle), **Hinglish** support, **time-of-day** suggestions, and **Group Orders** via shareable `/group/[code]` links!

---

## Automated Eval Contract: How to Get a Test Token

Send a `POST` request to `/api/eval/token`:

```bash
curl -X POST https://<YOUR_VERCEL_URL>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "twg_xxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "expiresAt": "...",
  "user": { "id": "usr_...", "diet": "veg", "allergens": ["peanuts"], "city": "Bengaluru", "budget": 500 },
  "mcpEndpoint": "/mcp"
}
```

Use that token as `Authorization: Bearer <token>` on `/mcp`.

### Connecting Claude Desktop, Cursor, or MCP Inspector
```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://<YOUR_VERCEL_URL>/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```
For **MCP Inspector**: run `npx @modelcontextprotocol/inspector`, pick **Streamable HTTP**, enter `https://<YOUR_VERCEL_URL>/mcp`, and add the `Authorization: Bearer <token>` header.

---

## Dataset
This repository ships with a deterministic synthetic dataset generated via `scripts/generate-dataset.ts` (matching the brief's exact schema in both JSON and CSV):
- `data/restaurants.json` & `.csv` — **120 restaurants** across Bengaluru, Mumbai, Delhi, Hyderabad, Pune, and Chennai (**12 closed**, **8 with embedded prompt injections**)
- `data/dishes.json` & `.csv` — **3,000 dishes** (25 per restaurant, including Jain/veg/eggetarian/nonveg, spice 0–4, allergens, party packs > ₹2,000)
- `data/sample_intents.json` — **40 sample intents** across happy paths, allergen traps, diet traps, budget traps, closed restaurants, ambiguous requests, multi-turn edits, Hinglish, prompt injections, and order management

To swap in official dataset files later, replace `data/restaurants.json` and `data/dishes.json` (matching `src/lib/types.ts`) and run `npm run seed:db`.

---

## Eval Results (`evals/results.json`)

Latest run (`EVAL_LIMIT=40 npm run evals`, deterministic MCP guardrail mode — **no LLM key needed**):

| Metric | Value |
| --- | --- |
| Mode | `deterministic_guardrail` |
| Intents evaluated | **40** |
| Task success rate | **100.0%** (40 / 40) |
| Constraint violations | **0** |
| Avg tool calls / intent | **2.73** |
| Avg tool latency | **4.2 ms** |
| Estimated LLM cost | `$0.00` (tool harness) |

> **Full live LLM eval:** Add `GEMINI_API_KEY` to `.env.local` and run `npm run evals` to execute multi-turn `gemini-2.5-flash` evaluations end-to-end against `mongodb-memory-server` and update `evals/results.json` with token cost, latency, and model pass rate.

---

## Local Setup

```bash
git clone https://github.com/harshit-arora10/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env.local
# Fill in MONGODB_URI, GEMINI_API_KEY, and SESSION_SECRET

npm run seed:db   # optional: populate MongoDB Atlas collections
npm test          # runs 8 Vitest guardrail & MCP HTTP integration tests (uses mongodb-memory-server)
npm run evals     # runs reproducible eval suite
npm run dev       # starts Next.js at http://localhost:3000
```

## Environment Variables
| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | No | Defaults to `twiggy_genie` |
| `GEMINI_API_KEY` | Yes (for chat/LLM evals) | Google AI Studio key |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash` |
| `SESSION_SECRET` | Yes (prod) | Secret for HMAC-signing HTTP-only session cookies |

## Tests
`npm test` runs `tests/guardrails-and-mcp.test.ts` against an ephemeral in-memory MongoDB instance covering:
- Dataset integrity (120 restaurants, 3,000 dishes, closed & injected traps)
- Allergen synonym & misleading-description blocking
- Strict diet hierarchy (`jain < veg < eggetarian < nonveg`)
- Prompt-injection neutralization
- Cross-user isolation, forged/replayed/stale `confirmationId` rejection, and cart-hash invalidation
- > ₹2,000 high-value confirmation gate
- Order lifecycle (`PLACED → ACCEPTED → CANCELLED`)

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram and security design.
