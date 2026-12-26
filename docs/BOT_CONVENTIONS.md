# Bot Conventions for Kin

This document describes how collaborating bots (Kin · Articles, Kit, Jig, etc.) can post content into Ini's articles stored in the `iniabiodun/kin-notes` private GitHub repository.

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
        └── data.json            # Messages, suggestions, materials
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
