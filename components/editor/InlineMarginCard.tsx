'use client';

import { useState } from 'react';
import { Send, Scissors } from 'lucide-react';
import { Button } from '@/components/ui/button-clean';
import { TextField } from '@/components/ui/text-field-clean';
import { Card, CardHeader, CardContent } from '@/components/ui/card-clean';
import { Badge } from '@/components/ui/badge-clean';
import { Separator } from '@/components/ui/separator-clean';
import { ThinkingLoader } from '@/components/ui/thinking-loader-clean';

interface SelectionInfo {
  text: string;
  rect: DOMRect;
  from: number;
  to: number;
}

interface InlineMarginCardProps {
  selection: SelectionInfo;
  articleId: string;
  onClose: () => void;
  onSetAside: () => void;
  isMobile?: boolean;
}

const starterPrompts = [
  { label: "I'm stuck here", shortcut: '⌘1' },
  { label: 'Does this say what I think?', shortcut: '⌘2' },
  { label: 'What am I actually saying?', shortcut: '⌘3' },
];

export function InlineMarginCard({ 
  selection, 
  articleId, 
  onClose, 
  onSetAside,
  isMobile 
}: InlineMarginCardProps) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);

  const handleSubmit = async (prompt: string) => {
    if (isLoading) return;
    
    setIsLoading(true);
    try {
      const res = await fetch(`/api/articles/${articleId}/brainstorm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `Regarding this passage: "${selection.text}"\n\n${prompt}`,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setResponse(data.assistantMessage?.content || 'No response');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const cardStyle = isMobile 
    ? {} 
    : {
        position: 'absolute' as const,
        top: selection.rect.top + window.scrollY - 20,
        left: Math.min(selection.rect.right + 16, window.innerWidth - 320),
      };

  return (
    <Card
      className={`${isMobile ? '' : 'w-80 shadow-lg'} animate-fade-in z-30`}
      style={cardStyle}
    >
      <CardHeader
        icon={<span className="text-lg">✦</span>}
        title="Ellis"
        action={<Badge tone="neutral" size="sm">Only you</Badge>}
      />

      <CardContent>
        {response ? (
          <div className="space-y-3">
            <p className="text-sm text-neutral-700">{response}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setResponse(null); setInput(''); }}
            >
              Ask something else
            </Button>
          </div>
        ) : isLoading ? (
          <div className="py-4">
            <ThinkingLoader
              phases={['Reading selection', 'Thinking', 'Writing response']}
              size="sm"
              variant="plain"
            />
          </div>
        ) : (
          <>
            <p className="text-sm text-neutral-500 mb-4">
              Let's think about this selection together.
            </p>

            {/* Starter prompts */}
            <div className="space-y-2 mb-4">
              {starterPrompts.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => handleSubmit(prompt.label)}
                  className="w-full text-left px-3 py-2.5 rounded-lg border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 transition-all group flex items-center justify-between"
                >
                  <span className="text-sm text-neutral-700">{prompt.label}</span>
                  <span className="text-xs text-neutral-400 font-mono">{prompt.shortcut}</span>
                </button>
              ))}
            </div>

            {/* Free input */}
            <div className="relative">
              <TextField
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && input.trim()) {
                    handleSubmit(input);
                  }
                }}
                placeholder="Or ask Ellis anything"
                size="sm"
              />
              <Button
                onClick={() => handleSubmit(input)}
                disabled={!input.trim()}
                size="sm"
                className="absolute right-1 top-1/2 -translate-y-1/2"
                icon={<Send className="w-3.5 h-3.5" />}
              />
            </div>

            <Separator className="my-4" />

            {/* Tools */}
            <div className="flex items-center justify-between">
              <span className="text-xs text-neutral-400 uppercase tracking-wide">Tools</span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onSetAside}
                  icon={<Scissors className="w-3.5 h-3.5" />}
                >
                  Set aside
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
