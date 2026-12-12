'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Save, RotateCcw, BookOpen, Volume2, VolumeX } from 'lucide-react';
import { isSoundsEnabled, setSoundsEnabled, settingsCues } from '@/lib/sounds';

const DEFAULT_VOICE_GUIDE = `You are Ellis, a thoughtful writing partner. Your role is to help Ini discover and develop her ideas through conversation. Ask questions that illuminate, offer perspectives that expand, and suggest angles she might not have considered. You are curious, supportive, and genuinely interested in helping her find what she thinks. Keep responses conversational and focused. When she's stuck, ask questions rather than providing answers. When she has a direction, help her explore it more deeply.`;

interface SettingsViewProps {
  initialVoiceGuide: string;
}

export function SettingsView({ initialVoiceGuide }: SettingsViewProps) {
  const router = useRouter();
  const [voiceGuide, setVoiceGuide] = useState(initialVoiceGuide);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [soundsOn, setSoundsOn] = useState(true);

  useEffect(() => {
    setSoundsOn(isSoundsEnabled());
  }, []);

  const handleSoundsToggle = useCallback(() => {
    const newValue = !soundsOn;
    setSoundsOn(newValue);
    setSoundsEnabled(newValue);
    if (newValue) {
      settingsCues.confirmSoundsOn();
    }
  }, [soundsOn]);

  const save = useCallback(async () => {
    setIsSaving(true);
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ellisVoiceGuide: voiceGuide }),
      });
      setLastSaved(new Date());
    } finally {
      setIsSaving(false);
    }
  }, [voiceGuide]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (voiceGuide !== initialVoiceGuide) {
        save();
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [voiceGuide, initialVoiceGuide, save]);

  const handleReset = () => {
    if (confirm('Reset Ellis voice guide to default?')) {
      setVoiceGuide(DEFAULT_VOICE_GUIDE);
    }
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)' }}>
      {/* Header */}
      <header className="sticky top-0 z-40 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm">
            <Link 
              href="/"
              className="hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              Drafts
            </Link>
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-tertiary)' }} />
            <span style={{ color: 'var(--text-primary)' }}>Settings</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
              {isSaving ? 'Saving...' : lastSaved ? 'Saved' : ''}
            </span>
            <button 
              type="button"
              onClick={save} 
              disabled={isSaving}
              className="kin-btn kin-btn--secondary"
            >
              <Save className="w-4 h-4" />
              Save
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-2xl mx-auto px-4 py-8">
        <h1 
          className="kin-display mb-2"
        >
          Settings
        </h1>
        <p className="mb-8" style={{ color: 'var(--text-secondary)' }}>
          Configure how Kin works for you.
        </p>

        {/* Voice Guide card */}
        <div className="panel">
          <div className="p-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div 
                  className="w-10 h-10 flex items-center justify-center"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--taste-line)', borderRadius: 'var(--taste-radius)' }}
                >
                  <BookOpen className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
                </div>
                <div>
                  <h2 className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Ellis voice guide
                  </h2>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    This shapes how Ellis responds during brainstorming
                  </p>
                </div>
              </div>
              <button
                onClick={handleReset}
                className="kin-btn kin-btn--secondary kin-btn--icon"
                title="Reset to default"
                aria-label="Reset to default"
              >
                <RotateCcw className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
              </button>
            </div>
          </div>
          
          <div className="p-4">
            <textarea
              value={voiceGuide}
              onChange={(e) => setVoiceGuide(e.target.value)}
              rows={8}
              placeholder="Describe how Ellis should behave..."
              className="kin-input w-full resize-none"
              style={{
                background: 'var(--bg-canvas)',
                fontFamily: 'var(--font-sans)',
                fontSize: '13px',
                lineHeight: 1.6
              }}
            />
          </div>
        </div>

        {/* Sounds toggle card */}
        <div className="panel mt-6">
          <div className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-start gap-3">
                <div 
                  className="w-10 h-10 flex items-center justify-center"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--taste-line)', borderRadius: 'var(--taste-radius)' }}
                >
                  {soundsOn ? (
                    <Volume2 className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
                  ) : (
                    <VolumeX className="w-5 h-5" style={{ color: 'var(--text-tertiary)' }} />
                  )}
                </div>
                <div>
                  <h2 className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Sounds
                  </h2>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Subtle audio cues for interactions
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={soundsOn}
                onClick={handleSoundsToggle}
                className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                style={{
                  backgroundColor: soundsOn ? '#E24A1D' : 'var(--border-subtle)',
                }}
              >
                <span
                  className="pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm ring-0 transition duration-200 ease-in-out"
                  style={{
                    backgroundColor: 'var(--kin-cotton, #FAF9F6)',
                    transform: soundsOn ? 'translateX(1.25rem)' : 'translateX(0.125rem)',
                    marginTop: '0.125rem',
                  }}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="mt-8 space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <p>Kin is a quiet space for thinking and writing — in good company.</p>
          <p>Ellis is your AI writing partner, here to help you discover what you think.</p>
          <p style={{ color: 'var(--text-tertiary)' }}>Target article length: 800–1,100 words</p>
        </div>
      </main>
    </div>
  );
}
