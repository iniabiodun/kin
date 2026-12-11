'use client';

import { X, RotateCcw, Trash2 } from 'lucide-react';
import { Scrap } from '@prisma/client';
import { IconButton } from '@/components/ui/icon-button-clean';
import { Card, CardContent } from '@/components/ui/card-clean';
import { EmptyState } from '@/components/ui/empty-state-clean';

interface ScrapsDrawerProps {
  scraps: Scrap[];
  onClose: () => void;
  onRestore: (content: string) => void;
}

export function ScrapsDrawer({ scraps, onClose, onRestore }: ScrapsDrawerProps) {
  return (
    <div className="w-64 bg-white border-r border-neutral-200 p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-medium text-neutral-900">Scraps</h3>
        <IconButton variant="ghost" size="sm" onClick={onClose} icon={<X className="w-4 h-4" />} label="Close" />
      </div>

      {scraps.length === 0 ? (
        <EmptyState
          title="No scraps yet"
          text="Set aside text from your draft to store it here"
          className="py-8"
        />
      ) : (
        <div className="space-y-2">
          {scraps.map((scrap) => (
            <Card key={scrap.id} className="group">
              <CardContent className="p-3">
                <p className="text-sm text-neutral-600 line-clamp-3 mb-2">
                  {scrap.content}
                </p>
                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => onRestore(scrap.content)}
                    className="text-xs text-neutral-500 hover:text-neutral-700 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                  <button className="text-xs text-neutral-400 hover:text-red-500 flex items-center gap-1">
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
