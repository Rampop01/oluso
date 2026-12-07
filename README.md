# Oluso

**Run by an agent. Guarded by the chain.**

Oluso is an AI agent that runs an **ajo** (a rotating savings group, also called esusu or adashe) inside a Telegram group. Members pay and get paid with **MiniPay** on Celo. The pot sits in the **OlusoPot** contract, which has no owner and no withdraw function, so nobody can take it.

*Our money, in our hands.*

## Who it's for

A group of friends or market traders in Nigeria who already run an ajo over WhatsApp or Telegram and pay a collector by bank transfer. Today that ajo depends on trust:

| What goes wrong today | What Oluso does instead |
| --- | --- |
| The collector runs away with the pot | Money sits in a contract with no owner and no withdraw function. |
| The head's friends get paid first | The payout order comes from a future Celo block hash and is stored onchain. |
| "I don pay" arguments | Every contribution and payout is a public Celo transaction, and the agent posts the link in the group. |
| Someone skips a round | The agent reminds them, pays the pot out on the deadline anyway, and makes the skipper's own payout cover anyone who was left short. |

The head no longer has to chase payments, keep a spreadsheet or move money by hand. The agent does all of that in the chat.

## How it works

1. **Start in the group.** Someone says, for example, *"Oluso, abeg make we start ajo, 3k every day"*. The agent (an LLM on Groq) reads the amount and schedule and posts a card. Friends tap **Join**.
2. **Connect MiniPay once.** Each member opens the Oluso mini app in MiniPay and signs one message. That links their wallet to their Telegram account, with nothing to type, and Oluso remembers it for future ajos.
3. **The pot goes onchain.** The agent creates the circle in OlusoPot. Each member taps **I'm in**, which makes an onchain `join`.
4. **A fair draw.** The agent locks the draw to a *future* block, then finalises it from that block's hash. Nobody, including the agent, can pick the order.
5. **Rounds run themselves.** The agent calls each round in the group, reminds unpaid members halfway through, and calls `payout` when everyone has paid or the deadline has passed. Late payers drop to the back of the line.
6. **Currency.** Members agree the amount in naira. On mainnet today the pot holds USD₮ at the matching rate, because that's what members already have in MiniPay. The next step is a naira pot in cNGN, with a **Textile FX** USD₮→cNGN swap built into the Pay button.

Every transaction from the agent and from the mini app carries the Celo builder attribution tag `celo_7a9b8f9f6442` (ERC-8021, through `@celo/attribution-tags`).

## Repository

| Path | What it is |
| --- | --- |
| `contracts/` | Foundry project. `src/OlusoPot.sol` is the pot contract and `test/OlusoPot.t.sol` has 15 tests, including fuzzing. `test-token/TestNaira.sol` is a testnet-only token. |
| `bot/` | The Telegram agent (grammY + viem). `src/agent.ts` is the onchain loop, `src/index.ts` handles chat, `src/link.ts` links wallets. `scripts/agent-sim.ts` runs a full simulated ajo. |
| `app/` | The Next.js mini app that runs inside MiniPay (`/m`), plus the landing page. |
| `docs/` | Design notes and research on the ajo problem. |

## Run it yourself

The requirements are Node 20+, pnpm, Foundry and a Telegram bot token.

```bash
cp .env.example .env            # then fill in the values
cd contracts && forge test      # 15 passing

# deploy to Celo Sepolia (also deploys a test naira token)
cd ../bot && pnpm i
NETWORK=testnet npx tsx --env-file=../.env scripts/deploy.ts

# simulate a whole ajo: 3 members, a fair draw, one skipper, 3 payouts
npx tsx --env-file=../.env scripts/agent-sim.ts

pnpm start                      # the agent
cd ../app && pnpm i && pnpm dev # the mini app on :3010
```

To try it on a phone, turn on developer mode in MiniPay (Settings → About → tap the version number). Then use **Load test page** with `<APP_URL>/m`, and add `@Oluso_bot` to a Telegram group.

A mainnet deploy refuses to run unless `NETWORK=mainnet CONFIRM_MAINNET=yes` is set.

## Status

- Full ajo cycles run on Celo Sepolia: the join, the draw, contributions, a skipper settlement and the payouts, all tagged.
- **Celo mainnet** (all transactions tagged `celo_7a9b8f9f6442`):
  - OlusoPot: [`0x1f03efbfe3e2508dec72506039850084f9b1600c`](https://celoscan.io/address/0x1f03efbfe3e2508dec72506039850084f9b1600c) ([deploy tx](https://celoscan.io/tx/0x397c1b1821c4f951b896043820da2bc5cfa1d15bff3a945f10b03cd9614fac36))
  - Agent wallet: [`0x7A327020a177A2C60c65B4DD4b3E4EE687112346`](https://celoscan.io/address/0x7A327020a177A2C60c65B4DD4b3E4EE687112346)
  - ERC-8004 agent ID **10326** ([register tx](https://celoscan.io/tx/0x155769c031d22f410dd1f00f637c6356af7aaa160a2fbf140c24fcdca9c64cea))
  - Mainnet pots hold **USD₮**, the balance members already have in MiniPay. The naira amount from the chat is converted at `NGN_PER_USD`.
- **Next:** pay in cNGN by swapping USD₮→cNGN through the Textile FX RFQ before contributing. This isn't live yet; the swap path is designed but not shipped.

## Roadmap

- **Oluso Savings:** personal locked savings. Breaking a lock early costs 10%, and that 10% goes to your ajo group.
- Collateral, so a member who collects early can't stop paying.
- A MiniPay Discover listing, so the mini app opens with one tap.
