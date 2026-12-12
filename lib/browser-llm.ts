/**
 * Browser-based LLM Streaming for Ellis
 * 
 * Streams Ellis replies word-by-word directly from the browser to OpenAI's API
 * using the user's OpenAI API key stored in localStorage.
 */

import { getConfig, getSettings, DEFAULT_VOICE_GUIDE, type BrainstormMessage } from './github-store';
import { cues } from './sounds';

export class EllisUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EllisUnavailableError';
  }
}

export class EllisStreamCutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EllisStreamCutError';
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

function getEllisVoiceGuide(): string {
  const settings = getSettings();
  return settings.ellisVoiceGuide || DEFAULT_VOICE_GUIDE;
}

function buildSystemPrompt(context: BrainstormContext): string {
  const voiceGuide = getEllisVoiceGuide();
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

export type EllisResult =
  | { status: 'done'; content: string }
  | { status: 'cut'; partial: string }
  | { status: 'unavailable'; reason?: string };

/**
 * Streams Ellis's reply as text deltas directly from the browser.
 * Returns when the stream completes with the final result.
 */
export async function streamEllis(
  userMessage: string,
  context: BrainstormContext,
  onDelta: (text: string) => void
): Promise<EllisResult> {
  const config = getConfig();
  
  if (!config?.openaiKey) {
    return { 
      status: 'unavailable', 
      reason: 'No OpenAI API key configured. Add one in Settings to enable Ellis.' 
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
        model: 'gpt-4o-mini',
        messages,
        max_tokens: 500,
        temperature: 0.7,
        stream: true,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const message = error.error?.message || `HTTP ${response.status}`;
      console.error('Ellis API error:', redact(message));
      
      if (response.status === 401) {
        return { status: 'unavailable', reason: 'Invalid API key. Check your OpenAI key in Settings.' };
      }
      if (response.status === 429) {
        return { status: 'unavailable', reason: 'Rate limited. Please wait a moment and try again.' };
      }
      if (response.status === 402 || message.includes('quota')) {
        return { status: 'unavailable', reason: 'API quota exceeded. Check your OpenAI account.' };
      }
      
      return { status: 'unavailable', reason: 'Ellis is temporarily unavailable. Try again in a moment.' };
    }

    if (!response.body) {
      return { status: 'unavailable', reason: 'No response body' };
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
      return { status: 'unavailable', reason: 'Ellis had nothing to say. Try rephrasing your question.' };
    }

    return { status: 'done', content: accumulated };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Ellis stream error:', redact(message));
    
    if (accumulated) {
      return { status: 'cut', partial: accumulated };
    }
    
    if (message.includes('NetworkError') || message.includes('fetch')) {
      return { status: 'unavailable', reason: 'Network error. Check your connection and try again.' };
    }
    
    return { status: 'unavailable', reason: 'Ellis is temporarily unavailable. Try again in a moment.' };
  }
}

export { cues, countWords };
