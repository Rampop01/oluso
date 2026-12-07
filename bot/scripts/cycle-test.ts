// End-to-end ajo on Celo Sepolia with throwaway wallets: create -> join -> draw -> 3 rounds of pay + payout.
//   NETWORK=testnet npx tsx --env-file=../.env scripts/cycle-test.ts
import { verifyTx } from "@celo/attribution-tags";
import { erc20Abi, formatUnits, parseEther, parseEventLogs, type Hex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { chain, clients, explorer, NETWORK } from "../src/chain.js";
import { olusoPotAbi } from "../src/olusoPotAbi.js";

if (NETWORK !== "testnet") throw new Error("testnet only");
const POT = process.env.TESTNET_OLUSO_POT as Hex;
const TOKEN = process.env.TESTNET_NAIRA_TOKEN as Hex;
const mintAbi = [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] }] as const;
const AMT = 3_000_000_000n; // ₦3,000 (6 decimals)

const head = clients(process.env.TESTNET_DEPLOYER_KEY as Hex);
const others = [clients(generatePrivateKey()), clients(generatePrivateKey())];
const all = [head, ...others];
const pc = head.publicClient;
let untagged = 0;

async function send(who: typeof head, label: string, p: Promise<Hex>) {
  const hash = await p;
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted ${hash}`);
  if (!(await verifyTx({ client: pc, hash }))) untagged++;
  console.log(`  ✓ ${label.padEnd(28)} ${explorer}/tx/${hash}`);
  return r;
}
const w = (c: typeof head, fn: string, args: unknown[], to: Hex = POT, abi: any = olusoPotAbi) =>
  c.wallet.writeContract({ address: to, abi, functionName: fn, args, chain, account: c.account } as any) as Promise<Hex>;

console.log("Funding test members with a little CELO for gas…");
for (const o of others)
  await send(head, `gas -> ${o.account.address.slice(0, 8)}`, head.wallet.sendTransaction({ to: o.account.address, value: parseEther("0.03"), chain, account: head.account }));
for (const c of all) await send(c, `mint tNGN ${c.account.address.slice(0, 8)}`, w(c, "mint", [c.account.address, AMT * 3n], TOKEN, mintAbi));
for (const c of all) await send(c, `approve ${c.account.address.slice(0, 8)}`, w(c, "approve", [POT, AMT * 3n], TOKEN, erc20Abi));

console.log("Create circle (30s rounds, 10s grace)…");
const members = all.map((c) => c.account.address);
const rc = await send(head, "createCircle", w(head, "createCircle", [TOKEN, AMT, 30n, 10n, head.account.address, members]));
const id = parseEventLogs({ abi: olusoPotAbi, logs: rc.logs, eventName: "CircleCreated" })[0].args.id;
console.log(`  circle id ${id}`);
for (const c of all) await send(c, `join ${c.account.address.slice(0, 8)}`, w(c, "join", [id]));
await send(head, "armDraw", w(head, "armDraw", [id]));
// wait for the draw block (3 blocks ≈ a few seconds)
const target = (await pc.getBlockNumber()) + 4n;
while ((await pc.getBlockNumber()) < target) await new Promise((r) => setTimeout(r, 1000));
const fr = await send(head, "finalizeDraw", w(head, "finalizeDraw", [id]));
// Read at the confirmed block: public RPC nodes can lag a few seconds behind.
const order = (await pc.readContract({ address: POT, abi: olusoPotAbi, functionName: "getOrder", args: [id], blockNumber: fr.blockNumber })) as Hex[];
console.log("  order:", order.map((a) => a.slice(0, 8)).join(" -> "));

const at0 = fr.blockNumber;
const before = await Promise.all(members.map((m) => pc.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [m], blockNumber: at0 })));
let last: Awaited<ReturnType<typeof send>> | undefined;
for (let r = 0; r < 3; r++) {
  console.log(`Round ${r + 1}`);
  for (const c of all) await send(c, `contribute ${c.account.address.slice(0, 8)}`, w(c, "contribute", [id]));
  last = await send(head, "payout", w(head, "payout", [id]));
}
const at1 = last!.blockNumber;
const after = await Promise.all(members.map((m) => pc.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [m], blockNumber: at1 })));
console.log("\nNet change per member (should be 0: paid 3 × ₦3,000, got the ₦9,000 pot once):");
members.forEach((m, i) => console.log(`  ${m.slice(0, 8)}  ${formatUnits(after[i] - before[i], 6)}`));
const potBal = await pc.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [POT], blockNumber: at1 });
console.log(`Pot balance left: ${formatUnits(potBal, 6)}   untagged txs: ${untagged}`);
