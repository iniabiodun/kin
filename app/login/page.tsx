'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    startTransition(async () => {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });

      if (response.ok) {
        router.push('/');
        router.refresh();
      } else {
        setError("That passcode doesn't match.");
        setPasscode('');
      }
    });
  }

  return (
    <div 
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'var(--bg-canvas)' }}
    >
      <div className="w-full max-w-xs">
        {/* Logo */}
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
          <h1 
            className="kin-feature mb-1"
          >
            Kin
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            A quiet space for thinking and writing
          </p>
        </div>

        {/* Login form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              disabled={isPending}
              autoFocus
              aria-label="Passcode"
              aria-invalid={error ? true : undefined}
              className="kin-input w-full"
              style={error ? { borderColor: 'var(--kin-danger)' } : undefined}
            />
            {error && (
              <p 
                className="mt-2 text-sm"
                role="alert"
                style={{ color: 'var(--kin-danger)' }}
              >
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!passcode || isPending}
            className="kin-btn w-full"
          >
            {isPending ? 'Entering...' : 'Enter'}
          </button>
        </form>
      </div>
    </div>
  );
}
