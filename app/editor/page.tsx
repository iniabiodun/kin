'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { EditorView } from '@/components/editor/EditorView';
import { 
  getConfig, 
  getDraft, 
  getEllisData,
  type Draft,
  type BrainstormMessage,
  type Suggestion,
  type Material,
} from '@/lib/github-store';

type LoadingState = 'initializing' | 'loading' | 'loaded' | 'not-found' | 'no-id';

function LoadingScreen({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg-canvas)' }}>
      <div className="text-center">
        <div 
          className="inline-flex items-center justify-center w-14 h-14 mb-4"
          style={{ background: 'var(--taste-ink)', borderRadius: 'var(--taste-radius)' }}
        >
          <span 
            className="text-2xl"
            style={{ color: 'var(--taste-ground)', letterSpacing: '-0.02em' }}
          >
            K
          </span>
        </div>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {message}
        </p>
      </div>
    </div>
  );
}

function EditorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id');
  
  const [loadingState, setLoadingState] = useState<LoadingState>('initializing');
  const [article, setArticle] = useState<(Draft & {
    brainstormMessages: BrainstormMessage[];
    suggestions: Suggestion[];
    materials: Material[];
  }) | null>(null);

  const loadArticle = useCallback(async (draftId: string) => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }

    setLoadingState('loading');

    const draft = await getDraft(config, draftId);
    if (!draft) {
      setLoadingState('not-found');
      return;
    }

    const ellisData = await getEllisData(config, draftId);
    
    setArticle({
      ...draft,
      brainstormMessages: ellisData.messages,
      suggestions: ellisData.suggestions,
      materials: ellisData.materials,
    });
    setLoadingState('loaded');
  }, [router]);

  useEffect(() => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }

    if (!id) {
      setLoadingState('no-id');
      return;
    }

    loadArticle(id);
  }, [id, router, loadArticle]);

  if (loadingState === 'initializing') {
    return <LoadingScreen message="Loading..." />;
  }

  if (loadingState === 'loading') {
    return <LoadingScreen message="Loading draft..." />;
  }

  if (loadingState === 'no-id') {
    router.replace('/');
    return <LoadingScreen message="Redirecting..." />;
  }

  if (loadingState === 'not-found' || !article) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg-canvas)' }}>
        <div className="text-center">
          <h1 className="kin-feature mb-2">Draft not found</h1>
          <p className="mb-4" style={{ color: 'var(--text-secondary)' }}>
            This draft may have been deleted or moved.
          </p>
          <button onClick={() => router.push('/')} className="kin-btn">
            Back to drafts
          </button>
        </div>
      </div>
    );
  }

  return <EditorView article={article} />;
}

export default function EditorPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <EditorContent />
    </Suspense>
  );
}
