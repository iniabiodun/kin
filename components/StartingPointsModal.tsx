'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, ClipboardPaste, Mic, MessageCircle } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog-clean';
import { Button } from '@/components/ui/button-clean';
import { TextArea } from '@/components/ui/text-area-clean';
import { Badge } from '@/components/ui/badge-clean';

interface StartingPointsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const startingPoints = [
  {
    id: 'blank',
    title: 'Blank Page',
    description: 'Start fresh with an empty document',
    icon: FileText,
  },
  {
    id: 'paste',
    title: 'Existing Draft',
    description: 'Paste text you already have',
    icon: ClipboardPaste,
  },
  {
    id: 'ramble',
    title: 'Ramble',
    description: 'Speak your ideas aloud',
    icon: Mic,
    disabled: true,
  },
  {
    id: 'workshop',
    title: 'Workshop with Kin',
    description: 'Discuss your idea first',
    icon: MessageCircle,
  },
];

export function StartingPointsModal({ isOpen, onClose }: StartingPointsModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pasteContent, setPasteContent] = useState('');
  const [showPaste, setShowPaste] = useState(false);

  async function createArticle(startingPoint: string, content?: string) {
    const response = await fetch('/api/articles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Untitled',
        content: content || '',
        status: 'idea',
      }),
    });

    if (response.ok) {
      const article = await response.json();
      const params = new URLSearchParams();
      if (startingPoint === 'workshop') {
        params.set('workshop', 'true');
      }
      startTransition(() => {
        router.push(`/editor/${article.id}${params.toString() ? '?' + params.toString() : ''}`);
        onClose();
      });
    }
  }

  function handleSelect(id: string) {
    if (id === 'paste') {
      setShowPaste(true);
    } else {
      createArticle(id);
    }
  }

  function handlePasteSubmit() {
    createArticle('paste', `<p>${pasteContent.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`);
  }

  function handleClose() {
    setShowPaste(false);
    setPasteContent('');
    onClose();
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => !open && handleClose()}
      title="Choose a starting point"
      size="md"
    >
      {showPaste ? (
        <div className="space-y-4 pt-2">
          <TextArea
            value={pasteContent}
            onChange={(e) => setPasteContent(e.target.value)}
            placeholder="Paste your existing draft here..."
            minRows={6}
            maxRows={12}
            autoFocus
          />
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setShowPaste(false)} className="flex-1">
              Back
            </Button>
            <Button
              onClick={handlePasteSubmit}
              disabled={!pasteContent.trim()}
              loading={isPending}
              className="flex-1"
            >
              Start writing
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 pt-2">
          {startingPoints.map((point) => {
            const Icon = point.icon;
            
            return (
              <button
                key={point.id}
                onClick={() => !point.disabled && handleSelect(point.id)}
                disabled={point.disabled || isPending}
                className={`text-left p-4 rounded-xl border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 transition-all ${
                  point.disabled ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <div className="w-10 h-10 rounded-lg bg-neutral-100 flex items-center justify-center mb-3">
                  <Icon className="w-5 h-5 text-neutral-600" />
                </div>
                <p className="font-medium text-neutral-900 mb-0.5">{point.title}</p>
                <p className="text-sm text-neutral-500">{point.description}</p>
                {point.disabled && (
                  <Badge tone="neutral" size="sm" className="mt-2">Coming soon</Badge>
                )}
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
