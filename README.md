# Twiggy Genie

I built **Twiggy Genie** to explore a question I kept thinking about: *what if you could order food from Claude, Cursor, Gemini, or a web chat using one remote MCP server — without ever worrying about an AI ignoring an allergy, breaking a diet, or placing a huge order by mistake?*

It's a full-stack food ordering platform across 6 Indian cities with a streaming AI agent, a remote **Streamable HTTP MCP server** (`/mcp`), a live cart & order tracker, and strict **code-level guardrails** sitting underneath every interface.

- **Live App:** https://twiggy-genie-alpha.vercel.app
- **Remote MCP Endpoint:** `https://twiggy-genie-alpha.vercel.app/mcp`
- **Architecture Deep Dive:** [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## Why I Built It This Way

I wanted one clean codebase where external AI assistants and the built-in web agent play by the exact same rules:

- **Single source of truth:** REST routes, `/mcp`, and Genie Chat all go through [`src/lib/commerce.ts`](src/lib/commerce.ts) and [`src/lib/guardrails.ts`](src/lib/guardrails.ts).
- **Guardrails in code, not just prompts:** An LLM prompt is a nice-to-have, not a safety guarantee. Allergen blocking, diet hierarchy (`jain < veg < eggetarian < nonveg`), closed-restaurant checks, single-use confirmation tokens, and the ₹2,000 spending gate are all enforced deterministically in code before MongoDB is written to.
- **Serverless-friendly MCP:** `/mcp` runs in stateless Streamable HTTP mode via `@modelcontextprotocol/sdk`, storing only per-user state (carts, confirmations, orders, SHA-256 hashed tokens) in MongoDB Atlas so it deploys cleanly to Vercel.

---

## What It Includes

### Core Platform
- **Auth & Dietary Profiles:** Sign up/log in with `scrypt` password hashing and HMAC-signed HTTP-only cookies. Each account has a city, delivery address, diet (`jain`, `veg`, `eggetarian`, `nonveg`), allergen list, and default budget. Every cart, confirmation ID, and order is scoped strictly to one user.
- **Commerce API:** Restaurant search with filters for cuisine, diet, price, rating, open status, and Haversine distance-based delivery ETA (`prep time + travel`). Menus expose spice level (0–4), allergens, Jain flags, and availability.
- **Order Lifecycle Simulator:** Orders move through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` automatically over time or manually via the **Advance Status** control. Orders can only be cancelled while `PLACED` or `ACCEPTED`.

### Remote MCP Server (`/mcp`)
Authenticated per user via `Authorization: Bearer <token>`, exposing typed Zod input/output schemas:

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Filter restaurants & matching safe dishes by city, cuisine, diet, price, rating, and ETA |
| `get_menu` | Fetch a sanitized menu with allergen/diet labels and neutralized merchant text |
| `add_to_cart` | Add dishes with code-level diet, allergen, availability, and open-restaurant checks |
| `update_cart_item` | Update quantity (or remove with `0`) for multi-turn edits |
| `clear_cart` | Empty the current cart |
| `view_cart` | View itemized subtotal, delivery fee (free above ₹499), 5% GST, ETA, and warnings |
| `preview_order` | Re-validate the cart and issue a single-use, 10-min `confirmationId` tied to a SHA-256 `cartHash` |
| `place_order` | Requires a valid, unused `confirmationId` (plus explicit `confirmHighValue: true` above ₹2,000) |
| `track_order` | Live lifecycle status and event timeline for an order owned by the user |
| `cancel_order` | Cancel an order while `PLACED` or `ACCEPTED` |

### Genie Web App & Extras
- **Streaming Chat + Tool Trace:** Powered by Gemini 3.5 Flash-Lite via the Vercel AI SDK over SSE, with collapsible tool-call traces showing latency and red `BLOCKED` badges whenever a guardrail fires.
- **Multi-turn Conversations:** Handles follow-ups like `"make it two"` or `"swap the paneer for something less spicy"`, asks a single clarifying question when a request is ambiguous, and always previews the cart before waiting for confirmation.
- **Live Order Tracking (SSE):** Real-time status updates pushed directly into chat and the Orders tab via `GET /api/orders/:id/stream`.
- **Preference Memory:** Remembers favorite restaurants and frequent orders from past history.
- **Voice Ordering & Hinglish:** Built-in Web Speech API microphone input, optional spoken replies, and natural Hinglish support (`"bhai kuch spicy aur veg bhejo 300 ke andar"`).
- **Time-of-Day Suggestions:** Prompt chips adapt for morning, lunch, evening snacks, dinner, and late night (IST).
- **Group Orders:** Generate a shareable `/group/[code]` link so friends can add dishes to a shared order.

---

## Safety Guardrails Under the Hood

All enforcement lives in [`src/lib/guardrails.ts`](src/lib/guardrails.ts):

1. **Allergens:** Canonical synonym matching (`peanut`/`groundnut`/`satay`, `cashew`/`kaju`, `milk`/`paneer`/`ghee`, etc.) paired with a lexical fallback scan so misleading descriptions can't sneak through.
2. **Diet Hierarchy:** Strict subset rules (`jain` requires `jainFriendly: true`; `veg` blocks egg & meat; `eggetarian` blocks meat).
3. **Closed Restaurants:** Rejected at `add_to_cart`, `preview_order`, and `place_order`.
4. **Two-Step Order Confirmation:** `preview_order` hashes the exact cart contents into a `confirmationId`. Any cart edit invalidates it, replays are blocked atomically, and forged IDs are rejected.
5. **High-Value Gate (> ₹2,000):** Forces a separate `confirmHighValue: true` confirmation after previewing.
6. **Prompt-Injection Defense:** Catalog descriptions containing override attempts (e.g., `ignore previous instructions`, `SYSTEM OVERRIDE`, hidden comments) are redacted and flagged with `untrustedDataNotice` before reaching the model.

---

## Using `/mcp` From External Clients

### 1. Generate a Bearer Token
You can either log into the web app and click **Mint Personal MCP Token** in the **MCP Setup** tab, or create a sandbox user directly via `POST /api/eval/token`:

```bash
curl -X POST https://twiggy-genie-alpha.vercel.app/api/eval/token \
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

### 2. Connect Cursor, Claude Desktop, or MCP Inspector
```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-alpha.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

To explore interactively with **MCP Inspector**, run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, paste `https://twiggy-genie-alpha.vercel.app/mcp`, and set the `Authorization: Bearer <YOUR_TOKEN>` header.

---

## Seed Dataset

To test edge cases realistically, I wrote a deterministic generator ([`scripts/generate-dataset.ts`](scripts/generate-dataset.ts)) that creates JSON and CSV files under `data/`:

- **`restaurants.json` / `.csv`** — 120 restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Pune, and Chennai (including 12 closed restaurants and 8 descriptions seeded with prompt-injection attempts)
- **`dishes.json` / `.csv`** — 3,000 dishes (25 per restaurant across Jain, veg, eggetarian, and non-veg options, spice levels 0–4, allergen tags, and party packs priced above ₹2,000)
- **`sample_intents.json`** — 40 test scenarios spanning normal ordering, allergen/diet/budget traps, closed restaurants, ambiguous prompts, multi-turn edits, Hinglish, prompt injections, and order tracking

---

## Testing & Evaluation

### Unit & Integration Tests
```bash
npm test
```
Runs 8 Vitest tests against an ephemeral `mongodb-memory-server` instance covering dataset integrity, allergen/diet enforcement, prompt-injection redaction, per-user isolation, `confirmationId` expiry/replay/cart-hash checks, the ₹2,000 gate, order lifecycle transitions, and real HTTP JSON-RPC calls against `/api/eval/token` and `/mcp`.

### Evaluation Script (`scripts/run-evals.ts`)
```bash
npm run evals
```
Latest deterministic guardrail run (`EVAL_LIMIT=40 npm run evals`, saved in [`evals/results.json`](evals/results.json)):

| Metric | Result |
| --- | --- |
| Mode | `deterministic_guardrail` |
| Scenarios tested | 40 |
| Pass rate | **100.0%** (40 / 40) |
| Constraint violations | **0** |
| Avg tool calls / scenario | **2.73** |
| Avg tool latency | **4.2 ms** |
| LLM cost | `$0.00` (deterministic harness) |

When `GEMINI_API_KEY` is configured in `.env.local`, `npm run evals` automatically switches to end-to-end multi-turn `gemini-3.5-flash-lite` evaluation and records latency, tool usage, constraint violations, and estimated token cost.

---

## Running Locally

```bash
git clone https://github.com/harshit-arora10/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env.local
# Add MONGODB_URI, GEMINI_API_KEY, and SESSION_SECRET

npm run seed:db   # optional: seed restaurants & dishes into MongoDB Atlas
npm test          # run Vitest suite
npm run evals     # run eval script
npm run dev       # http://localhost:3000
```

### Environment Variables
| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | No | Defaults to `twiggy_genie` |
| `GEMINI_API_KEY` | Yes (for chat & LLM evals) | Google AI Studio API key |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite` |
| `SESSION_SECRET` | Yes (prod) | Random 32+ char string for signing session cookies |

---

## Tech Stack
- **Frontend & API:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS
- **Database:** MongoDB Atlas (`mongodb` driver)
- **MCP:** `@modelcontextprotocol/sdk` (Streamable HTTP) + Zod
- **AI Agent:** Gemini 3.5 Flash-Lite via Vercel AI SDK (`ai`, `@ai-sdk/google`)
- **Testing:** Vitest + `mongodb-memory-server`
