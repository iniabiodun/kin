'use client';

import { Suspense, useEffect, useState } from 'react';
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

function EditorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id');
  
  const [article, setArticle] = useState<(Draft & {
    brainstormMessages: BrainstormMessage[];
    suggestions: Suggestion[];
    materials: Material[];
  }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const config = getConfig();
    if (!config) {
      router.replace('/login');
      return;
    }

    if (!id) {
      router.replace('/');
      return;
    }

    async function loadArticle() {
      const config = getConfig();
      if (!config || !id) return;

      const draft = await getDraft(config, id);
      if (!draft) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const ellisData = await getEllisData(config, id);
      
      setArticle({
        ...draft,
        brainstormMessages: ellisData.messages,
        suggestions: ellisData.suggestions,
        materials: ellisData.materials,
      });
      setLoading(false);
    }

    loadArticle();
  }, [id, router]);

  if (loading) {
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
            Loading draft...
          </p>
        </div>
      </div>
    );
  }

  if (notFound || !article) {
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
    <Suspense fallback={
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
            Loading...
          </p>
        </div>
      </div>
    }>
      <EditorContent />
    </Suspense>
  );
}
