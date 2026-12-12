'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shelf } from '@/components/Shelf';
import { getConfig, listDrafts, type Draft } from '@/lib/github-store';

export default function ShelfPage() {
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
            Loading your collection...
          </p>
        </div>
      </div>
    );
  }

  return <Shelf articles={articles} />;
}
