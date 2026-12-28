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

console.log('\n=== CommentThread Hydration Tests ===\n');

interface ThreadMessage {
  id: string;
  author: { name: string; assistant?: boolean };
  createdAt: Date | number;
  text: string;
  quote?: string;
}

// Simulate the CommentThread merging logic for hydration
function mergeMessages(prev: ThreadMessage[], incoming: ThreadMessage[]): ThreadMessage[] {
  const STREAM_ID = "kin-streaming-reply";
  
  if (incoming.length === 0) return prev;
  
  const incomingIds = new Set(incoming.map((m) => m.id));
  
  // Filter local messages: keep streaming replies and optimistic sends not yet in incoming
  const localToKeep = prev.filter((m) => {
    // Always keep the streaming reply if present
    if (m.id === STREAM_ID) return true;
    // Keep local optimistic messages (m-...) not yet in incoming
    if (m.id.startsWith("m-") && !incomingIds.has(m.id)) {
      // But check for duplicates by text/author similarity around the same time
      const isDuplicate = incoming.some(
        (inc) =>
          inc.text === m.text &&
          inc.author.name === m.author.name &&
          Math.abs(+inc.createdAt - +m.createdAt) < 60_000,
      );
      return !isDuplicate;
    }
    // Don't keep anything else that's already in incoming
    return false;
  });
  
  // Merge incoming with local-to-keep
  const merged = [...incoming, ...localToKeep];
  merged.sort((a, b) => +a.createdAt - +b.createdAt);
  
  return merged;
}

test('hydration from empty to populated includes all incoming messages', () => {
  const prev: ThreadMessage[] = [];
  const incoming: ThreadMessage[] = [
    { id: 'msg-1', author: { name: 'Ini' }, createdAt: Date.now() - 2000, text: 'Hello' },
    { id: 'msg-2', author: { name: 'Kin', assistant: true }, createdAt: Date.now() - 1000, text: 'Hi there!' },
  ];
  
  const merged = mergeMessages(prev, incoming);
  
  assert(merged.length === 2, `Should have 2 messages, got ${merged.length}`);
  assert(merged[0].id === 'msg-1', 'First message should be msg-1');
  assert(merged[1].id === 'msg-2', 'Second message should be msg-2');
});

test('hydration preserves streaming reply in progress', () => {
  const prev: ThreadMessage[] = [
    { id: 'msg-1', author: { name: 'Ini' }, createdAt: Date.now() - 2000, text: 'Hello' },
    { id: 'kin-streaming-reply', author: { name: 'Kin', assistant: true }, createdAt: Date.now(), text: 'I am still typing...' },
  ];
  const incoming: ThreadMessage[] = [
    { id: 'msg-1', author: { name: 'Ini' }, createdAt: Date.now() - 2000, text: 'Hello' },
  ];
  
  const merged = mergeMessages(prev, incoming);
  
  assert(merged.length === 2, `Should have 2 messages (including streaming), got ${merged.length}`);
  assert(merged.some(m => m.id === 'kin-streaming-reply'), 'Streaming reply should be preserved');
});

test('hydration does not duplicate optimistic message when persisted version arrives', () => {
  const now = Date.now();
  const prev: ThreadMessage[] = [
    { id: 'm-12345', author: { name: 'Ini' }, createdAt: now - 100, text: 'My message' },
  ];
  const incoming: ThreadMessage[] = [
    { id: 'persisted-msg-abc', author: { name: 'Ini' }, createdAt: now - 50, text: 'My message' },
  ];
  
  const merged = mergeMessages(prev, incoming);
  
  assert(merged.length === 1, `Should have 1 message (deduplicated), got ${merged.length}`);
  assert(merged[0].id === 'persisted-msg-abc', 'Should keep persisted version');
});

test('hydration keeps different optimistic messages', () => {
  const now = Date.now();
  const prev: ThreadMessage[] = [
    { id: 'm-12345', author: { name: 'Ini' }, createdAt: now - 100, text: 'First message' },
    { id: 'm-67890', author: { name: 'Ini' }, createdAt: now, text: 'Second message just sent' },
  ];
  const incoming: ThreadMessage[] = [
    { id: 'persisted-1', author: { name: 'Ini' }, createdAt: now - 100, text: 'First message' },
    { id: 'persisted-2', author: { name: 'Kin', assistant: true }, createdAt: now - 50, text: 'Reply to first' },
  ];
  
  const merged = mergeMessages(prev, incoming);
  
  // Should have: persisted-1, persisted-2, m-67890 (new optimistic not yet persisted)
  assert(merged.length === 3, `Should have 3 messages, got ${merged.length}`);
  assert(merged.some(m => m.id === 'm-67890'), 'Should keep the new optimistic message');
  assert(!merged.some(m => m.id === 'm-12345'), 'Should NOT keep duplicate optimistic message');
});

console.log('\n=== Kin Signoff Tests ===\n');

function withKinSignoff(content: string): string {
  const trimmed = content.trimEnd();
  if (/(?:—|-)\s*K\.?\s*$/u.test(trimmed)) return trimmed;
  return `${trimmed} — K.`;
}

interface BrainstormMessage {
  id: string;
  role: 'user' | 'assistant' | 'ellis-bot';
  author?: string;
  content: string;
  createdAt: string;
  quotedText?: string;
}

function toThreadText(m: BrainstormMessage): string {
  const fromBot = m.role === 'assistant' || m.role === 'ellis-bot';
  const isKin = fromBot && (!m.author || m.author === 'Kin');
  
  // Only add "— K." signoff for Kin messages, not other bots like Claude or Kit
  return fromBot && isKin ? withKinSignoff(m.content) : m.content;
}

test('withKinSignoff adds signoff to plain message', () => {
  const result = withKinSignoff('Hello there');
  assert(result === 'Hello there — K.', `Should add signoff, got: "${result}"`);
});

test('withKinSignoff does not duplicate existing signoff', () => {
  const result = withKinSignoff('Already signed — K.');
  assert(result === 'Already signed — K.', `Should not duplicate, got: "${result}"`);
});

test('toThreadText adds signoff for Kin messages', () => {
  const msg: BrainstormMessage = { 
    id: '1', role: 'assistant', content: 'Kin says hello', 
    createdAt: new Date().toISOString() 
  };
  const result = toThreadText(msg);
  assert(result.endsWith('— K.'), `Kin message should have signoff, got: "${result}"`);
});

test('toThreadText adds signoff when author is explicitly Kin', () => {
  const msg: BrainstormMessage = { 
    id: '1', role: 'assistant', author: 'Kin', content: 'Kin says hello', 
    createdAt: new Date().toISOString() 
  };
  const result = toThreadText(msg);
  assert(result.endsWith('— K.'), `Kin message should have signoff, got: "${result}"`);
});

test('toThreadText does NOT add signoff for Claude messages', () => {
  const msg: BrainstormMessage = { 
    id: '1', role: 'assistant', author: 'Claude', content: 'Claude says hello', 
    createdAt: new Date().toISOString() 
  };
  const result = toThreadText(msg);
  assert(!result.endsWith('— K.'), `Claude message should NOT have Kin signoff, got: "${result}"`);
  assert(result === 'Claude says hello', `Claude message should be unchanged, got: "${result}"`);
});

test('toThreadText does NOT add signoff for Kit messages', () => {
  const msg: BrainstormMessage = { 
    id: '1', role: 'assistant', author: 'Kit', content: 'Kit says hello', 
    createdAt: new Date().toISOString() 
  };
  const result = toThreadText(msg);
  assert(!result.endsWith('— K.'), `Kit message should NOT have Kin signoff, got: "${result}"`);
  assert(result === 'Kit says hello', `Kit message should be unchanged, got: "${result}"`);
});

test('toThreadText does NOT add signoff for user messages', () => {
  const msg: BrainstormMessage = { 
    id: '1', role: 'user', content: 'User says hello', 
    createdAt: new Date().toISOString() 
  };
  const result = toThreadText(msg);
  assert(!result.endsWith('— K.'), `User message should NOT have signoff, got: "${result}"`);
  assert(result === 'User says hello', `User message should be unchanged, got: "${result}"`);
});

console.log('\n=== Summary ===\n');
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

if (failed > 0) {
  process.exit(1);
}
