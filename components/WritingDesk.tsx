'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import { motion, AnimatePresence } from 'framer-motion';
import { Book, FileText } from 'lucide-react';
import { getConfig, createDraft, type Draft } from '@/lib/github-store';
import { deskCues } from '@/lib/sounds';

interface WritingDeskProps {
  articles: Draft[];
  userName?: string;
}

const ILLUSTRATIONS = [
  '/assets/kin-own-1.png',
  '/assets/kin-own-2.png',
  '/assets/kin-own-3.png',
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function WritingDesk({ articles, userName = 'Ini' }: WritingDeskProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [currentIllustration, setCurrentIllustration] = useState(0);
  const [loadedImages, setLoadedImages] = useState<Set<number>>(new Set());
  const [isCreating, setIsCreating] = useState(false);
  const preloadedRef = useRef(false);

  const latestDraft = articles.find(a => a.status === 'drafting' || a.status === 'idea') || articles[0];

  useEffect(() => {
    if (preloadedRef.current) return;
    preloadedRef.current = true;
    
    const preloadImage = (index: number) => {
      const img = new Image();
      img.onload = () => {
        setLoadedImages(prev => new Set([...prev, index]));
      };
      img.src = ILLUSTRATIONS[index];
    };
    
    preloadImage(0);
    
    const timer = setTimeout(() => {
      ILLUSTRATIONS.forEach((_, i) => {
        if (i > 0) preloadImage(i);
      });
    }, 2000);
    
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentIllustration((prev) => (prev + 1) % ILLUSTRATIONS.length);
    }, 12000);
    return () => clearInterval(interval);
  }, []);

  const handlePickUp = useCallback(() => {
    if (latestDraft) {
      deskCues.tapAction();
      void slideNavigate(router, `/editor/?id=${latestDraft.id}`, pathname);
    }
  }, [latestDraft, router, pathname]);

  const handleNewPage = useCallback(async () => {
    const config = getConfig();
    if (!config || isCreating) return;

    deskCues.tapAction();
    setIsCreating(true);
    try {
      const result = await createDraft(config, {
        title: 'Untitled',
        content: '',
        status: 'idea',
      });
      
      if (result.draft) {
        void slideNavigate(router, `/editor/?id=${result.draft.id}`, pathname);
      }
    } catch (error) {
      console.error('Failed to create draft:', error);
    } finally {
      setIsCreating(false);
    }
  }, [isCreating, router, pathname]);

  const handleAskKin = useCallback(() => {
    deskCues.tapAction();
    if (latestDraft) {
      void slideNavigate(router, `/editor/?id=${latestDraft.id}&panel=kin`, pathname);
    } else {
      handleNewPage();
    }
  }, [latestDraft, router, pathname, handleNewPage]);

  return (
    <div className="kin-desk">
      <div className="kin-desk__illustration">
        {ILLUSTRATIONS.map((src, index) => (
          <img
            key={src}
            src={src}
            alt=""
            loading={index === 0 ? 'eager' : 'lazy'}
            className={index === currentIllustration && loadedImages.has(index) ? 'is-visible' : ''}
            onLoad={() => setLoadedImages(prev => new Set([...prev, index]))}
          />
        ))}
      </div>

      <div className="kin-desk__content">
        <div className="kin-desk__emblem">
          <KinEmblem />
        </div>

        <p className="kin-desk__kicker">{getTimeGreeting()}, {userName}</p>
        
        <h1 className="kin-desk__headline">
          What are we<br />writing today?
        </h1>

        <p className="kin-desk__context">
          {latestDraft ? (
            <>You left &lsquo;{latestDraft.title}&rsquo; at {latestDraft.wordCount.toLocaleString()} words.</>
          ) : (
            <>Start your first page, or ask Kin for help finding the idea.</>
          )}
        </p>

        <div className="kin-desk__actions">
          {latestDraft && (
            <button onClick={handlePickUp} className="kin-desk__row kin-desk__row--primary">
              <Book className="kin-desk__row-icon" strokeWidth={1.5} />
              <div className="kin-desk__row-content">
                <span className="kin-desk__row-title">Pick up &lsquo;{latestDraft.title}&rsquo;</span>
                <span className="kin-desk__row-meta">{latestDraft.wordCount.toLocaleString()} words</span>
              </div>
              <span className="kin-desk__row-arrow">→</span>
            </button>
          )}

          <button onClick={handleNewPage} disabled={isCreating} className="kin-desk__row">
            <FileText className="kin-desk__row-icon" strokeWidth={1.5} />
            <div className="kin-desk__row-content">
              <span className="kin-desk__row-title">
                {isCreating ? 'Starting...' : 'Start a new page'}
              </span>
            </div>
            <span className="kin-desk__row-arrow">→</span>
          </button>

          <button onClick={handleAskKin} className="kin-desk__row">
            <div className="kin-desk__row-kin-mark">
              <span className="kin-desk__row-kin-dot" />
              <span className="kin-desk__row-kin-tick" />
            </div>
            <div className="kin-desk__row-content">
              <span className="kin-desk__row-title">Ask Kin</span>
            </div>
            <span className="kin-desk__row-arrow">→</span>
          </button>
        </div>

        <KinNav current="desk" />
      </div>
    </div>
  );
}

function KinEmblem() {
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="18" r="4" fill="#26251E" />
      <path 
        d="M20 14 L26 10" 
        stroke="#E24A1D" 
        strokeWidth="2" 
        strokeLinecap="round"
      />
    </svg>
  );
}

interface KinNavProps {
  current: 'desk' | 'shelf' | 'envelopes' | 'editor';
}

export function KinNav({ current }: KinNavProps) {
  const router = useRouter();
  const pathname = usePathname();

  const items = [
    { key: 'desk', label: 'Desk', href: '/' },
    { key: 'shelf', label: 'The Shelf', href: '/shelf/' },
    { key: 'envelopes', label: 'Envelopes', href: '/envelopes/' },
  ];

  return (
    <nav className="kin-nav">
      {items.map((item) => (
        <button
          key={item.key}
          onClick={() => void slideNavigate(router, item.href, pathname)}
          className={`kin-nav__item ${current === item.key ? 'is-active' : ''}`}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
