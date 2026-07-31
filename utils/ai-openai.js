import OpenAI from 'openai';

const {
  AI_KEY,
  AI_URL,
  AI_MODEL,
  // Reasoning models (gpt-5*, o*) spend this budget on hidden reasoning tokens
  // before writing a single visible word, so it has to comfortably exceed the
  // length of the interpretation itself.
  AI_MAX_TOKENS = 2000,
  // Only meaningful for reasoning models; omitted entirely when unset so that
  // non-reasoning models like gpt-4o-mini don't reject the request.
  AI_REASONING_EFFORT,
} = process.env;

// No `dangerouslyAllowBrowser` — this runs in Node, so the key stays in this
// process and never becomes part of anything sent to a browser.
const openai = new OpenAI({
  apiKey: AI_KEY,
  baseURL: AI_URL,
  timeout: 60_000,
  maxRetries: 1,
});

const SYSTEM_PROMPT =
  'You are a thoughtful dream interpreter. Be insightful but gentle, and ' +
  'consider common dream symbolism. Keep your interpretation to 2-3 paragraphs.';

// Call the provider for a dream interpretation.
export async function getDreamInterpretation(dreamText) {
  try {
    const message = await openai.chat.completions.create({
      model: AI_MODEL,
      max_completion_tokens: Number(AI_MAX_TOKENS),
      ...(AI_REASONING_EFFORT ? { reasoning_effort: AI_REASONING_EFFORT } : {}),
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Dream: ${dreamText}` },
      ],
    });

    const choice = message.choices[0];
    const text = choice?.message?.content?.trim();

    if (!text) {
      // The usual cause is a reasoning model burning the whole token budget
      // before it emits any prose. Say so, rather than "empty response".
      if (choice?.finish_reason === 'length') {
        throw new Error(
          `Token budget exhausted before any text was produced ` +
            `(AI_MAX_TOKENS=${AI_MAX_TOKENS}). Raise it, or lower AI_REASONING_EFFORT.`
        );
      }
      throw new Error('Provider returned an empty interpretation');
    }

    return text;
  } catch (error) {
    console.error('AI provider error:', error);
    throw new Error(`API error: ${error.message}`);
  }
}
