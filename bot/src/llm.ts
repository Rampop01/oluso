// Groq (OpenAI-compatible) for understanding group messages.
const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

export type Intent =
  | { intent: "create_ajo"; amount_ngn: number | null; interval_days: number | null; name: string | null }
  | { intent: "join" }
  | { intent: "status" }
  | { intent: "promise_to_pay"; when_text: string | null; hours_from_now: number | null }
  | { intent: "swap_request"; with_name: string | null }
  | { intent: "help" }
  | { intent: "none" };

const SYSTEM = `You read messages from a Nigerian Telegram group that uses Oluso, an AI agent that runs their ajo (rotating savings group).
Messages may be in English, Nigerian Pidgin, or mixed with Yoruba/Igbo/Hausa words.
Return ONLY a JSON object with one of these shapes:
{"intent":"create_ajo","amount_ngn":number|null,"interval_days":number|null,"name":string|null}  // someone wants to start/set up an ajo. "3k"=3000, "weekly"=7, "every 2 days"=2, "daily"=1, "monthly"=30
{"intent":"join"}            // the sender wants to join the ajo
{"intent":"status"}          // asks who has paid, whose turn, how the ajo is going
{"intent":"promise_to_pay","when_text":string|null,"hours_from_now":number|null}  // sender promises to pay their contribution later, e.g. "I go pay tomorrow", "will send by evening"
{"intent":"swap_request","with_name":string|null}  // sender wants to swap their turn with someone
{"intent":"help"}            // asks what Oluso can do or how it works
{"intent":"none"}            // anything else, including normal chatter
Only choose an intent other than "none" when the message clearly means it.`;

export async function classify(text: string, addressedToBot: boolean): Promise<Intent> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: `${addressedToBot ? "(This message is addressed to Oluso.)\n" : ""}Message: ${text}`,
        },
      ],
    }),
  });
  if (!res.ok) {
    console.error("groq", res.status, await res.text());
    return { intent: "none" };
  }
  const json = (await res.json()) as { choices: { message: { content: string } }[] };
  try {
    return JSON.parse(json.choices[0].message.content) as Intent;
  } catch {
    return { intent: "none" };
  }
}
