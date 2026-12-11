'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Highlight from '@tiptap/extension-highlight';
import { useEffect, useRef, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton-clean';

interface SelectionInfo {
  text: string;
  rect: DOMRect;
  from: number;
  to: number;
}

interface EditorProps {
  content: string;
  onChange: (content: string) => void;
  onSelectionChange?: (selection: SelectionInfo | null) => void;
}

export function Editor({ content, onChange, onSelectionChange }: EditorProps) {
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
