/**
 * Custom TipTap extensions for Kin
 * - KinImage: Images with kin-asset:// URI support for private repos
 * - KinPrototype: Interactive prototype embeds
 */

import { Node, mergeAttributes } from '@tiptap/core';

/**
 * KinImage Extension
 * 
 * Renders images with kin-asset:// URLs that resolve via authenticated GitHub API.
 * Supports:
 * - kin-asset://assets/<article-id>/<filename> for private repo images
 * - Standard https:// URLs for external images
 * - Optional caption via data-caption attribute
 * 
 * HTML output:
 * <figure data-kin-image data-src="kin-asset://assets/abc123/photo.jpg">
 *   <img src="" alt="..." />
 *   <figcaption>Optional caption</figcaption>
 * </figure>
 */
export const KinImage = Node.create({
  name: 'kinImage',

  group: 'block',

  atom: true,

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => {
          const dataSrc = element.getAttribute('data-src');
          if (dataSrc) return dataSrc;
          const img = element.querySelector('img');
          return img?.getAttribute('data-kin-src') || img?.getAttribute('src') || null;
        },
        renderHTML: (attributes) => ({
          'data-src': attributes.src,
        }),
      },
      alt: {
        default: '',
        parseHTML: (element) => {
          const img = element.querySelector('img');
          return img?.getAttribute('alt') || '';
        },
      },
      caption: {
        default: '',
        parseHTML: (element) => {
          const figcaption = element.querySelector('figcaption');
          return figcaption?.textContent || '';
        },
      },
      resolvedSrc: {
        default: null,
        rendered: false,
      },
      loading: {
        default: false,
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-kin-image]',
      },
      {
        tag: 'img[data-kin-src]',
        getAttrs: (node) => {
          const element = node as HTMLElement;
          return {
            src: element.getAttribute('data-kin-src'),
            alt: element.getAttribute('alt') || '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { src, alt, caption, resolvedSrc, loading, ...rest } = HTMLAttributes;
    
    const figureAttrs = mergeAttributes(rest, {
      'data-kin-image': '',
      'data-src': src,
    });

    const imgAttrs: Record<string, string> = {
      alt: alt || '',
    };

    if (src && !src.startsWith('kin-asset://')) {
      imgAttrs.src = src;
    } else {
      imgAttrs['data-kin-src'] = src;
    }

    const children: (string | (string | Record<string, string>)[])[] = [['img', imgAttrs]];
    
    if (caption) {
      children.push(['figcaption', {}, caption]);
    }

    return ['figure', figureAttrs, ...children];
  },

  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const dom = document.createElement('figure');
      dom.setAttribute('data-kin-image', '');
      dom.className = 'kin-image';

      const imgContainer = document.createElement('div');
      imgContainer.className = 'kin-image__container';

      const img = document.createElement('img');
      img.alt = node.attrs.alt || '';
      img.className = 'kin-image__img';

      const skeleton = document.createElement('div');
      skeleton.className = 'kin-image__skeleton';

      imgContainer.appendChild(skeleton);
      imgContainer.appendChild(img);
      dom.appendChild(imgContainer);

      if (node.attrs.caption) {
        const figcaption = document.createElement('figcaption');
        figcaption.className = 'kin-image__caption';
        figcaption.textContent = node.attrs.caption;
        dom.appendChild(figcaption);
      }

      const src = node.attrs.src;
      if (src) {
        if (src.startsWith('kin-asset://')) {
          dom.setAttribute('data-loading', 'true');
          img.style.opacity = '0';
          
          const event = new CustomEvent('kin-resolve-asset', {
            detail: { src, callback: (resolvedUrl: string) => {
              if (resolvedUrl) {
                img.src = resolvedUrl;
                img.onload = () => {
                  dom.removeAttribute('data-loading');
                  skeleton.style.display = 'none';
                  img.style.opacity = '1';
                };
                img.onerror = () => {
                  dom.setAttribute('data-error', 'true');
                  skeleton.style.display = 'none';
                };
              } else {
                dom.setAttribute('data-error', 'true');
                skeleton.style.display = 'none';
              }
            }},
            bubbles: true,
          });
          setTimeout(() => dom.dispatchEvent(event), 0);
        } else {
          skeleton.style.display = 'none';
          img.src = src;
          img.style.opacity = '1';
        }
      }

      return {
        dom,
        contentDOM: null,
        update: (updatedNode) => {
          if (updatedNode.type.name !== 'kinImage') return false;
          return true;
        },
      };
    };
  },
});

/**
 * KinPrototype Extension
 * 
 * Embeds interactive prototypes in a sandboxed iframe.
 * Supports:
 * - kin-asset://prototypes/<article-id>/<slug>.html for uploaded HTML files
 * - https:// URLs for external prototypes (Figma, CodeSandbox, etc.)
 * 
 * HTML output:
 * <div data-kin-prototype 
 *      data-src="kin-asset://prototypes/abc123/demo.html"
 *      data-title="My Prototype"
 *      data-caption="Optional caption"
 *      data-height="400">
 * </div>
 */
export const KinPrototype = Node.create({
  name: 'kinPrototype',

  group: 'block',

  atom: true,

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-src'),
        renderHTML: (attributes) => ({
          'data-src': attributes.src,
        }),
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-title') || '',
        renderHTML: (attributes) => ({
          'data-title': attributes.title,
        }),
      },
      caption: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-caption') || '',
        renderHTML: (attributes) => ({
          'data-caption': attributes.caption,
        }),
      },
      height: {
        default: 400,
        parseHTML: (element) => parseInt(element.getAttribute('data-height') || '400', 10),
        renderHTML: (attributes) => ({
          'data-height': attributes.height,
        }),
      },
      htmlContent: {
        default: null,
        rendered: false,
      },
      loading: {
        default: false,
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-kin-prototype]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { src, title, caption, height, htmlContent, loading, ...rest } = HTMLAttributes;
    
    return ['div', mergeAttributes(rest, {
      'data-kin-prototype': '',
      'data-src': src,
      'data-title': title,
      'data-caption': caption,
      'data-height': height,
    })];
  },

  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const dom = document.createElement('div');
      dom.setAttribute('data-kin-prototype', '');
      dom.className = 'kin-prototype';

      const header = document.createElement('div');
      header.className = 'kin-prototype__header';

      const titleEl = document.createElement('span');
      titleEl.className = 'kin-prototype__title';
      titleEl.textContent = node.attrs.title || 'Prototype';
      header.appendChild(titleEl);

      const controls = document.createElement('div');
      controls.className = 'kin-prototype__controls';

      const reloadBtn = document.createElement('button');
      reloadBtn.type = 'button';
      reloadBtn.className = 'kin-prototype__btn';
      reloadBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>';
      reloadBtn.title = 'Reload prototype';
      controls.appendChild(reloadBtn);

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'kin-prototype__btn';
      expandBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
      expandBtn.title = 'Open in new tab';
      controls.appendChild(expandBtn);

      header.appendChild(controls);
      dom.appendChild(header);

      const iframeContainer = document.createElement('div');
      iframeContainer.className = 'kin-prototype__container';
      iframeContainer.style.height = `${node.attrs.height || 400}px`;

      const skeleton = document.createElement('div');
      skeleton.className = 'kin-prototype__skeleton';
      iframeContainer.appendChild(skeleton);

      const iframe = document.createElement('iframe');
      iframe.className = 'kin-prototype__iframe';
      iframe.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-popups');
      iframe.style.opacity = '0';
      iframeContainer.appendChild(iframe);

      dom.appendChild(iframeContainer);

      if (node.attrs.caption) {
        const captionEl = document.createElement('div');
        captionEl.className = 'kin-prototype__caption';
        captionEl.textContent = node.attrs.caption;
        dom.appendChild(captionEl);
      }

      const src = node.attrs.src;
      
      const loadIframe = (content: string | null, url: string | null) => {
        skeleton.style.display = 'none';
        iframe.style.opacity = '1';
        
        if (content) {
          iframe.srcdoc = content;
        } else if (url) {
          iframe.src = url;
        }
      };

      reloadBtn.onclick = () => {
        if (src?.startsWith('kin-asset://')) {
          const event = new CustomEvent('kin-resolve-prototype', {
            detail: { src, callback: (html: string) => {
              if (html) {
                loadIframe(html, null);
              }
            }},
            bubbles: true,
          });
          dom.dispatchEvent(event);
        } else if (src) {
          iframe.src = src;
        }
      };

      expandBtn.onclick = () => {
        if (src && !src.startsWith('kin-asset://')) {
          window.open(src, '_blank');
        } else if (iframe.srcdoc) {
          const blob = new Blob([iframe.srcdoc], { type: 'text/html' });
          const url = URL.createObjectURL(blob);
          window.open(url, '_blank');
        }
      };

      if (src) {
        if (src.startsWith('kin-asset://')) {
          dom.setAttribute('data-loading', 'true');
          
          const event = new CustomEvent('kin-resolve-prototype', {
            detail: { src, callback: (html: string) => {
              dom.removeAttribute('data-loading');
              if (html) {
                loadIframe(html, null);
              } else {
                dom.setAttribute('data-error', 'true');
                skeleton.style.display = 'none';
              }
            }},
            bubbles: true,
          });
          setTimeout(() => dom.dispatchEvent(event), 0);
        } else {
          loadIframe(null, src);
        }
      }

      return {
        dom,
        contentDOM: null,
        update: (updatedNode) => {
          if (updatedNode.type.name !== 'kinPrototype') return false;
          return true;
        },
      };
    };
  },
});
