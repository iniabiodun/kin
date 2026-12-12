'use client';

import { useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { spreadCues } from '@/lib/sounds';

interface ReadItBackProps {
  title: string;
  content: string;
  onClose: () => void;
}

function extractFirstParagraph(html: string): string {
  const match = html.match(/<p[^>]*>([^<]+)<\/p>/);
  return match ? match[1] : '';
}

function extractPullQuote(html: string): string {
  const paragraphs = html.match(/<p[^>]*>([^<]+)<\/p>/g) || [];
  const longParagraphs = paragraphs
    .map(p => p.replace(/<[^>]*>/g, ''))
    .filter(p => p.length > 100 && p.length < 300);
  
  if (longParagraphs.length > 0) {
    const quote = longParagraphs[Math.floor(longParagraphs.length / 2)];
    return quote.length > 200 ? quote.slice(0, 200) + '…' : quote;
  }
  return '';
}

function htmlToText(html: string): string {
  return html
    .replace(/<h[1-6][^>]*>/g, '\n\n')
    .replace(/<\/h[1-6]>/g, '\n\n')
    .replace(/<p[^>]*>/g, '\n\n')
    .replace(/<\/p>/g, '')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitIntoPages(text: string): [string, string] {
  const words = text.split(/\s+/);
  const midpoint = Math.floor(words.length / 2);
  
  let splitIndex = midpoint;
  for (let i = midpoint; i < Math.min(midpoint + 50, words.length); i++) {
    if (words[i]?.endsWith('.') || words[i]?.endsWith('!') || words[i]?.endsWith('?')) {
      splitIndex = i + 1;
      break;
    }
  }
  
  return [
    words.slice(0, splitIndex).join(' '),
    words.slice(splitIndex).join(' '),
  ];
}

export function ReadItBack({ title, content, onClose }: ReadItBackProps) {
  const plainText = useMemo(() => htmlToText(content), [content]);
  const [leftPage, rightPage] = useMemo(() => splitIntoPages(plainText), [plainText]);
  const pullQuote = useMemo(() => extractPullQuote(content), [content]);
  const firstLetter = plainText.charAt(0).toUpperCase();

  useEffect(() => {
    spreadCues.open();
  }, []);

  const handleClose = () => {
    spreadCues.close();
    onClose();
  };

  return (
    <motion.div
      className="kin-spread"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="kin-spread__book">
        <div className="kin-spread__page kin-spread__page--left">
          <div className="kin-spread__fold" />
          
          <h1 style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '32px',
            lineHeight: 1.2,
            fontWeight: 400,
            letterSpacing: '-0.02em',
            marginBottom: '32px',
            color: 'var(--kin-ink)',
          }}>
            {title}
          </h1>

          <div style={{ position: 'relative' }}>
            <div className="kin-spread__dropcap">
              <img src="/assets/kin-k-gold.png" alt="" />
            </div>
            <p style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '16px',
              lineHeight: 1.7,
              color: 'var(--kin-ink)',
              textAlign: 'justify',
            }}>
              <span style={{ visibility: 'hidden' }}>{firstLetter}</span>
              {leftPage.slice(1)}
            </p>
          </div>

          {pullQuote && (
            <blockquote className="kin-spread__quote">
              "{pullQuote}"
            </blockquote>
          )}

          <span className="kin-spread__pagenum">1</span>
        </div>

        <div className="kin-spread__page kin-spread__page--right">
          <div className="kin-spread__fold" />

          <p style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '16px',
            lineHeight: 1.7,
            color: 'var(--kin-ink)',
            textAlign: 'justify',
            marginBottom: '32px',
          }}>
            {rightPage}
          </p>

          <img 
            src="/assets/kin-place-conservatory.png" 
            alt="" 
            className="kin-spread__engraving"
            style={{ width: '100%', maxHeight: '200px', objectFit: 'cover' }}
          />

          <span className="kin-spread__pagenum">2</span>

          <button
            onClick={handleClose}
            style={{
              position: 'absolute',
              top: '24px',
              right: '24px',
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid var(--kin-line)',
              background: 'var(--kin-cotton)',
              fontFamily: 'var(--font-sans)',
              fontSize: '13px',
              color: 'var(--kin-ink)',
              cursor: 'pointer',
              transition: 'all 150ms ease',
            }}
          >
            Close spread
          </button>
        </div>
      </div>
    </motion.div>
  );
}
