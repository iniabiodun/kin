import OpenAI from 'openai';
import { prisma } from './db';

type LLMProvider = 'openai' | 'anthropic';

function getProvider(): LLMProvider {
  return (process.env.LLM_PROVIDER as LLMProvider) || 'openai';
}

let _openai: OpenAI | null = null;

function getOpenAI(): OpenAI {
  if (!_openai) {
    const provider = getProvider();
    _openai = new OpenAI({
      apiKey: provider === 'openai' 
        ? process.env.OPENAI_API_KEY 
        : process.env.ANTHROPIC_API_KEY,
      baseURL: provider === 'anthropic' 
        ? 'https://api.anthropic.com/v1'
        : process.env.OPENAI_BASE_URL,
      defaultHeaders: provider === 'anthropic' 
        ? { 'anthropic-version': '2023-06-01' }
        : undefined,
    });
  }
  return _openai;
}

function getModel(): string {
  if (process.env.LLM_MODEL) {
    return process.env.LLM_MODEL;
  }
  return getProvider() === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4o-mini';
}

export async function getEllisVoiceGuide(): Promise<string> {
  const settings = await prisma.settings.findUnique({
    where: { id: 'singleton' },
  });
  
  return settings?.ellisVoiceGuide || `You are Ellis, a thoughtful writing partner. Your role is to help Ini discover and develop her ideas through conversation. Ask questions that illuminate, offer perspectives that expand, and suggest angles she might not have considered. You are curious, supportive, and genuinely interested in helping her find what she thinks. Keep responses conversational and focused. When she's stuck, ask questions rather than providing answers. When she has a direction, help her explore it more deeply.`;
}

export class EllisUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EllisUnavailableError';
  }
}

export interface BrainstormContext {
  articleTitle: string;
  articleContent: string;
  previousMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export async function generateEllisResponse(
  userMessage: string,
  context: BrainstormContext
): Promise<string> {
  const voiceGuide = await getEllisVoiceGuide();
  
  const systemPrompt = `${voiceGuide}

Context about the current piece:
Title: "${context.articleTitle || 'Untitled'}"
${context.articleContent ? `Current draft (${countWords(context.articleContent)} words):\n${context.articleContent.slice(0, 2000)}${context.articleContent.length > 2000 ? '...' : ''}` : 'No content yet.'}

Target length: 800-1,100 words for a typical article.`;

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemPrompt },
    ...context.previousMessages.slice(-10).map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ];

  try {
    const response = await getOpenAI().chat.completions.create({
      model: getModel(),
      messages,
      max_tokens: 500,
      temperature: 0.7,
    });

    return response.choices[0]?.message?.content || "I'm here, but I couldn't form a response. What would you like to explore?";
  } catch (error) {
    const status = (error as { status?: number })?.status;
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : String(error);
    // Log message only, with any key-like token redacted.
    const safeMessage = message.replace(/\S*\*{3,}\S*/g, '[redacted]').replace(/\bsk-[A-Za-z0-9_-]+/g, '[redacted]');
    console.error(`LLM error${status ? ` (${status}${code ? ` ${code}` : ''})` : ''}: ${safeMessage}`);
    // Let the caller decide what to show; a fallback line should never be saved as Ellis's reply.
    throw new EllisUnavailableError(safeMessage);
  }
}

function redact(message: string): string {
  // Log message only, with any key-like token redacted.
  return message.replace(/\S*\*{3,}\S*/g, '[redacted]').replace(/\bsk-[A-Za-z0-9_-]+/g, '[redacted]');
}

function buildMessages(userMessage: string, context: BrainstormContext, voiceGuide: string) {
  const systemPrompt = `${voiceGuide}

Context about the current piece:
Title: "${context.articleTitle || 'Untitled'}"
${context.articleContent ? `Current draft (${countWords(context.articleContent)} words):\n${context.articleContent.slice(0, 2000)}${context.articleContent.length > 2000 ? '...' : ''}` : 'No content yet.'}

Target length: 800-1,100 words for a typical article.`;
  return [
    { role: 'system' as const, content: systemPrompt },
    ...context.previousMessages.slice(-10).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    { role: 'user' as const, content: userMessage },
  ];
}

/**
 * Streams Ellis's reply as text deltas (stream: true).
 * Throws EllisUnavailableError when the request cannot start or fails before the first words;
 * once words have been yielded, a failure is thrown as EllisStreamCutError so the caller can keep the partial text.
 */
export async function* streamEllisResponse(
  userMessage: string,
  context: BrainstormContext,
): AsyncGenerator<string, void, void> {
  const voiceGuide = await getEllisVoiceGuide();
  const messages = buildMessages(userMessage, context, voiceGuide);
  let yielded = false;
  try {
    const stream = await getOpenAI().chat.completions.create({
      model: getModel(),
      messages,
      max_tokens: 500,
      temperature: 0.7,
      stream: true,
    });
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        yielded = true;
        yield delta;
      }
    }
  } catch (error) {
    const status = (error as { status?: number })?.status;
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : String(error);
    const safeMessage = redact(message);
    console.error(`LLM stream error${status ? ` (${status}${code ? ` ${code}` : ''})` : ''}${yielded ? ' after first words' : ''}: ${safeMessage}`);
    throw yielded ? new EllisStreamCutError(safeMessage) : new EllisUnavailableError(safeMessage);
  }
}

export class EllisStreamCutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EllisStreamCutError';
  }
}

export function countWords(text: string): number {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 0)
    .length;
}
