'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HomePage } from '@/components/HomePage';
import { getConfig, listDrafts, type Draft } from '@/lib/github-store';

export default function Page() {
  const router = useRouter();
  const [articles, setArticles] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const config = getConfig();
    if (!config) {
      router.replace('/login/');
      return;
    }

    listDrafts(config).then(drafts => {
      setArticles(drafts);
      setLoading(false);
    });
  }, [router]);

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
            Loading drafts...
          </p>
        </div>
      </div>
    );
  }

  return <HomePage articles={articles} />;
}
