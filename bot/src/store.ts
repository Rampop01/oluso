import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "store.json");

export type Member = {
  tgId: number;
  name: string;
  username?: string;
  wallet?: `0x${string}`;
  joinedAt: number;
};

export type Promise_ = {
  tgId: number;
  name: string;
  text: string; // what they said
  dueAt?: number; // unix ms, if a time was given
  createdAt: number;
  done?: boolean;
};

export type Circle = {
  chatId: number;
  name: string;
  amountNgn: number; // contribution per member per round
  intervalDays: number;
  headTgId: number;
  members: Member[];
  status: "inviting" | "linking" | "confirming" | "drawing" | "active" | "done";
  potId?: number; // OlusoPot circle id, once created onchain
  chain?: ChainState; // what the agent has already seen and announced onchain
  cardMessageId?: number; // the join card, edited as people join
  promises: Promise_[];
  createdAt: number;
};

/** A Telegram user's linked MiniPay wallet, remembered across ajos. */
export type User = { tgId: number; name: string; wallet: `0x${string}`; linkedAt: number };

export type ChainState = {
  network: "testnet" | "mainnet";
  roundSeconds: number;
  joined: string[]; // wallets that have confirmed onchain
  round: number; // round the agent last saw
  paid: string[]; // wallets that have paid the current round
  reminded?: boolean; // reminder sent for the current round
  drawAnnounced?: boolean; // the drawn order has been posted
  drawTx?: string;
  paidOutRound?: number; // last round the agent paid out (ignore stale views of it)
  announcedRound?: number; // last round whose "please pay" message was posted
  creating?: boolean; // createCircle in flight
};

type Data = { circles: Record<string, Circle>; users: Record<string, User> };

let data: Data = { circles: {}, users: {} };
try {
  data = { ...data, ...JSON.parse(readFileSync(FILE, "utf8")) };
} catch {
  /* first run */
}

function save() {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE + ".tmp", JSON.stringify(data, null, 2));
  renameSync(FILE + ".tmp", FILE);
}

export const store = {
  get(chatId: number): Circle | undefined {
    return data.circles[String(chatId)];
  },
  put(c: Circle) {
    data.circles[String(c.chatId)] = c;
    save();
  },
  remove(chatId: number) {
    delete data.circles[String(chatId)];
    save();
  },
  all(): Circle[] {
    return Object.values(data.circles);
  },
  user(tgId: number): User | undefined {
    return data.users[String(tgId)];
  },
  putUser(u: User) {
    data.users[String(u.tgId)] = u;
    save();
  },
  userByWallet(wallet: string): User | undefined {
    const w = wallet.toLowerCase();
    return Object.values(data.users).find((u) => u.wallet.toLowerCase() === w);
  },
};
