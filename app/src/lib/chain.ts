import { celo } from "viem/chains";

export const chain = celo;

/** Our Celo builder attribution tag. Every transaction Oluso sends or asks a member to send carries it. */
export const ATTRIBUTION_TAG = "celo_7a9b8f9f6442";

export const TOKENS = {
  USDT: { address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", decimals: 6, symbol: "USD₮" },
  cNGN: { address: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f", decimals: 6, symbol: "cNGN" },
} as const;

/** Set once OlusoPot is deployed to Celo mainnet. */
export const OLUSO_POT = (process.env.NEXT_PUBLIC_OLUSO_POT ?? "") as `0x${string}` | "";

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Must match bot/src/link.ts claimMessage exactly. */
export const claimMessage = (code: string) => `Oluso: link this wallet to my Telegram. Code ${code}`;

export const BOT_USERNAME = "Oluso_bot";
