'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { slideNavigate } from '@/components/PageSlide';
import { motion, useSpring, useMotionValue, useTransform } from 'framer-motion';
import { Search, ChevronRight } from 'lucide-react';
import { KinNav } from './WritingDesk';
import type { Draft } from '@/lib/github-store';
import { shelfCues } from '@/lib/sounds';

interface ShelfProps {
  articles: Draft[];
}

type FilterType = 'all' | 'published' | 'drafts';

const SAMPLE_COVERS = [
  { id: 'sample-1', title: 'Leaving Figma', cover: '/assets/kin-zine-leaving-figma.png', status: 'published' as const, wordCount: 1240, date: 'Dec 2026' },
  { id: 'sample-2', title: 'In Good Company', cover: '/assets/kin-zine-in-good-company.png', status: 'published' as const, wordCount: 2100, date: 'Nov 2026' },
  { id: 'sample-3', title: 'Quiet Craft', cover: '/assets/kin-zine-quiet-craft.png', status: 'published' as const, wordCount: 1800, date: 'Oct 2026' },
  { id: 'sample-4', title: 'London Conservatory', cover: '/assets/kin-place-conservatory.png', status: 'published' as const, wordCount: 950, date: 'Sep 2026' },
  { id: 'sample-5', title: 'The Bookshop', cover: '/assets/kin-place-bookshop.png', status: 'published' as const, wordCount: 1400, date: 'Aug 2026' },
];

function formatIssueNumber(index: number): string {
  return `NO. ${String(index + 1).padStart(2, '0')}`;
}

export function Shelf({ articles }: ShelfProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0);

  const allItems = [
    ...articles.map((a, i) => ({
      id: a.id,
      title: a.title,
      cover: a.status === 'published' ? SAMPLE_COVERS[i % SAMPLE_COVERS.length]?.cover : null,
      status: a.status,
      wordCount: a.wordCount,
      date: new Date(a.updatedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      isDraft: a.status !== 'published',
    })),
    ...SAMPLE_COVERS.map((s) => ({
      id: s.id,
      title: s.title,
      cover: s.cover,
      status: s.status,
      wordCount: s.wordCount,
      date: s.date,
      isDraft: false,
    })),
  ];

  const filtered = allItems.filter((item) => {
    if (filter === 'published' && item.isDraft) return false;
    if (filter === 'drafts' && !item.isDraft) return false;
    if (search && !item.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    mouseX.set(x);
  }, [mouseX]);

  const handleCoverClick = useCallback((item: typeof allItems[0]) => {
    if (item.id.startsWith('sample-')) {
      return;
    }
    shelfCues.selectCover();
    void slideNavigate(router, `/editor/?id=${item.id}`, pathname);
  }, [router, pathname]);

  return (
    <div className="kin-shelf">
      <header className="kin-shelf__header">
        <h1 className="kin-shelf__title">In Good Company</h1>
        <p className="kin-shelf__subtitle">A collection of your thoughts, published and in progress.</p>

        <div className="kin-shelf__search">
          <Search className="kin-shelf__search-icon" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or ask Kin..."
            className="kin-shelf__search-input"
          />
          <button className="kin-shelf__search-submit">
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="kin-shelf__filters">
          {(['all', 'published', 'drafts'] as FilterType[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`kin-shelf__filter ${filter === f ? 'is-active' : ''}`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </header>

      <div
        ref={containerRef}
        className="kin-shelf__covers"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredIndex(null)}
      >
        {filtered.map((item, index) => (
          <ShelfCover
            key={item.id}
            item={item}
            index={index}
            total={filtered.length}
            isHovered={hoveredIndex === index}
            hoveredIndex={hoveredIndex}
            mouseX={mouseX}
            onHover={() => setHoveredIndex(index)}
            onClick={() => handleCoverClick(item)}
          />
        ))}
      </div>

      <KinNav current="shelf" />
    </div>
  );
}

interface ShelfCoverProps {
  item: {
    id: string;
    title: string;
    cover: string | null;
    status: string;
    wordCount: number;
    date: string;
    isDraft: boolean;
  };
  index: number;
  total: number;
  isHovered: boolean;
  hoveredIndex: number | null;
  mouseX: ReturnType<typeof useMotionValue<number>>;
  onHover: () => void;
  onClick: () => void;
}

function ShelfCover({
  item,
  index,
  total,
  isHovered,
  hoveredIndex,
  mouseX,
  onHover,
  onClick,
}: ShelfCoverProps) {
  const centerOffset = index - (total - 1) / 2;
  const baseX = centerOffset * 100;
  const baseRotation = centerOffset * 4;

  const springConfig = { stiffness: 400, damping: 30 };
  
  const x = useSpring(baseX, springConfig);
  const rotation = useSpring(baseRotation, springConfig);
  const scale = useSpring(1, springConfig);
  const y = useSpring(0, springConfig);
  const zIndex = useSpring(total - Math.abs(centerOffset), { stiffness: 1000, damping: 100 });

  useEffect(() => {
    if (isHovered) {
      x.set(baseX);
      rotation.set(0);
      scale.set(1.08);
      y.set(-20);
      zIndex.set(100);
    } else if (hoveredIndex !== null) {
      const distance = index - hoveredIndex;
      const push = distance > 0 ? 30 : distance < 0 ? -30 : 0;
      const extraRotation = distance > 0 ? 6 : distance < 0 ? -6 : 0;
      x.set(baseX + push * Math.min(2, Math.abs(distance)));
      rotation.set(baseRotation + extraRotation);
      scale.set(1);
      y.set(0);
      zIndex.set(total - Math.abs(centerOffset));
    } else {
      x.set(baseX);
      rotation.set(baseRotation);
      scale.set(1);
      y.set(0);
      zIndex.set(total - Math.abs(centerOffset));
    }
  }, [isHovered, hoveredIndex, index, baseX, baseRotation, centerOffset, total, x, rotation, scale, y, zIndex]);

  return (
    <motion.div
      className={`kin-shelf__cover ${item.isDraft ? 'kin-shelf__cover--draft' : ''} ${isHovered ? 'is-hovered' : ''}`}
      style={{
        x,
        rotate: rotation,
        scale,
        y,
        zIndex,
      }}
      onMouseEnter={onHover}
      onClick={onClick}
    >
      {item.cover ? (
        <img src={item.cover} alt={item.title} />
      ) : (
        <div className="kin-shelf__cover-draft-inner">
          <span style={{ 
            fontFamily: 'var(--font-serif)', 
            fontSize: '14px', 
            color: 'var(--kin-ink-soft)',
            padding: '16px',
            textAlign: 'center',
          }}>
            {item.title}
          </span>
        </div>
      )}
      <div className="kin-shelf__cover-meta">
        <div className="kin-shelf__cover-info">
          {formatIssueNumber(index)} · {item.title.toUpperCase()}
          <br />
          {item.wordCount.toLocaleString()} WORDS · {item.date.toUpperCase()}
        </div>
      </div>
    </motion.div>
  );
}
