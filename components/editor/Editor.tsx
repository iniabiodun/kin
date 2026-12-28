'use client';

import { useEditor, EditorContent, type Editor as TipTapEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension } from '@tiptap/core';
import { useEffect, useRef, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton-clean';
import { KinImage, KinPrototype } from '@/lib/editor-extensions';
import {
  getConfig,
  uploadAsset,
  resolveKinAssetUrl,
  fetchPrototypeHtml,
  toKinAssetUrl,
  getKinAssetPath,
} from '@/lib/github-store';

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
  /** Article ID for asset uploads. */
  articleId?: string;
  /** Whether the editor is editable. Defaults to true. */
  editable?: boolean;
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

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function isImageFile(file: File): boolean {
  return ALLOWED_IMAGE_TYPES.includes(file.type);
}

export function Editor({ content, onChange, onSelectionChange, pinnedRange = null, articleId, editable = true }: EditorProps) {
  const pinnedRef = useRef(pinnedRange);
  pinnedRef.current = pinnedRange;
  const editorContainerRef = useRef<HTMLDivElement>(null);

  const handleImageUpload = useCallback(async (file: File, editor: TipTapEditor) => {
    if (!articleId) {
      console.warn('Cannot upload image: no articleId');
      return;
    }

    const config = getConfig();
    if (!config) {
      console.warn('Cannot upload image: not connected to GitHub');
      return;
    }

    const { path, error } = await uploadAsset(config, articleId, file, 'image');
    if (error || !path) {
      console.error('Failed to upload image:', error);
      return;
    }

    const kinAssetUrl = toKinAssetUrl(path);
    
    editor.chain().focus().insertContent({
      type: 'kinImage',
      attrs: {
        src: kinAssetUrl,
        alt: file.name.replace(/\.[^/.]+$/, ''),
      },
    }).run();
  }, [articleId]);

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
      Link.configure({
        openOnClick: true,
        autolink: true,
        linkOnPaste: true,
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      PinHighlightExtension(() => pinnedRef.current),
      KinImage,
      KinPrototype,
    ],
    content,
    editorProps: {
      attributes: {
        class: 'prose-editor outline-none min-h-[50vh]',
      },
      handleDrop: (view, event, slice, moved) => {
        if (moved || !event.dataTransfer?.files?.length) {
          return false;
        }

        const files = Array.from(event.dataTransfer.files);
        const imageFiles = files.filter(isImageFile);

        if (imageFiles.length === 0) {
          return false;
        }

        event.preventDefault();

        const editorInstance = editor;
        if (!editorInstance) return true;

        imageFiles.forEach(file => {
          handleImageUpload(file, editorInstance);
        });

        return true;
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;

        const imageItems = Array.from(items).filter(
          item => item.kind === 'file' && isImageFile(item.getAsFile()!)
        );

        if (imageItems.length === 0) {
          return false;
        }

        event.preventDefault();

        const editorInstance = editor;
        if (!editorInstance) return true;

        imageItems.forEach(item => {
          const file = item.getAsFile();
          if (file) {
            handleImageUpload(file, editorInstance);
          }
        });

        return true;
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
    editable,
    immediatelyRender: false,
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, false);
    }
  }, [content, editor]);

  useEffect(() => {
    if (editor) {
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(pinKey, pinnedRange));
  }, [editor, pinnedRange?.from, pinnedRange?.to]);

  useEffect(() => {
    const container = editorContainerRef.current;
    if (!container) return;

    const handleAssetResolve = async (event: Event) => {
      const customEvent = event as CustomEvent<{ src: string; callback: (url: string) => void }>;
      const { src, callback } = customEvent.detail;

      const config = getConfig();
      if (!config) {
        callback('');
        return;
      }

      const resolvedUrl = await resolveKinAssetUrl(config, src);
      callback(resolvedUrl);
    };

    const handlePrototypeResolve = async (event: Event) => {
      const customEvent = event as CustomEvent<{ src: string; callback: (html: string) => void }>;
      const { src, callback } = customEvent.detail;

      const config = getConfig();
      if (!config) {
        callback('');
        return;
      }

      const path = getKinAssetPath(src);
      const { html, error } = await fetchPrototypeHtml(config, path);
      
      if (error || !html) {
        console.warn('Failed to resolve prototype:', error);
        callback('');
        return;
      }

      callback(html);
    };

    container.addEventListener('kin-resolve-asset', handleAssetResolve);
    container.addEventListener('kin-resolve-prototype', handlePrototypeResolve);

    return () => {
      container.removeEventListener('kin-resolve-asset', handleAssetResolve);
      container.removeEventListener('kin-resolve-prototype', handlePrototypeResolve);
    };
  }, []);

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

  return (
    <div ref={editorContainerRef}>
      <EditorContent editor={editor} />
    </div>
  );
}

export { type TipTapEditor };
