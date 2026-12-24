'use client';

import { io, type Socket } from 'socket.io-client';
import { getApiBaseUrl } from './apiConfig';
import { getAccessToken } from './auth';

/**
 * Creates a configured Socket.IO client using live access tokens and
 * cookie credentials with bounded exponential backoff reconnection.
 */
export function createAuthenticatedSocket(): Socket {
  return io(getApiBaseUrl(), {
    auth: (cb) => {
      const token = getAccessToken();
      cb(token ? { token } : {});
    },
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 30000,
    timeout: 12000,
  });
}
