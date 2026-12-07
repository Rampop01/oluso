import { Logo } from "@/components/Shell";
import { MiniPayRedirect } from "@/components/MiniPayRedirect";

const steps = [
  ["01", "Start it in your group chat", "Add @Oluso_bot to your Telegram group and say \"Oluso, start an ajo, 3k weekly\". Friends tap Join."],
  ["02", "Connect MiniPay", "Each member links the MiniPay wallet they pay from and get paid into. No seed phrases, no new app."],
  ["03", "A fair draw nobody controls", "The payout order comes from a future Celo block. Not the head, not the agent, not a friend of a friend."],
  ["04", "The pot can't walk away", "Contributions sit in the OlusoPot contract. It only pays the person whose turn it is, and nobody can take it out early."],
];

const problems = [
  ["Collector runs away", "Funds sit in a contract with no owner and no withdraw. There is nothing to run away with."],
  ["Friends get paid first", "Order is drawn from a future block hash and stored onchain for anyone to check."],
  ["Someone collects and stops paying", "Late payers drop to the back of the line automatically, so they can't jump the queue."],
  ["“I don pay” arguments", "Every contribution and payout is a public Celo transaction with a link."],
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <MiniPayRedirect />
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-5">
        <Logo />
        <a href="https://t.me/Oluso_bot" className="btn btn-secondary h-10 text-sm">
          Open in Telegram
        </a>
      </header>

      <section className="grid-paper border-y border-line">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:py-24">
          <span className="pill pill-turn">
            <span className="live-dot" /> Live on Celo
          </span>
          <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-[1.05] sm:text-6xl">
            Run by an agent.
            <br />
            <span className="text-sky-deep">Guarded by the chain.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-70">
            Oluso is an AI agent that runs your ajo inside your Telegram group. Members pay and get paid with MiniPay. The
            pot sits in a contract nobody can take from.
          </p>
          <p className="mt-6 font-mono text-sm text-ink-50">Our money, in our hands.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="https://t.me/Oluso_bot?startgroup=ajo" className="btn btn-primary">
              Add Oluso to your group
            </a>
            <a href="#how" className="btn btn-secondary">
              How it works
            </a>
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto w-full max-w-5xl px-5 py-16">
        <p className="label">How it works</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {steps.map(([k, t, d]) => (
            <div key={k} className="card p-6">
              <span className="font-mono text-sm text-sky-deep">{k}</span>
              <h3 className="mt-3 text-lg font-semibold">{t}</h3>
              <p className="mt-2 text-ink-70">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-line bg-paper-dim">
        <div className="mx-auto w-full max-w-5xl px-5 py-16">
          <p className="label">What goes wrong with ajo today</p>
          <div className="mt-6 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-2">
            {problems.map(([p, fix]) => (
              <div key={p} className="bg-card p-6">
                <p className="font-semibold">{p}</p>
                <p className="mt-2 text-ink-70">{fix}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto w-full max-w-5xl px-5 py-10 text-sm text-ink-50">
        Oluso · an ajo guardian on Celo
      </footer>
    </div>
  );
}
