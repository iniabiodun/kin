'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { Upload, Link2, FileText, Plus, BookOpen } from 'lucide-react';
import { SavedRow } from '@/components/ui/SuccessCheck';
import { Card, CardHeader, CardContent } from '@/components/ui/card-clean';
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
  if (type === 'source') return <Link2 className="w-4 h-4" aria-hidden />;
  if (type === 'style-guide') return <BookOpen className="w-4 h-4" aria-hidden />;
  return <FileText className="w-4 h-4" aria-hidden />;
}

function previewText(content: string, max = 120): string {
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
  const [expandedId, setExpandedId] = useState<string | null>(null);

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

  // Distinct from the sidebar UnderlineTabs — quiet filter chips, not a second pill bar.
  // "Scraps" avoids colliding with the top-level Notes tab (margin notes).
  const filters: { value: TabType; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'sources', label: 'Sources' },
    { value: 'notes', label: 'Scraps' },
  ];

  const openReader = (material: Material) => {
    setExpandedId(material.id);
    setReader(material);
  };

  const addActions = (
    <div className="kin-materials__dock">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="kin-materials__action"
        icon={<Upload className="w-3.5 h-3.5" />}
      >
        Add source
      </Button>
      <Button
        type="button"
        variant="secondary"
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
          <Card className="kin-materials__form-card" as="section">
            <CardHeader title="New note" description="A scrap for this draft — Kin can see it later." />
            <CardContent className="kin-materials__form">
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
            </CardContent>
          </Card>
        )}

        {!showAddNote && materials.length > 0 && (
          <ul className="kin-materials__list">
            {filteredMaterials.map((material) => {
              const open = expandedId === material.id && !reader;
              return (
                <li key={material.id} className="kin-materials__li">
                  <Card
                    as="div"
                    interactive
                    selected={expandedId === material.id}
                    className="kin-materials__card"
                  >
                    <button
                      type="button"
                      className="kin-materials__hit"
                      onClick={() => openReader(material)}
                      aria-expanded={expandedId === material.id}
                    >
                      <CardHeader
                        titleAs="p"
                        icon={<TypeIcon type={material.type} />}
                        title={material.title}
                        description={previewText(material.content)}
                        action={
                          <Badge tone="neutral" size="sm">
                            {typeLabel(material.type)}
                          </Badge>
                        }
                      />
                    </button>
                    {open && (
                      <CardContent className="kin-materials__expand">
                        <p className="kin-materials__full">{material.content}</p>
                        {material.url && (
                          <a
                            href={material.url}
                            target="_blank"
                            rel="noreferrer"
                            className="kin-materials__url"
                          >
                            {material.url}
                          </a>
                        )}
                      </CardContent>
                    )}
                  </Card>
                </li>
              );
            })}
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
          if (!next) {
            setReader(null);
            setExpandedId(null);
          }
        }}
        title={reader?.title ?? 'Material'}
        description={reader ? typeLabel(reader.type) : undefined}
        size="md"
        className="kin-materials__dialog"
        footer={
          <Button type="button" variant="secondary" size="sm" onClick={() => { setReader(null); setExpandedId(null); }}>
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
