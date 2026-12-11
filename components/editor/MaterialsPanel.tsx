'use client';

import { useState, useCallback, useEffect } from 'react';
import { Upload, Link2, FileText, Plus, BookOpen } from 'lucide-react';
import { Material } from '@prisma/client';
import { SlidingTabs } from '@/components/ui/SlidingTabs';
import { SavedRow } from '@/components/ui/SuccessCheck';

interface MaterialsPanelProps {
  articleId: string;
  materials: Material[];
}

type TabType = 'all' | 'sources' | 'notes';

export function MaterialsPanel({ articleId, materials: initialMaterials }: MaterialsPanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [materials, setMaterials] = useState(initialMaterials);
  const [showAddNote, setShowAddNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(null), 3200);
    return () => window.clearTimeout(t);
  }, [saved]);

  const handleAddNote = useCallback(async () => {
    if (!noteTitle.trim() || !noteContent.trim() || isSaving) return;

    setIsSaving(true);
    try {
      const response = await fetch(`/api/articles/${articleId}/materials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'note',
          title: noteTitle,
          content: noteContent,
        }),
      });

      if (response.ok) {
        const newMaterial = await response.json();
        setMaterials(prev => [...prev, newMaterial]);
        setSaved(newMaterial.title ?? noteTitle);
        setNoteTitle('');
        setNoteContent('');
        setShowAddNote(false);
      }
    } catch (error) {
      console.error('Failed to add note:', error);
    } finally {
      setIsSaving(false);
    }
  }, [articleId, noteTitle, noteContent, isSaving]);

  const filteredMaterials = materials.filter(m => {
    if (activeTab === 'all') return true;
    if (activeTab === 'sources') return m.type === 'source';
    if (activeTab === 'notes') return m.type === 'note';
    return true;
  });

  const tabs: { value: TabType; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'sources', label: 'Sources' },
    { value: 'notes', label: 'Notes' },
  ];

  return (
    <div className="kin-materials">
      {/* Filter, styled like the Ellis / Materials switch above it */}
      <div className="kin-materials__bar">
        <SlidingTabs label="Filter materials" value={activeTab} onChange={setActiveTab} items={tabs} />
      </div>

      {saved && <SavedRow key={saved} title="Note saved" detail={saved} />}

      <div className="kin-materials__card">
        {/* Empty state */}
        {materials.length === 0 && !showAddNote && (
          <div className="kin-materials__empty">
            <span className="kin-materials__empty-mark">
              <BookOpen className="w-5 h-5" />
            </span>
            <p className="kin-materials__empty-title">Nothing saved yet</p>
            <p className="kin-materials__empty-text">Keep research, notes and style guides here. Ellis reads everything you add.</p>
            <div className="kin-materials__actions">
              <button type="button" className="kin-chip kin-chip--icon">
                <Upload className="w-3.5 h-3.5" />
                Add source
              </button>
              <button type="button" className="kin-chip kin-chip--icon" onClick={() => setShowAddNote(true)}>
                <FileText className="w-3.5 h-3.5" />
                Add note
              </button>
            </div>
          </div>
        )}

        {/* Add note form */}
        {showAddNote && (
          <div className="kin-materials__form">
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
              <button
                type="button"
                className="kin-btn kin-btn--secondary"
                onClick={() => {
                  setShowAddNote(false);
                  setNoteTitle('');
                  setNoteContent('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddNote}
                disabled={!noteTitle.trim() || !noteContent.trim() || isSaving}
                className="kin-btn"
              >
                {isSaving ? 'Saving…' : 'Save note'}
              </button>
            </div>
          </div>
        )}

        {/* Materials list */}
        {!showAddNote && materials.length > 0 && (
          <ul className="kin-materials__list">
            {filteredMaterials.map((material) => (
              <li key={material.id} className="kin-materials__item">
                <span className="kin-materials__icon">
                  {material.type === 'source' ? (
                    <Link2 className="w-4 h-4" />
                  ) : material.type === 'style-guide' ? (
                    <BookOpen className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </span>
                <div className="kin-materials__text">
                  <p className="kin-materials__name">{material.title}</p>
                  <p className="kin-materials__preview">
                    {material.content.slice(0, 80)}{material.content.length > 80 ? '…' : ''}
                  </p>
                </div>
              </li>
            ))}
            {filteredMaterials.length === 0 && (
              <li className="kin-materials__none">No {activeTab} yet.</li>
            )}
          </ul>
        )}
      </div>

      {/* Add actions docked at the bottom, on the same line as the Ellis composer */}
      {!showAddNote && materials.length > 0 && (
        <div className="kin-materials__dock">
          <button type="button" className="kin-chip kin-chip--icon">
            <Upload className="w-3.5 h-3.5" />
            Add source
          </button>
          <button type="button" className="kin-chip kin-chip--icon" onClick={() => setShowAddNote(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add note
          </button>
        </div>
      )}
    </div>
  );
}
