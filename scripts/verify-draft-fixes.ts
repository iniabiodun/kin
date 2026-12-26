/**
 * Verification script for draft saving fixes.
 * Run with: npx tsx scripts/verify-draft-fixes.ts
 */

// Mock window/localStorage for Node environment
const mockStorage: Record<string, string> = {};
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (key: string) => mockStorage[key] ?? null,
    setItem: (key: string, value: string) => { mockStorage[key] = value; },
    removeItem: (key: string) => { delete mockStorage[key]; },
  },
  sessionStorage: {
    getItem: (key: string) => mockStorage[key] ?? null,
    setItem: (key: string, value: string) => { mockStorage[key] = value; },
    removeItem: (key: string) => { delete mockStorage[key]; },
  },
};

interface Draft {
  id: string;
  title: string;
  content: string;
  status: 'idea' | 'drafting' | 'ready' | 'published';
  wordCount: number;
  aiSummary: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function countWords(text: string): number {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 0)
    .length;
}

function draftToMarkdown(draft: Draft): string {
  const frontmatterLines = [
    '---',
    `id: "${draft.id}"`,
    `title: "${draft.title.replace(/"/g, '\\"')}"`,
    `status: "${draft.status}"`,
    `createdAt: "${draft.createdAt.toISOString()}"`,
    `updatedAt: "${draft.updatedAt.toISOString()}"`,
    draft.aiSummary ? `aiSummary: "${draft.aiSummary.replace(/"/g, '\\"')}"` : null,
    '---',
  ].filter((line): line is string => line !== null);
  
  return frontmatterLines.join('\n') + '\n\n' + draft.content;
}

function markdownToDraft(content: string, filename: string): Draft | null {
  const normalizedContent = content.replace(/\r\n/g, '\n');
  const frontmatterMatch = normalizedContent.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!frontmatterMatch) return null;
  
  const [, yaml, body] = frontmatterMatch;
  const meta: Record<string, string> = {};
  
  yaml.split('\n').forEach(line => {
    const match = line.match(/^(\w+):\s*"((?:[^"\\]|\\.)*)"\s*$|^(\w+):\s*([^"]\S*)\s*$/);
    if (match) {
      if (match[1] && match[2] !== undefined) {
        meta[match[1]] = match[2].replace(/\\"/g, '"');
      } else if (match[3] && match[4]) {
        meta[match[3]] = match[4];
      }
    }
  });
  
  const id = meta.id || filename.replace('.md', '');
  const bodyContent = body.trim();
  
  return {
    id,
    title: meta.title || 'Untitled',
    content: bodyContent,
    status: (meta.status as Draft['status']) || 'idea',
    wordCount: countWords(bodyContent),
    aiSummary: meta.aiSummary || null,
    createdAt: meta.createdAt ? new Date(meta.createdAt) : new Date(),
    updatedAt: meta.updatedAt ? new Date(meta.updatedAt) : new Date(),
  };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    console.error(`  ${err instanceof Error ? err.message : err}`);
    failed++;
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

console.log('\n=== Draft Serialization Tests ===\n');

test('draftToMarkdown produces valid frontmatter with trailing newline', () => {
  const draft: Draft = {
    id: 'test-123',
    title: 'Test Title',
    content: '<p>Hello world</p>',
    status: 'drafting',
    wordCount: 2,
    aiSummary: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-02'),
  };
  
  const md = draftToMarkdown(draft);
  
  assert(md.includes('---\n\n<p>'), 'Should have blank line after closing ---');
  assert(!md.includes('---<p>'), 'Should NOT have --- directly followed by content');
});

test('markdownToDraft + draftToMarkdown round-trip preserves content', () => {
  const draft: Draft = {
    id: 'roundtrip-test',
    title: 'My Article',
    content: '<p>Some content here.</p>',
    status: 'idea',
    wordCount: 3,
    aiSummary: 'A brief summary',
    createdAt: new Date('2024-06-15'),
    updatedAt: new Date('2024-06-16'),
  };
  
  const md = draftToMarkdown(draft);
  const parsed = markdownToDraft(md, 'test.md');
  
  assert(parsed !== null, 'Should parse successfully');
  assert(parsed!.id === draft.id, 'ID should match');
  assert(parsed!.title === draft.title, 'Title should match');
  assert(parsed!.content === draft.content, 'Content should match');
  assert(parsed!.status === draft.status, 'Status should match');
  assert(parsed!.aiSummary === draft.aiSummary, 'aiSummary should match');
});

test('markdownToDraft recovers from missing newline after --- (the production bug)', () => {
  const brokenContent = `---
id: "broken-123"
title: "Broken File"
status: "drafting"
createdAt: "2024-01-01T00:00:00.000Z"
updatedAt: "2024-01-02T00:00:00.000Z"
---<p>Content with no newline after frontmatter</p>`;

  const parsed = markdownToDraft(brokenContent, 'broken.md');
  
  assert(parsed !== null, 'Should parse even without newline after ---');
  assert(parsed!.id === 'broken-123', 'ID should be extracted');
  assert(parsed!.title === 'Broken File', 'Title should be extracted');
  assert(parsed!.content === '<p>Content with no newline after frontmatter</p>', 'Content should be extracted');
});

test('markdownToDraft handles Windows CRLF line endings', () => {
  const windowsContent = '---\r\nid: "win-123"\r\ntitle: "Windows File"\r\nstatus: "idea"\r\ncreatedAt: "2024-01-01T00:00:00.000Z"\r\nupdatedAt: "2024-01-02T00:00:00.000Z"\r\n---\r\n\r\n<p>Windows content</p>';
  
  const parsed = markdownToDraft(windowsContent, 'windows.md');
  
  assert(parsed !== null, 'Should parse CRLF content');
  assert(parsed!.id === 'win-123', 'ID should be extracted from CRLF content');
});

test('markdownToDraft unescapes quotes in title', () => {
  const contentWithQuotes = `---
id: "quote-123"
title: "She said \\"Hello\\""
status: "idea"
createdAt: "2024-01-01T00:00:00.000Z"
updatedAt: "2024-01-02T00:00:00.000Z"
---

<p>Content</p>`;
  
  const parsed = markdownToDraft(contentWithQuotes, 'quotes.md');
  
  assert(parsed !== null, 'Should parse content with escaped quotes');
  assert(parsed!.title === 'She said "Hello"', `Title should unescape quotes, got: ${parsed!.title}`);
});

test('markdownToDraft unescapes quotes in aiSummary', () => {
  const contentWithSummary = `---
id: "summary-123"
title: "Test"
status: "idea"
createdAt: "2024-01-01T00:00:00.000Z"
updatedAt: "2024-01-02T00:00:00.000Z"
aiSummary: "A \\"great\\" article about \\"things\\""
---

<p>Content</p>`;
  
  const parsed = markdownToDraft(contentWithSummary, 'summary.md');
  
  assert(parsed !== null, 'Should parse content with quoted summary');
  assert(parsed!.aiSummary === 'A "great" article about "things"', `aiSummary should unescape quotes, got: ${parsed!.aiSummary}`);
});

test('draftToMarkdown escapes quotes in title for round-trip', () => {
  const draft: Draft = {
    id: 'escape-test',
    title: 'Article about "quotes" and \'apostrophes\'',
    content: '<p>Content</p>',
    status: 'idea',
    wordCount: 1,
    aiSummary: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-02'),
  };
  
  const md = draftToMarkdown(draft);
  const parsed = markdownToDraft(md, 'test.md');
  
  assert(parsed !== null, 'Should round-trip successfully');
  assert(parsed!.title === draft.title, `Title should preserve quotes: got "${parsed!.title}"`);
});

test('Multiple round-trips preserve data', () => {
  let draft: Draft = {
    id: 'multi-123',
    title: 'Test "with" quotes',
    content: '<p>Initial content</p>',
    status: 'drafting',
    wordCount: 2,
    aiSummary: 'Summary "quoted"',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-02'),
  };
  
  for (let i = 0; i < 5; i++) {
    const md = draftToMarkdown(draft);
    const parsed = markdownToDraft(md, 'test.md');
    assert(parsed !== null, `Round-trip ${i + 1} should succeed`);
    draft = {
      ...parsed!,
      updatedAt: new Date(),
      wordCount: countWords(parsed!.content),
    };
  }
  
  assert(draft.title === 'Test "with" quotes', 'Title should survive multiple round-trips');
  assert(draft.aiSummary === 'Summary "quoted"', 'aiSummary should survive multiple round-trips');
});

console.log('\n=== Backup Functions Tests ===\n');

const DRAFT_BACKUP_PREFIX = 'kin-draft-backup:';

interface DraftBackup {
  id: string;
  title: string;
  content: string;
  status: Draft['status'];
  savedAt: number;
}

function saveDraftBackup(backup: DraftBackup): void {
  mockStorage[`${DRAFT_BACKUP_PREFIX}${backup.id}`] = JSON.stringify(backup);
}

function getDraftBackup(id: string): DraftBackup | null {
  const stored = mockStorage[`${DRAFT_BACKUP_PREFIX}${id}`];
  if (!stored) return null;
  return JSON.parse(stored);
}

function clearDraftBackup(id: string): void {
  delete mockStorage[`${DRAFT_BACKUP_PREFIX}${id}`];
}

test('saveDraftBackup and getDraftBackup work correctly', () => {
  const backup: DraftBackup = {
    id: 'backup-test',
    title: 'Test Title',
    content: '<p>Test content</p>',
    status: 'drafting',
    savedAt: Date.now(),
  };
  
  saveDraftBackup(backup);
  const retrieved = getDraftBackup('backup-test');
  
  assert(retrieved !== null, 'Should retrieve saved backup');
  assert(retrieved!.title === backup.title, 'Title should match');
  assert(retrieved!.content === backup.content, 'Content should match');
});

test('clearDraftBackup removes backup', () => {
  const backup: DraftBackup = {
    id: 'clear-test',
    title: 'To be cleared',
    content: '<p>Content</p>',
    status: 'idea',
    savedAt: Date.now(),
  };
  
  saveDraftBackup(backup);
  assert(getDraftBackup('clear-test') !== null, 'Backup should exist before clear');
  
  clearDraftBackup('clear-test');
  assert(getDraftBackup('clear-test') === null, 'Backup should be null after clear');
});

test('getDraftBackup returns null for non-existent backup', () => {
  const result = getDraftBackup('non-existent-id');
  assert(result === null, 'Should return null for non-existent backup');
});

console.log('\n=== Summary ===\n');
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

if (failed > 0) {
  process.exit(1);
}
