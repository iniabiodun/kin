'use client';

import { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { marginNoteCues } from '@/lib/sounds';

interface KinMarginNoteProps {
  id: string;
  text: string;
  paragraphTop?: number;
  onKeep: () => void;
  onDismiss: () => void;
}

export function KinMarginNote({ id, text, paragraphTop = 0, onKeep, onDismiss }: KinMarginNoteProps) {
  useEffect(() => {
    marginNoteCues.appear();
  }, []);

  const handleKeep = useCallback(() => {
    marginNoteCues.keep();
    onKeep();
  }, [onKeep]);

  const handleDismiss = useCallback(() => {
    marginNoteCues.dismiss();
    onDismiss();
  }, [onDismiss]);

  return (
    <motion.div
      className="kin-margin-note"
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      style={{ marginTop: paragraphTop }}
    >
      <p className="kin-margin-note__text">{text}</p>
      <p className="kin-margin-note__sig">— K.</p>
      <div className="kin-margin-note__actions">
        <button onClick={handleKeep} className="kin-margin-note__action kin-margin-note__action--keep">
          Keep this
        </button>
        <button onClick={handleDismiss} className="kin-margin-note__action kin-margin-note__action--dismiss">
          Let it go
        </button>
      </div>
    </motion.div>
  );
}

interface KinPresenceProps {
  status?: 'idle' | 'reading' | 'working' | 'thinking';
  statusText?: string;
}

export function KinPresence({ status = 'idle', statusText }: KinPresenceProps) {
  const isWorking = status !== 'idle';

  return (
    <div className="kin-presence">
      <div className="kin-presence__dots">
        <span className={`kin-presence__dot ${isWorking ? 'kin-presence__dot--working' : ''}`} />
        {isWorking && (
          <>
            <span className="kin-presence__dot kin-presence__dot--working" />
            <span className="kin-presence__dot kin-presence__dot--working" />
          </>
        )}
      </div>
      {statusText && (
        <span className="kin-presence__status">{statusText}</span>
      )}
    </div>
  );
}

interface BlankPagePromptsProps {
  prompts: string[];
  onSelectPrompt: (prompt: string) => void;
}

export function BlankPagePrompts({ prompts, onSelectPrompt }: BlankPagePromptsProps) {
  return (
    <div className="kin-blank">
      <div className="kin-blank__mark">
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
          <circle cx="16" cy="24" r="5" fill="#26251E" />
          <path d="M26 18l8-6" stroke="#E24A1D" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>
      <p className="kin-blank__text">
        A blank page. <em>Kin has three openings from your notes if you want them.</em>
      </p>
      <div className="kin-blank__prompts">
        {prompts.map((prompt, index) => (
          <button
            key={index}
            onClick={() => onSelectPrompt(prompt)}
            className="kin-blank__prompt"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
