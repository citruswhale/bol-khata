// Optional LLM second opinion for utterances the rule parser is unsure about.
//
// Only called when ANTHROPIC_API_KEY is set AND the rule-based parse is
// low-confidence or unknown, so the common case ("Sharma ji 240 udhaar")
// never waits on a network call. The model returns strict JSON that matches
// the same shape the rule parser produces.

import Anthropic from '@anthropic-ai/sdk';

const SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: ['credit', 'payment', 'balance', 'summary', 'undo', 'correct', 'remind', 'remind_all', 'unknown'],
    },
    customer: { type: ['string', 'null'], description: 'customer name exactly as spoken, e.g. "Sharma ji doodh wale"' },
    amount: { type: ['integer', 'null'], description: 'rupee amount as an integer; null if none was said' },
    item: { type: ['string', 'null'] },
    confidence: { type: 'number', description: '0..1, how sure you are about customer AND amount' },
  },
  required: ['intent', 'customer', 'amount', 'item', 'confidence'],
  additionalProperties: false,
};

const SYSTEM = `You convert one utterance spoken at an Indian kirana store counter into a ledger action.
The shopkeeper may speak Hindi, Kannada, Tamil, Telugu, Marathi, Bengali, English or a mix, in any script.
Intents: credit = goods given on udhaar; payment = customer paid money back ("ne 500 diye", "paid");
balance = asking what one customer owes; summary = today's totals; undo = delete last entry;
correct = fix the amount of the last entry ("nahi, 420 tha"); remind = send one customer a reminder;
remind_all = remind everyone. Convert spoken numbers to integers ("do sau chalis" = 240, "two forty" = 240,
"dhai sau" = 250). A quantity with a unit ("do kilo") is part of the item, never the amount.
Never guess an amount that was not said: use null. Lower confidence when the name or number is unclear.`;

export function createLlm() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

  return {
    model,
    async understand(transcript, customers, lang) {
      const known = customers.map((c) => `${c.name}${c.nickname ? ` (${c.nickname})` : ''}`).join('; ');
      const response = await client.beta.messages.create(
        {
          model,
          max_tokens: 1024,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
          system: SYSTEM,
          messages: [
            {
              role: 'user',
              content: `Shop language: ${lang}\nKnown customers: ${known || 'none yet'}\nUtterance: ${transcript}`,
            },
          ],
        },
        { timeout: 8000 }
      );
      if (response.stop_reason === 'refusal') return null;
      const text = response.content.find((b) => b.type === 'text')?.text;
      if (!text) return null;
      const out = JSON.parse(text);
      if (out.amount !== null && !(Number.isInteger(out.amount) && out.amount > 0)) out.amount = null;
      return out;
    },
  };
}
