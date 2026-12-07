// Runs the real agent logic on testnet with 3 throwaway members and a fake Telegram that prints messages.
//   npx tsx --env-file=../.env scripts/agent-sim.ts      (stop the live bot first)
import { erc20Abi, parseEther, type Hex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { chain, clients, retry } from "../src/chain.js";
import { olusoPotAbi } from "../src/olusoPotAbi.js";
import { store, type Circle } from "../src/store.js";
import { createPot, tick } from "../src/agent.js";

process.env.ROUND_SECONDS = "40";
const POT = process.env.TESTNET_OLUSO_POT as Hex;
const TOKEN = process.env.TESTNET_NAIRA_TOKEN as Hex;
const mintAbi = [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] }] as const;
const strip = (s: string) => s.replace(/<[^>]+>/g, "");
const api = { sendMessage: async (_: number, text: string) => console.log("  [group] " + strip(text).replace(/\n+/g, " | ")) } as never;

const head = clients(process.env.TESTNET_DEPLOYER_KEY as Hex);
const ms = [clients(generatePrivateKey()), clients(generatePrivateKey()), clients(generatePrivateKey())];
const wait = (h: Hex) => head.publicClient.waitForTransactionReceipt({ hash: h });
const w = (c: typeof head, address: Hex, abi: any, fn: string, args: unknown[]) =>
  c.wallet.writeContract({ address, abi, functionName: fn, args, chain, account: c.account } as never).then((h) => wait(h as Hex));

for (const m of ms) await wait(await head.wallet.sendTransaction({ to: m.account.address, value: parseEther("0.06") /* refunded at the end */, chain, account: head.account }) as Hex);
for (const m of ms) await w(m, TOKEN, mintAbi, "mint", [m.account.address, 9_000_000_000n]);
for (const m of ms) await w(m, TOKEN, erc20Abi, "approve", [POT, 9_000_000_000n]);

const chatId = -999000 - Math.floor(Math.random() * 1000);
const c: Circle = {
  chatId, name: "Sim Ajo", amountNgn: 3000, intervalDays: 1, headTgId: 1, status: "linking", promises: [], createdAt: Date.now(),
  members: ms.map((m, i) => ({ tgId: 100 + i, name: ["Ada", "Bola", "Chidi"][i], wallet: m.account.address, joinedAt: Date.now() })),
};
store.put(c);
try {
  await createPot(api, c);
  const id = BigInt(store.get(chatId)!.potId!);
  for (const m of ms) await retry(() => w(m, POT, olusoPotAbi, "join", [id]));
  const pay = new Set<number>();
  for (let i = 0; i < 80 && store.get(chatId)!.status !== "done"; i++) {
    await tick(api);
    const cur = store.get(chatId)!;
    // Members pay each round once it's active; Chidi skips round 1 to test the late rule.
    if (cur.status === "active" && !pay.has(cur.chain!.round)) {
      pay.add(cur.chain!.round);
      await new Promise((r) => setTimeout(r, 5000)); // let every RPC node see the new round
      for (const [k, m] of ms.entries())
        if (!(k === 2 && cur.chain!.round === 0)) await retry(() => w(m, POT, olusoPotAbi, "contribute", [id]));
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  console.log("final status:", store.get(chatId)!.status);
} finally {
  store.remove(chatId);
  // Send leftover test CELO back to the deployer so the faucet money isn't stranded.
  for (const m of ms) {
    const bal = await head.publicClient.getBalance({ address: m.account.address });
    const gas = 21_000n * 120_000_000_000n;
    if (bal > gas) await m.wallet.sendTransaction({ to: head.account.address, value: bal - gas, chain, account: m.account, gas: 21_000n, maxFeePerGas: 120_000_000_000n } as never).catch(() => {});
  }
}
