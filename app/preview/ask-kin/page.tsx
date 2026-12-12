'use client';

/**
 * Local preview page for Highlight → Ask Kin screenshots.
 * Loads EditorView with a sample draft; no GitHub config required for viewing UI.
 *
 * Demo modes (query):
 *   ?demo=bar      — floating Ask Kin selection bar
 *   ?demo=card     — expanded Ask Kin card
 *   ?demo=sidebar  — sidebar with quoted passage chip + quoted message
 *   ?demo=notes    — Notes tab with a pending margin note
 *   ?demo=materials — Materials tab with long source titles (overflow check)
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

const SAMPLE_MATERIALS: Material[] = [
  {
    id: 'mat-1',
    articleId: 'preview-ask-kin',
    type: 'source',
    title: 'Verified 2026 builds (GitHub, iniabiodun) — Cursor cloud agent environment notes',
    content:
      'A running list of verified environment builds for Kin: Node 22, Playwright browsers, and the affectUI clean primitives vendored under components/ui. Keep titles long so the Materials list proves it never scrolls sideways.',
    url: 'https://github.com/iniabiodun/kin',
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
  {
    id: 'mat-2',
    articleId: 'preview-ask-kin',
    type: 'source',
    title: 'Granola: Palmwine Wireless, Near Futures podcast — transcript excerpts on audience of one',
    content:
      'Notes from the Near Futures conversation: writing for an audience of one, software that stays private, and the difference between a journal and a product. Use this as texture, not as a quote dump.',
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
  {
    id: 'mat-3',
    articleId: 'preview-ask-kin',
    type: 'note',
    title: 'Opening pressure — keep the turn, cut the throat-clearing',
    content:
      'The second sentence earns the first. Prefer a sharp turn over a polished preamble. Ask Kin only after the line already feels almost right.',
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
  {
    id: 'mat-4',
    articleId: 'preview-ask-kin',
    type: 'style-guide',
    title: 'Kin cotton-paper world: #FAF9F6, #F3EFE7, #E24A1D, Geist Sans / Serif / Mono',
    content:
      'Surfaces stay warm and quiet. Accent is red-pencil, never purple glow. Cards are paper slips; no dashboard chrome in the hero or the margin.',
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
];

const SAMPLE_SUGGESTIONS: Suggestion[] = [
  {
    id: 'sug-1',
    articleId: 'preview-ask-kin',
    type: 'comment',
    content: 'This opening still performs a little — can the first sentence arrive already mid-thought?',
    status: 'pending',
    createdAt: FIXED_DATE,
    source: 'kin',
  },
];

const sampleArticle: Draft & {
  brainstormMessages: BrainstormMessage[];
  suggestions: Suggestion[];
  materials: Material[];
} = {
  id: 'preview-ask-kin',
  title: 'Software for an audience of one.',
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
        'Yes — the second sentence earns the first. Keep the turn; trim the throat-clearing before it. — K.',
      createdAt: FIXED_DATE,
    },
  ],
  suggestions: SAMPLE_SUGGESTIONS,
  materials: SAMPLE_MATERIALS,
};

function mockSelection(): SelectionAnchor {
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
        <div className="flex-1 p-10 overflow-hidden min-w-0">
          <h1 className="kin-title mb-4">Software for an audience of one.</h1>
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
        <aside className="w-[400px] shrink-0 h-full border-l min-w-0" style={{ borderColor: 'var(--kin-line)', background: 'var(--kin-panel)' }}>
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

/** Forces the sidebar tab after EditorView mounts (for materials/notes screenshots). */
function TabDemo({ tab }: { tab: 'materials' | 'notes' }) {
  useEffect(() => {
    const click = () => {
      const buttons = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"], .t-tabs button, .kin-seg__item'));
      const target = buttons.find(b => (b.textContent || '').toLowerCase().includes(tab === 'notes' ? 'notes' : 'materials'));
      target?.click();
    };
    const t1 = window.setTimeout(click, 120);
    const t2 = window.setTimeout(click, 400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [tab]);
  return null;
}

function PreviewInner() {
  const params = useSearchParams();
  const demo = params.get('demo');
  const mode = useMemo(() => {
    if (demo === 'bar' || demo === 'card' || demo === 'sidebar' || demo === 'notes' || demo === 'materials') {
      return demo;
    }
    return null;
  }, [demo]);

  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) {
    return <div className="min-h-screen" style={{ background: 'var(--kin-cotton)' }} />;
  }

  if (mode === 'sidebar') {
    return <DemoOverlay mode="sidebar" />;
  }

  return (
    <>
      <EditorView article={sampleArticle} />
      {(mode === 'bar' || mode === 'card') && <DemoOverlay mode={mode} />}
      {(mode === 'materials' || mode === 'notes') && <TabDemo tab={mode} />}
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
