// Deploys OlusoPot (and, on testnet only, the free-mint Test Naira token).
//   NETWORK=testnet pnpm tsx --env-file=../.env scripts/deploy.ts
// Mainnet needs NETWORK=mainnet CONFIRM_MAINNET=yes and DEPLOYER_KEY.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { verifyTx } from "@celo/attribution-tags";
import type { Hex } from "viem";
import { NETWORK, chain, clients, explorer } from "../src/chain.js";

const out = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, "../../contracts/out", `${name}.sol`, `${name}.json`), "utf8"));

const key = (NETWORK === "mainnet" ? process.env.DEPLOYER_KEY : process.env.TESTNET_DEPLOYER_KEY) as Hex | undefined;
if (!key) throw new Error(`Missing ${NETWORK === "mainnet" ? "DEPLOYER_KEY" : "TESTNET_DEPLOYER_KEY"}`);
if (NETWORK === "mainnet" && process.env.CONFIRM_MAINNET !== "yes") throw new Error("Refusing mainnet without CONFIRM_MAINNET=yes");

const { account, publicClient, wallet } = clients(key);
console.log(`Network: ${chain.name} (${chain.id})  deployer: ${account.address}`);

async function deploy(name: string) {
  const hash = await wallet.sendTransaction({ data: out(name).bytecode.object as Hex, chain, account });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`${name} deploy failed: ${hash}`);
  const tag = await verifyTx({ client: publicClient, hash });
  console.log(`${name}: ${r.contractAddress}\n  tx ${explorer}/tx/${hash}\n  tag ${tag ? tag.codes.join(",") : "MISSING"}`);
  if (!tag) throw new Error("Attribution tag missing; stop.");
  return r.contractAddress;
}

const pot = await deploy("OlusoPot");
const token = NETWORK === "testnet" ? await deploy("TestNaira") : "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f";
console.log(`\nAdd to .env:\n${NETWORK.toUpperCase()}_OLUSO_POT=${pot}\n${NETWORK.toUpperCase()}_NAIRA_TOKEN=${token}`);
