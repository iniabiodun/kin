'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { History, ChevronDown, Check } from 'lucide-react';
import { Popover } from '@/components/ui/popover-clean';
import { Button } from '@/components/ui/button-clean';
import type { DraftVersion, DraftVersionWithContent } from '@/lib/github-store';

interface VersionSwitcherProps {
  articleId: string;
  versions: DraftVersion[];
  currentVersionId: string | null;
  viewingVersion: DraftVersionWithContent | null;
  onSaveVersion: (label: string) => Promise<void>;
  onSelectVersion: (versionId: string | null) => void;
  onMakeCurrent: () => Promise<void>;
  isSaving?: boolean;
  isPromoting?: boolean;
}

export function VersionSwitcher({
  versions,
  currentVersionId,
  viewingVersion,
  onSaveVersion,
  onSelectVersion,
  onMakeCurrent,
  isSaving = false,
  isPromoting = false,
}: VersionSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [saveLabel, setSaveLabel] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showSaveInput && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showSaveInput]);

  const handleSave = useCallback(async () => {
    if (!saveLabel.trim()) return;
    await onSaveVersion(saveLabel.trim());
    setSaveLabel('');
    setShowSaveInput(false);
  }, [saveLabel, onSaveVersion]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowSaveInput(false);
      setSaveLabel('');
    }
  }, [handleSave]);

  const formatDate = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (days === 0) {
      return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    } else if (days === 1) {
      return 'Yesterday';
    } else if (days < 7) {
      return date.toLocaleDateString('en-GB', { weekday: 'short' });
    }
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };

  const isViewingVersion = viewingVersion !== null;
  const hasVersions = versions.length > 0;

  return (
    <div className="kin-version-switcher">
      <button
        ref={triggerRef}
        type="button"
        className="kin-version-switcher__trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <History className="w-3.5 h-3.5" />
        {isViewingVersion ? (
          <span className="kin-version-switcher__label">
            {viewingVersion.label}
          </span>
        ) : hasVersions ? (
          <span className="kin-version-switcher__label">
            {versions.length} {versions.length === 1 ? 'version' : 'versions'}
          </span>
        ) : (
          <span className="kin-version-switcher__label">Versions</span>
        )}
        <ChevronDown className="w-3 h-3" style={{ opacity: 0.5 }} />
      </button>

      {isViewingVersion && (
        <span className="kin-version-switcher__badge">
          Viewing version
        </span>
      )}

      <Popover
        open={open}
        onClose={() => {
          setOpen(false);
          setShowSaveInput(false);
          setSaveLabel('');
        }}
        anchor={triggerRef as React.RefObject<HTMLElement>}
        side="bottom"
        align="start"
        width={280}
      >
        <div className="kin-version-switcher__menu">
          {showSaveInput ? (
            <div className="kin-version-switcher__save-form">
              <input
                ref={inputRef}
                type="text"
                value={saveLabel}
                onChange={(e) => setSaveLabel(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Version name"
                className="kin-version-switcher__input"
                disabled={isSaving}
              />
              <div className="kin-version-switcher__save-actions">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowSaveInput(false);
                    setSaveLabel('');
                  }}
                  disabled={isSaving}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  disabled={!saveLabel.trim() || isSaving}
                  loading={isSaving}
                >
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="kin-version-switcher__item kin-version-switcher__item--action"
                onClick={() => setShowSaveInput(true)}
              >
                Save version
              </button>

              {hasVersions && (
                <>
                  <div className="kin-version-switcher__divider" />
                  
                  <button
                    type="button"
                    className={`kin-version-switcher__item${!currentVersionId ? ' is-selected' : ''}`}
                    onClick={() => {
                      onSelectVersion(null);
                      setOpen(false);
                    }}
                  >
                    <span className="kin-version-switcher__item-main">
                      <span className="kin-version-switcher__item-label">Current draft</span>
                    </span>
                    {!currentVersionId && (
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--kin-ink)' }} />
                    )}
                  </button>

                  {versions.map((version) => (
                    <button
                      key={version.id}
                      type="button"
                      className={`kin-version-switcher__item${currentVersionId === version.id ? ' is-selected' : ''}`}
                      onClick={() => {
                        onSelectVersion(version.id);
                        setOpen(false);
                      }}
                    >
                      <span className="kin-version-switcher__item-main">
                        <span className="kin-version-switcher__item-label">{version.label}</span>
                        <span className="kin-version-switcher__item-meta">
                          {version.author} · {formatDate(version.createdAt)}
                        </span>
                      </span>
                      {currentVersionId === version.id && (
                        <Check className="w-3.5 h-3.5" style={{ color: 'var(--kin-ink)' }} />
                      )}
                    </button>
                  ))}
                </>
              )}

              {isViewingVersion && (
                <>
                  <div className="kin-version-switcher__divider" />
                  <div className="kin-version-switcher__promote">
                    <Button
                      type="button"
                      size="sm"
                      onClick={async () => {
                        await onMakeCurrent();
                        setOpen(false);
                      }}
                      loading={isPromoting}
                      disabled={isPromoting}
                    >
                      Make current
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </Popover>

      <style href="kin-version-switcher" precedence="default">
        {css}
      </style>
    </div>
  );
}

const css = /* css */ `
.kin-version-switcher {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kin-version-switcher__trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border: none;
  border-radius: var(--kin-radius);
  background: transparent;
  color: var(--kin-ink-soft);
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.1s ease, color 0.1s ease;
}

.kin-version-switcher__trigger:hover {
  background: rgba(38, 37, 30, 0.04);
  color: var(--kin-ink);
}

.kin-version-switcher__label {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kin-version-switcher__badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: var(--kin-radius);
  background: rgba(38, 37, 30, 0.08);
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
}

.kin-version-switcher__menu {
  display: flex;
  flex-direction: column;
  margin: -14px;
  padding: 6px;
}

.kin-version-switcher__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: var(--kin-radius);
  background: transparent;
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.1s ease;
}

.kin-version-switcher__item:hover {
  background: rgba(38, 37, 30, 0.04);
}

.kin-version-switcher__item.is-selected {
  background: rgba(38, 37, 30, 0.04);
}

.kin-version-switcher__item--action {
  color: var(--kin-ink-soft);
}

.kin-version-switcher__item--action:hover {
  color: var(--kin-ink);
}

.kin-version-switcher__item-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.kin-version-switcher__item-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kin-version-switcher__item-meta {
  font-size: 11px;
  color: var(--kin-ink-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kin-version-switcher__divider {
  height: 1px;
  margin: 4px 0;
  background: var(--kin-line);
}

.kin-version-switcher__save-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px;
}

.kin-version-switcher__input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--kin-line);
  border-radius: var(--kin-radius);
  background: var(--kin-cotton);
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.4;
  outline: none;
  transition: border-color 0.1s ease;
}

.kin-version-switcher__input:focus {
  border-color: var(--kin-ink-soft);
}

.kin-version-switcher__input::placeholder {
  color: var(--kin-ink-soft);
}

.kin-version-switcher__save-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.kin-version-switcher__promote {
  padding: 4px 2px 2px;
}

.kin-version-switcher__promote .ui-buttonc {
  width: 100%;
}
`;
