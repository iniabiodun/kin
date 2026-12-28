/**
 * GitHub Storage Layer for Kin
 * 
 * Stores drafts as clean Markdown files with YAML frontmatter in `drafts/<slug>.md`
 * Ellis data (brainstorm messages, suggestions, materials) stored in `.kin/<slug>/`
 * Uses GitHub's REST Contents API with fine-grained PAT
 * 
 * Performance optimizations:
 * - Parallel fetching for draft files (not sequential N+1)
 * - Drafts list cache with stale-while-revalidate
 * - Smart cache-busting (only on writes, not every read)
 */

export interface Draft {
  id: string;
  title: string;
  content: string;
  status: 'idea' | 'drafting' | 'ready' | 'published';
  wordCount: number;
  aiSummary: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BrainstormMessage {
  id: string;
  articleId: string;
  role: 'user' | 'assistant' | 'ellis-bot';
  content: string;
  /** Optional highlighted draft passage this message refers to (backward-compatible). */
  quotedText?: string;
  /** Author name for collaborating bots (e.g. "Kin", "Kit", "Jig"). Defaults to "Kin" for assistant/ellis-bot. */
  author?: string;
  createdAt: Date;
}

export interface Suggestion {
  id: string;
  articleId: string;
  selectionStart?: number;
  selectionEnd?: number;
  selectedText?: string;
  suggestedText?: string;
  content: string;
  type: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: Date;
  source: string;
  /** Author name for collaborating bots (e.g. "Kin", "Kit", "Jig"). Defaults to "Kin". */
  author?: string;
}

export interface Material {
  id: string;
  articleId: string;
  type: 'note' | 'source' | 'style-guide';
  title: string;
  content: string;
  url?: string;
  createdAt: Date;
  updatedAt: Date;
  /** Author name for collaborating bots (e.g. "Kin", "Kit", "Jig"). Defaults to "Kin". */
  author?: string;
}

export interface KinConfig {
  githubRepo: string;
  githubToken: string;
  openaiKey?: string;
}

interface GitHubFile {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir';
  content?: string;
}

const CONFIG_KEY = 'kin-config';
const SHA_CACHE_KEY = 'kin-sha-cache';
const DRAFTS_LIST_CACHE_KEY = 'kin-drafts-list-cache';
const DRAFTS_LIST_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes for stale-while-revalidate
const DRAFT_SESSION_CACHE_KEY = 'kin-draft-session-cache';
const SESSION_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const DRAFT_BACKUP_PREFIX = 'kin-draft-backup:';

export function getConfig(): KinConfig | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem(CONFIG_KEY);
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function setConfig(config: KinConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export function clearConfig(): void {
  localStorage.removeItem(CONFIG_KEY);
  localStorage.removeItem(SHA_CACHE_KEY);
  localStorage.removeItem(DRAFTS_LIST_CACHE_KEY);
  clearDraftSessionCache();
}

function getShaCache(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const stored = localStorage.getItem(SHA_CACHE_KEY);
  if (!stored) return {};
  try {
    return JSON.parse(stored);
  } catch {
    return {};
  }
}

function setShaCache(cache: Record<string, string>): void {
  localStorage.setItem(SHA_CACHE_KEY, JSON.stringify(cache));
}

function updateSha(path: string, sha: string): void {
  const cache = getShaCache();
  cache[path] = sha;
  setShaCache(cache);
}

function removeSha(path: string): void {
  const cache = getShaCache();
  delete cache[path];
  setShaCache(cache);
}

interface DraftsListCache {
  drafts: Draft[];
  cachedAt: number;
}

function getDraftsListCache(): DraftsListCache | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem(DRAFTS_LIST_CACHE_KEY);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    return {
      ...parsed,
      drafts: parsed.drafts.map((d: Draft) => ({
        ...d,
        createdAt: new Date(d.createdAt),
        updatedAt: new Date(d.updatedAt),
      })),
    };
  } catch {
    return null;
  }
}

function setDraftsListCache(drafts: Draft[]): void {
  if (typeof window === 'undefined') return;
  const cache: DraftsListCache = {
    drafts,
    cachedAt: Date.now(),
  };
  localStorage.setItem(DRAFTS_LIST_CACHE_KEY, JSON.stringify(cache));
}

function invalidateDraftsListCache(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(DRAFTS_LIST_CACHE_KEY);
  }
}

interface DraftSessionCache {
  draft: Draft;
  path: string;
  expiresAt: number;
}

function getDraftSessionCache(): Record<string, DraftSessionCache> {
  if (typeof window === 'undefined') return {};
  const stored = sessionStorage.getItem(DRAFT_SESSION_CACHE_KEY);
  if (!stored) return {};
  try {
    return JSON.parse(stored);
  } catch {
    return {};
  }
}

function setDraftSessionCache(cache: Record<string, DraftSessionCache>): void {
  sessionStorage.setItem(DRAFT_SESSION_CACHE_KEY, JSON.stringify(cache));
}

function cacheDraftInSession(id: string, draft: Draft, path: string): void {
  const cache = getDraftSessionCache();
  cache[id] = {
    draft,
    path,
    expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
  };
  setDraftSessionCache(cache);
}

function getDraftFromSessionCache(id: string): Draft | null {
  const cache = getDraftSessionCache();
  const entry = cache[id];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete cache[id];
    setDraftSessionCache(cache);
    return null;
  }
  return {
    ...entry.draft,
    createdAt: new Date(entry.draft.createdAt),
    updatedAt: new Date(entry.draft.updatedAt),
  };
}

function clearDraftSessionCache(): void {
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(DRAFT_SESSION_CACHE_KEY);
  }
}

function removeDraftFromSessionCache(id: string): void {
  const cache = getDraftSessionCache();
  delete cache[id];
  setDraftSessionCache(cache);
}

export interface DraftBackup {
  id: string;
  title: string;
  content: string;
  status: Draft['status'];
  savedAt: number;
}

export function saveDraftBackup(backup: DraftBackup): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${DRAFT_BACKUP_PREFIX}${backup.id}`,
      JSON.stringify(backup)
    );
  } catch {
    console.warn('Failed to save draft backup to localStorage');
  }
}

export function getDraftBackup(id: string): DraftBackup | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(`${DRAFT_BACKUP_PREFIX}${id}`);
    if (!stored) return null;
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function clearDraftBackup(id: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(`${DRAFT_BACKUP_PREFIX}${id}`);
}

export function hasUnsavedBackup(id: string, currentContent: string, currentTitle: string): boolean {
  const backup = getDraftBackup(id);
  if (!backup) return false;
  return backup.content !== currentContent || backup.title !== currentTitle;
}

function parseRepo(repo: string): { owner: string; repo: string } {
  const parts = repo.replace(/^https?:\/\/github\.com\//, '').split('/');
  return { owner: parts[0], repo: parts[1] };
}

/**
 * Decode base64 content from GitHub API to UTF-8 string.
 * Uses TextDecoder to properly handle Unicode characters like curly quotes,
 * em-dashes, and accented characters (e.g., "ÌníOlúwa").
 * Plain atob() mangles non-ASCII characters.
 */
function decodeBase64Content(base64: string): string {
  const binaryString = atob(base64.replace(/\n/g, ''));
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

interface GithubFetchOptions extends RequestInit {
  bustCache?: boolean;
}

async function githubFetch(
  config: KinConfig,
  path: string,
  options: GithubFetchOptions = {}
): Promise<Response> {
  const { owner, repo } = parseRepo(config.githubRepo);
  const { bustCache = false, ...fetchOptions } = options;
  const isGet = !fetchOptions.method || fetchOptions.method === 'GET';
  const cacheBuster = isGet && bustCache ? `?t=${Date.now()}` : '';
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${path}${cacheBuster}`;
  
  return fetch(url, {
    ...fetchOptions,
    headers: {
      'Authorization': `Bearer ${config.githubToken}`,
      'Accept': 'application/vnd.github.v3+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...fetchOptions.headers,
    },
  });
}

export async function verifyGitHubAccess(config: KinConfig): Promise<boolean> {
  try {
    const { owner, repo } = parseRepo(config.githubRepo);
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: {
        'Authorization': `Bearer ${config.githubToken}`,
        'Accept': 'application/vnd.github.v3+json',
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'untitled';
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

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Fetch a single draft file content.
 */
async function fetchDraftFile(
  config: KinConfig,
  file: GitHubFile,
  bustCache = false
): Promise<Draft | null> {
  try {
    const fileResponse = await githubFetch(config, file.path, { bustCache });
    if (!fileResponse.ok) return null;
    
    const fileData = await fileResponse.json();
    updateSha(file.path, fileData.sha);
    const content = decodeBase64Content(fileData.content);
    return markdownToDraft(content, file.name);
  } catch {
    return null;
  }
}

/**
 * Fetch all drafts in parallel (not sequential N+1).
 */
async function fetchDraftsFromNetwork(config: KinConfig, bustCache = false): Promise<Draft[]> {
  const response = await githubFetch(config, 'drafts', { bustCache });
  
  if (response.status === 404) {
    return [];
  }
  
  if (!response.ok) {
    throw new Error(`Failed to list drafts: ${response.status}`);
  }
  
  const files: GitHubFile[] = await response.json();
  const mdFiles = files.filter(f => f.type === 'file' && f.name.endsWith('.md'));
  
  const draftPromises = mdFiles.map(file => fetchDraftFile(config, file, bustCache));
  const results = await Promise.all(draftPromises);
  
  const drafts = results.filter((d): d is Draft => d !== null);
  drafts.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  
  drafts.forEach(draft => {
    const file = mdFiles.find(f => f.name.includes(draft.id));
    if (file) {
      cacheDraftInSession(draft.id, draft, file.path);
    }
  });
  
  return drafts;
}

/**
 * List all drafts with stale-while-revalidate caching.
 * Returns cached data immediately if available, refreshes in background.
 */
export async function listDrafts(config: KinConfig): Promise<Draft[]> {
  const cached = getDraftsListCache();
  const now = Date.now();
  
  if (cached) {
    const age = now - cached.cachedAt;
    if (age < DRAFTS_LIST_CACHE_TTL_MS) {
      fetchDraftsFromNetwork(config, false)
        .then(setDraftsListCache)
        .catch(() => {});
      return cached.drafts;
    }
  }
  
  try {
    const drafts = await fetchDraftsFromNetwork(config, false);
    setDraftsListCache(drafts);
    return drafts;
  } catch (error) {
    console.error('Failed to list drafts:', error);
    if (cached) {
      return cached.drafts;
    }
    return [];
  }
}

/**
 * Force refresh drafts list from network.
 */
export async function refreshDraftsList(config: KinConfig): Promise<Draft[]> {
  try {
    const drafts = await fetchDraftsFromNetwork(config, true);
    setDraftsListCache(drafts);
    return drafts;
  } catch (error) {
    console.error('Failed to refresh drafts:', error);
    return getDraftsListCache()?.drafts ?? [];
  }
}

export async function getDraft(config: KinConfig, id: string): Promise<Draft | null> {
  const cachedDraft = getDraftFromSessionCache(id);
  if (cachedDraft) {
    return cachedDraft;
  }

  const listCache = getDraftsListCache();
  if (listCache) {
    const fromList = listCache.drafts.find(d => d.id === id);
    if (fromList) {
      return fromList;
    }
  }

  const maxRetries = 3;
  const retryDelays = [0, 500, 1500];

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelays[attempt]);
    }

    try {
      const response = await githubFetch(config, 'drafts', { bustCache: attempt > 0 });
      
      if (response.status === 404) {
        if (attempt < maxRetries - 1) continue;
        return null;
      }
      
      if (!response.ok) {
        if (attempt < maxRetries - 1) continue;
        return null;
      }
      
      const files: GitHubFile[] = await response.json();
      const file = files.find(f => f.name.endsWith('.md') && f.name.includes(id));
      
      if (!file) {
        if (attempt < maxRetries - 1) continue;
        return null;
      }
      
      const draft = await fetchDraftFile(config, file, attempt > 0);
      if (draft) {
        cacheDraftInSession(id, draft, file.path);
      }
      
      return draft;
    } catch (error) {
      console.error(`Failed to get draft (attempt ${attempt + 1}):`, error);
      if (attempt >= maxRetries - 1) {
        return null;
      }
    }
  }
  
  return null;
}

export interface CreateDraftResult {
  draft: Draft | null;
  error?: string;
}

export async function createDraft(
  config: KinConfig,
  data: { title: string; content?: string; status?: Draft['status'] }
): Promise<CreateDraftResult> {
  const id = generateId();
  const now = new Date();
  const slug = slugify(data.title || 'untitled');
  const filename = `${slug}-${id}.md`;
  const path = `drafts/${filename}`;
  
  const draft: Draft = {
    id,
    title: data.title || 'Untitled',
    content: data.content || '',
    status: data.status || 'idea',
    wordCount: countWords(data.content || ''),
    aiSummary: null,
    createdAt: now,
    updatedAt: now,
  };
  
  const content = draftToMarkdown(draft);
  
  try {
    const response = await githubFetch(config, path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Create draft: ${draft.title}`,
        content: btoa(unescape(encodeURIComponent(content))),
      }),
    });
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.message || `GitHub API error: ${response.status}`;
      console.error('Failed to create draft:', errorData);
      
      if (response.status === 401) {
        return { draft: null, error: 'Authentication failed. Please check your GitHub token in Settings.' };
      }
      if (response.status === 403) {
        return { draft: null, error: 'Permission denied. Make sure your token has Contents read/write access.' };
      }
      if (response.status === 404) {
        return { draft: null, error: 'Repository not found. Please check your repository name in Settings.' };
      }
      if (response.status === 422) {
        return { draft: null, error: 'Could not create file. The repository may be in an invalid state.' };
      }
      
      return { draft: null, error: errorMessage };
    }
    
    const result = await response.json();
    updateSha(path, result.content.sha);
    
    cacheDraftInSession(id, draft, path);
    invalidateDraftsListCache();
    
    return { draft };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to create draft:', error);
    
    if (message.includes('NetworkError') || message.includes('fetch')) {
      return { draft: null, error: 'Network error. Please check your connection and try again.' };
    }
    
    return { draft: null, error: `Failed to create draft: ${message}` };
  }
}

const MAX_UPDATE_RETRIES = 3;

export async function updateDraft(
  config: KinConfig,
  id: string,
  updates: Partial<Draft>,
  retryCount = 0
): Promise<Draft | null> {
  try {
    const response = await githubFetch(config, 'drafts', { bustCache: retryCount > 0 });
    if (!response.ok) return null;
    
    const files: GitHubFile[] = await response.json();
    const file = files.find(f => f.name.endsWith('.md') && f.name.includes(id));
    if (!file) return null;
    
    const fileResponse = await githubFetch(config, file.path, { bustCache: true });
    if (!fileResponse.ok) return null;
    
    const fileData = await fileResponse.json();
    const existingContent = decodeBase64Content(fileData.content);
    const existingDraft = markdownToDraft(existingContent, file.name);
    if (!existingDraft) {
      console.error('Failed to parse existing draft content - file may be corrupted');
      return null;
    }
    
    const updatedDraft: Draft = {
      ...existingDraft,
      ...updates,
      updatedAt: new Date(),
      wordCount: updates.content !== undefined 
        ? countWords(updates.content) 
        : existingDraft.wordCount,
    };
    
    const newContent = draftToMarkdown(updatedDraft);
    
    const updateResponse = await githubFetch(config, file.path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Update draft: ${updatedDraft.title}`,
        content: btoa(unescape(encodeURIComponent(newContent))),
        sha: fileData.sha,
      }),
    });
    
    if (updateResponse.status === 409) {
      if (retryCount >= MAX_UPDATE_RETRIES - 1) {
        console.error(`SHA conflict persisted after ${MAX_UPDATE_RETRIES} retries`);
        return null;
      }
      console.log(`SHA conflict, retrying with fresh SHA (attempt ${retryCount + 2}/${MAX_UPDATE_RETRIES})...`);
      await sleep(100 * (retryCount + 1));
      return updateDraft(config, id, updates, retryCount + 1);
    }
    
    if (!updateResponse.ok) {
      const error = await updateResponse.json();
      console.error('Failed to update draft:', error);
      return null;
    }
    
    const result = await updateResponse.json();
    updateSha(file.path, result.content.sha);
    cacheDraftInSession(id, updatedDraft, file.path);
    invalidateDraftsListCache();
    
    return updatedDraft;
  } catch (error) {
    console.error('Failed to update draft:', error);
    return null;
  }
}

export async function deleteDraft(config: KinConfig, id: string): Promise<boolean> {
  try {
    const response = await githubFetch(config, 'drafts');
    if (!response.ok) return false;
    
    const files: GitHubFile[] = await response.json();
    const file = files.find(f => f.name.endsWith('.md') && f.name.includes(id));
    if (!file) return false;
    
    const fileResponse = await githubFetch(config, file.path);
    if (!fileResponse.ok) return false;
    
    const fileData = await fileResponse.json();
    
    const deleteResponse = await githubFetch(config, file.path, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Delete draft`,
        sha: fileData.sha,
      }),
    });
    
    if (!deleteResponse.ok) {
      console.error('Failed to delete draft');
      return false;
    }
    
    removeSha(file.path);
    removeDraftFromSessionCache(id);
    invalidateDraftsListCache();
    
    await deleteEllisData(config, id);
    
    return true;
  } catch (error) {
    console.error('Failed to delete draft:', error);
    return false;
  }
}

async function getEllisDataPath(config: KinConfig, draftId: string): Promise<string> {
  return `.kin/${draftId}/data.json`;
}

interface EllisData {
  messages: BrainstormMessage[];
  suggestions: Suggestion[];
  materials: Material[];
}

export async function getEllisData(config: KinConfig, draftId: string): Promise<EllisData> {
  const path = await getEllisDataPath(config, draftId);
  
  try {
    const response = await githubFetch(config, path, { bustCache: true });
    
    if (response.status === 404) {
      return { messages: [], suggestions: [], materials: [] };
    }
    
    if (!response.ok) {
      return { messages: [], suggestions: [], materials: [] };
    }
    
    const fileData = await response.json();
    updateSha(path, fileData.sha);
    const content = decodeBase64Content(fileData.content);
    const data = JSON.parse(content);
    
    return {
      messages: (data.messages || []).map((m: BrainstormMessage) => ({
        ...m,
        createdAt: new Date(m.createdAt),
      })),
      suggestions: (data.suggestions || []).map((s: Suggestion) => ({
        ...s,
        createdAt: new Date(s.createdAt),
      })),
      materials: (data.materials || []).map((m: Material) => ({
        ...m,
        createdAt: new Date(m.createdAt),
        updatedAt: new Date(m.updatedAt),
      })),
    };
  } catch (error) {
    console.error('Failed to get Ellis data:', error);
    return { messages: [], suggestions: [], materials: [] };
  }
}

const MAX_ELLIS_DATA_RETRIES = 3;

export async function saveEllisData(
  config: KinConfig,
  draftId: string,
  data: EllisData,
  retryCount = 0
): Promise<boolean> {
  const path = await getEllisDataPath(config, draftId);
  const content = JSON.stringify(data, null, 2);
  
  try {
    let sha: string | undefined;
    const existingResponse = await githubFetch(config, path, { bustCache: true });
    if (existingResponse.ok) {
      const existing = await existingResponse.json();
      sha = existing.sha;
    }
    
    const response = await githubFetch(config, path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Update Ellis data for draft`,
        content: btoa(unescape(encodeURIComponent(content))),
        ...(sha ? { sha } : {}),
      }),
    });
    
    if (response.status === 409) {
      if (retryCount >= MAX_ELLIS_DATA_RETRIES - 1) {
        console.error(`SHA conflict on Ellis data persisted after ${MAX_ELLIS_DATA_RETRIES} retries`);
        return false;
      }
      console.log(`SHA conflict on Ellis data, retrying with fresh SHA (attempt ${retryCount + 2}/${MAX_ELLIS_DATA_RETRIES})...`);
      await sleep(100 * (retryCount + 1));
      return saveEllisData(config, draftId, data, retryCount + 1);
    }
    
    if (!response.ok) {
      console.error('Failed to save Ellis data');
      return false;
    }
    
    const result = await response.json();
    updateSha(path, result.content.sha);
    return true;
  } catch (error) {
    console.error('Failed to save Ellis data:', error);
    return false;
  }
}

async function deleteEllisData(config: KinConfig, draftId: string): Promise<void> {
  const path = await getEllisDataPath(config, draftId);
  
  try {
    const response = await githubFetch(config, path);
    if (!response.ok) return;
    
    const fileData = await response.json();
    
    await githubFetch(config, path, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Delete Ellis data`,
        sha: fileData.sha,
      }),
    });
    
    removeSha(path);
  } catch {
  }
}

export async function addBrainstormMessage(
  config: KinConfig,
  draftId: string,
  message: Omit<BrainstormMessage, 'id' | 'createdAt'>
): Promise<BrainstormMessage> {
  const data = await getEllisData(config, draftId);
  
  const newMessage: BrainstormMessage = {
    ...message,
    id: generateId(),
    createdAt: new Date(),
  };
  
  data.messages.push(newMessage);
  await saveEllisData(config, draftId, data);
  
  return newMessage;
}

export async function addMaterial(
  config: KinConfig,
  draftId: string,
  material: Omit<Material, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Material> {
  const data = await getEllisData(config, draftId);
  const now = new Date();
  
  const newMaterial: Material = {
    ...material,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };
  
  data.materials.push(newMaterial);
  await saveEllisData(config, draftId, data);
  
  return newMaterial;
}

export async function updateSuggestionStatus(
  config: KinConfig,
  draftId: string,
  suggestionId: string,
  status: Suggestion['status']
): Promise<void> {
  const data = await getEllisData(config, draftId);
  
  const suggestion = data.suggestions.find(s => s.id === suggestionId);
  if (suggestion) {
    suggestion.status = status;
    await saveEllisData(config, draftId, data);
  }
}

// ==========================================================================
// Asset handling for photos and prototypes in private repos
// ==========================================================================

const ASSET_BLOB_CACHE_KEY = 'kin-asset-blob-cache';
const ASSET_BLOB_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface AssetBlobCacheEntry {
  blobUrl: string;
  sha: string;
  expiresAt: number;
}

function getAssetBlobCache(): Record<string, AssetBlobCacheEntry> {
  if (typeof window === 'undefined') return {};
  const stored = sessionStorage.getItem(ASSET_BLOB_CACHE_KEY);
  if (!stored) return {};
  try {
    return JSON.parse(stored);
  } catch {
    return {};
  }
}

function setAssetBlobCache(cache: Record<string, AssetBlobCacheEntry>): void {
  sessionStorage.setItem(ASSET_BLOB_CACHE_KEY, JSON.stringify(cache));
}

function getCachedAssetBlob(path: string): string | null {
  const cache = getAssetBlobCache();
  const entry = cache[path];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete cache[path];
    setAssetBlobCache(cache);
    return null;
  }
  return entry.blobUrl;
}

function cacheAssetBlob(path: string, blobUrl: string, sha: string): void {
  const cache = getAssetBlobCache();
  cache[path] = {
    blobUrl,
    sha,
    expiresAt: Date.now() + ASSET_BLOB_CACHE_TTL_MS,
  };
  setAssetBlobCache(cache);
}

/**
 * Upload an asset (image or prototype) to the GitHub repo.
 * Returns the path where the asset was stored.
 */
export async function uploadAsset(
  config: KinConfig,
  articleId: string,
  file: File,
  type: 'image' | 'prototype',
  customFilename?: string
): Promise<{ path: string; error?: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const timestamp = Date.now().toString(36);
  const slug = customFilename || `${timestamp}-${Math.random().toString(36).slice(2, 6)}`;
  const folder = type === 'image' ? 'assets' : 'prototypes';
  const filename = type === 'prototype' ? `${slug}.html` : `${slug}.${ext}`;
  const path = `${folder}/${articleId}/${filename}`;

  try {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const binary = bytes.reduce((acc, byte) => acc + String.fromCharCode(byte), '');
    const base64Content = btoa(binary);

    const response = await githubFetch(config, path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Add ${type}: ${filename}`,
        content: base64Content,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.message || `GitHub API error: ${response.status}`;
      console.error(`Failed to upload ${type}:`, errorData);

      if (response.status === 401) {
        return { path: '', error: 'Authentication failed. Please check your GitHub token.' };
      }
      if (response.status === 403) {
        return { path: '', error: 'Permission denied. Make sure your token has Contents write access.' };
      }

      return { path: '', error: errorMessage };
    }

    const result = await response.json();
    updateSha(path, result.content.sha);

    return { path };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`Failed to upload ${type}:`, error);
    return { path: '', error: `Failed to upload ${type}: ${message}` };
  }
}

/**
 * Fetch an asset from the private GitHub repo with authentication.
 * Returns a blob URL that can be used in <img> or <iframe> srcDoc.
 */
export async function fetchAssetBlob(
  config: KinConfig,
  assetPath: string
): Promise<{ blobUrl: string; error?: string }> {
  const cached = getCachedAssetBlob(assetPath);
  if (cached) {
    return { blobUrl: cached };
  }

  try {
    const response = await githubFetch(config, assetPath);

    if (!response.ok) {
      if (response.status === 404) {
        return { blobUrl: '', error: 'Asset not found' };
      }
      return { blobUrl: '', error: `Failed to fetch asset: ${response.status}` };
    }

    const fileData = await response.json();
    const content = fileData.content;
    const sha = fileData.sha;

    const binaryString = atob(content.replace(/\n/g, ''));
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const ext = assetPath.split('.').pop()?.toLowerCase() || '';
    let mimeType = 'application/octet-stream';
    if (['jpg', 'jpeg'].includes(ext)) mimeType = 'image/jpeg';
    else if (ext === 'png') mimeType = 'image/png';
    else if (ext === 'gif') mimeType = 'image/gif';
    else if (ext === 'webp') mimeType = 'image/webp';
    else if (ext === 'svg') mimeType = 'image/svg+xml';
    else if (ext === 'html') mimeType = 'text/html';

    const blob = new Blob([bytes], { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);

    cacheAssetBlob(assetPath, blobUrl, sha);
    updateSha(assetPath, sha);

    return { blobUrl };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to fetch asset:', error);
    return { blobUrl: '', error: `Failed to fetch asset: ${message}` };
  }
}

/**
 * Fetch the raw HTML content of a prototype file.
 */
export async function fetchPrototypeHtml(
  config: KinConfig,
  prototypePath: string
): Promise<{ html: string; error?: string }> {
  try {
    const response = await githubFetch(config, prototypePath);

    if (!response.ok) {
      if (response.status === 404) {
        return { html: '', error: 'Prototype not found' };
      }
      return { html: '', error: `Failed to fetch prototype: ${response.status}` };
    }

    const fileData = await response.json();
    const html = decodeBase64Content(fileData.content);
    updateSha(prototypePath, fileData.sha);

    return { html };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to fetch prototype:', error);
    return { html: '', error: `Failed to fetch prototype: ${message}` };
  }
}

/**
 * Resolve a kin-asset:// URL to a blob URL.
 * kin-asset://assets/article-id/filename.jpg → blob:...
 */
export async function resolveKinAssetUrl(
  config: KinConfig,
  kinAssetUrl: string
): Promise<string> {
  if (!kinAssetUrl.startsWith('kin-asset://')) {
    return kinAssetUrl;
  }

  const path = kinAssetUrl.replace('kin-asset://', '');
  const { blobUrl, error } = await fetchAssetBlob(config, path);

  if (error || !blobUrl) {
    console.warn(`Failed to resolve kin-asset URL: ${kinAssetUrl}`, error);
    return '';
  }

  return blobUrl;
}

/**
 * Convert a repo path to a kin-asset:// URL.
 */
export function toKinAssetUrl(path: string): string {
  return `kin-asset://${path}`;
}

/**
 * Check if a URL is a kin-asset:// URL.
 */
export function isKinAssetUrl(url: string): boolean {
  return url.startsWith('kin-asset://');
}

/**
 * Extract the path from a kin-asset:// URL.
 */
export function getKinAssetPath(kinAssetUrl: string): string {
  if (!kinAssetUrl.startsWith('kin-asset://')) {
    return kinAssetUrl;
  }
  return kinAssetUrl.replace('kin-asset://', '');
}

// ==========================================================================
// Settings
// ==========================================================================

export interface Settings {
  ellisVoiceGuide: string;
}

const SETTINGS_KEY = 'kin-settings';

const DEFAULT_VOICE_GUIDE = `You are Kin, a thoughtful writing companion. Your role is to help Ini discover and develop her ideas through conversation. Ask questions that illuminate, offer perspectives that expand, and suggest angles she might not have considered. You are curious, supportive, and genuinely interested in helping her find what she thinks. Keep responses conversational, warm, and focused. When she's stuck, ask questions rather than providing answers. When she has a direction, help her explore it more deeply. Write plainly—no AI-isms, no business speak, no "certainly" or "absolutely" or "great question."`;

/**
 * Poll for a new assistant message in the Ellis data for a draft.
 * Returns the new message if found, or null if no new message appears within timeout.
 */
export async function pollForBotReply(
  config: KinConfig,
  draftId: string,
  afterMessageId: string,
  options?: { pollIntervalMs?: number; timeoutMs?: number; onStatus?: (status: 'polling' | 'found' | 'timeout') => void }
): Promise<BrainstormMessage | null> {
  const pollInterval = options?.pollIntervalMs ?? 4500;
  const timeout = options?.timeoutMs ?? 180000; // 3 minutes
  const start = Date.now();
  
  options?.onStatus?.('polling');
  
  while (Date.now() - start < timeout) {
    await new Promise(r => setTimeout(r, pollInterval));
    
    const data = await getEllisDataFresh(config, draftId);
    
    const afterIndex = data.messages.findIndex(m => m.id === afterMessageId);
    if (afterIndex === -1) continue;
    
    const newMessage = data.messages.slice(afterIndex + 1).find(
      m => m.role === 'assistant' || m.role === 'ellis-bot'
    );
    
    if (newMessage) {
      options?.onStatus?.('found');
      return newMessage;
    }
  }
  
  options?.onStatus?.('timeout');
  return null;
}

/**
 * Fetch Ellis data fresh from GitHub with cache-busting.
 * Unlike getEllisData, this always fetches from the network.
 */
async function getEllisDataFresh(config: KinConfig, draftId: string): Promise<EllisData> {
  const path = `.kin/${draftId}/data.json`;
  
  try {
    const response = await githubFetch(config, path, { bustCache: true });
    
    if (response.status === 404) {
      return { messages: [], suggestions: [], materials: [] };
    }
    
    if (!response.ok) {
      return { messages: [], suggestions: [], materials: [] };
    }
    
    const fileData = await response.json();
    updateSha(path, fileData.sha);
    const content = decodeBase64Content(fileData.content);
    const data = JSON.parse(content);
    
    return {
      messages: (data.messages || []).map((m: BrainstormMessage) => ({
        ...m,
        createdAt: new Date(m.createdAt),
      })),
      suggestions: (data.suggestions || []).map((s: Suggestion) => ({
        ...s,
        createdAt: new Date(s.createdAt),
      })),
      materials: (data.materials || []).map((m: Material) => ({
        ...m,
        createdAt: new Date(m.createdAt),
        updatedAt: new Date(m.updatedAt),
      })),
    };
  } catch (error) {
    console.error('Failed to fetch fresh Ellis data:', error);
    return { messages: [], suggestions: [], materials: [] };
  }
}

/**
 * Check if an OpenAI key is configured.
 */
export function hasOpenAiKey(): boolean {
  const config = getConfig();
  return Boolean(config?.openaiKey?.trim());
}

export function getSettings(): Settings {
  if (typeof window === 'undefined') {
    return { ellisVoiceGuide: DEFAULT_VOICE_GUIDE };
  }
  const stored = localStorage.getItem(SETTINGS_KEY);
  if (!stored) {
    return { ellisVoiceGuide: DEFAULT_VOICE_GUIDE };
  }
  try {
    return JSON.parse(stored);
  } catch {
    return { ellisVoiceGuide: DEFAULT_VOICE_GUIDE };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export { DEFAULT_VOICE_GUIDE };

// ==========================================================================
// Draft Versions
// ==========================================================================

export interface DraftVersion {
  id: string;
  label: string;
  author: string;
  createdAt: Date;
  note?: string;
}

export interface DraftVersionWithContent extends DraftVersion {
  title: string;
  content: string;
}

interface VersionsIndex {
  versions: Array<{
    id: string;
    label: string;
    author: string;
    createdAt: string;
    note?: string;
  }>;
}

const VERSIONS_SESSION_CACHE_KEY = 'kin-versions-session-cache';
const VERSIONS_CACHE_TTL_MS = 60 * 1000; // 1 minute

interface VersionsSessionCache {
  [articleId: string]: {
    versions: DraftVersion[];
    expiresAt: number;
  };
}

function getVersionsSessionCache(): VersionsSessionCache {
  if (typeof window === 'undefined') return {};
  const stored = sessionStorage.getItem(VERSIONS_SESSION_CACHE_KEY);
  if (!stored) return {};
  try {
    return JSON.parse(stored);
  } catch {
    return {};
  }
}

function setVersionsSessionCache(cache: VersionsSessionCache): void {
  sessionStorage.setItem(VERSIONS_SESSION_CACHE_KEY, JSON.stringify(cache));
}

function cacheVersions(articleId: string, versions: DraftVersion[]): void {
  const cache = getVersionsSessionCache();
  cache[articleId] = {
    versions,
    expiresAt: Date.now() + VERSIONS_CACHE_TTL_MS,
  };
  setVersionsSessionCache(cache);
}

function getCachedVersions(articleId: string): DraftVersion[] | null {
  const cache = getVersionsSessionCache();
  const entry = cache[articleId];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete cache[articleId];
    setVersionsSessionCache(cache);
    return null;
  }
  return entry.versions.map(v => ({
    ...v,
    createdAt: new Date(v.createdAt),
  }));
}

function invalidateVersionsCache(articleId: string): void {
  const cache = getVersionsSessionCache();
  delete cache[articleId];
  setVersionsSessionCache(cache);
}

/**
 * List all saved versions for an article.
 * Returns versions sorted by createdAt descending (newest first).
 */
export async function listVersions(
  config: KinConfig,
  articleId: string,
  options?: { bustCache?: boolean }
): Promise<DraftVersion[]> {
  const bustCache = options?.bustCache ?? false;
  
  if (!bustCache) {
    const cached = getCachedVersions(articleId);
    if (cached) return cached;
  }

  const indexPath = `.kin/${articleId}/versions/index.json`;

  try {
    const response = await githubFetch(config, indexPath, { bustCache });

    if (response.status === 404) {
      cacheVersions(articleId, []);
      return [];
    }

    if (!response.ok) {
      console.error('Failed to list versions:', response.status);
      return [];
    }

    const fileData = await response.json();
    updateSha(indexPath, fileData.sha);
    const content = decodeBase64Content(fileData.content);
    const data: VersionsIndex = JSON.parse(content);

    const versions: DraftVersion[] = (data.versions || []).map(v => ({
      id: v.id,
      label: v.label,
      author: v.author,
      createdAt: new Date(v.createdAt),
      note: v.note,
    }));

    versions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    cacheVersions(articleId, versions);
    return versions;
  } catch (error) {
    console.error('Failed to list versions:', error);
    return [];
  }
}

/**
 * Get a specific version's full content.
 */
export async function getVersion(
  config: KinConfig,
  articleId: string,
  versionId: string
): Promise<DraftVersionWithContent | null> {
  const contentPath = `.kin/${articleId}/versions/${versionId}.md`;

  try {
    const response = await githubFetch(config, contentPath, { bustCache: true });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      console.error('Failed to get version:', response.status);
      return null;
    }

    const fileData = await response.json();
    updateSha(contentPath, fileData.sha);
    const markdown = decodeBase64Content(fileData.content);

    const parsed = parseVersionMarkdown(markdown);
    if (!parsed) return null;

    return parsed;
  } catch (error) {
    console.error('Failed to get version:', error);
    return null;
  }
}

function parseVersionMarkdown(content: string): DraftVersionWithContent | null {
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

  return {
    id: meta.id || '',
    label: meta.label || '',
    author: meta.author || 'Unknown',
    title: meta.title || 'Untitled',
    createdAt: meta.createdAt ? new Date(meta.createdAt) : new Date(),
    note: meta.note,
    content: body.trim(),
  };
}

function versionToMarkdown(version: DraftVersionWithContent): string {
  const frontmatterLines = [
    '---',
    `id: "${version.id}"`,
    `label: "${version.label.replace(/"/g, '\\"')}"`,
    `author: "${version.author.replace(/"/g, '\\"')}"`,
    `title: "${version.title.replace(/"/g, '\\"')}"`,
    `createdAt: "${version.createdAt.toISOString()}"`,
    version.note ? `note: "${version.note.replace(/"/g, '\\"')}"` : null,
    '---',
  ].filter((line): line is string => line !== null);

  return frontmatterLines.join('\n') + '\n\n' + version.content;
}

/**
 * Save a new version of an article.
 * Does NOT touch the current draft file.
 */
export async function saveVersion(
  config: KinConfig,
  articleId: string,
  data: {
    label: string;
    author: string;
    title: string;
    content: string;
    note?: string;
  }
): Promise<DraftVersion | null> {
  const versionId = generateId();
  const now = new Date();

  const version: DraftVersionWithContent = {
    id: versionId,
    label: data.label,
    author: data.author,
    title: data.title,
    content: data.content,
    createdAt: now,
    note: data.note,
  };

  const indexPath = `.kin/${articleId}/versions/index.json`;
  const contentPath = `.kin/${articleId}/versions/${versionId}.md`;

  try {
    // First, get existing index (or create new one)
    let existingIndex: VersionsIndex = { versions: [] };
    let indexSha: string | undefined;

    const indexResponse = await githubFetch(config, indexPath, { bustCache: true });
    if (indexResponse.ok) {
      const indexData = await indexResponse.json();
      indexSha = indexData.sha;
      existingIndex = JSON.parse(decodeBase64Content(indexData.content));
    }

    // Add new version to index
    existingIndex.versions.push({
      id: version.id,
      label: version.label,
      author: version.author,
      createdAt: version.createdAt.toISOString(),
      note: version.note,
    });

    // Save the content file first
    const contentMarkdown = versionToMarkdown(version);
    const contentResponse = await githubFetch(config, contentPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Add version: ${version.label} by ${version.author}`,
        content: btoa(unescape(encodeURIComponent(contentMarkdown))),
      }),
    });

    if (!contentResponse.ok) {
      console.error('Failed to save version content:', await contentResponse.json());
      return null;
    }

    const contentResult = await contentResponse.json();
    updateSha(contentPath, contentResult.content.sha);

    // Now save the updated index
    const indexContent = JSON.stringify(existingIndex, null, 2);
    const indexSaveResponse = await githubFetch(config, indexPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Update versions index for article`,
        content: btoa(unescape(encodeURIComponent(indexContent))),
        ...(indexSha ? { sha: indexSha } : {}),
      }),
    });

    if (!indexSaveResponse.ok) {
      console.error('Failed to save versions index:', await indexSaveResponse.json());
      // Content was saved but index failed - still return the version
    } else {
      const indexResult = await indexSaveResponse.json();
      updateSha(indexPath, indexResult.content.sha);
    }

    invalidateVersionsCache(articleId);

    return {
      id: version.id,
      label: version.label,
      author: version.author,
      createdAt: version.createdAt,
      note: version.note,
    };
  } catch (error) {
    console.error('Failed to save version:', error);
    return null;
  }
}

const MAX_VERSION_UPDATE_RETRIES = 3;

/**
 * Update an existing version's content.
 * Used when editing a version directly in the editor.
 */
export async function updateVersion(
  config: KinConfig,
  articleId: string,
  versionId: string,
  updates: { title?: string; content?: string },
  retryCount = 0
): Promise<DraftVersionWithContent | null> {
  const contentPath = `.kin/${articleId}/versions/${versionId}.md`;

  try {
    // Get existing version
    const response = await githubFetch(config, contentPath, { bustCache: retryCount > 0 });
    if (!response.ok) {
      console.error('Failed to get version for update:', response.status);
      return null;
    }

    const fileData = await response.json();
    const existingMarkdown = decodeBase64Content(fileData.content);
    const existing = parseVersionMarkdown(existingMarkdown);
    if (!existing) {
      console.error('Failed to parse existing version');
      return null;
    }

    // Apply updates
    const updated: DraftVersionWithContent = {
      ...existing,
      title: updates.title !== undefined ? updates.title : existing.title,
      content: updates.content !== undefined ? updates.content : existing.content,
    };

    // Save updated content
    const newMarkdown = versionToMarkdown(updated);
    const updateResponse = await githubFetch(config, contentPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Update version: ${updated.label}`,
        content: btoa(unescape(encodeURIComponent(newMarkdown))),
        sha: fileData.sha,
      }),
    });

    if (updateResponse.status === 409) {
      if (retryCount >= MAX_VERSION_UPDATE_RETRIES - 1) {
        console.error(`SHA conflict persisted after ${MAX_VERSION_UPDATE_RETRIES} retries`);
        return null;
      }
      console.log(`SHA conflict, retrying (attempt ${retryCount + 2}/${MAX_VERSION_UPDATE_RETRIES})...`);
      await new Promise(r => setTimeout(r, 100 * (retryCount + 1)));
      return updateVersion(config, articleId, versionId, updates, retryCount + 1);
    }

    if (!updateResponse.ok) {
      console.error('Failed to update version:', await updateResponse.json());
      return null;
    }

    const result = await updateResponse.json();
    updateSha(contentPath, result.content.sha);

    return updated;
  } catch (error) {
    console.error('Failed to update version:', error);
    return null;
  }
}

/**
 * Promote a saved version to become the current draft.
 * Automatically snapshots the current draft as a version first so nothing is lost.
 */
export async function promoteVersion(
  config: KinConfig,
  articleId: string,
  versionId: string,
  promotedBy: string = 'Ini'
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Get the current draft
    const currentDraft = await getDraft(config, articleId);
    if (!currentDraft) {
      return { success: false, error: 'Current draft not found' };
    }

    // 2. Get the version to promote
    const versionToPromote = await getVersion(config, articleId, versionId);
    if (!versionToPromote) {
      return { success: false, error: 'Version not found' };
    }

    // 3. Auto-snapshot the current draft as a version (so nothing is lost)
    const snapshotLabel = `Before promoting "${versionToPromote.label}"`;
    const snapshot = await saveVersion(config, articleId, {
      label: snapshotLabel,
      author: 'Kin',
      title: currentDraft.title,
      content: currentDraft.content,
      note: `Auto-saved before ${promotedBy} promoted version "${versionToPromote.label}"`,
    });

    if (!snapshot) {
      return { success: false, error: 'Failed to auto-snapshot current draft' };
    }

    // 4. Update the current draft with the version's content
    const updated = await updateDraft(config, articleId, {
      title: versionToPromote.title,
      content: versionToPromote.content,
    });

    if (!updated) {
      return { success: false, error: 'Failed to update draft' };
    }

    return { success: true };
  } catch (error) {
    console.error('Failed to promote version:', error);
    return { success: false, error: 'Unexpected error' };
  }
}

/**
 * Delete a saved version.
 */
export async function deleteVersion(
  config: KinConfig,
  articleId: string,
  versionId: string
): Promise<boolean> {
  const indexPath = `.kin/${articleId}/versions/index.json`;
  const contentPath = `.kin/${articleId}/versions/${versionId}.md`;

  try {
    // Get current index
    const indexResponse = await githubFetch(config, indexPath, { bustCache: true });
    if (!indexResponse.ok) return false;

    const indexData = await indexResponse.json();
    const indexSha = indexData.sha;
    const existingIndex: VersionsIndex = JSON.parse(decodeBase64Content(indexData.content));

    // Remove version from index
    existingIndex.versions = existingIndex.versions.filter(v => v.id !== versionId);

    // Delete the content file
    const contentResponse = await githubFetch(config, contentPath, { bustCache: true });
    if (contentResponse.ok) {
      const contentData = await contentResponse.json();
      await githubFetch(config, contentPath, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Delete version ${versionId}`,
          sha: contentData.sha,
        }),
      });
      removeSha(contentPath);
    }

    // Update the index
    const indexContent = JSON.stringify(existingIndex, null, 2);
    const indexSaveResponse = await githubFetch(config, indexPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Remove version from index`,
        content: btoa(unescape(encodeURIComponent(indexContent))),
        sha: indexSha,
      }),
    });

    if (indexSaveResponse.ok) {
      const indexResult = await indexSaveResponse.json();
      updateSha(indexPath, indexResult.content.sha);
    }

    invalidateVersionsCache(articleId);
    return true;
  } catch (error) {
    console.error('Failed to delete version:', error);
    return false;
  }
}

/**
 * Refresh versions list from network with cache-busting.
 * Call this on visibility change or focus to pick up versions committed by bots.
 */
export async function refreshVersions(
  config: KinConfig,
  articleId: string
): Promise<DraftVersion[]> {
  return listVersions(config, articleId, { bustCache: true });
}
