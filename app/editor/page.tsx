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

const DRAFTS_LIST_CACHE_KEY = 'kin-drafts-list-cache';

function getCachedDraft(id: string): Draft | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(DRAFTS_LIST_CACHE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    const draft = parsed.drafts?.find((d: Draft) => d.id === id);
    if (!draft) return null;
    return {
      ...draft,
      createdAt: new Date(draft.createdAt),
      updatedAt: new Date(draft.updatedAt),
    };
  } catch {
    return null;
  }
}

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
  
  const [loadingState, setLoadingState] = useState<LoadingState>(() => {
    if (!id) return 'no-id';
    return getCachedDraft(id) ? 'loaded' : 'initializing';
  });
  const [article, setArticle] = useState<(Draft & {
    brainstormMessages: BrainstormMessage[];
    suggestions: Suggestion[];
    materials: Material[];
  }) | null>(() => {
    if (!id) return null;
    const cached = getCachedDraft(id);
    if (!cached) return null;
    return {
      ...cached,
      brainstormMessages: [],
      suggestions: [],
      materials: [],
    };
  });

  const loadArticle = useCallback(async (draftId: string, skipDraftFetch = false) => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }

    if (!skipDraftFetch) {
      setLoadingState('loading');
    }

    const [draft, ellisData] = await Promise.all([
      skipDraftFetch ? Promise.resolve(null) : getDraft(config, draftId),
      getEllisData(config, draftId),
    ]);

    if (!skipDraftFetch) {
      if (!draft) {
        setLoadingState('not-found');
        return;
      }
      
      setArticle({
        ...draft,
        brainstormMessages: ellisData.messages,
        suggestions: ellisData.suggestions,
        materials: ellisData.materials,
      });
    } else {
      setArticle(prev => prev ? {
        ...prev,
        brainstormMessages: ellisData.messages,
        suggestions: ellisData.suggestions,
        materials: ellisData.materials,
      } : null);
    }
    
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

    const cached = getCachedDraft(id);
    loadArticle(id, !!cached);
  }, [id, router, loadArticle]);

  // Refresh Ellis data when the tab becomes visible or window gains focus
  // Throttled to at most once every 10 seconds to avoid excessive API calls
  useEffect(() => {
    if (!id) return;

    let lastRefresh = 0;
    const THROTTLE_MS = 10_000; // 10 seconds

    const refreshEllisData = async () => {
      const now = Date.now();
      if (now - lastRefresh < THROTTLE_MS) return;
      
      const config = getConfig();
      if (!config) return;

      lastRefresh = now;
      
      try {
        const ellisData = await getEllisData(config, id);
        setArticle(prev => prev ? {
          ...prev,
          brainstormMessages: ellisData.messages,
          suggestions: ellisData.suggestions,
          materials: ellisData.materials,
        } : null);
      } catch {
        // Silently ignore refresh errors - the cached data remains valid
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshEllisData();
      }
    };

    const handleFocus = () => {
      void refreshEllisData();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [id]);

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
