'use client';

import { BrainstormMessage } from '@prisma/client';
import { User, Sparkles } from 'lucide-react';

interface EllisThreadProps {
  messages: BrainstormMessage[];
}

export function EllisThread({ messages }: EllisThreadProps) {
  if (messages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
        <div 
          className="w-10 h-10 rounded-full flex items-center justify-center mb-3"
          style={{ background: 'var(--bg-canvas)' }}
        >
          <Sparkles className="w-5 h-5" style={{ color: 'var(--text-tertiary)' }} />
        </div>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Type / to see what Ellis can do, or ask anything about your draft.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
    </div>
  );
}

function MessageBubble({ message }: { message: BrainstormMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div 
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ background: isUser ? 'var(--border-subtle)' : 'var(--bg-canvas)' }}
      >
        {isUser ? (
          <User className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
        ) : (
          <Sparkles className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
        )}
      </div>
      
      <div className={`flex-1 ${isUser ? 'text-right' : ''}`}>
        <div 
          className={`inline-block max-w-[90%] text-left rounded-2xl px-4 py-2.5 text-sm ${
            isUser ? 'rounded-tr-md' : 'rounded-tl-md'
          }`}
          style={{ 
            background: isUser ? 'var(--text-primary)' : 'var(--bg-canvas)',
            color: isUser ? 'white' : 'var(--text-primary)'
          }}
        >
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    </div>
  );
}
