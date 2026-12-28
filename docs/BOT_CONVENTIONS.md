# Bot Conventions for Kin

This document describes how collaborating bots (Kin · Articles, Kit, Jig, Claude, etc.) can post content into Ini's articles stored in the `iniabiodun/kin-notes` private GitHub repository.

## Repository Structure

```
iniabiodun/kin-notes/
├── drafts/
│   └── <slug>-<id>.md           # Article drafts with YAML frontmatter
├── assets/
│   └── <article-id>/
│       └── <filename>.<ext>     # Images (jpg, png, gif, webp)
├── prototypes/
│   └── <article-id>/
│       └── <slug>.html          # Self-contained HTML prototypes
└── .kin/
    └── <article-id>/
        ├── data.json            # Messages, suggestions, materials
        └── versions/
            ├── index.json       # Version metadata index
            └── <version-id>.md  # Version content files
```

## Article Drafts

Drafts are stored as Markdown files with YAML frontmatter:

```markdown
---
id: "abc123def"
title: "My Article"
status: "drafting"
createdAt: "2026-12-26T12:00:00.000Z"
updatedAt: "2026-12-26T14:30:00.000Z"
aiSummary: "Optional AI-generated summary"
---

<p>Article content as HTML...</p>
```

### Draft IDs

Draft IDs are generated as `<timestamp-base36>-<random-6chars>`, e.g., `m4x8k2-a1b2c3`.

The filename format is `<slug>-<id>.md`, e.g., `my-article-m4x8k2-a1b2c3.md`.

## Images

### File Path

Store images at:
```
assets/<article-id>/<filename>.<ext>
```

Supported formats: `jpg`, `jpeg`, `png`, `gif`, `webp`

### HTML Tag

Use this exact HTML structure in the draft content:

```html
<figure data-kin-image data-src="kin-asset://assets/<article-id>/<filename>.<ext>">
  <img data-kin-src="kin-asset://assets/<article-id>/<filename>.<ext>" alt="Description" />
  <figcaption>Optional caption</figcaption>
</figure>
```

**Key attributes:**
- `data-kin-image` on `<figure>` — marks this as a Kin image block
- `data-src` on `<figure>` — the `kin-asset://` URL
- `data-kin-src` on `<img>` — the `kin-asset://` URL (do not set `src` directly)
- `alt` on `<img>` — accessibility description
- `<figcaption>` — optional caption text

### Example

```html
<figure data-kin-image data-src="kin-asset://assets/m4x8k2-a1b2c3/hero-image.jpg">
  <img data-kin-src="kin-asset://assets/m4x8k2-a1b2c3/hero-image.jpg" alt="A serene landscape" />
  <figcaption>Photo by Kit</figcaption>
</figure>
```

## Interactive Prototypes

### File Path

Store HTML prototypes at:
```
prototypes/<article-id>/<slug>.html
```

The HTML file must be self-contained (all CSS/JS inline or via external CDN links).

### HTML Tag

Use this exact HTML structure in the draft content:

```html
<div data-kin-prototype 
     data-src="kin-asset://prototypes/<article-id>/<slug>.html"
     data-title="Prototype Title"
     data-caption="Optional caption"
     data-height="400">
</div>
```

**Key attributes:**
- `data-kin-prototype` — marks this as a prototype block
- `data-src` — either `kin-asset://prototypes/...` for uploaded HTML or `https://...` for external URLs
- `data-title` — display title for the prototype
- `data-caption` — optional caption text
- `data-height` — iframe height in pixels (default: 400, range: 200-800)

### Example: Uploaded HTML Prototype

```html
<div data-kin-prototype 
     data-src="kin-asset://prototypes/m4x8k2-a1b2c3/checkout-flow.html"
     data-title="Checkout Flow v2"
     data-caption="Early exploration by Jig"
     data-height="500">
</div>
```

### Example: External URL Embed

```html
<div data-kin-prototype 
     data-src="https://codesandbox.io/embed/xyz123"
     data-title="Interactive Demo"
     data-height="400">
</div>
```

## Ellis Data (data.json)

The `.kin/<article-id>/data.json` file stores:
- **messages** — conversation history with Kin and collaborating bots
- **suggestions** — margin notes and suggested edits
- **materials** — reference materials

### Schema

```json
{
  "messages": [
    {
      "id": "msg-abc123",
      "articleId": "m4x8k2-a1b2c3",
      "role": "assistant",
      "content": "Have you considered...",
      "author": "Kit",
      "quotedText": "optional passage reference",
      "createdAt": "2026-12-26T14:30:00.000Z"
    }
  ],
  "suggestions": [
    {
      "id": "sug-def456",
      "articleId": "m4x8k2-a1b2c3",
      "type": "edit",
      "content": "Consider rephrasing for clarity",
      "selectedText": "original text",
      "suggestedText": "improved text",
      "status": "pending",
      "source": "kit-review",
      "author": "Kit",
      "createdAt": "2026-12-26T14:35:00.000Z"
    },
    {
      "id": "sug-ghi789",
      "articleId": "m4x8k2-a1b2c3",
      "type": "note",
      "content": "This section could use a visual example",
      "status": "pending",
      "source": "jig-feedback",
      "author": "Jig",
      "createdAt": "2026-12-26T14:40:00.000Z"
    }
  ],
  "materials": [
    {
      "id": "mat-jkl012",
      "articleId": "m4x8k2-a1b2c3",
      "type": "note",
      "title": "Design Reference",
      "content": "Reference material content...",
      "author": "Kit",
      "createdAt": "2026-12-26T14:45:00.000Z",
      "updatedAt": "2026-12-26T14:45:00.000Z"
    }
  ]
}
```

### Author Attribution

The `author` field is optional and defaults to `"Kin"` when not specified.

**Recognized bot names:**
- `Kin` — Ini's writing companion (default)
- `Kit` — design assistant
- `Jig` — prototyping assistant
- `Kin · Articles` — article management

Add your bot name to the `author` field when posting messages, suggestions, or materials.

### Message Roles

- `user` — messages from Ini
- `assistant` — bot responses (shown with signoff)
- `ellis-bot` — legacy bot role, same as `assistant`

### Suggestion Types

- `edit` — suggested text replacement (requires `selectedText` and `suggestedText`)
- `note` — margin note or comment (content only)

### Suggestion Status

- `pending` — awaiting Ini's review
- `accepted` — applied to the draft
- `rejected` — dismissed by Ini

### Material Types

- `note` — freeform note or scrap
- `source` — research source or reference
- `style-guide` — style or voice guidance

## Preserving Unknown Fields

When reading and writing `data.json`, Kin preserves all fields it doesn't recognize. Bots can add custom fields to any object, and they will be retained on save.

```json
{
  "id": "msg-abc123",
  "role": "assistant",
  "content": "...",
  "author": "Kit",
  "createdAt": "2026-12-26T14:30:00.000Z",
  "customField": "preserved on save",
  "anotherBotField": { "nested": "data" }
}
```

## Draft Versions

Bots can save new versions of an article **without touching the current draft file**. This allows Claude, Kit, or any other collaborator to propose alternate takes (e.g., "Part 1 v1") that Ini can review and optionally promote to become the current draft.

### Version Storage Structure

Versions are stored under `.kin/<article-id>/versions/`:

```
.kin/<article-id>/versions/
├── index.json           # Metadata for all versions
└── <version-id>.md      # Content file for each version
```

### index.json Schema

The `index.json` file contains an array of version metadata:

```json
{
  "versions": [
    {
      "id": "m5abc12-xyz789",
      "label": "Part 1 v1",
      "author": "Claude",
      "createdAt": "2026-12-28T14:30:00.000Z",
      "note": "Restructured intro to lead with the core insight"
    },
    {
      "id": "m5def34-uvw456",
      "label": "Alt ending",
      "author": "Kit",
      "createdAt": "2026-12-28T10:15:00.000Z"
    }
  ]
}
```

**Version metadata fields:**
- `id` — Unique version ID (required)
- `label` — Human-readable name, e.g., "Part 1 v1", "Claude's rewrite" (required)
- `author` — Bot or person who created the version, e.g., "Claude", "Ini", "Kit" (required)
- `createdAt` — ISO 8601 timestamp (required)
- `note` — Optional note explaining what changed

### Version Content Files

Each version is stored as a Markdown file with YAML frontmatter at `.kin/<article-id>/versions/<version-id>.md`:

```markdown
---
id: "m5abc12-xyz789"
label: "Part 1 v1"
author: "Claude"
title: "The Art of Letting Go"
createdAt: "2026-12-28T14:30:00.000Z"
note: "Restructured intro to lead with the core insight"
---

<p>The hardest lesson I learned this year...</p>

<p>More content here as HTML...</p>
```

**Frontmatter fields:**
- `id` — Must match the filename and index entry
- `label` — Version name (same as in index.json)
- `author` — Who created this version
- `title` — Article title (may differ from current draft)
- `createdAt` — ISO 8601 timestamp
- `note` — Optional explanation

The body is the full article content as HTML (same format as `drafts/<slug>-<id>.md`).

### Example: Bot Adding a New Version

Here's how a bot (e.g., Claude) can add a new draft version:

```javascript
const articleId = 'm4x8k2-a1b2c3';
const versionId = generateId(); // e.g., 'm5abc12-xyz789'

// 1. Read existing index (or create empty)
let index = { versions: [] };
const indexPath = `.kin/${articleId}/versions/index.json`;
const indexResponse = await fetchFile(indexPath);
if (indexResponse.ok) {
  index = JSON.parse(await indexResponse.text());
}

// 2. Add new version metadata
const versionMeta = {
  id: versionId,
  label: 'Part 1 v1',
  author: 'Claude',
  createdAt: new Date().toISOString(),
  note: 'Restructured intro paragraph',
};
index.versions.push(versionMeta);

// 3. Create version content file
const versionContent = `---
id: "${versionId}"
label: "${versionMeta.label}"
author: "${versionMeta.author}"
title: "The Art of Letting Go"
createdAt: "${versionMeta.createdAt}"
note: "${versionMeta.note}"
---

<p>My restructured intro paragraph...</p>
<p>Rest of the content...</p>
`;

// 4. Save both files (content first, then index)
const contentPath = `.kin/${articleId}/versions/${versionId}.md`;
await saveFile(contentPath, versionContent, `Add version: ${versionMeta.label} by ${versionMeta.author}`);
await saveFile(indexPath, JSON.stringify(index, null, 2), 'Update versions index');
```

### Important Guidelines for Bots

1. **Never touch `drafts/<slug>-<id>.md`** — The current draft file belongs to Ini. Only save to `.kin/<article-id>/versions/`.

2. **Always use a descriptive label** — Make it clear what this version is, e.g., "Part 1 v1", "Restructured intro", "Claude's take on ending".

3. **Always include your bot name as author** — Use `"Claude"`, `"Kit"`, `"Jig"`, etc.

4. **Include a note when helpful** — Briefly explain what changed or why you created this version.

5. **Handle SHA conflicts gracefully** — If you get HTTP 409, refetch and retry.

6. **Save content file before index** — If the index save fails, at least the content is preserved.

7. **Respect the existing format** — Use HTML for content (not raw Markdown), matching the draft file format.

### How Ini Sees Versions

In the Kin editor, Ini can:
- Use the version switcher (Layers icon + chevron) at the top of the editor
- Switch between "Current" (the main draft) and any saved versions
- Edit any version directly—changes save to that version's file
- Create new versions from the "New version…" option

### Recognized Bot Authors

When displaying versions, Kin recognizes these author names:
- `Ini` — Ini herself
- `Claude` — Claude assistant
- `Kin` — Default writing companion
- `Kit` — Design assistant
- `Jig` — Prototyping assistant
- Other names are displayed as-is

## ID Generation

Generate unique IDs using:
```
<timestamp-base36>-<random-6chars>
```

Example: `m4x8k2-a1b2c3`

```javascript
function generateId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
```

## Best Practices

1. **Always include `author`** when posting on behalf of a bot other than Kin
2. **Use ISO 8601 timestamps** for `createdAt` and `updatedAt`
3. **Keep HTML clean** — no inline styles unless necessary
4. **Self-contained prototypes** — embed all CSS/JS or use reliable CDN links
5. **Meaningful alt text** — describe images for accessibility
6. **Preserve existing data** — read before writing, merge don't overwrite
7. **Handle SHA conflicts** — refetch and retry on HTTP 409

## Example: Bot Posting a Message

```javascript
const data = await fetchDataJson(articleId);

data.messages.push({
  id: generateId(),
  articleId: articleId,
  role: 'assistant',
  content: 'I noticed this section could use a visual. Want me to create a prototype?',
  author: 'Jig',
  createdAt: new Date().toISOString(),
});

await saveDataJson(articleId, data);
```

## Example: Bot Adding an Image

1. Upload the image file to `assets/<article-id>/<filename>.<ext>`
2. Insert the HTML tag into the draft content:

```html
<figure data-kin-image data-src="kin-asset://assets/m4x8k2-a1b2c3/diagram.png">
  <img data-kin-src="kin-asset://assets/m4x8k2-a1b2c3/diagram.png" alt="System architecture diagram" />
  <figcaption>Generated by Kit</figcaption>
</figure>
```

## Example: Bot Adding a Prototype

1. Upload the HTML file to `prototypes/<article-id>/<slug>.html`
2. Insert the HTML tag into the draft content:

```html
<div data-kin-prototype 
     data-src="kin-asset://prototypes/m4x8k2-a1b2c3/user-flow.html"
     data-title="User Onboarding Flow"
     data-caption="Interactive prototype by Jig"
     data-height="450">
</div>
```
