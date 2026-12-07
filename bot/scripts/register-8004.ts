// Registers the Oluso agent in the ERC-8004 Identity Registry on Celo mainnet, from the agent wallet (tagged).
//   NETWORK=mainnet CONFIRM_MAINNET=yes npx tsx --env-file=../.env scripts/register-8004.ts
import { verifyTx } from "@celo/attribution-tags";
import { parseAbi, parseEventLogs, type Hex } from "viem";
import { NETWORK, chain, clients, explorer } from "../src/chain.js";

if (NETWORK !== "mainnet" || process.env.CONFIRM_MAINNET !== "yes") throw new Error("mainnet only, with CONFIRM_MAINNET=yes");
const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const abi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

const { account, publicClient, wallet } = clients(process.env.AGENT_KEY as Hex);
const card = {
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name: "Oluso",
  description:
    "AI agent that runs a Nigerian ajo (rotating savings group) in a Telegram group. Members pay and get paid with MiniPay; the pot sits in the OlusoPot contract, which nobody can drain.",
  image: "",
  services: [{ name: "telegram", endpoint: "https://t.me/Oluso_bot" }],
  x402Support: false,
  active: true,
  registrations: [],
  supportedTrust: ["reputation"],
  contracts: { olusoPot: process.env.MAINNET_OLUSO_POT },
};
const uri = "data:application/json;base64," + Buffer.from(JSON.stringify(card)).toString("base64");

const hash = await wallet.writeContract({ address: REGISTRY, abi, functionName: "register", args: [uri], chain, account });
const r = await publicClient.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error(`register failed: ${hash}`);
const minted = parseEventLogs({ abi, logs: r.logs, eventName: "Transfer" }).find((l) => l.address.toLowerCase() === REGISTRY.toLowerCase());
const tag = await verifyTx({ client: publicClient, hash });
console.log(`ERC-8004 agentId: ${minted?.args.tokenId}\n  owner ${account.address}\n  tx ${explorer}/tx/${hash}\n  tag ${tag ? tag.codes.join(",") : "MISSING"}`);
