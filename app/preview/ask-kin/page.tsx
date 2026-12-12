'use client';

/**
 * Local preview page for Highlight → Ask Kin screenshots.
 * Loads EditorView with a sample draft; no GitHub config required for viewing UI.
 *
 * Demo modes (query):
 *   ?demo=bar      — floating Ask Kin selection bar
 *   ?demo=card     — expanded Ask Kin card
 *   ?demo=sidebar  — sidebar with quoted passage chip + quoted message
 */

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { EditorView } from '@/components/editor/EditorView';
import { AskKinFloat, type SelectionAnchor } from '@/components/editor/AskKinFloat';
import { EllisSidebar } from '@/components/editor/EllisSidebar';
import type { Draft, BrainstormMessage, Suggestion, Material } from '@/lib/github-store';

const SAMPLE_PASSAGE =
  'What matters is the turn: the moment the writing stops performing and starts thinking.';

const SAMPLE_CONTENT = `<p>Every draft begins as a conversation with yourself. The first paragraph is usually too careful — polished before it has anything to say.</p>
<p>${SAMPLE_PASSAGE} That is where Kin belongs, not as a second author, but as a sharp reader sitting in the margin.</p>
<p>Highlight a line that feels soft, ask for pressure, and keep only what still sounds like you.</p>`;

const FIXED_DATE = new Date('2026-12-12T12:00:00.000Z');

const sampleArticle: Draft & {
  brainstormMessages: BrainstormMessage[];
  suggestions: Suggestion[];
  materials: Material[];
} = {
  id: 'preview-ask-kin',
  title: 'The margin is a place to think',
  content: SAMPLE_CONTENT,
  status: 'drafting',
  wordCount: 78,
  aiSummary: null,
  createdAt: FIXED_DATE,
  updatedAt: FIXED_DATE,
  brainstormMessages: [
    {
      id: 'preview-msg-1',
      articleId: 'preview-ask-kin',
      role: 'user',
      content: 'Does this still sound like me?',
      quotedText: SAMPLE_PASSAGE,
      createdAt: FIXED_DATE,
    },
    {
      id: 'preview-msg-2',
      articleId: 'preview-ask-kin',
      role: 'assistant',
      content:
        'Yes — the second sentence earns the first. Keep the turn; trim the throat-clearing before it.',
      createdAt: FIXED_DATE,
    },
  ],
  suggestions: [],
  materials: [],
};

function mockSelection(): SelectionAnchor {
  // Anchor near mid-page in the draft area for a clear desktop screenshot
  const rect = new DOMRect(Math.max(120, window.innerWidth / 2 - 280), 280, 420, 48);
  return {
    text: SAMPLE_PASSAGE,
    rect,
    from: 80,
    to: 80 + SAMPLE_PASSAGE.length,
  };
}

function DemoOverlay({ mode }: { mode: 'bar' | 'card' | 'sidebar' }) {
  const [selection, setSelection] = useState<SelectionAnchor | null>(null);

  useEffect(() => {
    setSelection(mockSelection());
    const onResize = () => setSelection(mockSelection());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (mode === 'sidebar') {
    return (
      <div className="fixed inset-0 z-[70] flex" style={{ background: 'var(--kin-cotton)' }}>
        <div className="flex-1 p-10 overflow-hidden">
          <h1 className="kin-title mb-4">The margin is a place to think</h1>
          <div className="panel p-8 max-w-[760px]">
            <p className="prose-editor mb-4">
              Every draft begins as a conversation with yourself. The first paragraph is usually too careful — polished before it has anything to say.
            </p>
            <p className="prose-editor mb-4">
              <mark className="kin-ask-pin">{SAMPLE_PASSAGE}</mark> That is where Kin belongs, not as a second author, but as a sharp reader sitting in the margin.
            </p>
            <p className="prose-editor">
              Highlight a line that feels soft, ask for pressure, and keep only what still sounds like you.
            </p>
          </div>
        </div>
        <aside className="w-[400px] shrink-0 h-full border-l" style={{ borderColor: 'var(--kin-line)', background: 'var(--kin-panel)' }}>
          <EllisSidebar
            messages={sampleArticle.brainstormMessages}
            suggestions={[]}
            onSendMessage={async () => ({ status: 'unavailable' })}
            onSuggestionDone={() => {}}
            onDismissSuggestion={() => {}}
            tab="ellis"
            onTabChange={() => {}}
            materials={<div />}
            pendingPassage={SAMPLE_PASSAGE}
            onPendingPassageClear={() => {}}
            focusComposerKey={1}
          />
        </aside>
      </div>
    );
  }

  if (!selection) return null;

  return (
    <>
      <div
        aria-hidden
        className="fixed z-[55] pointer-events-none kin-ask-pin"
        style={{
          top: selection.rect.top,
          left: selection.rect.left,
          width: selection.rect.width,
          height: selection.rect.height,
          borderRadius: 2,
        }}
      />
      <AskKinFloat
        selection={selection}
        open={mode === 'card'}
        onOpen={() => {}}
        onClose={() => {}}
        onAsk={() => {}}
        onReferenceInSidebar={() => {}}
      />
    </>
  );
}

function PreviewInner() {
  const params = useSearchParams();
  const demo = params.get('demo');
  const mode = useMemo(() => {
    if (demo === 'bar' || demo === 'card' || demo === 'sidebar') return demo;
    return null;
  }, [demo]);

  // Client-only: avoids SSR/client Date and selection-rect hydration mismatches in demos
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) {
    return <div className="min-h-screen" style={{ background: 'var(--kin-cotton)' }} />;
  }

  // Sidebar demo is a purpose-built composition; card/bar overlay the live editor
  if (mode === 'sidebar') {
    return <DemoOverlay mode="sidebar" />;
  }

  return (
    <>
      <EditorView article={sampleArticle} />
      {mode && <DemoOverlay mode={mode} />}
    </>
  );
}

export default function AskKinPreviewPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: 'var(--kin-cotton)' }} />}>
      <PreviewInner />
    </Suspense>
  );
}
