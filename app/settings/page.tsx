'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight, Save, RotateCcw, BookOpen, Key, LogOut, Eye, EyeOff, Github, Sparkles } from 'lucide-react';
import { 
  getConfig, 
  setConfig, 
  clearConfig, 
  getSettings, 
  saveSettings,
  verifyGitHubAccess,
  DEFAULT_VOICE_GUIDE,
  type KinConfig,
} from '@/lib/github-store';

export default function SettingsPage() {
  const router = useRouter();
  
  const [config, setConfigState] = useState<KinConfig | null>(null);
  const [voiceGuide, setVoiceGuide] = useState(DEFAULT_VOICE_GUIDE);
  const [githubRepo, setGithubRepo] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [keysChanged, setKeysChanged] = useState(false);
  const [voiceChanged, setVoiceChanged] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const storedConfig = getConfig();
    if (!storedConfig) {
      router.replace('/login/');
      return;
    }
    setConfigState(storedConfig);
    setGithubRepo(storedConfig.githubRepo);
    setGithubToken(storedConfig.githubToken);
    setOpenaiKey(storedConfig.openaiKey || '');
    
    const settings = getSettings();
    setVoiceGuide(settings.ellisVoiceGuide);
  }, [router]);

  useEffect(() => {
    if (!config) return;
    const changed = 
      githubRepo !== config.githubRepo ||
      githubToken !== config.githubToken ||
      openaiKey !== (config.openaiKey || '');
    setKeysChanged(changed);
  }, [githubRepo, githubToken, openaiKey, config]);

  useEffect(() => {
    const settings = getSettings();
    setVoiceChanged(voiceGuide !== settings.ellisVoiceGuide);
  }, [voiceGuide]);

  const handleSaveKeys = useCallback(async () => {
    if (!githubRepo.trim() || !githubToken.trim()) {
      setMessage({ type: 'error', text: 'Repository and token are required.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    const newConfig: KinConfig = {
      githubRepo: githubRepo.trim(),
      githubToken: githubToken.trim(),
      openaiKey: openaiKey.trim() || undefined,
    };

    const hasAccess = await verifyGitHubAccess(newConfig);
    
    if (!hasAccess) {
      setMessage({ type: 'error', text: 'Could not access repository. Check your settings.' });
      setIsSaving(false);
      return;
    }

    setConfig(newConfig);
    setConfigState(newConfig);
    setMessage({ type: 'success', text: 'Connection settings saved.' });
    setKeysChanged(false);
    setIsSaving(false);
  }, [githubRepo, githubToken, openaiKey]);

  const handleSaveVoice = useCallback(() => {
    saveSettings({ ellisVoiceGuide: voiceGuide });
    setVoiceChanged(false);
    setMessage({ type: 'success', text: 'Ellis voice guide saved.' });
  }, [voiceGuide]);

  const handleResetVoice = () => {
    if (confirm('Reset Ellis voice guide to default?')) {
      setVoiceGuide(DEFAULT_VOICE_GUIDE);
      saveSettings({ ellisVoiceGuide: DEFAULT_VOICE_GUIDE });
      setVoiceChanged(false);
      setMessage({ type: 'success', text: 'Voice guide reset to default.' });
    }
  };

  const handleDisconnect = () => {
    if (confirm('Disconnect from GitHub? Your drafts will remain in the repository, but you\'ll need to reconnect to access them.')) {
      clearConfig();
      router.push('/login/');
    }
  };

  if (!config) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg-canvas)' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)' }}>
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
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8">
        <h1 className="kin-display mb-2">Settings</h1>
        <p className="mb-8" style={{ color: 'var(--text-secondary)' }}>
          Configure your connections and how Ellis works for you.
        </p>

        {message && (
          <div 
            className="mb-6 p-3 rounded text-sm"
            style={{ 
              background: message.type === 'success' 
                ? 'rgba(38, 37, 30, 0.05)' 
                : 'rgba(179, 56, 10, 0.08)',
              border: `1px solid ${message.type === 'success' ? 'var(--taste-line)' : 'rgba(179, 56, 10, 0.2)'}`,
              color: message.type === 'success' ? 'var(--text-primary)' : 'var(--kin-danger)',
            }}
          >
            {message.text}
          </div>
        )}

        <div className="space-y-6">
          <div className="panel">
            <div className="p-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-start gap-3">
                <div 
                  className="w-10 h-10 flex items-center justify-center"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--taste-line)', borderRadius: 'var(--taste-radius)' }}
                >
                  <Github className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
                </div>
                <div className="flex-1">
                  <h2 className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    GitHub Connection
                  </h2>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Your drafts are stored in this repository
                  </p>
                </div>
              </div>
            </div>
            
            <div className="p-4 space-y-4">
              <div>
                <label htmlFor="settings-repo" className="kin-label">Repository</label>
                <input
                  id="settings-repo"
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="owner/repo"
                  className="kin-input w-full"
                />
              </div>
              
              <div>
                <label htmlFor="settings-token" className="kin-label">Personal Access Token</label>
                <div className="relative">
                  <input
                    id="settings-token"
                    type={showGithubToken ? 'text' : 'password'}
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxx"
                    className="kin-input w-full"
                    style={{ paddingRight: '44px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowGithubToken(!showGithubToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {showGithubToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {keysChanged && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveKeys}
                    disabled={isSaving}
                    className="kin-btn"
                  >
                    <Save className="w-4 h-4" />
                    {isSaving ? 'Verifying...' : 'Save Connection'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="p-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-start gap-3">
                <div 
                  className="w-10 h-10 flex items-center justify-center"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--taste-line)', borderRadius: 'var(--taste-radius)' }}
                >
                  <Sparkles className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
                </div>
                <div className="flex-1">
                  <h2 className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    OpenAI API Key
                  </h2>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Powers Ellis, your AI writing partner
                  </p>
                </div>
              </div>
            </div>
            
            <div className="p-4">
              <div className="relative">
                <input
                  type={showOpenaiKey ? 'text' : 'password'}
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-xxxxxxxxxxxx (optional)"
                  className="kin-input w-full"
                  style={{ paddingRight: '44px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowOpenaiKey(!showOpenaiKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  {showOpenaiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                {openaiKey ? 'Ellis is enabled.' : 'Add a key to enable Ellis.'}
              </p>
              
              {keysChanged && openaiKey !== (config.openaiKey || '') && (
                <div className="flex justify-end mt-4">
                  <button
                    type="button"
                    onClick={handleSaveKeys}
                    disabled={isSaving}
                    className="kin-btn"
                  >
                    <Save className="w-4 h-4" />
                    Save
                  </button>
                </div>
              )}
            </div>
          </div>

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
                  onClick={handleResetVoice}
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
                  fontFamily: 'var(--font-mono)',
                  fontSize: '13px',
                  lineHeight: 1.6
                }}
              />
              
              {voiceChanged && (
                <div className="flex justify-end mt-4">
                  <button
                    type="button"
                    onClick={handleSaveVoice}
                    className="kin-btn"
                  >
                    <Save className="w-4 h-4" />
                    Save Voice Guide
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <button
              type="button"
              onClick={handleDisconnect}
              className="w-full p-4 flex items-center gap-3 text-left transition-colors hover:bg-black/5"
              style={{ color: 'var(--kin-danger)' }}
            >
              <LogOut className="w-5 h-5" />
              <div>
                <p className="font-medium">Disconnect from GitHub</p>
                <p className="text-sm opacity-75">Your drafts will remain in the repository</p>
              </div>
            </button>
          </div>
        </div>

        <div className="mt-8 space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <p>Kin is a quiet space for thinking and writing — in good company.</p>
          <p>Ellis is your AI writing partner, here to help you discover what you think.</p>
          <p style={{ color: 'var(--text-tertiary)' }}>
            Your tokens are stored locally in this browser and never sent to any server.
          </p>
        </div>
      </main>
    </div>
  );
}
