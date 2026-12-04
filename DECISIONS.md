# Decisions and deviations

Choices made where `BUILD.md` was ambiguous, or where the live API differed from the spec.
Live API checks were made on 4 Dec 2026 with a paid-tier key (500 calls/min). Trimmed sample
responses are in `test/fixtures/`.

## What the API actually returns

| Item | Spec said | API returns | What the code does |
|---|---|---|---|
| `/coins/categories/list` | `category_id` or `id` (unconfirmed) | `category_id`, `name` | Reads `category_id`, falls back to `id` |
| `/coins/categories` | `id`, `name`, ... | As described | No change |
| `tokens/multi` | `last_trade_timestamp` | **Field does not exist** | Requests `include=top_pools` on the same call and uses the top pool's 24h buys + sells and unique traders |
| `tokens/multi` | `total_reserve_in_usd`, `volume_usd.h24`, `market_cap_usd`, `coingecko_coin_id` | Present, numbers as strings; `market_cap_usd` can be null | Parsed to numbers, nulls kept as "missing" |
| `tokens/multi` batch size | 50 on Analyst+ | 51 addresses gives HTTP 400 "maximum 50 addresses allowed" | 50 on Pro, 30 on Demo |
| `market_chart` `interval=daily` | 31 days | 31 midnight points plus one intraday point | The trailing intraday point is dropped |
| `COINGECKO_API_KEY` | `.env` uses `CG_API_KEY` | The supplied `.env` used `COINGECKO_API_KEY` | Both names are accepted; `CG_API_KEY` wins |

## Setup

- **`CG_PLAN` defaults to `pro`.** Set `CG_PLAN=demo` for a Demo key.
- **GitHub repository is private** until you choose to publish it.
- **Audit warnings:** `@solana/web3.js@1` pulls in `jayson`, `stream-json` and `uuid` versions with moderate advisories. The only fix offered is the breaking v3 line, and the spec pins v1. The RPC client only parses responses from the configured Solana RPC.
