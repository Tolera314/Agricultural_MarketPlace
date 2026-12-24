import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from './AuthContext';
import { buyerApi } from '../services/buyerApi';
import { unwrapResponse } from '../utils/format';

export interface CartItem {
  listingId: string;
  name: string;
  unitPrice: number;
  unit?: string;
  imageUrl?: string | null;
  farmerName?: string;
  quantity: number;
}

interface CartContextValue {
  items: CartItem[];
  count: number;
  subtotal: number;
  syncing: boolean;
  warnings: string[];
  dismissWarnings: () => void;
  addItem: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
  updateQty: (listingId: string, quantity: number) => void;
  removeItem: (listingId: string) => void;
  clear: () => void;
}

const CART_KEY = 'agrimarket_cart';
const CartContext = createContext<CartContextValue | null>(null);

function isValidCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<CartItem>;
  return (
    typeof c.listingId === 'string' &&
    c.listingId.length > 0 &&
    typeof c.name === 'string' &&
    typeof c.unitPrice === 'number' &&
    Number.isFinite(c.unitPrice) &&
    c.unitPrice >= 0 &&
    typeof c.quantity === 'number' &&
    Number.isFinite(c.quantity) &&
    c.quantity > 0
  );
}

function mapServerCartRow(row: Record<string, unknown>): CartItem | null {
  const listingId = typeof row.listingId === 'string' ? row.listingId : typeof row.id === 'string' ? row.id : '';
  if (!listingId) return null;
  const unitPrice = Number(row.pricePerUnit ?? row.price ?? 0);
  const quantity = Number(row.quantity ?? 1);
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(quantity) || quantity <= 0) return null;
  return {
    listingId,
    name: typeof row.name === 'string' ? row.name : 'Produce Item',
    unitPrice,
    unit: typeof row.unit === 'string' ? row.unit : 'kg',
    imageUrl: typeof row.imageUrl === 'string' ? row.imageUrl : null,
    farmerName:
      typeof row.farmName === 'string'
        ? row.farmName
        : typeof row.farmerName === 'string'
        ? row.farmerName
        : undefined,
    quantity,
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  const lastSyncedUserIdRef = useRef<string | null>(null);
  const itemsRef = useRef<CartItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let raw = await AsyncStorage.getItem(CART_KEY);
        if (!raw) {
          // One-time migration from legacy SecureStore (~2 KB cap) to AsyncStorage
          const legacyRaw = await SecureStore.getItemAsync(CART_KEY).catch(() => null);
          if (legacyRaw) {
            raw = legacyRaw;
            await AsyncStorage.setItem(CART_KEY, legacyRaw).catch(() => {});
            await SecureStore.deleteItemAsync(CART_KEY).catch(() => {});
          }
        }
        if (!active || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(isValidCartItem);
          itemsRef.current = valid;
          setItems(valid);
        }
      } catch {
        if (active) {
          setWarnings((prev) =>
            prev.includes('Unable to restore your saved cart from device storage.')
              ? prev
              : [...prev, 'Unable to restore your saved cart from device storage.']
          );
        }
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(CART_KEY, JSON.stringify(items)).catch(() => {
      setWarnings((prev) =>
        prev.includes('Unable to persist cart changes locally right now.')
          ? prev
          : [...prev, 'Unable to persist cart changes locally right now.']
      );
    });
  }, [items, hydrated]);

  const isBuyerSession = Boolean(user && user.role === 'BUYER');

  const persistToBackend = useCallback(
    async (next: CartItem[]) => {
      if (!isBuyerSession) return;
      try {
        if (next.length === 0) {
          await buyerApi.clearServerCart();
          return;
        }
        const res = await buyerApi.replaceCart(
          next.map((i) => ({ listingId: i.listingId, quantity: i.quantity }))
        );
        const payload = unwrapResponse<{ warnings?: string[] }>(res);
        if (Array.isArray(payload?.warnings) && payload.warnings.length > 0) {
          setWarnings(payload.warnings);
        }
      } catch {
        // Retain local copy; next login/refresh reconciles with server.
      }
    },
    [isBuyerSession]
  );

  useEffect(() => {
    if (!hydrated || authLoading) return;

    if (user && user.role === 'BUYER') {
      if (lastSyncedUserIdRef.current === user.id) return;
      lastSyncedUserIdRef.current = user.id;

      let active = true;
      setSyncing(true);
      const localItems = itemsRef.current;
      const req =
        localItems.length > 0
          ? buyerApi.syncCart(localItems.map((i) => ({ listingId: i.listingId, quantity: i.quantity })))
          : buyerApi.getCart();

      req
        .then((res) => {
          if (!active) return;
          const payload = unwrapResponse<{ items?: Record<string, unknown>[]; warnings?: string[] }>(res);
          const rows = Array.isArray(payload?.items) ? payload.items : [];
          const mapped = rows.map(mapServerCartRow).filter((r): r is CartItem => r !== null);
          setItems(mapped);
          if (Array.isArray(payload?.warnings) && payload.warnings.length > 0) {
            setWarnings(payload.warnings);
          }
        })
        .catch(() => {
          if (active) lastSyncedUserIdRef.current = null;
        })
        .finally(() => {
          if (active) setSyncing(false);
        });

      return () => {
        active = false;
      };
    }

    if (!user && lastSyncedUserIdRef.current !== null) {
      lastSyncedUserIdRef.current = null;
      setItems([]);
      setWarnings([]);
      SecureStore.deleteItemAsync(CART_KEY).catch(() => {});
    }
  }, [hydrated, authLoading, user]);

  const addItem = useCallback(
    (item: Omit<CartItem, 'quantity'>, quantity = 1) => {
      if (quantity <= 0 || !Number.isFinite(quantity)) return;
      setItems((prev) => {
        const idx = prev.findIndex((i) => i.listingId === item.listingId);
        let next: CartItem[];
        if (idx >= 0) {
          next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + quantity };
        } else {
          next = [...prev, { ...item, quantity }];
        }
        void persistToBackend(next);
        return next;
      });
    },
    [persistToBackend]
  );

  const updateQty = useCallback(
    (listingId: string, quantity: number) => {
      setItems((prev) => {
        const next =
          quantity <= 0
            ? prev.filter((i) => i.listingId !== listingId)
            : prev.map((i) => (i.listingId === listingId ? { ...i, quantity } : i));
        void persistToBackend(next);
        return next;
      });
    },
    [persistToBackend]
  );

  const removeItem = useCallback(
    (listingId: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.listingId !== listingId);
        void persistToBackend(next);
        return next;
      });
    },
    [persistToBackend]
  );

  const clear = useCallback(() => {
    setItems([]);
    setWarnings([]);
    if (isBuyerSession) {
      buyerApi.clearServerCart().catch(() => {});
    }
  }, [isBuyerSession]);

  const dismissWarnings = useCallback(() => setWarnings([]), []);

  const value = useMemo<CartContextValue>(() => {
    const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    return {
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      subtotal,
      syncing,
      warnings,
      dismissWarnings,
      addItem,
      updateQty,
      removeItem,
      clear,
    };
  }, [items, syncing, warnings, dismissWarnings, addItem, updateQty, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
