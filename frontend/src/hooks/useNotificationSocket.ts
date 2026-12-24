'use client';

import { useEffect, useRef } from 'react';
import { createAuthenticatedSocket } from '@/lib/socketClient';

/**
 * Subscribes the current authenticated user to real-time `notification:new`
 * events pushed over Socket.IO without background HTTP polling.
 */
export function useNotificationSocket(onNotification: (incoming: any) => void) {
  const callbackRef = useRef(onNotification);
  callbackRef.current = onNotification;

  useEffect(() => {
    const socket = createAuthenticatedSocket();
    socket.on('notification:new', (incoming: any) => {
      if (incoming?.id) {
        callbackRef.current(incoming);
      }
    });
    return () => {
      socket.disconnect();
    };
  }, []);
}
