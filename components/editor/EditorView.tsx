'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import Link from 'next/link';
import { 
  ChevronRight, Paperclip, Trash2, BookOpen, MessageCircle
} from 'lucide-react';
import { motion, useSpring, AnimatePresence } from 'framer-motion';
import { Editor, type SelectionInfo } from './Editor';
import { EllisSidebar, type EllisResult, type EllisTab, type SendMessageOptions } from './EllisSidebar';
import { AskKinFloat } from './AskKinFloat';
import { MaterialsPanel } from './MaterialsPanel';
import { VariantSwitcher } from './VariantSwitcher';
import { VersionSwitcher } from './VersionSwitcher';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SubtleNumber } from '@/components/ui/SubtleNumber';
import { ReadItBack } from './ReadItBack';
import {
  getConfig,
  updateDraft,
  deleteDraft,
  addBrainstormMessage,
  updateSuggestionStatus,
  hasOpenAiKey,
  pollForBotReply,
  saveDraftBackup,
  getDraftBackup,
  clearDraftBackup,
  hasUnsavedBackup,
  listVersions,
  getVersion,
  saveVersion,
  promoteVersion,
  refreshVersions,
  type Draft,
  type BrainstormMessage,
  type Suggestion,
  type Material,
  type DraftBackup,
  type DraftVersion,
  type DraftVersionWithContent,
} from '@/lib/github-store';
import { streamKin, cues } from '@/lib/browser-llm';
import { askKinCues } from '@/lib/sounds';
import { useStructureVariant } from '@/hooks/useStructureVariant';

interface EditorViewProps {
  article: Draft & {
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
  const searchParams = useSearchParams();
  const { value: structure, setVariant: setStructure } = useStructureVariant();
  const [title, setTitle] = useState(article.title);
  const [content, setContent] = useState(article.content || '');
  const [status, setStatus] = useState(article.status);
  
  // Version state
  const [versions, setVersions] = useState<DraftVersion[]>([]);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(
    searchParams.get('version')
  );
  const [viewingVersion, setViewingVersion] = useState<DraftVersionWithContent | null>(null);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [isPromotingVersion, setIsPromotingVersion] = useState(false);
  
  // Track original draft content when viewing a version
  const originalDraftRef = useRef({ title: article.title, content: article.content || '' });
  const [messages, setMessages] = useState(article.brainstormMessages);
  const [suggestions, setSuggestions] = useState(article.suggestions);
  const [materials, setMaterials] = useState(article.materials);
  
  const prevArticleIdRef = useRef(article.id);
  
  useEffect(() => {
    if (article.id !== prevArticleIdRef.current) {
      prevArticleIdRef.current = article.id;
      setTitle(article.title);
      setContent(article.content || '');
      setStatus(article.status);
      setMessages(article.brainstormMessages);
      setSuggestions(article.suggestions);
      setMaterials(article.materials);
      return;
    }
    
    setMessages(prev => {
      const incoming = article.brainstormMessages;
      if (incoming.length === 0) return prev;
      
      const incomingIds = new Set(incoming.map(m => m.id));
      
      const optimisticToKeep = prev.filter(m => !incomingIds.has(m.id));
      const merged = [...incoming, ...optimisticToKeep];
      merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      
      if (merged.length === prev.length && merged.every((m, i) => m.id === prev[i].id)) {
        return prev;
      }
      return merged;
    });
    
    setSuggestions(prev => {
      const incoming = article.suggestions;
      if (incoming.length === 0 && prev.length === 0) return prev;
      
      const incomingIds = new Set(incoming.map(s => s.id));
      const localUpdates = prev.filter(s => !incomingIds.has(s.id) && s.status !== 'pending');
      const merged = [...incoming, ...localUpdates];
      
      if (merged.length === prev.length && merged.every((s, i) => s.id === prev[i].id)) {
        return prev;
      }
      return merged;
    });
    
    setMaterials(prev => {
      const incoming = article.materials;
      if (incoming.length === 0 && prev.length === 0) return prev;
      
      const incomingIds = new Set(incoming.map(m => m.id));
      const localToKeep = prev.filter(m => !incomingIds.has(m.id));
      const merged = [...incoming, ...localToKeep];
      merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      
      if (merged.length === prev.length && merged.every((m, i) => m.id === prev[i].id)) {
        return prev;
      }
      return merged;
    });
  }, [article.id, article.brainstormMessages, article.suggestions, article.materials, article.title, article.content, article.status]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<DraftBackup | null>(null);
  const [rightPanel, setRightPanel] = useState<EllisTab>('ellis');
  const [showMobilePanel, setShowMobilePanel] = useState(false);
  const [sheetShown, setSheetShown] = useState(false);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [pendingPassage, setPendingPassage] = useState<string | null>(null);
  const [focusComposerKey, setFocusComposerKey] = useState(0);
  const [queuedAsk, setQueuedAsk] = useState<{ prompt: string; quote: string } | null>(null);
  const selectionRef = useRef<SelectionInfo | null>(null);
  selectionRef.current = selection;
  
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
  const backupTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reducedMotion = useReducedMotion();
  
  const titleRef = useRef(title);
  const contentRef = useRef(content);
  const statusRef = useRef(status);
  titleRef.current = title;
  contentRef.current = content;
  statusRef.current = status;

  const [targetWidth, setTargetWidth] = useState(SIDEBAR_DEFAULT_LG);
  const [isResizing, setIsResizing] = useState(false);
  const [isHoveringHandle, setIsHoveringHandle] = useState(false);
  const [handleScale, setHandleScale] = useState(1);
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const liveWidthRef = useRef(targetWidth);

  const springWidth = useSpring(SIDEBAR_DEFAULT_LG, {
    stiffness: reducedMotion ? 1000 : 400,
    damping: reducedMotion ? 100 : 35,
  });

  const setSidebarWidth = useCallback((width: number, { jump = false }: { jump?: boolean } = {}) => {
    liveWidthRef.current = width;
    setTargetWidth(width);
    if (jump) springWidth.jump(width);
    else springWidth.set(width);
  }, [springWidth]);

  const handleHeight = useSpring(isResizing ? 80 : 40, {
    stiffness: 400,
    damping: 30,
  });

  useEffect(() => {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored) {
      const width = parseInt(stored, 10);
      if (width >= SIDEBAR_MIN_WIDTH && width <= SIDEBAR_MAX_WIDTH) {
        setSidebarWidth(width, { jump: true });
        return;
      }
    }
    setSidebarWidth(getDefaultWidth(), { jump: true });
  }, [setSidebarWidth]);

  // Load versions on mount and when article changes
  useEffect(() => {
    const config = getConfig();
    if (!config) return;
    
    listVersions(config, article.id).then(setVersions);
  }, [article.id]);

  // Refresh versions on visibility change (to pick up bot commits)
  useEffect(() => {
    const config = getConfig();
    if (!config) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshVersions(config, article.id).then(setVersions);
      }
    };

    const handleFocus = () => {
      refreshVersions(config, article.id).then(setVersions);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [article.id]);

  // Load version content when currentVersionId changes
  useEffect(() => {
    const config = getConfig();
    if (!config) return;

    if (!currentVersionId) {
      // Switch back to current draft
      setViewingVersion(null);
      setTitle(originalDraftRef.current.title);
      setContent(originalDraftRef.current.content);
      return;
    }

    // Store current draft content before switching
    if (!viewingVersion) {
      originalDraftRef.current = { title, content };
    }

    getVersion(config, article.id, currentVersionId).then(version => {
      if (version) {
        setViewingVersion(version);
        setTitle(version.title);
        setContent(version.content);
      }
    });
  }, [currentVersionId, article.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync URL with currentVersionId
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (currentVersionId) {
      params.set('version', currentVersionId);
    } else {
      params.delete('version');
    }
    const newUrl = `${pathname}?${params.toString()}`;
    if (newUrl !== `${pathname}?${searchParams.toString()}`) {
      router.replace(newUrl, { scroll: false });
    }
  }, [currentVersionId, pathname, router, searchParams]);

  // Handle saving a new version
  const handleSaveVersion = useCallback(async (label: string) => {
    const config = getConfig();
    if (!config) return;

    setIsSavingVersion(true);
    try {
      const saved = await saveVersion(config, article.id, {
        label,
        author: 'Ini',
        title: originalDraftRef.current.title,
        content: originalDraftRef.current.content,
      });
      if (saved) {
        const updated = await listVersions(config, article.id, { bustCache: true });
        setVersions(updated);
      }
    } finally {
      setIsSavingVersion(false);
    }
  }, [article.id]);

  // Handle promoting a version to current
  const handlePromoteVersion = useCallback(async () => {
    const config = getConfig();
    if (!config || !currentVersionId || !viewingVersion) return;

    setIsPromotingVersion(true);
    try {
      const result = await promoteVersion(config, article.id, currentVersionId, 'Ini');
      if (result.success) {
        // Update original draft ref with the promoted content
        originalDraftRef.current = { title: viewingVersion.title, content: viewingVersion.content };
        // Switch back to current draft view
        setCurrentVersionId(null);
        setViewingVersion(null);
        // Refresh versions list
        const updated = await listVersions(config, article.id, { bustCache: true });
        setVersions(updated);
      }
    } finally {
      setIsPromotingVersion(false);
    }
  }, [article.id, currentVersionId, viewingVersion]);

  // Handle selecting a version
  const handleSelectVersion = useCallback((versionId: string | null) => {
    setCurrentVersionId(versionId);
  }, []);

  useEffect(() => {
    const backup = getDraftBackup(article.id);
    if (backup && (backup.content !== article.content || backup.title !== article.title)) {
      setPendingBackup(backup);
    }
  }, [article.id, article.content, article.title]);

  const saveBackupNow = useCallback(() => {
    saveDraftBackup({
      id: article.id,
      title: titleRef.current,
      content: contentRef.current,
      status: statusRef.current,
      savedAt: Date.now(),
    });
  }, [article.id]);

  const scheduleBackup = useCallback(() => {
    if (backupTimeoutRef.current) {
      clearTimeout(backupTimeoutRef.current);
    }
    backupTimeoutRef.current = setTimeout(saveBackupNow, 300);
  }, [saveBackupNow]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      saveBackupNow();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (backupTimeoutRef.current) {
        clearTimeout(backupTimeoutRef.current);
      }
    };
  }, [saveBackupNow]);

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

  const clampWidth = useCallback((width: number): number => {
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width));
  }, []);

  const handleDoubleClick = useCallback(() => {
    const defaultWidth = getDefaultWidth();
    setSidebarWidth(defaultWidth, { jump: true });
    localStorage.setItem(SIDEBAR_STORAGE_KEY, defaultWidth.toString());
  }, [setSidebarWidth]);

  // Attach move/up on the gesture itself so the first pixels of a drag are not lost
  // waiting for a React effect. Right sidebar: drag left widens, drag right narrows.
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.buttons !== 1) return;
    e.preventDefault();
    const target = e.currentTarget;
    try {
      if (typeof e.pointerId === 'number') target.setPointerCapture(e.pointerId);
    } catch {
      /* some environments reject capture; mouse listeners below still work */
    }
    setIsResizing(true);
    setHandleScale(1.15);
    window.setTimeout(() => setHandleScale(1), 100);

    const startX = e.clientX;
    const startWidth = liveWidthRef.current;
    resizeRef.current = { startX, startWidth };

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent | MouseEvent) => {
      const delta = startX - ev.clientX;
      const rubberBandedWidth = calculateRubberBandWidth(startWidth + delta);
      // Jump while dragging so the edge tracks the pointer 1:1
      setSidebarWidth(rubberBandedWidth, { jump: true });
    };

    const onUp = (ev: PointerEvent | MouseEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        if ('pointerId' in ev && typeof ev.pointerId === 'number') {
          target.releasePointerCapture(ev.pointerId);
        }
      } catch {
        /* already released */
      }
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      setIsResizing(false);
      const clampedWidth = clampWidth(liveWidthRef.current);
      setSidebarWidth(clampedWidth);
      localStorage.setItem(SIDEBAR_STORAGE_KEY, clampedWidth.toString());
      resizeRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    // Mouse fallbacks — Playwright and some browsers emit move/up as mouse events only
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [calculateRubberBandWidth, clampWidth, setSidebarWidth]);

  const wordCount = content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
  const readTime = Math.max(1, Math.ceil(wordCount / 200));

  const saveArticle = useCallback(async (updates: Partial<Draft>): Promise<boolean> => {
    const config = getConfig();
    if (!config) return false;
    
    setIsSaving(true);
    setSaveFailed(false);
    try {
      const result = await updateDraft(config, article.id, updates);
      if (result === null) {
        setSaveFailed(true);
        return false;
      }
      clearDraftBackup(article.id);
      return true;
    } catch (error) {
      console.error('Failed to save:', error);
      setSaveFailed(true);
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [article.id]);

  const handleContentChange = useCallback((newContent: string) => {
    setContent(newContent);
    scheduleBackup();
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveArticle({ content: newContent });
    }, 1000);
  }, [saveArticle, scheduleBackup]);

  const handleTitleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    scheduleBackup();
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveArticle({ title: newTitle });
    }, 500);
  }, [saveArticle, scheduleBackup]);

  const handleStatusChange = useCallback((newStatus: string) => {
    setStatus(newStatus as Draft['status']);
    saveArticle({ status: newStatus as Draft['status'] });
  }, [saveArticle]);

  const handleRestoreBackup = useCallback(() => {
    if (!pendingBackup) return;
    setTitle(pendingBackup.title);
    setContent(pendingBackup.content);
    setStatus(pendingBackup.status);
    setPendingBackup(null);
    saveArticle({
      title: pendingBackup.title,
      content: pendingBackup.content,
      status: pendingBackup.status,
    });
  }, [pendingBackup, saveArticle]);

  const handleDiscardBackup = useCallback(() => {
    clearDraftBackup(article.id);
    setPendingBackup(null);
  }, [article.id]);

  const handleRetrySave = useCallback(() => {
    setSaveFailed(false);
    saveArticle({ title, content, status });
  }, [saveArticle, title, content, status]);

  // Ref to track active polling so we can cancel on unmount or draft switch
  const pollingRef = useRef<{ cancelled: boolean } | null>(null);
  
  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) {
        pollingRef.current.cancelled = true;
      }
    };
  }, []);

  const handleEllisMessage = useCallback(async (
    message: string,
    onDelta: (text: string) => void,
    options?: SendMessageOptions,
  ): Promise<EllisResult> => {
    const config = getConfig();
    if (!config) {
      return { status: 'unavailable', reason: 'Not connected to GitHub.' };
    }

    const quotedText = options?.quotedText?.trim() || undefined;

    // Always save the user message to GitHub first
    const userMessage = await addBrainstormMessage(config, article.id, {
      articleId: article.id,
      role: 'user',
      content: message,
      ...(quotedText ? { quotedText } : {}),
    });
    setMessages(prev => [...prev, userMessage]);

    cues.send();

    // Check if OpenAI key is configured
    if (hasOpenAiKey()) {
      // Instant browser OpenAI mode
      const result = await streamKin(
        message,
        {
          articleTitle: title,
          articleContent: content,
          selectedPassage: quotedText,
          previousMessages: messages.slice(-10).map(m => ({
            role: (m.role === 'assistant' || m.role === 'ellis-bot' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.content,
          })),
        },
        onDelta
      );

      if (result.status === 'done') {
        const assistantMessage = await addBrainstormMessage(config, article.id, {
          articleId: article.id,
          role: 'assistant',
          content: result.content,
        });
        setMessages(prev => [...prev, assistantMessage]);
        cues.reply();
        return { status: 'done', message: assistantMessage };
      }

      if (result.status === 'cut') {
        cues.unavailable();
        return { status: 'cut', partial: result.partial };
      }

      // Key errors (invalid key, billing) should not fall back
      if (result.isKeyError) {
        cues.unavailable();
        return { status: 'unavailable', reason: result.reason, isKeyError: true };
      }

      // Transient errors (network, rate limit, server issues) fall back to GitHub bot polling
      if (result.canFallback) {
        console.log('OpenAI unavailable, falling back to GitHub bot polling');
        // Continue to polling mode below
      } else {
        cues.unavailable();
        return { status: 'unavailable', reason: result.reason };
      }
    }

    // No OpenAI key: poll for GitHub bot reply
    // Cancel any previous polling
    if (pollingRef.current) {
      pollingRef.current.cancelled = true;
    }
    const polling = { cancelled: false };
    pollingRef.current = polling;

    // Start polling for bot reply
    const botReply = await pollForBotReply(
      config,
      article.id,
      userMessage.id,
      {
        pollIntervalMs: 4500,
        timeoutMs: 180000, // 3 minutes
        onStatus: (status) => {
          if (polling.cancelled) return;
          if (status === 'found') {
            cues.reply();
          }
        },
      }
    );

    if (polling.cancelled) {
      return { status: 'unavailable', reason: 'Cancelled.' };
    }

    pollingRef.current = null;

    if (botReply) {
      // Bot replied! Update messages
      setMessages(prev => {
        // Check if this message is already in the list
        if (prev.some(m => m.id === botReply.id)) {
          return prev;
        }
        return [...prev, botReply];
      });
      return { status: 'done', message: botReply };
    }

    // Timeout: no reply within polling window
    return { status: 'timeout' };
  }, [article.id, title, content, messages]);

  const openKinSidebar = useCallback(() => {
    setRightPanel('ellis');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowMobilePanel(true);
    }
  }, []);

  const handleAskFromSelection = useCallback((prompt: string) => {
    const passage = selectionRef.current?.text;
    if (!passage) return;
    setAskOpen(false);
    setPendingPassage(null);
    openKinSidebar();
    setQueuedAsk({ prompt, quote: passage });
  }, [openKinSidebar]);

  const handleReferenceInSidebar = useCallback(() => {
    const passage = selectionRef.current?.text;
    if (!passage) return;
    setAskOpen(false);
    setPendingPassage(passage);
    openKinSidebar();
    setFocusComposerKey(k => k + 1);
  }, [openKinSidebar]);

  const handleSelectionChange = useCallback((next: SelectionInfo | null) => {
    if (askOpen && next === null) {
      // Keep the last selection while the Ask Kin card holds focus
      return;
    }
    setSelection(next);
    if (!next) setAskOpen(false);
  }, [askOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      const sel = selectionRef.current;
      if (!sel?.text.trim()) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]') && !target.closest('.ProseMirror')) {
        // Allow Cmd+K inside the Ask Kin card / sidebar composer to behave normally
        if (!target.closest('.kin-ask-float')) return;
      }
      e.preventDefault();
      askKinCues.select();
      setAskOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleRejectSuggestion = useCallback(async (id: string) => {
    setSuggestions(prev => prev.filter(s => s.id !== id));
    const config = getConfig();
    if (config) {
      await updateSuggestionStatus(config, article.id, id, 'rejected');
    }
  }, [article.id]);

  const handleSuggestionDone = useCallback(async (id: string, finalText: string) => {
    const suggestion = suggestions.find(s => s.id === id);
    if (!suggestion?.selectedText) return;
    const changed = finalText !== suggestion.selectedText;
    const newContent = changed ? content.replace(suggestion.selectedText, finalText) : content;
    if (changed) setContent(newContent);
    window.setTimeout(() => setSuggestions(prev => prev.filter(s => s.id !== id)), 900);
    
    const config = getConfig();
    if (config) {
      await updateSuggestionStatus(config, article.id, id, changed ? 'accepted' : 'rejected');
      if (changed) await saveArticle({ content: newContent });
    }
  }, [article.id, content, suggestions, saveArticle]);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showSpread, setShowSpread] = useState(false);
  
  const handleDeleteArticle = async () => {
    const config = getConfig();
    if (!config) return;
    
    setDeleting(true);
    try {
      await deleteDraft(config, article.id);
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

  const sidebarProps = {
    messages,
    suggestions,
    onSendMessage: handleEllisMessage,
    onSuggestionDone: handleSuggestionDone,
    onDismissSuggestion: handleRejectSuggestion,
    tab: rightPanel,
    onTabChange: setRightPanel,
    materials: <MaterialsPanel articleId={article.id} materials={materials} onMaterialsChange={setMaterials} />,
    pendingPassage,
    onPendingPassageClear: () => setPendingPassage(null),
    focusComposerKey,
    queuedAsk,
    onQueuedAskConsumed: () => setQueuedAsk(null),
  };

  if (showSpread) {
    return (
      <AnimatePresence>
        <ReadItBack 
          title={title} 
          content={content} 
          onClose={() => setShowSpread(false)} 
        />
      </AnimatePresence>
    );
  }

  return (
    <div
      className="kin-desk min-h-screen flex flex-col lg:flex-row"
      data-structure={structure}
      style={{ background: 'var(--kin-cotton)' }}
    >
      <div className="flex-1 flex min-w-0">
        {/* Left margin rail — full original Details, book-margin quiet */}
        <aside className="kin-rail hidden xl:flex" aria-label="Details" data-collapsible={structure === 'atelier' || undefined}>
          <div className="kin-rail__inner">
            <p className="kin-rail__kicker">Details</p>

            <div className="kin-rail__block">
              <span className="kin-rail__label">Status</span>
              <label className="kin-rail__status">
                <span className="kin-status-dot" data-status={status} aria-hidden="true" />
                <select
                  value={status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="kin-rail__select"
                >
                  {STATUS_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="kin-rail__block">
              <span className="kin-rail__label">Words</span>
              <p className="kin-rail__value"><SubtleNumber value={wordCount} /></p>
            </div>

            <div className="kin-rail__block">
              <span className="kin-rail__label">Read</span>
              <p className="kin-rail__value">{readTime} min</p>
            </div>

            <div className="kin-rail__block">
              <span className="kin-rail__label">Created</span>
              <p className="kin-rail__value">{formatDate(article.createdAt)}</p>
            </div>

            <div className="kin-rail__block">
              <span className="kin-rail__label">Updated</span>
              <p className="kin-rail__value">{formatDate(article.updatedAt)}</p>
            </div>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="kin-rail__delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete draft
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="kin-editor-head sticky top-0 z-30 px-4 py-3" style={{ background: 'var(--kin-cotton)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm min-w-0">
                <Link href="/" className="hover:underline flex-shrink-0" style={{ color: 'var(--kin-ink-soft)' }}>
                  Desk
                </Link>
                <ChevronRight className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--kin-ink-soft)' }} />
                <span className="truncate" style={{ color: 'var(--kin-ink)' }}>
                  {title || 'Untitled'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <VersionSwitcher
                  articleId={article.id}
                  versions={versions}
                  currentVersionId={currentVersionId}
                  viewingVersion={viewingVersion}
                  onSaveVersion={handleSaveVersion}
                  onSelectVersion={handleSelectVersion}
                  onMakeCurrent={handlePromoteVersion}
                  isSaving={isSavingVersion}
                  isPromoting={isPromotingVersion}
                />
                <button
                  onClick={() => setShowSpread(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs transition-colors"
                  style={{ 
                    color: 'var(--kin-ink-soft)', 
                    border: '1px solid var(--kin-line)',
                  }}
                  title="Read it back"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Read it back
                </button>
                {isSaving && !viewingVersion && (
                  <span className="text-xs flex-shrink-0" style={{ color: 'var(--kin-ink-soft)' }}>Saving…</span>
                )}
                {saveFailed && !isSaving && !viewingVersion && (
                  <span className="flex items-center gap-2 text-xs flex-shrink-0">
                    <span style={{ color: 'var(--kin-ink-warn, #b45309)' }}>Save failed</span>
                    <button
                      type="button"
                      onClick={handleRetrySave}
                      className="underline"
                      style={{ color: 'var(--kin-ink-soft)' }}
                    >
                      Retry save
                    </button>
                  </span>
                )}
              </div>
            </div>
          </header>

          <div className="kin-editor-main flex-1 px-4 pb-24 lg:pb-8">
            {pendingBackup && (
              <div 
                className="kin-editor-card mb-3"
                style={{ 
                  background: 'var(--kin-cotton)',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  border: '1px solid var(--kin-line)',
                }}
              >
                <div className="flex items-center justify-between gap-4 text-sm">
                  <span style={{ color: 'var(--kin-ink-soft)' }}>
                    You have unsaved edits from an earlier session.
                  </span>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <button
                      type="button"
                      onClick={handleRestoreBackup}
                      className="underline"
                      style={{ color: 'var(--kin-ink)' }}
                    >
                      Restore unsaved edits
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardBackup}
                      className="underline"
                      style={{ color: 'var(--kin-ink-soft)' }}
                    >
                      Discard backup
                    </button>
                  </div>
                </div>
              </div>
            )}
            {viewingVersion && (
              <div className="kin-version-banner">
                <div className="kin-version-banner__content">
                  <span className="kin-version-banner__label">
                    Viewing version: <strong>{viewingVersion.label}</strong>
                  </span>
                  <span className="kin-version-banner__meta">
                    {viewingVersion.author} · {formatDate(viewingVersion.createdAt)}
                  </span>
                </div>
                <button
                  type="button"
                  className="kin-version-banner__back"
                  onClick={() => handleSelectVersion(null)}
                >
                  Back to current
                </button>
              </div>
            )}
            <div className="kin-editor-card">
              <div className="panel p-6 sm:p-8">
                <textarea
                  rows={1}
                  value={title}
                  onChange={(e) => !viewingVersion && handleTitleChange(e as unknown as React.ChangeEvent<HTMLInputElement>)}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                  placeholder="Title"
                  aria-label="Title"
                  className="kin-title w-full border-none bg-transparent mb-6"
                  readOnly={!!viewingVersion}
                />

                <Editor
                  content={content}
                  onChange={viewingVersion ? () => {} : handleContentChange}
                  onSelectionChange={handleSelectionChange}
                  pinnedRange={askOpen && selection ? { from: selection.from, to: selection.to } : null}
                  articleId={article.id}
                  editable={!viewingVersion}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <AskKinFloat
        selection={selection}
        open={askOpen}
        onOpen={() => setAskOpen(true)}
        onClose={() => setAskOpen(false)}
        onAsk={handleAskFromSelection}
        onReferenceInSidebar={handleReferenceInSidebar}
      />

      <motion.aside 
        className="kin-aside hidden lg:flex flex-col h-screen sticky top-0 relative"
        style={{ 
          width: springWidth,
          flexShrink: 0,
        }}
      >
        <div
          className="absolute left-0 top-0 bottom-0 w-4 cursor-col-resize z-20 flex items-center justify-start touch-none"
          onPointerDown={handleResizePointerDown}
          onMouseEnter={() => setIsHoveringHandle(true)}
          onMouseLeave={() => !isResizing && setIsHoveringHandle(false)}
          onDoubleClick={handleDoubleClick}
          aria-label="Resize sidebar"
          role="separator"
          aria-orientation="vertical"
        >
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

        <div className="kin-aside__body flex-1 min-h-0">
          <EllisSidebar {...sidebarProps} />
        </div>
      </motion.aside>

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
          className="kin-dock__btn"
          onClick={() => { setRightPanel('notes'); setShowMobilePanel(true); }}
        >
          Notes
        </button>
        <button
          type="button"
          className="kin-dock__ask"
          onClick={() => { setRightPanel('ellis'); setShowMobilePanel(true); }}
        >
          <MessageCircle className="w-4 h-4" />
          Ask Kin
        </button>
      </div>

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
        "{title || 'Untitled'}" and your conversation with Kin will be removed. This can't be undone.
      </ConfirmDialog>

      <VariantSwitcher value={structure} onChange={setStructure} />
    </div>
  );
}

