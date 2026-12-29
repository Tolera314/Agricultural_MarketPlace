'use client';

import React, { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

function SyncInner({
  onSync,
  paramName = 'search',
  syncEmpty = false,
}: {
  onSync: (value: string) => void;
  paramName?: string;
  syncEmpty?: boolean;
}) {
  const searchParams = useSearchParams();
  const val = searchParams?.get(paramName) || '';

  useEffect(() => {
    if (val || syncEmpty) onSync(val);
  }, [val, syncEmpty, onSync]);

  return null;
}

export function UrlSearchParamSync({
  onSync,
  paramName = 'search',
  syncEmpty = false,
}: {
  onSync: (value: string) => void;
  paramName?: string;
  syncEmpty?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <SyncInner onSync={onSync} paramName={paramName} syncEmpty={syncEmpty} />
    </Suspense>
  );
}
