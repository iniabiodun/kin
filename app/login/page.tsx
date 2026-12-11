'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, ExternalLink } from 'lucide-react';
import { getConfig, setConfig, verifyGitHubAccess, type KinConfig } from '@/lib/github-store';

export default function LoginPage() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  
  const [githubRepo, setGithubRepo] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    const config = getConfig();
    if (config) {
      setGithubRepo(config.githubRepo);
      setGithubToken(config.githubToken);
      setOpenaiKey(config.openaiKey || '');
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!githubRepo.trim()) {
      setError('Please enter your GitHub repository.');
      return;
    }

    if (!githubToken.trim()) {
      setError('Please enter your GitHub Personal Access Token.');
      return;
    }

    const repoPattern = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
    const cleanRepo = githubRepo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    
    if (!repoPattern.test(cleanRepo)) {
      setError('Repository should be in format: owner/repo (e.g., iniabiodun/kin-notes)');
      return;
    }

    setVerifying(true);

    const config: KinConfig = {
      githubRepo: cleanRepo,
      githubToken: githubToken.trim(),
      openaiKey: openaiKey.trim() || undefined,
    };

    const hasAccess = await verifyGitHubAccess(config);
    setVerifying(false);

    if (!hasAccess) {
      setError('Could not access that repository. Check your repository name and token permissions.');
      return;
    }

    startTransition(() => {
      setConfig(config);
      router.push('/');
      router.refresh();
    });
  }

  return (
    <div 
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'var(--bg-canvas)' }}
    >
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div 
            className="inline-flex items-center justify-center w-14 h-14 mb-4"
            style={{ background: 'var(--taste-ink)', borderRadius: 'var(--taste-radius)' }}
          >
            <span 
              className="text-2xl"
              style={{ color: 'var(--taste-ground)', letterSpacing: '-0.02em' }}
            >
              K
            </span>
          </div>
          <h1 className="kin-feature mb-1">
            Welcome to Kin
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Connect your GitHub repository to store your writing
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="github-repo" className="kin-label">
              GitHub Repository
            </label>
            <input
              id="github-repo"
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="owner/repo (e.g., iniabiodun/kin-notes)"
              disabled={isPending || verifying}
              autoFocus
              className="kin-input w-full"
            />
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
              Your drafts will be saved as Markdown files in this repo
            </p>
          </div>

          <div>
            <label htmlFor="github-token" className="kin-label">
              GitHub Personal Access Token
            </label>
            <div className="relative">
              <input
                id="github-token"
                type={showGithubToken ? 'text' : 'password'}
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxx"
                disabled={isPending || verifying}
                className="kin-input w-full"
                style={{ paddingRight: '44px' }}
              />
              <button
                type="button"
                onClick={() => setShowGithubToken(!showGithubToken)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded"
                style={{ color: 'var(--text-tertiary)' }}
                tabIndex={-1}
              >
                {showGithubToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
              <a 
                href="https://github.com/settings/tokens?type=beta" 
                target="_blank" 
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--taste-accent)' }}
              >
                Create a fine-grained token
                <ExternalLink className="w-3 h-3" />
              </a>
              {' '}with Contents read/write access to your repo
            </p>
          </div>

          <div>
            <label htmlFor="openai-key" className="kin-label">
              OpenAI API Key
              <span className="font-normal" style={{ color: 'var(--text-tertiary)' }}> (optional)</span>
            </label>
            <div className="relative">
              <input
                id="openai-key"
                type={showOpenaiKey ? 'text' : 'password'}
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="sk-xxxxxxxxxxxx"
                disabled={isPending || verifying}
                className="kin-input w-full"
                style={{ paddingRight: '44px' }}
              />
              <button
                type="button"
                onClick={() => setShowOpenaiKey(!showOpenaiKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded"
                style={{ color: 'var(--text-tertiary)' }}
                tabIndex={-1}
              >
                {showOpenaiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
              Powers Ellis, your AI writing partner. Leave blank to skip for now.
            </p>
          </div>

          {error && (
            <p 
              className="text-sm p-3 rounded"
              role="alert"
              style={{ 
                color: 'var(--kin-danger)', 
                background: 'rgba(179, 56, 10, 0.08)',
                border: '1px solid rgba(179, 56, 10, 0.2)',
              }}
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending || verifying}
            className="kin-btn w-full"
          >
            {verifying ? 'Verifying access...' : isPending ? 'Connecting...' : 'Connect & Start Writing'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Your tokens are stored locally in this browser and never sent to any server.
        </p>
      </div>
    </div>
  );
}
