'use client';

import { Check, X } from 'lucide-react';
import { Suggestion } from '@prisma/client';
import { motion, AnimatePresence } from 'framer-motion';

interface SuggestionsOverlayProps {
  suggestions: Suggestion[];
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onRejectAll: () => void;
}

export function SuggestionsOverlay({ 
  suggestions, 
  onAccept, 
  onReject,
  onRejectAll 
}: SuggestionsOverlayProps) {
  const pending = suggestions.filter(s => s.status === 'pending');

  if (pending.length === 0) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        className="fixed right-4 top-20 z-30 w-80 space-y-3"
      >
        {/* Header */}
        <div 
          className="panel p-3 flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm">✦</span>
            <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              {pending.length} suggestion{pending.length !== 1 ? 's' : ''}
            </span>
          </div>
          <button
            onClick={onRejectAll}
            className="text-xs font-medium hover:underline"
            style={{ color: 'var(--text-secondary)' }}
          >
            Dismiss all
          </button>
        </div>

        {/* Suggestions list */}
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {pending.map((suggestion) => (
            <motion.div
              key={suggestion.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="panel p-4"
            >
              {/* Original text preview */}
              {suggestion.selectedText && (
                <div 
                  className="text-xs mb-3 p-2 rounded italic"
                  style={{ 
                    background: 'var(--bg-canvas)', 
                    color: 'var(--text-secondary)' 
                  }}
                >
                  "{suggestion.selectedText}"
                </div>
              )}

              {/* Edit suggestion with strikethrough/addition */}
              {suggestion.type === 'edit' && suggestion.suggestedText ? (
                <div className="space-y-2 mb-4">
                  <p className="text-sm">
                    <span 
                      className="line-through px-1 rounded"
                      style={{ 
                        background: 'rgba(239, 68, 68, 0.1)', 
                        color: 'var(--text-tertiary)' 
                      }}
                    >
                      {suggestion.selectedText}
                    </span>
                  </p>
                  <p className="text-sm">
                    <span 
                      className="px-1 rounded"
                      style={{ 
                        background: 'var(--accent-green-light)', 
                        color: 'var(--accent-green)' 
                      }}
                    >
                      {suggestion.suggestedText}
                    </span>
                  </p>
                </div>
              ) : (
                <p 
                  className="text-sm mb-4"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {suggestion.content}
                </p>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onAccept(suggestion.id)}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors"
                  style={{ 
                    background: 'var(--accent-green)', 
                    color: 'white' 
                  }}
                >
                  <Check className="w-4 h-4" />
                  {suggestion.type === 'edit' ? 'Accept' : 'Got it'}
                </button>
                <button
                  onClick={() => onReject(suggestion.id)}
                  className="p-2 rounded-lg hover:bg-black/5 transition-colors"
                >
                  <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
