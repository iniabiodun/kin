'use client';

/**
 * Ellis Panel - Shared across all looks
 * 
 * PRO COMPONENTS THAT WOULD ENHANCE THIS:
 * - Trace Waterfall: Show Ellis's thinking process in real-time
 * - Tool Call Card: Display what tools Ellis is invoking
 * - Context Map: Visualize what Ellis knows
 */

import { useState, useRef, useEffect } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { BrainstormMessage } from '@prisma/client';
import { Button } from '@/components/ui/button-clean';
import { TextArea } from '@/components/ui/text-area-clean';
import { Avatar } from '@/components/ui/avatar-clean';
import { ThinkingLoader } from '@/components/ui/thinking-loader-clean';
import { MessageActions } from '@/components/ui/message-actions-clean';

interface EllisPanelProps {
  articleId: string;
  articleTitle: string;
  articleContent: string;
  messages: BrainstormMessage[];
  onNewMessage: (userMessage: BrainstormMessage, assistantMessage?: BrainstormMessage) => void;
  workshopMode?: boolean;
}

const WORKSHOP_PROMPTS = [
  'Help me brainstorm this writing idea',
  'What angle should I take?',
  "Who's my reader?",
];

const WRITING_PROMPTS = [
  'Brainstorm next steps',
  'What am I trying to say?',
  'How can I make this clearer?',
];

export function EllisPanel({ 
  articleId, 
  articleTitle,
  articleContent,
  messages, 
  onNewMessage,
  workshopMode 
}: EllisPanelProps) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (content: string) => {
    if (!content.trim() || isLoading) return;

    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch(`/api/articles/${articleId}/brainstorm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.trim() }),
      });

      if (response.ok) {
        const data = await response.json();
        onNewMessage(data.userMessage, data.assistantMessage);
      }
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(input);
    }
  };

  const prompts = workshopMode ? WORKSHOP_PROMPTS : WRITING_PROMPTS;
  const hasMessages = messages.length > 0;

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4">
        {!hasMessages ? (
          <div className="py-6">
            <div className="text-center mb-8">
              <div className="w-14 h-14 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto mb-4">
                <Sparkles className="w-7 h-7 text-neutral-600" />
              </div>
              <h3 className="font-semibold text-neutral-900 mb-1">
                {workshopMode ? 'Workshop your idea' : 'What would you like to work on?'}
              </h3>
              <p className="text-sm text-neutral-500">
                {workshopMode 
                  ? "Let's explore your idea together."
                  : 'Talk through where to take your draft.'
                }
              </p>
            </div>

            {/* PRO SEAM: Tips Panel with smarter suggestions could go here */}
            <div className="space-y-2">
              {prompts.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => handleSubmit(prompt)}
                  className="w-full text-left px-4 py-3 rounded-lg border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 transition-all text-sm text-neutral-700"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}

            {isLoading && (
              <div className="flex items-start gap-3">
                <Avatar name="Ellis" size={24} className="bg-neutral-100" />
                <div className="pt-2">
                  <ThinkingLoader
                    phases={['Thinking', 'Reading your draft', 'Writing']}
                    size="sm"
                    variant="plain"
                  />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      <div className="p-4 border-t border-neutral-200 bg-white">
        <div className="relative">
          <TextArea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={workshopMode ? "Tell me about your idea..." : "What's on your mind?"}
            minRows={2}
            maxRows={6}
            disabled={isLoading}
          />
          <Button
            onClick={() => handleSubmit(input)}
            disabled={!input.trim() || isLoading}
            size="sm"
            className="absolute right-2 bottom-2"
            icon={<Send className="w-4 h-4" />}
          />
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: BrainstormMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <Avatar
        name={isUser ? 'You' : 'Ellis'}
        size={24}
        className={isUser ? 'bg-neutral-200' : 'bg-neutral-100'}
      />
      
      <div className={`flex-1 ${isUser ? 'text-right' : ''}`}>
        <div className={`inline-block max-w-[90%] text-left rounded-2xl px-4 py-2.5 ${
          isUser 
            ? 'bg-neutral-900 text-white rounded-tr-sm' 
            : 'bg-white border border-neutral-200 rounded-tl-sm'
        }`}>
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        </div>
        
        {!isUser && (
          <div className="mt-1.5 ml-1">
            <MessageActions
              text={message.content}
              onCopy={() => navigator.clipboard.writeText(message.content)}
              onRegenerate={() => {}}
              actions={['copy']}
            />
          </div>
        )}
      </div>
    </div>
  );
}
