/**
 * Browser-based LLM Streaming for Kin
 * 
 * Streams Kin replies word-by-word directly from the browser to OpenAI's API
 * using the user's OpenAI API key stored in localStorage.
 */

import { getConfig, getSettings, DEFAULT_VOICE_GUIDE, type BrainstormMessage } from './github-store';
import { cues } from './sounds';

export class KinUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KinUnavailableError';
  }
}

export class KinStreamCutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KinStreamCutError';
  }
}

export interface BrainstormContext {
  articleTitle: string;
  articleContent: string;
  previousMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** Highlighted draft excerpt the user is asking about */
  selectedPassage?: string;
}

function countWords(text: string): number {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 0)
    .length;
}

function getKinVoiceGuide(): string {
  const settings = getSettings();
  return settings.ellisVoiceGuide || DEFAULT_VOICE_GUIDE;
}

function buildSystemPrompt(context: BrainstormContext): string {
  const voiceGuide = getKinVoiceGuide();
  const passage = context.selectedPassage?.trim();
  
  return `${voiceGuide}

Context about the current piece:
Title: "${context.articleTitle || 'Untitled'}"
${context.articleContent ? `Current draft (${countWords(context.articleContent)} words):\n${context.articleContent.slice(0, 2000)}${context.articleContent.length > 2000 ? '...' : ''}` : 'No content yet.'}
${passage ? `\nSelected passage (focus your reply on this excerpt unless asked otherwise):\n"${passage.slice(0, 1200)}${passage.length > 1200 ? '…' : ''}"` : ''}

Target length: 800-1,100 words for a typical article.`;
}

function formatUserMessage(userMessage: string, selectedPassage?: string): string {
  const passage = selectedPassage?.trim();
  if (!passage) return userMessage;
  return `Selected passage:\n"${passage}"\n\n${userMessage}`;
}

function buildMessages(
  userMessage: string,
  context: BrainstormContext
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  return [
    { role: 'system', content: buildSystemPrompt(context) },
    ...context.previousMessages.slice(-10).map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: formatUserMessage(userMessage, context.selectedPassage) },
  ];
}

function redact(message: string): string {
  return message
    .replace(/\S*\*{3,}\S*/g, '[redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]+/g, '[redacted]');
}

export type KinStreamResult =
  | { status: 'done'; content: string }
  | { status: 'cut'; partial: string }
  | { status: 'unavailable'; reason: string; isKeyError?: boolean; canFallback?: boolean };

/**
 * Streams Kin's reply as text deltas directly from the browser.
 * Returns when the stream completes with the final result.
 */
export async function streamKin(
  userMessage: string,
  context: BrainstormContext,
  onDelta: (text: string) => void
): Promise<KinStreamResult> {
  const config = getConfig();
  
  if (!config?.openaiKey) {
    return { 
      status: 'unavailable', 
      reason: 'No OpenAI API key configured.',
      isKeyError: true,
    };
  }

  const messages = buildMessages(userMessage, context);
  let accumulated = '';
  let firstTokenReceived = false;

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.openaiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages,
        max_tokens: 800,
        temperature: 0.7,
        stream: true,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const message = error.error?.message || `HTTP ${response.status}`;
      console.error('Kin API error:', redact(message));
      
      if (response.status === 401) {
        return { status: 'unavailable', reason: 'Invalid API key. Check your key in Settings.', isKeyError: true };
      }
      if (response.status === 429) {
        return { status: 'unavailable', reason: 'Rate limited. Falling back to Kin bot.', canFallback: true };
      }
      if (response.status === 402 || message.includes('quota') || message.includes('billing')) {
        return { status: 'unavailable', reason: 'API quota exceeded. Check your OpenAI billing.', isKeyError: true };
      }
      if (response.status === 503 || response.status === 500) {
        return { status: 'unavailable', reason: 'OpenAI is having issues. Falling back to Kin bot.', canFallback: true };
      }
      
      return { status: 'unavailable', reason: 'Could not reach OpenAI. Falling back to Kin bot.', canFallback: true };
    }

    if (!response.body) {
      return { status: 'unavailable', reason: 'No response from OpenAI.' };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          
          const data = line.slice(6);
          if (data === '[DONE]') continue;
          
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            
            if (delta) {
              if (!firstTokenReceived) {
                firstTokenReceived = true;
              }
              accumulated += delta;
              onDelta(delta);
            }
          } catch {
          }
        }
      }
    } catch (error) {
      if (accumulated) {
        console.error('Stream cut after first words:', error);
        return { status: 'cut', partial: accumulated };
      }
      throw error;
    }

    if (!accumulated.trim()) {
      return { status: 'unavailable', reason: 'Kin had nothing to say. Try rephrasing.' };
    }

    return { status: 'done', content: accumulated };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const name = error instanceof Error ? error.name : '';
    console.error('Kin stream error:', redact(message));
    
    if (accumulated) {
      return { status: 'cut', partial: accumulated };
    }
    
    const isNetworkError = 
      name === 'TypeError' && message.includes('Failed to fetch') ||
      message.includes('NetworkError') ||
      message.includes('network') ||
      message.includes('ECONNREFUSED') ||
      message.includes('ETIMEDOUT') ||
      name === 'AbortError';
    
    if (isNetworkError) {
      return { status: 'unavailable', reason: 'Network issue. Falling back to Kin bot.', canFallback: true };
    }
    
    return { status: 'unavailable', reason: 'Could not reach OpenAI. Falling back to Kin bot.', canFallback: true };
  }
}

// Keep the old name as an alias for backward compatibility
export const streamEllis = streamKin;
export type EllisResult = KinStreamResult;

export { cues, countWords };

// Legacy exports for backward compatibility
export { KinUnavailableError as EllisUnavailableError };
export { KinStreamCutError as EllisStreamCutError };
