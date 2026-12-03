'use client';

import React, { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

function SyncInner({ onSync }: { onSync: (value: string) => void }) {
  const searchParams = useSearchParams();
  const q = searchParams?.get('search') || '';

  useEffect(() => {
    if (q) onSync(q);
  }, [q, onSync]);

  return null;
}

export function UrlSearchParamSync({ onSync }: { onSync: (value: string) => void }) {
  return (
    <Suspense fallback={null}>
      <SyncInner onSync={onSync} />
    </Suspense>
  );
}
