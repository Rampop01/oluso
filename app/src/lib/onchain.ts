"use client";
import { createPublicClient, createWalletClient, custom, defineChain, erc20Abi, http, type EIP1193Provider, type Hex } from "viem";
import { celo } from "viem/chains";
import { withAttribution } from "@celo/attribution-tags";
import { ATTRIBUTION_TAG } from "./chain";
import { olusoPotAbi } from "./olusoPotAbi";

export const celoSepolia = defineChain({
  id: 11142220,
  name: "Celo Sepolia",
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: ["https://forno.celo-sepolia.celo-testnet.org"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://celo-sepolia.blockscout.com" } },
  testnet: true,
});

export type ChainInfo = { network: "testnet" | "mainnet"; chainId: number; pot: Hex; token: Hex; explorer: string };

export const chainFor = (info: ChainInfo) => (info.chainId === celo.id ? celo : celoSepolia);

export function reader(info: ChainInfo) {
  return createPublicClient({ chain: chainFor(info), transport: http() });
}

const mintAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] },
] as const;

/** Every write goes through a tagged wallet client (ERC-8021 suffix with our Celo tag). */
function writer(info: ChainInfo, account: Hex) {
  const eth = (window as unknown as { ethereum: EIP1193Provider }).ethereum;
  const raw = createWalletClient({ account, chain: chainFor(info), transport: custom(eth) });
  return withAttribution(ATTRIBUTION_TAG)(raw);
}

async function run(info: ChainInfo, account: Hex, address: Hex, abi: readonly unknown[], functionName: string, args: unknown[]) {
  const w = writer(info, account);
  const hash = (await w.writeContract({ address, abi, functionName, args, account, chain: chainFor(info) } as never)) as Hex;
  const r = await reader(info).waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The transaction failed.");
  return hash;
}

export const joinPot = (info: ChainInfo, me: Hex, potId: number) => run(info, me, info.pot, olusoPotAbi, "join", [BigInt(potId)]);

export async function payRound(info: ChainInfo, me: Hex, potId: number, amount: bigint, roundsLeft: number) {
  const pc = reader(info);
  const allowance = await pc.readContract({ address: info.token, abi: erc20Abi, functionName: "allowance", args: [me, info.pot] });
  // Approve the rest of the ajo at once, so later rounds are a single tap.
  if (allowance < amount) await run(info, me, info.token, erc20Abi, "approve", [info.pot, amount * BigInt(Math.max(1, roundsLeft))]);
  return run(info, me, info.pot, olusoPotAbi, "contribute", [BigInt(potId)]);
}

export const mintTestNaira = (info: ChainInfo, me: Hex) => run(info, me, info.token, mintAbi, "mint", [me, 50_000_000_000n]);

export type PotView = {
  status: number;
  round: number;
  amount: bigint;
  deadline: number;
  joined: boolean;
  paid: boolean;
  balance: bigint;
  next: Hex | null;
};

export async function readPot(info: ChainInfo, me: Hex, potId: number): Promise<PotView> {
  const pc = reader(info);
  const blockNumber = await pc.getBlockNumber();
  const id = BigInt(potId);
  const read = <T,>(address: Hex, abi: readonly unknown[], functionName: string, args: unknown[]) =>
    pc.readContract({ address, abi, functionName, args, blockNumber } as never) as Promise<T>;
  const c = await read<{ status: number; round: number; amount: bigint; startTime: bigint; roundDuration: bigint }>(info.pot, olusoPotAbi, "getCircle", [id]);
  const [joined, paid, balance, order] = await Promise.all([
    read<boolean>(info.pot, olusoPotAbi, "joined", [id, me]),
    read<boolean>(info.pot, olusoPotAbi, "paid", [id, BigInt(c.round), me]),
    read<bigint>(info.token, erc20Abi, "balanceOf", [me]),
    read<Hex[]>(info.pot, olusoPotAbi, "getOrder", [id]),
  ]);
  return {
    status: Number(c.status),
    round: Number(c.round),
    amount: c.amount,
    deadline: Number(c.startTime) + (Number(c.round) + 1) * Number(c.roundDuration),
    joined,
    paid,
    balance,
    next: order[Number(c.round)] ?? null,
  };
}
