'use client';

import { useState, useCallback, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import { motion, AnimatePresence, useMotionValue, useTransform, animate } from 'framer-motion';
import { KinNav } from './WritingDesk';
import { getConfig, createDraft, type Draft } from '@/lib/github-store';
import { envelopeCues } from '@/lib/sounds';

interface EnvelopesProps {
  articles: Draft[];
}

type EnvelopeStatus = 'draft' | 'with-kin' | 'sealed' | 'published';

function getEnvelopeStatus(article: Draft): EnvelopeStatus {
  switch (article.status) {
    case 'idea':
      return 'draft';
    case 'drafting':
      return 'with-kin';
    case 'ready':
      return 'sealed';
    case 'published':
      return 'published';
    default:
      return 'draft';
  }
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function Envelopes({ articles }: EnvelopesProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isCreating, setIsCreating] = useState(false);
  const [tearProgress, setTearProgress] = useState(0);
  const tearRef = useRef<HTMLDivElement>(null);

  const handleEnvelopeClick = useCallback((article: Draft) => {
    void slideNavigate(router, `/editor/?id=${article.id}`, pathname);
  }, [router, pathname]);

  const handleTearStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const rect = tearRef.current?.getBoundingClientRect();
    if (!rect) return;

    const handleMove = (moveEvent: MouseEvent | TouchEvent) => {
      const currentX = 'touches' in moveEvent ? (moveEvent as TouchEvent).touches[0].clientX : (moveEvent as MouseEvent).clientX;
      const progress = Math.max(0, Math.min(1, (currentX - rect.left) / rect.width));
      setTearProgress(progress);
    };

    const handleEnd = async () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleEnd);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('touchend', handleEnd);

      if (tearProgress > 0.7) {
        envelopeCues.tearComplete();
        await handleNewPage();
      } else {
        if (tearProgress > 0.1) {
          envelopeCues.tearSnapBack();
        }
        setTearProgress(0);
      }
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
    document.addEventListener('touchmove', handleMove);
    document.addEventListener('touchend', handleEnd);
  }, [tearProgress]);

  const handleNewPage = useCallback(async () => {
    const config = getConfig();
    if (!config || isCreating) return;

    setIsCreating(true);
    try {
      const result = await createDraft(config, {
        title: 'Untitled',
        content: '',
        status: 'idea',
      });
      
      if (result.draft) {
        setTearProgress(1);
        await new Promise(resolve => setTimeout(resolve, 300));
        void slideNavigate(router, `/editor/?id=${result.draft.id}`, pathname);
      }
    } catch (error) {
      console.error('Failed to create draft:', error);
      setTearProgress(0);
    } finally {
      setIsCreating(false);
    }
  }, [isCreating, router, pathname]);

  return (
    <div className="kin-envelopes">
      <div className="kin-envelopes__grid">
        <NewEnvelope
          tearRef={tearRef}
          tearProgress={tearProgress}
          onTearStart={handleTearStart}
          onClick={handleNewPage}
          isCreating={isCreating}
        />
        
        {articles.map((article) => (
          <Envelope
            key={article.id}
            article={article}
            onClick={() => handleEnvelopeClick(article)}
          />
        ))}
      </div>

      <KinNav current="envelopes" />
    </div>
  );
}

interface NewEnvelopeProps {
  tearRef: React.RefObject<HTMLDivElement | null>;
  tearProgress: number;
  onTearStart: (e: React.MouseEvent | React.TouchEvent) => void;
  onClick: () => void;
  isCreating: boolean;
}

function NewEnvelope({ tearRef, tearProgress, onTearStart, onClick, isCreating }: NewEnvelopeProps) {
  return (
    <motion.div
      className="kin-envelope kin-envelope--new"
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      style={{
        cursor: isCreating ? 'wait' : 'pointer',
      }}
    >
      <div
        ref={tearRef}
        className="kin-envelope__tear"
        onMouseDown={onTearStart}
        onTouchStart={onTearStart}
        style={{
          background: `linear-gradient(90deg, 
            transparent ${tearProgress * 100}%, 
            repeating-linear-gradient(90deg, transparent, transparent 4px, var(--kin-line) 4px, var(--kin-line) 8px) ${tearProgress * 100}%
          )`,
          cursor: 'grab',
        }}
      />
      <span className="kin-envelope__tear-hint">drag</span>
      
      <div className="kin-envelope__stamps">
        <div className="kin-envelope__stamp">📄</div>
      </div>

      <span className="kin-envelope__addressee">To: In Good Company</span>
      <span className="kin-envelope__date">
        {isCreating ? 'Opening...' : formatDate(new Date())}
      </span>

      <div style={{
        position: 'absolute',
        bottom: '24px',
        left: '0',
        right: '0',
        textAlign: 'center',
        fontFamily: 'var(--font-kicker)',
        fontSize: '16px',
        color: 'var(--kin-ink-soft)',
      }}>
        Drag to tear the envelope, or tap to open
      </div>
    </motion.div>
  );
}

interface EnvelopeProps {
  article: Draft;
  onClick: () => void;
}

function Envelope({ article, onClick }: EnvelopeProps) {
  const status = getEnvelopeStatus(article);

  return (
    <motion.div
      className="kin-envelope"
      onClick={onClick}
      whileHover={{ y: -8, rotate: -0.5 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
    >
      <div className="kin-envelope__stamps">
        <div className="kin-envelope__stamp">
          {status === 'published' ? '📮' : status === 'sealed' ? '🔒' : '✍️'}
        </div>
        {status === 'with-kin' && (
          <div className="kin-envelope__stamp">
            <KinMark />
          </div>
        )}
      </div>

      <span className="kin-envelope__addressee">To: {article.title || 'Untitled'}</span>
      <span className="kin-envelope__date">{formatDate(article.updatedAt)}</span>

      {status === 'draft' && (
        <span className="kin-envelope__status kin-envelope__status--draft">
          DRAFT
        </span>
      )}

      {status === 'with-kin' && (
        <span className="kin-envelope__status kin-envelope__status--with-kin">
          WITH KIN
        </span>
      )}

      {status === 'sealed' && (
        <div className="kin-envelope__seal">
          <img src="/assets/kin-wax-seal.png" alt="Sealed" />
        </div>
      )}

      {status === 'published' && (
        <span className="kin-envelope__status kin-envelope__status--published">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
            <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" />
            <path d="M10 16l4 4 8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </motion.div>
  );
}

function KinMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <circle cx="8" cy="12" r="3" fill="#26251E" />
      <path d="M14 9l4-3" stroke="#E24A1D" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
