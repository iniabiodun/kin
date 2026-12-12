'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import Link from 'next/link';
import { 
  FileText, Plus, Settings, LogOut, Search, ChevronRight 
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  getConfig, 
  clearConfig, 
  createDraft, 
  type Draft 
} from '@/lib/github-store';

interface HomePageProps {
  articles: Draft[];
}

const STATUS_LABELS: Record<string, string> = {
  idea: 'Idea',
  drafting: 'Drafting',
  ready: 'Ready',
  published: 'Published',
};

export function HomePage({ articles: initialArticles }: HomePageProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [articles, setArticles] = useState(initialArticles);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [showKeyHint, setShowKeyHint] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSelectedIndex = useRef<number>(-1);

  const filtered = articles.filter(a => 
    !search || a.title.toLowerCase().includes(search.toLowerCase())
  );

  const handleLogout = () => {
    clearConfig();
    router.push('/login/');
  };

  const handleRowClick = useCallback((index: number, e: React.MouseEvent) => {
    const article = filtered[index];
    if (!article) return;

    if (e.metaKey || e.ctrlKey) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(article.id)) {
          next.delete(article.id);
        } else {
          next.add(article.id);
        }
        return next;
      });
      lastSelectedIndex.current = index;
    } else if (e.shiftKey && lastSelectedIndex.current >= 0) {
      const start = Math.min(lastSelectedIndex.current, index);
      const end = Math.max(lastSelectedIndex.current, index);
      const idsToSelect = filtered.slice(start, end + 1).map(a => a.id);
      setSelectedIds(new Set(idsToSelect));
    } else {
      if (selectedIds.size > 0) {
        setSelectedIds(new Set());
      } else {
        void slideNavigate(router, `/editor/?id=${article.id}`, pathname);
      }
    }
    setFocusedIndex(index);
    setShowKeyHint(true);
    setTimeout(() => setShowKeyHint(false), 2000);
  }, [filtered, selectedIds, router, pathname]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      setSelectedIds(new Set());
      setFocusedIndex(-1);
      return;
    }

    if (e.key === 'Enter' && focusedIndex >= 0 && selectedIds.size === 0) {
      const article = filtered[focusedIndex];
      if (article) {
        void slideNavigate(router, `/editor/?id=${article.id}`, pathname);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIndex = Math.min(focusedIndex + 1, filtered.length - 1);
      setFocusedIndex(nextIndex);
      
      if (e.shiftKey) {
        const article = filtered[nextIndex];
        if (article) {
          setSelectedIds(prev => new Set([...prev, article.id]));
        }
      }
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIndex = Math.max(focusedIndex - 1, 0);
      setFocusedIndex(prevIndex);
      
      if (e.shiftKey) {
        const article = filtered[prevIndex];
        if (article) {
          setSelectedIds(prev => new Set([...prev, article.id]));
        }
      }
    }
  }, [focusedIndex, filtered, selectedIds, router, pathname]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const getSelectionPosition = (index: number, articleId: string) => {
    if (!selectedIds.has(articleId)) return { isFirst: false, isLast: false };
    
    const selectedIndices = filtered
      .map((a, i) => selectedIds.has(a.id) ? i : -1)
      .filter(i => i >= 0);
    
    const isFirst = !selectedIndices.includes(index - 1);
    const isLast = !selectedIndices.includes(index + 1);
    
    return { isFirst, isLast };
  };

  const handleNewDraft = async () => {
    const config = getConfig();
    if (!config || isCreating) return;

    setIsCreating(true);
    setCreateError(null);
    
    try {
      const result = await createDraft(config, {
        title: 'Untitled',
        content: '',
        status: 'idea',
      });
      
      if (result.draft) {
        void slideNavigate(router, `/editor/?id=${result.draft.id}`, pathname);
      } else if (result.error) {
        setCreateError(result.error);
      }
    } catch (error) {
      console.error('Failed to create draft:', error);
      setCreateError('Something went wrong. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)' }}>
      <header className="sticky top-0 z-40 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>Kin</span>
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-tertiary)' }} />
            <span style={{ color: 'var(--text-primary)' }}>Drafts</span>
          </div>
          
          <div className="flex items-center gap-2">
            <Link href="/settings/">
              <button className="p-2 rounded-lg hover:bg-black/5 transition-colors">
                <Settings className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
              </button>
            </Link>
            <button onClick={handleLogout} className="p-2 rounded-lg hover:bg-black/5 transition-colors">
              <LogOut className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pb-32">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drafts..."
              className="kin-input w-full"
              style={{ paddingLeft: 36 }}
            />
          </div>
          <button onClick={handleNewDraft} disabled={isCreating} className="kin-btn">
            <Plus className="w-4 h-4" />
            {isCreating ? 'Creating...' : 'New draft'}
          </button>
        </div>

        {createError && (
          <div 
            className="mb-4 p-3 rounded text-sm"
            style={{ 
              background: 'rgba(179, 56, 10, 0.08)',
              border: '1px solid rgba(179, 56, 10, 0.2)',
              color: 'var(--kin-danger)',
            }}
          >
            {createError}
            <button 
              onClick={() => setCreateError(null)}
              className="ml-2 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState onCreateNew={handleNewDraft} isCreating={isCreating} hasSearch={!!search} />
        ) : (
          <div ref={listRef} className="panel p-2">
            {filtered.map((article, index) => {
              const isSelected = selectedIds.has(article.id);
              const isFocused = focusedIndex === index;
              
              return (
                <div
                  key={article.id}
                  onClick={(e) => handleRowClick(index, e)}
                  className={`flex items-center gap-3 cursor-pointer select-none ${!isSelected ? 'hover:bg-black/[0.03]' : ''}`}
                  style={{
                    height: '40px',
                    padding: '0 12px',
                    background: isSelected ? 'var(--taste-panel)' : undefined,
                    boxShadow: isSelected ? 'inset 0 0 0 1px var(--taste-line)' : undefined,
                    borderTopLeftRadius: isSelected ? (getSelectionPosition(index, article.id).isFirst ? '8px' : '0') : '8px',
                    borderTopRightRadius: isSelected ? (getSelectionPosition(index, article.id).isFirst ? '8px' : '0') : '8px',
                    borderBottomLeftRadius: isSelected ? (getSelectionPosition(index, article.id).isLast ? '8px' : '0') : '8px',
                    borderBottomRightRadius: isSelected ? (getSelectionPosition(index, article.id).isLast ? '8px' : '0') : '8px',
                    outline: isFocused && !isSelected ? '2px solid var(--taste-accent)' : undefined,
                    outlineOffset: isFocused && !isSelected ? '-2px' : undefined,
                  }}
                >
                  <div className="flex-1 min-w-0 flex items-center gap-3">
                    <span 
                      className="font-medium truncate" 
                      style={{ color: 'var(--text-primary)', fontSize: '14px' }}
                    >
                      {article.title || 'Untitled'}
                    </span>
                    <span 
                      className="text-xs flex-shrink-0"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {STATUS_LABELS[article.status] || article.status}
                    </span>
                  </div>
                  <span 
                    className="text-xs flex-shrink-0"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {article.wordCount > 0 ? `${article.wordCount} words` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <AnimatePresence>
        {showKeyHint && selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2"
          >
            <span className="kbd-hint">esc</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function EmptyState({ onCreateNew, isCreating, hasSearch }: { onCreateNew: () => void; isCreating: boolean; hasSearch: boolean }) {
  return (
    <div className="panel flex flex-col items-center justify-center py-20 px-8 text-center">
      <div 
        className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" 
        style={{ background: 'var(--bg-canvas)' }}
      >
        <FileText className="w-6 h-6" style={{ color: 'var(--text-tertiary)' }} />
      </div>
      <h3 
        className="kin-feature mb-2" 
        style={{ color: 'var(--text-primary)' }}
      >
        {hasSearch ? 'No matches' : 'No drafts yet'}
      </h3>
      <p className="mb-6 max-w-xs" style={{ color: 'var(--text-secondary)' }}>
        {hasSearch 
          ? 'Try a different search term.' 
          : 'Start a draft, or ask Ellis to help you find the idea first.'}
      </p>
      {!hasSearch && (
        <button onClick={onCreateNew} disabled={isCreating} className="kin-btn">
          {isCreating ? 'Creating...' : 'Start writing'}
        </button>
      )}
    </div>
  );
}
