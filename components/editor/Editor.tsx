'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Highlight from '@tiptap/extension-highlight';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension } from '@tiptap/core';
import { useEffect, useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton-clean';

export interface SelectionInfo {
  text: string;
  rect: DOMRect;
  from: number;
  to: number;
}

interface EditorProps {
  content: string;
  onChange: (content: string) => void;
  onSelectionChange?: (selection: SelectionInfo | null) => void;
  /** Soft warm highlight kept while the Ask Kin card is open (does not mutate draft HTML). */
  pinnedRange?: { from: number; to: number } | null;
}

const pinKey = new PluginKey('kinAskPin');

function PinHighlightExtension(getRange: () => { from: number; to: number } | null) {
  return Extension.create({
    name: 'kinAskPin',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: pinKey,
          props: {
            decorations(state) {
              const range = getRange();
              if (!range || range.from >= range.to) return DecorationSet.empty;
              const max = state.doc.content.size;
              const from = Math.max(1, Math.min(range.from, max));
              const to = Math.max(from, Math.min(range.to, max));
              return DecorationSet.create(state.doc, [
                Decoration.inline(from, to, { class: 'kin-ask-pin' }),
              ]);
            },
          },
        }),
      ];
    },
  });
}

export function Editor({ content, onChange, onSelectionChange, pinnedRange = null }: EditorProps) {
  const pinnedRef = useRef(pinnedRange);
  pinnedRef.current = pinnedRange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: 'Start writing...',
        emptyEditorClass: 'is-editor-empty',
      }),
      Typography,
      Highlight.configure({ multicolor: true }),
      PinHighlightExtension(() => pinnedRef.current),
    ],
    content,
    editorProps: {
      attributes: {
        class: 'prose-editor outline-none min-h-[50vh]',
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    onSelectionUpdate: ({ editor }) => {
      if (!onSelectionChange) return;

      const { from, to } = editor.state.selection;

      if (from === to) {
        onSelectionChange(null);
        return;
      }

      const text = editor.state.doc.textBetween(from, to, ' ');

      if (text.trim().length < 3) {
        onSelectionChange(null);
        return;
      }

      const domSelection = window.getSelection();
      if (!domSelection || domSelection.rangeCount === 0) {
        onSelectionChange(null);
        return;
      }

      const range = domSelection.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      onSelectionChange({
        text: text.trim(),
        rect,
        from,
        to,
      });
    },
    immediatelyRender: false,
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, false);
    }
  }, [content, editor]);

  // Refresh decorations when the pinned range changes
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(pinKey, pinnedRange));
  }, [editor, pinnedRange?.from, pinnedRange?.to]);

  if (!editor) {
    return (
      <div className="prose-editor min-h-[50vh] space-y-4">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    );
  }

  return <EditorContent editor={editor} />;
}
