'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/*
 * Page side-by-side (transitions.dev 08) between Drafts (/) and the editor (/editor/...).
 * Drafts is page 1 and leaves to the left; the editor is page 2 and leaves to the right.
 * The outgoing page slides and blurs away before the route changes, then the incoming page
 * slides in from its own side. Other routes, and the first load, don't animate.
 */

type Dir = 'forward' | 'back';

const EXIT_MS = 250;
const ENTER_MS = 250;

function pageOf(path: string): '1' | '2' | null {
  if (path === '/') return '1';
  if (path.startsWith('/editor/')) return '2';
  return null;
}

function dirFor(from: string, to: string): Dir | null {
  const a = pageOf(from);
  const b = pageOf(to.split('?')[0]);
  if (!a || !b || a === b) return null;
  return a === '1' ? 'forward' : 'back';
}

let pendingEnter: Dir | null = null;
let exitRunner: ((dir: Dir) => Promise<void>) | null = null;

/** Navigate between Drafts and the editor with the page slide. Falls back to a plain push elsewhere. */
export async function slideNavigate(
  router: { push: (href: string) => void },
  href: string,
  from: string,
) {
  const dir = dirFor(from, href);
  if (dir && exitRunner) {
    await exitRunner(dir);
    pendingEnter = dir;
  }
  router.push(href);
}

export function PageSlide({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const pathRef = useRef(pathname);
  const prevPath = useRef(pathname);
  const [phase, setPhase] = useState<'idle' | 'exit' | 'enter-start' | 'enter'>('idle');
  const [dir, setDir] = useState<Dir>('forward');
  pathRef.current = pathname;

  const reduced = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Outgoing half: slide the current page away, resolve when it has gone
  useEffect(() => {
    exitRunner = (d: Dir) =>
      new Promise<void>(resolve => {
        if (reduced()) return resolve();
        setDir(d);
        setPhase('exit');
        window.setTimeout(resolve, EXIT_MS);
      });
    return () => {
      exitRunner = null;
    };
  }, []);

  // Incoming half: once the new route has rendered, slide it in from its side
  useLayoutEffect(() => {
    if (prevPath.current === pathname) return;
    const from = prevPath.current;
    prevPath.current = pathname;
    const d = pendingEnter ?? dirFor(from, pathname);
    pendingEnter = null;
    if (!d || reduced()) {
      setPhase('idle');
      return;
    }
    setDir(d);
    setPhase('enter-start');
    // The wrapper is still at the outgoing page's offset. Snap it to the incoming page's side
    // before paint, cancelling any transition left over from the exit, so it slides in from its own side.
    const el = ref.current;
    if (el) {
      el.getAnimations().forEach(a => a.cancel());
      el.style.transition = 'none';
      el.style.transform = `translateX(${pageOf(pathname) === '1' ? '-' : ''}${getComputedStyle(el).getPropertyValue('--page-slide-distance').trim() || '8px'})`;
      el.style.opacity = '0';
      void el.offsetWidth;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      void ref.current?.offsetWidth;
      raf2 = requestAnimationFrame(() => {
        if (el) {
          el.style.transition = '';
          el.style.transform = '';
          el.style.opacity = '';
        }
        setPhase('enter');
      });
    });
    const done = window.setTimeout(() => setPhase('idle'), ENTER_MS + 80);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(done);
    };
  }, [pathname]);

  // Links between the two pages (the editor's "Drafts" breadcrumb) leave through the slide too
  const onClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== window.location.origin) return;
      const href = a.pathname + a.search;
      if (!dirFor(pathRef.current, href)) return;
      e.preventDefault();
      void slideNavigate(router, href, pathRef.current);
    },
    [router],
  );

  const page = pageOf(pathname);
  return (
    <div
      ref={ref}
      className="kin-page"
      data-page={page ?? undefined}
      data-dir={dir}
      data-phase={phase}
      onClickCapture={onClick}
    >
      {children}
    </div>
  );
}
