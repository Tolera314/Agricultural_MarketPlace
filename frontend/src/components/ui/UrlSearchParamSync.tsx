'use client';

import React, { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

function SyncInner({
  onSync,
  paramName = 'search',
}: {
  onSync: (value: string) => void;
  paramName?: string;
}) {
  const searchParams = useSearchParams();
  const val = searchParams?.get(paramName) || '';

  useEffect(() => {
    if (val) onSync(val);
  }, [val, onSync]);

  return null;
}

export function UrlSearchParamSync({
  onSync,
  paramName = 'search',
}: {
  onSync: (value: string) => void;
  paramName?: string;
}) {
  return (
    <Suspense fallback={null}>
      <SyncInner onSync={onSync} paramName={paramName} />
    </Suspense>
  );
}
