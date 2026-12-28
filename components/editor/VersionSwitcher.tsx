'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { Layers, ChevronDown, Check } from 'lucide-react';
import { Popover } from '@/components/ui/popover-clean';
import type { DraftVersion } from '@/lib/github-store';

interface VersionSwitcherProps {
  versions: DraftVersion[];
  currentVersionId: string | null;
  onSaveVersion: (label: string) => Promise<void>;
  onSelectVersion: (versionId: string | null) => void;
  isSaving?: boolean;
}

export function VersionSwitcher({
  versions,
  currentVersionId,
  onSaveVersion,
  onSelectVersion,
  isSaving = false,
}: VersionSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [showNewInput, setShowNewInput] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showNewInput && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showNewInput]);

  const handleCreate = useCallback(async () => {
    if (!newLabel.trim()) return;
    await onSaveVersion(newLabel.trim());
    setNewLabel('');
    setShowNewInput(false);
  }, [newLabel, onSaveVersion]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreate();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowNewInput(false);
      setNewLabel('');
    }
  }, [handleCreate]);

  const activeLabel = currentVersionId 
    ? versions.find(v => v.id === currentVersionId)?.label || 'Version'
    : 'Current';

  return (
    <div className="kin-versions">
      <button
        ref={triggerRef}
        type="button"
        className="kin-versions__trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <Layers className="w-3.5 h-3.5" />
        <span className="kin-versions__label">{activeLabel}</span>
        <ChevronDown className="w-3 h-3 kin-versions__chevron" />
      </button>

      <Popover
        open={open}
        onClose={() => {
          setOpen(false);
          setShowNewInput(false);
          setNewLabel('');
        }}
        anchor={triggerRef as React.RefObject<HTMLElement>}
        side="bottom"
        align="start"
        width={200}
      >
        <div className="kin-versions__menu" role="listbox">
          {showNewInput ? (
            <div className="kin-versions__new-form">
              <input
                ref={inputRef}
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Version name"
                className="kin-versions__input"
                disabled={isSaving}
              />
              <div className="kin-versions__new-actions">
                <button
                  type="button"
                  className="kin-versions__cancel"
                  onClick={() => {
                    setShowNewInput(false);
                    setNewLabel('');
                  }}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="kin-versions__create"
                  onClick={handleCreate}
                  disabled={!newLabel.trim() || isSaving}
                >
                  {isSaving ? 'Saving…' : 'Create'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="option"
                aria-selected={!currentVersionId}
                className="kin-versions__item"
                onClick={() => {
                  onSelectVersion(null);
                  setOpen(false);
                }}
              >
                <span className="kin-versions__item-label">Current</span>
                {!currentVersionId && <Check className="w-4 h-4" />}
              </button>

              {versions.map((version) => (
                <button
                  key={version.id}
                  type="button"
                  role="option"
                  aria-selected={currentVersionId === version.id}
                  className="kin-versions__item"
                  onClick={() => {
                    onSelectVersion(version.id);
                    setOpen(false);
                  }}
                >
                  <span className="kin-versions__item-label">{version.label}</span>
                  {currentVersionId === version.id && <Check className="w-4 h-4" />}
                </button>
              ))}

              <button
                type="button"
                className="kin-versions__item kin-versions__item--new"
                onClick={() => setShowNewInput(true)}
              >
                New version…
              </button>
            </>
          )}
        </div>
      </Popover>

      <style href="kin-versions" precedence="default">
        {css}
      </style>
    </div>
  );
}

const css = /* css */ `
.kin-versions {
  display: inline-flex;
}

.kin-versions__trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px 5px 7px;
  border: 1px solid var(--kin-line);
  border-radius: var(--kin-radius);
  background: var(--kin-cotton);
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 450;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.1s ease, background-color 0.1s ease;
}

.kin-versions__trigger:hover {
  border-color: var(--kin-ink-soft);
  background: var(--kin-panel);
}

.kin-versions__label {
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kin-versions__chevron {
  opacity: 0.5;
  margin-left: 1px;
}

.kin-versions__menu {
  display: flex;
  flex-direction: column;
  margin: -14px;
  padding: 4px;
}

.kin-versions__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.1s ease;
}

.kin-versions__item:hover {
  background: rgba(38, 37, 30, 0.05);
}

.kin-versions__item[aria-selected="true"] {
  background: rgba(38, 37, 30, 0.05);
}

.kin-versions__item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kin-versions__item--new {
  color: var(--kin-ink-soft);
  margin-top: 2px;
  border-top: 1px solid var(--kin-line);
  border-radius: 0 0 3px 3px;
  padding-top: 9px;
}

.kin-versions__item--new:hover {
  color: var(--kin-ink);
}

.kin-versions__new-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 2px;
}

.kin-versions__input {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--kin-line);
  border-radius: var(--kin-radius);
  background: var(--kin-cotton);
  color: var(--kin-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.3;
  outline: none;
  transition: border-color 0.1s ease;
}

.kin-versions__input:focus {
  border-color: var(--kin-ink-soft);
}

.kin-versions__input::placeholder {
  color: var(--kin-ink-soft);
}

.kin-versions__new-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.kin-versions__cancel,
.kin-versions__create {
  padding: 5px 10px;
  border: none;
  border-radius: var(--kin-radius);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.1s ease, opacity 0.1s ease;
}

.kin-versions__cancel {
  background: transparent;
  color: var(--kin-ink-soft);
}

.kin-versions__cancel:hover:not(:disabled) {
  color: var(--kin-ink);
}

.kin-versions__create {
  background: var(--kin-ink);
  color: var(--kin-cotton);
}

.kin-versions__create:hover:not(:disabled) {
  background: var(--taste-ink-hover);
}

.kin-versions__cancel:disabled,
.kin-versions__create:disabled {
  opacity: 0.5;
  cursor: default;
}
`;
