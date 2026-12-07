// Network config shared by the agent and scripts. NETWORK=testnet (Celo Sepolia) or mainnet (Celo).
import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { withAttribution } from "@celo/attribution-tags";

/** Our Celo builder attribution tag. Every transaction the agent sends carries it. */
export const ATTRIBUTION_TAG = "celo_7a9b8f9f6442";

export const celoSepolia = defineChain({
  id: 11142220,
  name: "Celo Sepolia",
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: ["https://forno.celo-sepolia.celo-testnet.org"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://celo-sepolia.blockscout.com" } },
  testnet: true,
});

export const NETWORK = process.env.NETWORK === "mainnet" ? "mainnet" : "testnet";
export const chain = NETWORK === "mainnet" ? celo : celoSepolia;
export const explorer = NETWORK === "mainnet" ? "https://celoscan.io" : "https://celo-sepolia.blockscout.com";

export function clients(privateKey: Hex) {
  const k = String(privateKey ?? "").trim();
  const account = privateKeyToAccount((k.startsWith("0x") ? k : `0x${k}`) as Hex);
  const publicClient = createPublicClient({ chain, transport: http(process.env.RPC_URL) });
  const raw = createWalletClient({ account, chain, transport: http(process.env.RPC_URL) });
  // Tagged wallet: sendTransaction / writeContract append the ERC-8021 suffix.
  const wallet = withAttribution(ATTRIBUTION_TAG)(raw);
  return { account, publicClient, wallet };
}

/** Retry a read a few times: Celo's public RPC is several nodes and some lag a block or two. */
export async function retry<T>(fn: () => Promise<T>, tries = 5, ms = 1500): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, ms));
    }
  }
}
