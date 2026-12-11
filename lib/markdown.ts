import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  emDelimiter: '_',
});

export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html);
}

export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}

export function formatMarkdownForExport(title: string, content: string, createdAt: Date): string {
  const date = createdAt.toISOString().split('T')[0];
  const markdown = htmlToMarkdown(content);
  
  return `---
title: ${title}
date: ${date}
---

# ${title}

${markdown}
`;
}
