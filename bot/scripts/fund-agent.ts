// Sends 0.2 CELO (tagged) from DEPLOYER_KEY to the agent wallet on Celo mainnet.
//   NETWORK=mainnet CONFIRM_MAINNET=yes DEPLOYER_KEY=... npx tsx --env-file=../.env scripts/fund-agent.ts
import { parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { verifyTx } from "@celo/attribution-tags";
import { NETWORK, chain, clients, explorer } from "../src/chain.js";

if (NETWORK !== "mainnet" || process.env.CONFIRM_MAINNET !== "yes") throw new Error("mainnet only, with CONFIRM_MAINNET=yes");
const agent = privateKeyToAccount(process.env.AGENT_KEY as Hex).address;
const { account, publicClient, wallet } = clients(process.env.DEPLOYER_KEY as Hex);
const hash = await wallet.sendTransaction({ to: agent, value: parseEther("0.2"), chain, account });
await publicClient.waitForTransactionReceipt({ hash });
const tag = await verifyTx({ client: publicClient, hash });
console.log(`Funded agent ${agent} with 0.2 CELO\n  tx ${explorer}/tx/${hash}\n  tag ${tag ? tag.codes.join(",") : "MISSING"}`);
