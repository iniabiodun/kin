'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { WritingDesk } from '@/components/WritingDesk';
import { getConfig, listDrafts, type Draft } from '@/lib/github-store';

const DRAFTS_LIST_CACHE_KEY = 'kin-drafts-list-cache';

function getCachedDrafts(): Draft[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(DRAFTS_LIST_CACHE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    return parsed.drafts?.map((d: Draft) => ({
      ...d,
      createdAt: new Date(d.createdAt),
      updatedAt: new Date(d.updatedAt),
    })) ?? null;
  } catch {
    return null;
  }
}

export default function Page() {
  const router = useRouter();
  const [articles, setArticles] = useState<Draft[]>(() => getCachedDrafts() ?? []);
  const [hasInitialized, setHasInitialized] = useState(() => getCachedDrafts() !== null);

  const loadDrafts = useCallback(async () => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }

    const drafts = await listDrafts(config);
    setArticles(drafts);
    setHasInitialized(true);
  }, [router]);

  useEffect(() => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }
    loadDrafts();
  }, [router, loadDrafts]);

  if (!hasInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--kin-cotton)' }}>
        <div className="text-center">
          <div 
            className="inline-flex items-center justify-center w-14 h-14 mb-4"
            style={{ background: 'var(--kin-ink)', borderRadius: '50%' }}
          >
            <span 
              className="text-2xl"
              style={{ color: 'var(--kin-cotton)', fontFamily: 'var(--font-serif)' }}
            >
              K
            </span>
          </div>
          <p className="text-sm" style={{ color: 'var(--kin-ink-soft)' }}>
            Loading your desk...
          </p>
        </div>
      </div>
    );
  }

  return <WritingDesk articles={articles} />;
}
