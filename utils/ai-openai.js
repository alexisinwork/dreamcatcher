import OpenAI from 'openai';

// Names match .env.example. AI_URL lets the same client talk to any
// OpenAI-compatible provider; undefined falls back to the SDK default.
const openai = new OpenAI({
  apiKey: process.env.AI_KEY,
  baseURL: process.env.AI_URL,
});

// Call OpenAI API for dream interpretation
export async function getDreamInterpretation(dreamText) {
  if (!process.env.AI_KEY) {
    throw new Error('Server misconfigured: AI_KEY is missing');
  }

  const model = process.env.AI_MODEL || 'gpt-4o-mini';

  // Reasoning models spend this budget on hidden reasoning before writing any
  // prose, so a tight ceiling comes back empty. See .env.example.
  const maxTokens = Number(process.env.AI_MAX_TOKENS) || 2000;

  // Reasoning models only — gpt-4o-mini and similar reject the parameter, so
  // send it only when it has been configured.
  const effort = process.env.AI_REASONING_EFFORT;

  let message;
  try {
    message = await openai.chat.completions.create({
      model,
      // Not `max_tokens`: gpt-5 and the o-series reject it with a 400
      // (unsupported_parameter). max_completion_tokens works for both families.
      max_completion_tokens: maxTokens,
      ...(effort ? { reasoning_effort: effort } : {}),
      messages: [
        {
          role: 'system',
          content: 'You are a thoughtful dream interpreter. Be insightful but gentle, and consider common dream symbolism. Keep your interpretation to 2-3 paragraphs.'
        },
        {
          role: 'user',
          content: `Dream: ${dreamText}`
        }
      ]
    });
  } catch (error) {
    console.error('OpenAI API error:', error);
    throw new Error(`API error: ${error.message}`);
  }

  const content = message.choices[0]?.message?.content?.trim();
  if (!content) {
    // Almost always means the budget was spent on reasoning before any visible
    // text was produced. Raise AI_MAX_TOKENS.
    throw new Error(
      `Model returned no text (finish_reason: ${message.choices[0]?.finish_reason ?? 'unknown'})`,
    );
  }
  return content;
}
