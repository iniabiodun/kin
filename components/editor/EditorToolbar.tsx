'use client';

import { useRef, useState, useCallback } from 'react';
import { Image, Code2, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button-clean';
import { Dialog } from '@/components/ui/dialog-clean';
import {
  getConfig,
  uploadAsset,
  toKinAssetUrl,
} from '@/lib/github-store';
import type { TipTapEditor } from './Editor';

interface EditorToolbarProps {
  editor: TipTapEditor | null;
  articleId: string;
}

export function EditorToolbar({ editor, articleId }: EditorToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prototypeFileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [showPrototypeDialog, setShowPrototypeDialog] = useState(false);
  const [prototypeUrl, setPrototypeUrl] = useState('');
  const [prototypeTitle, setPrototypeTitle] = useState('');
  const [prototypeCaption, setPrototypeCaption] = useState('');
  const [prototypeHeight, setPrototypeHeight] = useState('400');

  const handleImageUpload = useCallback(async (file: File) => {
    if (!editor || !articleId) return;

    const config = getConfig();
    if (!config) {
      console.warn('Cannot upload image: not connected to GitHub');
      return;
    }

    setUploading(true);
    try {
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
    } finally {
      setUploading(false);
    }
  }, [editor, articleId]);

  const handlePrototypeUpload = useCallback(async (file: File) => {
    if (!editor || !articleId) return;

    const config = getConfig();
    if (!config) {
      console.warn('Cannot upload prototype: not connected to GitHub');
      return;
    }

    setUploading(true);
    try {
      const { path, error } = await uploadAsset(config, articleId, file, 'prototype');
      if (error || !path) {
        console.error('Failed to upload prototype:', error);
        return;
      }

      const kinAssetUrl = toKinAssetUrl(path);
      
      editor.chain().focus().insertContent({
        type: 'kinPrototype',
        attrs: {
          src: kinAssetUrl,
          title: prototypeTitle || file.name.replace(/\.[^/.]+$/, ''),
          caption: prototypeCaption,
          height: parseInt(prototypeHeight, 10) || 400,
        },
      }).run();

      setShowPrototypeDialog(false);
      resetPrototypeForm();
    } finally {
      setUploading(false);
    }
  }, [editor, articleId, prototypeTitle, prototypeCaption, prototypeHeight]);

  const handlePrototypeUrl = useCallback(() => {
    if (!editor || !prototypeUrl.trim()) return;

    editor.chain().focus().insertContent({
      type: 'kinPrototype',
      attrs: {
        src: prototypeUrl.trim(),
        title: prototypeTitle || 'Prototype',
        caption: prototypeCaption,
        height: parseInt(prototypeHeight, 10) || 400,
      },
    }).run();

    setShowPrototypeDialog(false);
    resetPrototypeForm();
  }, [editor, prototypeUrl, prototypeTitle, prototypeCaption, prototypeHeight]);

  const resetPrototypeForm = () => {
    setPrototypeUrl('');
    setPrototypeTitle('');
    setPrototypeCaption('');
    setPrototypeHeight('400');
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageUpload(file);
    }
    e.target.value = '';
  };

  const onPrototypeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.name.endsWith('.html')) {
      handlePrototypeUpload(file);
    }
    e.target.value = '';
  };

  if (!editor) return null;

  return (
    <>
      <div className="kin-editor-toolbar">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={onFileChange}
          className="sr-only"
          aria-label="Upload photo"
        />
        <input
          ref={prototypeFileRef}
          type="file"
          accept=".html"
          onChange={onPrototypeFileChange}
          className="sr-only"
          aria-label="Upload prototype HTML"
        />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="kin-editor-toolbar__btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          icon={<Image className="w-4 h-4" />}
        >
          Upload photo
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="kin-editor-toolbar__btn"
          onClick={() => setShowPrototypeDialog(true)}
          disabled={uploading}
          icon={<Code2 className="w-4 h-4" />}
        >
          Add prototype
        </Button>
      </div>

      <Dialog
        open={showPrototypeDialog}
        onOpenChange={setShowPrototypeDialog}
        title="Add prototype"
        description="Upload an HTML file or embed a live URL"
        size="sm"
        footer={
          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowPrototypeDialog(false);
                resetPrototypeForm();
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handlePrototypeUrl}
              disabled={!prototypeUrl.trim() || uploading}
            >
              Embed URL
            </Button>
          </div>
        }
      >
        <div className="kin-prototype-form">
          <label className="kin-label" htmlFor="prototype-title">
            Title
          </label>
          <input
            id="prototype-title"
            type="text"
            value={prototypeTitle}
            onChange={(e) => setPrototypeTitle(e.target.value)}
            placeholder="My Prototype"
            className="kin-input"
          />

          <label className="kin-label" htmlFor="prototype-url">
            Prototype URL
          </label>
          <div className="kin-prototype-form__url-row">
            <input
              id="prototype-url"
              type="url"
              value={prototypeUrl}
              onChange={(e) => setPrototypeUrl(e.target.value)}
              placeholder="https://..."
              className="kin-input"
            />
          </div>

          <div className="kin-prototype-form__divider">
            <span>or</span>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => prototypeFileRef.current?.click()}
            disabled={uploading}
            icon={<Link2 className="w-4 h-4" />}
            className="kin-prototype-form__upload-btn"
          >
            Upload HTML file
          </Button>

          <label className="kin-label" htmlFor="prototype-caption">
            Caption (optional)
          </label>
          <input
            id="prototype-caption"
            type="text"
            value={prototypeCaption}
            onChange={(e) => setPrototypeCaption(e.target.value)}
            placeholder="Optional caption"
            className="kin-input"
          />

          <label className="kin-label" htmlFor="prototype-height">
            Height (px)
          </label>
          <input
            id="prototype-height"
            type="number"
            value={prototypeHeight}
            onChange={(e) => setPrototypeHeight(e.target.value)}
            min="200"
            max="800"
            className="kin-input"
          />
        </div>
      </Dialog>
    </>
  );
}
