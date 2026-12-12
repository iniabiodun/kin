'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { Upload, Link2, FileText, Plus, BookOpen } from 'lucide-react';
import { SavedRow } from '@/components/ui/SuccessCheck';
import { Button } from '@/components/ui/button-clean';
import { Badge } from '@/components/ui/badge-clean';
import { Dialog } from '@/components/ui/dialog-clean';
import { EmptyState } from '@/components/ui/empty-state-clean';
import { getConfig, addMaterial, type Material } from '@/lib/github-store';

interface MaterialsPanelProps {
  articleId: string;
  materials: Material[];
  onMaterialsChange?: (materials: Material[]) => void;
}

type TabType = 'all' | 'sources' | 'notes';

function typeLabel(type: Material['type']): string {
  if (type === 'source') return 'Source';
  if (type === 'style-guide') return 'Style';
  return 'Note';
}

function TypeIcon({ type }: { type: Material['type'] }) {
  if (type === 'source') return <Link2 className="w-3.5 h-3.5" aria-hidden />;
  if (type === 'style-guide') return <BookOpen className="w-3.5 h-3.5" aria-hidden />;
  return <FileText className="w-3.5 h-3.5" aria-hidden />;
}

function previewText(content: string, max = 110): string {
  const oneLine = content.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= max) return oneLine;
  return `${oneLine.slice(0, max).trimEnd()}…`;
}

export function MaterialsPanel({ articleId, materials: initialMaterials, onMaterialsChange }: MaterialsPanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [materials, setMaterials] = useState(initialMaterials);
  const [showAddNote, setShowAddNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [reader, setReader] = useState<Material | null>(null);

  useEffect(() => {
    setMaterials(initialMaterials);
  }, [initialMaterials]);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(null), 3200);
    return () => window.clearTimeout(t);
  }, [saved]);

  const handleAddNote = useCallback(async () => {
    if (!noteTitle.trim() || !noteContent.trim() || isSaving) return;

    const config = getConfig();
    if (!config) return;

    setIsSaving(true);
    try {
      const newMaterial = await addMaterial(config, articleId, {
        articleId,
        type: 'note',
        title: noteTitle,
        content: noteContent,
      });

      const updatedMaterials = [...materials, newMaterial];
      setMaterials(updatedMaterials);
      onMaterialsChange?.(updatedMaterials);
      setSaved(newMaterial.title ?? noteTitle);
      setNoteTitle('');
      setNoteContent('');
      setShowAddNote(false);
    } catch (error) {
      console.error('Failed to add note:', error);
    } finally {
      setIsSaving(false);
    }
  }, [articleId, noteTitle, noteContent, isSaving, materials, onMaterialsChange]);

  const filteredMaterials = useMemo(
    () =>
      materials.filter(m => {
        if (activeTab === 'all') return true;
        if (activeTab === 'sources') return m.type === 'source' || m.type === 'style-guide';
        if (activeTab === 'notes') return m.type === 'note';
        return true;
      }),
    [materials, activeTab],
  );

  const filters: { value: TabType; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'sources', label: 'Sources' },
    { value: 'notes', label: 'Scraps' },
  ];

  const addActions = (
    <div className="kin-materials__dock">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="kin-materials__action"
        icon={<Upload className="w-3.5 h-3.5" />}
      >
        Add source
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="kin-materials__action"
        icon={<Plus className="w-3.5 h-3.5" />}
        onClick={() => setShowAddNote(true)}
      >
        Add note
      </Button>
    </div>
  );

  return (
    <div className="kin-materials">
      <div className="kin-materials__bar" role="toolbar" aria-label="Filter materials">
        {filters.map(f => (
          <button
            key={f.value}
            type="button"
            className="kin-materials__chip"
            aria-pressed={activeTab === f.value}
            onClick={() => setActiveTab(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {saved && <SavedRow key={saved} title="Note saved" detail={saved} />}

      <div className="kin-materials__scroll">
        {materials.length === 0 && !showAddNote && (
          <EmptyState
            className="kin-materials__empty"
            bare
            tall
            title="Nothing saved yet"
            text="Keep research, notes and style guides here. Kin reads everything you add."
            icon={<BookOpen className="w-5 h-5" />}
            action={addActions}
          />
        )}

        {showAddNote && (
          <div className="kin-materials__form">
            <p className="kin-materials__form-title">New note</p>
            <label htmlFor="kin-note-title" className="kin-label">Note title</label>
            <input
              id="kin-note-title"
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              autoFocus
              className="kin-input"
            />
            <label htmlFor="kin-note-body" className="kin-label">Note</label>
            <textarea
              id="kin-note-body"
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              rows={5}
              className="kin-input kin-materials__textarea"
            />
            <div className="kin-materials__form-actions">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowAddNote(false);
                  setNoteTitle('');
                  setNoteContent('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleAddNote}
                disabled={!noteTitle.trim() || !noteContent.trim() || isSaving}
                loading={isSaving}
              >
                {isSaving ? 'Saving…' : 'Save note'}
              </Button>
            </div>
          </div>
        )}

        {!showAddNote && materials.length > 0 && (
          <ul className="kin-materials__list">
            {filteredMaterials.map((material) => (
              <li key={material.id} className="kin-materials__li">
                <button
                  type="button"
                  className="kin-materials__row"
                  onClick={() => setReader(material)}
                >
                  <span className="kin-materials__icon">
                    <TypeIcon type={material.type} />
                  </span>
                  <span className="kin-materials__copy">
                    <span className="kin-materials__title-row">
                      <span className="kin-materials__name">{material.title}</span>
                      <Badge tone="neutral" size="sm" className="kin-materials__type">
                        {typeLabel(material.type)}
                      </Badge>
                    </span>
                    <span className="kin-materials__preview">{previewText(material.content)}</span>
                  </span>
                </button>
              </li>
            ))}
            {filteredMaterials.length === 0 && (
              <li className="kin-materials__none">
                No {activeTab === 'notes' ? 'scraps' : activeTab} yet.
              </li>
            )}
          </ul>
        )}
      </div>

      {!showAddNote && materials.length > 0 && addActions}

      <Dialog
        open={reader != null}
        onOpenChange={(next) => {
          if (!next) setReader(null);
        }}
        title={reader?.title ?? 'Material'}
        description={reader ? typeLabel(reader.type) : undefined}
        size="md"
        className="kin-materials__dialog"
        footer={
          <Button type="button" variant="secondary" size="sm" onClick={() => setReader(null)}>
            Close
          </Button>
        }
      >
        {reader && (
          <div className="kin-materials__reader">
            <p className="kin-materials__reader-body">{reader.content}</p>
            {reader.url && (
              <a href={reader.url} target="_blank" rel="noreferrer" className="kin-materials__url">
                {reader.url}
              </a>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
