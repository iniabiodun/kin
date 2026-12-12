'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_STRUCTURE_VARIANT,
  parseStructureVariant,
  type StructureVariant,
} from '@/lib/editor-structure-variants';

const PARAM = '__variant';

/**
 * Reads/writes ?__variant= on the current URL without requiring a Suspense boundary.
 */
export function useStructureVariant() {
  const [value, setValue] = useState<StructureVariant>(DEFAULT_STRUCTURE_VARIANT);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setValue(parseStructureVariant(params.get(PARAM)));
    setReady(true);
  }, []);

  const setVariant = useCallback((next: StructureVariant) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next === DEFAULT_STRUCTURE_VARIANT) {
      url.searchParams.delete(PARAM);
    } else {
      url.searchParams.set(PARAM, next);
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  return { value, setVariant, ready };
}
