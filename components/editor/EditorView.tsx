'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import Link from 'next/link';
import { 
  ChevronRight, Sparkles, Paperclip, Clock, Trash2, Calendar, Hash
} from 'lucide-react';
import { Article, BrainstormMessage, Suggestion, Material } from '@prisma/client';
import { motion, useSpring } from 'framer-motion';
import { Editor } from './Editor';
import { EllisSidebar, type EllisResult } from './EllisSidebar';
import { MaterialsPanel } from './MaterialsPanel';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SubtleNumber } from '@/components/ui/SubtleNumber';

interface EditorViewProps {
  article: Article & {
    brainstormMessages: BrainstormMessage[];
    suggestions: Suggestion[];
    materials: Material[];
  };
}

const STATUS_OPTIONS = [
  { value: 'idea', label: 'Idea', dot: 'var(--status-idea)' },
  { value: 'drafting', label: 'Drafting', dot: 'var(--status-drafting)' },
  { value: 'ready', label: 'Ready', dot: 'var(--status-ready)' },
  { value: 'published', label: 'Published', dot: 'var(--status-published)' },
];

const SIDEBAR_MIN_WIDTH = 320;
const SIDEBAR_MAX_WIDTH = 600;
const SIDEBAR_DEFAULT_LG = 400;
const SIDEBAR_DEFAULT_XL = 440;
const SIDEBAR_STORAGE_KEY = 'ellis-sidebar-width';
const RUBBER_BAND_RESISTANCE = 0.3;
const EDITOR_CARD_MAX = 760;
const EDITOR_PANEL_GAP = 24;

function getDefaultWidth(): number {
  if (typeof window === 'undefined') return SIDEBAR_DEFAULT_LG;
  return window.innerWidth >= 1280 ? SIDEBAR_DEFAULT_XL : SIDEBAR_DEFAULT_LG;
}

function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(false);
  
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mediaQuery.matches);
    
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);
  
  return reducedMotion;
}

export function EditorView({ article }: EditorViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [title, setTitle] = useState(article.title);
  const [content, setContent] = useState(article.content || '');
  const [status, setStatus] = useState(article.status);
  const [messages, setMessages] = useState(article.brainstormMessages);
  const [suggestions, setSuggestions] = useState(article.suggestions);
  const [isSaving, setIsSaving] = useState(false);
  const [rightPanel, setRightPanel] = useState<'ellis' | 'materials'>('ellis');
  const [showMobilePanel, setShowMobilePanel] = useState(false);
  // Sheet rise: mount closed, then open on the next frame so the toast transition plays
  const [sheetShown, setSheetShown] = useState(false);
  useEffect(() => {
    if (!showMobilePanel) {
      setSheetShown(false);
      return;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setSheetShown(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [showMobilePanel]);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reducedMotion = useReducedMotion();

  // Resizable sidebar state
  const [targetWidth, setTargetWidth] = useState(SIDEBAR_DEFAULT_LG);
  const [isResizing, setIsResizing] = useState(false);
  const [isHoveringHandle, setIsHoveringHandle] = useState(false);
  const [handleScale, setHandleScale] = useState(1);
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null);

  // Desktop balance: keep the space left of the draft equal to the space right of the Ellis panel,
  // with a fixed 24px gap between them. Recomputed when the window or the panel width changes.
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const sideMargin =
    viewportWidth >= 1024
      ? Math.max(0, (viewportWidth - targetWidth - EDITOR_CARD_MAX - EDITOR_PANEL_GAP) / 2)
      : 0;

  // Spring-animated width for fluid resize
  const springWidth = useSpring(targetWidth, {
    stiffness: reducedMotion ? 1000 : 400,
    damping: reducedMotion ? 100 : 35,
  });

  // Handle height animation for the pill
  const handleHeight = useSpring(isResizing ? 80 : 40, {
    stiffness: 400,
    damping: 30,
  });

  // Load sidebar width from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored) {
      const width = parseInt(stored, 10);
      if (width >= SIDEBAR_MIN_WIDTH && width <= SIDEBAR_MAX_WIDTH) {
        setTargetWidth(width);
        springWidth.jump(width);
      }
    } else {
      const defaultWidth = getDefaultWidth();
      setTargetWidth(defaultWidth);
      springWidth.jump(defaultWidth);
    }
  }, [springWidth]);

  // Calculate rubber-band width when dragging past limits
  const calculateRubberBandWidth = useCallback((rawWidth: number): number => {
    if (rawWidth < SIDEBAR_MIN_WIDTH) {
      const overshoot = SIDEBAR_MIN_WIDTH - rawWidth;
      return SIDEBAR_MIN_WIDTH - (overshoot * RUBBER_BAND_RESISTANCE);
    }
    if (rawWidth > SIDEBAR_MAX_WIDTH) {
      const overshoot = rawWidth - SIDEBAR_MAX_WIDTH;
      return SIDEBAR_MAX_WIDTH + (overshoot * RUBBER_BAND_RESISTANCE);
    }
    return rawWidth;
  }, []);

  // Clamp to valid range (for final value)
  const clampWidth = useCallback((width: number): number => {
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width));
  }, []);

  // Handle resize start
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    setHandleScale(1.15); // Pop on grab
    setTimeout(() => setHandleScale(1), 100);
    resizeRef.current = {
      startX: e.clientX,
      startWidth: targetWidth,
    };
  }, [targetWidth]);

  // Handle double-click to reset
  const handleDoubleClick = useCallback(() => {
    const defaultWidth = getDefaultWidth();
    setTargetWidth(defaultWidth);
    localStorage.setItem(SIDEBAR_STORAGE_KEY, defaultWidth.toString());
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!resizeRef.current) return;
      const delta = resizeRef.current.startX - e.clientX;
      const rawWidth = resizeRef.current.startWidth + delta;
      const rubberBandedWidth = calculateRubberBandWidth(rawWidth);
      setTargetWidth(rubberBandedWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      // Snap back from rubber-band and save clamped value
      const clampedWidth = clampWidth(targetWidth);
      setTargetWidth(clampedWidth);
      localStorage.setItem(SIDEBAR_STORAGE_KEY, clampedWidth.toString());
      resizeRef.current = null;
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing, targetWidth, calculateRubberBandWidth, clampWidth]);

  const wordCount = content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
  const readTime = Math.max(1, Math.ceil(wordCount / 200));

  const saveArticle = useCallback(async (updates: Partial<Article>) => {
    setIsSaving(true);
    try {
      await fetch(`/api/articles/${article.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
    } catch (error) {
      console.error('Failed to save:', error);
    } finally {
      setIsSaving(false);
    }
  }, [article.id]);

  const handleContentChange = useCallback((newContent: string) => {
    setContent(newContent);
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveArticle({ content: newContent });
    }, 1000);
  }, [saveArticle]);

  const handleTitleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveArticle({ title: newTitle });
    }, 500);
  }, [saveArticle]);

  const handleStatusChange = useCallback((newStatus: string) => {
    setStatus(newStatus);
    saveArticle({ status: newStatus });
  }, [saveArticle]);

  const handleEllisMessage = useCallback(async (message: string, onDelta: (text: string) => void): Promise<EllisResult> => {
    try {
      const response = await fetch(`/api/articles/${article.id}/brainstorm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, stream: true }),
      });
      const type = response.headers.get('content-type') || '';
      if (!response.ok || !response.body || !type.includes('ndjson')) {
        // Calm error path: the user's message is saved even when Ellis can't answer (503)
        const data = await response.json().catch(() => ({}));
        if (data.userMessage) setMessages(prev => [...prev, data.userMessage]);
        return { status: 'unavailable' };
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let partial = '';
      let result: EllisResult | null = null;
      const handle = (line: string) => {
        if (!line.trim()) return;
        const event = JSON.parse(line);
        if (event.type === 'user') setMessages(prev => [...prev, event.userMessage]);
        else if (event.type === 'delta') { partial += event.text; onDelta(event.text); }
        else if (event.type === 'done') { setMessages(prev => [...prev, event.assistantMessage]); result = { status: 'done', message: event.assistantMessage }; }
        else if (event.type === 'cut') result = { status: 'cut', partial: event.partial ?? partial };
        else if (event.type === 'unavailable') result = { status: 'unavailable' };
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          lines.forEach(handle);
        }
        if (buffer) handle(buffer);
      } catch {
        // The connection dropped mid-reply
      }
      // No closing event means the stream was cut off: keep what arrived, but it was not saved
      return result ?? (partial ? { status: 'cut', partial } : { status: 'unavailable' });
    } catch (error) {
      console.error('Failed to send message:', error instanceof Error ? error.message : String(error));
      return { status: 'unavailable' };
    }
  }, [article.id]);

  const handleAcceptSuggestion = useCallback(async (id: string) => {
    const suggestion = suggestions.find(s => s.id === id);
    if (!suggestion) return;

    if (!suggestion.selectedText || !suggestion.suggestedText) return;
    const newContent = content.replace(suggestion.selectedText, suggestion.suggestedText);
    setContent(newContent);
    setSuggestions(prev => prev.filter(s => s.id !== id));
    
    await fetch(`/api/articles/${article.id}/suggestions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'accepted' }),
    });
    await saveArticle({ content: newContent });
  }, [article.id, content, suggestions, saveArticle]);

  const handleRejectSuggestion = useCallback(async (id: string) => {
    setSuggestions(prev => prev.filter(s => s.id !== id));
    await fetch(`/api/articles/${article.id}/suggestions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'rejected' }),
    });
  }, [article.id]);

  const handleRejectAll = useCallback(async () => {
    const pendingIds = suggestions.filter(s => s.status === 'pending').map(s => s.id);
    setSuggestions([]);
    await Promise.all(
      pendingIds.map(id => 
        fetch(`/api/articles/${article.id}/suggestions/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'rejected' }),
        })
      )
    );
  }, [article.id, suggestions]);

  // InlineDiff reports the selected text after every change was accepted or rejected
  const handleSuggestionDone = useCallback(async (id: string, finalText: string) => {
    const suggestion = suggestions.find(s => s.id === id);
    if (!suggestion?.selectedText) return;
    const changed = finalText !== suggestion.selectedText;
    const newContent = changed ? content.replace(suggestion.selectedText, finalText) : content;
    if (changed) setContent(newContent);
    // Let the diff show its finished state for a beat before it leaves
    window.setTimeout(() => setSuggestions(prev => prev.filter(s => s.id !== id)), 900);
    await fetch(`/api/articles/${article.id}/suggestions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: changed ? 'accepted' : 'rejected' }),
    });
    if (changed) await saveArticle({ content: newContent });
  }, [article.id, content, suggestions, saveArticle]);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const handleDeleteArticle = async () => {
    setDeleting(true);
    try {
      await fetch(`/api/articles/${article.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      void slideNavigate(router, '/', pathname);
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const currentStatus = STATUS_OPTIONS.find(s => s.value === status) || STATUS_OPTIONS[0];

  const sidebarProps = {
    messages,
    suggestions,
    onSendMessage: handleEllisMessage,
    onSuggestionDone: handleSuggestionDone,
    onDismissSuggestion: handleRejectSuggestion,
    tab: rightPanel,
    onTabChange: setRightPanel,
    materials: <MaterialsPanel articleId={article.id} materials={article.materials} />,
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row" style={{ background: 'var(--bg-canvas)' }}>
      {/* Editor column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="kin-editor-head sticky top-0 z-30 px-4 py-3" style={{ background: 'var(--bg-canvas)' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <Link href="/" className="hover:underline flex-shrink-0" style={{ color: 'var(--text-secondary)' }}>
                Drafts
              </Link>
              <ChevronRight className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} />
              <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                {title || 'Untitled'}
              </span>
            </div>
            {isSaving && (
              <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-tertiary)' }}>Saving…</span>
            )}
          </div>
        </header>

        {/* Editor area - in white panel */}
        <div className="kin-editor-main flex-1 px-4 pb-24 lg:pb-8">
          <div className="kin-editor-card">
            <div className="panel p-6 sm:p-8">
              {/* Title input */}
              <textarea
                rows={1}
                value={title}
                onChange={(e) => handleTitleChange(e as unknown as React.ChangeEvent<HTMLInputElement>)}
                onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                placeholder="Title"
                aria-label="Title"
                className="kin-title w-full border-none bg-transparent mb-6"
              />

              {/* Editor */}
              <Editor
                content={content}
                onChange={handleContentChange}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right panel (desktop) with resize handle */}
      <motion.aside 
        className="kin-aside hidden lg:flex flex-col h-screen sticky top-0 relative"
        style={{ 
          width: springWidth,
          flexShrink: 0,
          marginRight: sideMargin,
        }}
      >
        {/* Resize handle */}
        <div
          className="absolute left-0 top-0 bottom-0 w-4 cursor-col-resize z-10 flex items-center justify-start"
          onMouseDown={handleResizeStart}
          onMouseEnter={() => setIsHoveringHandle(true)}
          onMouseLeave={() => !isResizing && setIsHoveringHandle(false)}
          onDoubleClick={handleDoubleClick}
        >
          {/* Visual pill indicator */}
          <motion.div 
            className="rounded-full"
            style={{
              width: 2,
              height: handleHeight,
              backgroundColor: isResizing ? 'var(--cta)' : 'var(--border-subtle)',
              opacity: isResizing ? 1 : isHoveringHandle ? 0.7 : 0,
              scale: handleScale,
              marginLeft: -1,
            }}
            initial={{ opacity: 0 }}
            animate={{ 
              opacity: isResizing ? 1 : isHoveringHandle ? 0.7 : 0,
            }}
            transition={{ duration: 0.15 }}
          />
        </div>

        <div className="kin-surface flex-1 min-h-0">
          <EllisSidebar {...sidebarProps} />
        </div>

        {/* Details – same surface, radius and inset as the Ellis panel above */}
        <section className="kin-surface kin-details" aria-label="Details">
          <h4 className="kin-details__title">Details</h4>
          <dl className="kin-details__rows">
            <DetailRow icon={<span className="kin-status-dot" data-status={status} aria-hidden="true" />} label="Status">
              <select
                value={status}
                onChange={(e) => handleStatusChange(e.target.value)}
                className="kin-details__select"
              >
                {STATUS_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </DetailRow>
            <DetailRow icon={<Hash className="w-4 h-4" />} label="Words">
              <SubtleNumber value={wordCount} />
            </DetailRow>
            <DetailRow icon={<Clock className="w-4 h-4" />} label="Read">
              {readTime} min
            </DetailRow>
            <DetailRow icon={<Calendar className="w-4 h-4" />} label="Updated">
              {formatDate(article.updatedAt)}
            </DetailRow>
          </dl>
          <button type="button" onClick={() => setConfirmDelete(true)} className="kin-details__delete">
            <Trash2 className="w-4 h-4" />
            Delete draft
          </button>
        </section>
      </motion.aside>

      {/* Mobile: actions docked at the bottom, like Listen / Ask on Clusters.
          Toast open / close (transitions.dev 22): the dock rises back in when the sheet closes and leaves faster as it opens. */}
      <div
        className={`kin-dock lg:hidden t-toast${showMobilePanel ? '' : ' is-open'}`}
        aria-hidden={showMobilePanel || undefined}
        inert={showMobilePanel || undefined}
      >
          <button
            type="button"
            className="kin-dock__btn"
            onClick={() => { setRightPanel('materials'); setShowMobilePanel(true); }}
          >
            <Paperclip className="w-4 h-4" />
            Materials
          </button>
          <button
            type="button"
            className="kin-dock__ask"
            onClick={() => { setRightPanel('ellis'); setShowMobilePanel(true); }}
          >
            <Sparkles className="w-4 h-4" />
            Ask Ellis
          </button>
      </div>

      {/* Mobile sheet: Toast open / close (transitions.dev 22). It stays mounted so it can rise in
          and drop out, closing faster than it opens. */}
      <div
        className={`kin-sheet-scrim lg:hidden${sheetShown ? ' is-open' : ''}`}
        aria-hidden="true"
        onClick={() => setShowMobilePanel(false)}
      />
      <div
        className={`kin-sheet lg:hidden t-toast${sheetShown ? ' is-open' : ''}`}
        role="dialog"
        aria-label="Ellis"
        aria-hidden={!showMobilePanel || undefined}
        inert={!showMobilePanel || undefined}
      >
        <div className="kin-sheet__handle" aria-hidden="true" />
        <EllisSidebar {...sidebarProps} variant="sheet" onClose={() => setShowMobilePanel(false)} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this draft?"
        confirmLabel="Delete draft"
        cancelLabel="Keep draft"
        busy={deleting}
        onConfirm={handleDeleteArticle}
        onCancel={() => setConfirmDelete(false)}
      >
        “{title || 'Untitled'}” and your conversation with Ellis will be removed. This can’t be undone.
      </ConfirmDialog>
    </div>
  );
}

function DetailRow({ 
  icon, 
  label, 
  children 
}: { 
  icon: React.ReactNode; 
  label: string; 
  children: React.ReactNode;
}) {
  return (
    <div className="kin-details__row">
      <dt className="kin-details__label">
        <span className="kin-details__icon">{icon}</span>
        {label}
      </dt>
      <dd className="kin-details__value">{children}</dd>
    </div>
  );
}
