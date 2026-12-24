'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { CartItem, Product } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { buyerApi } from '@/lib/buyerApi';

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  isCartDrawerOpen: boolean;
  setIsCartDrawerOpen: (open: boolean) => void;
  totalCartCount: number;
  subtotal: number;
  isSyncing: boolean;
  syncWarnings: string[];
  dismissSyncWarnings: () => void;
  refreshCartFromServer: () => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'agrimarket_guest_cart';

function mapServerItemToCartItem(row: any): CartItem {
  const unitPrice = Number(row.pricePerUnit ?? row.price ?? 0);
  const avail = Number(row.availableStock ?? row.stockQuantity ?? 1);
  const categoryName = String(row.categoryName || '').toLowerCase();
  const mappedCategory: Product['category'] = categoryName.includes('fruit')
    ? 'fruits'
    : categoryName.includes('grain') || categoryName.includes('cereal')
    ? 'grains'
    : categoryName.includes('legume') || categoryName.includes('pulse')
    ? 'legumes'
    : categoryName.includes('dairy')
    ? 'dairy'
    : categoryName.includes('coffee') || categoryName.includes('spice')
    ? 'specialty'
    : 'vegetables';

  const product: Product = {
    id: row.listingId || row.id,
    name: row.name || 'Produce Item',
    category: mappedCategory,
    farmerId: row.farmerId || '',
    farmerName: row.farmerName || 'Verified Producer',
    farmName: row.farmName || row.farmerName || 'Verified Farm',
    farmerLocation: row.originCity || 'Ethiopia',
    price: unitPrice,
    unit: row.unit || 'kg',
    availableQty: avail,
    minimumOrder: Number(row.minOrderQty || 1),
    harvestDate: 'Available Now',
    cultivationMethod: row.qualityGrade ? `Grade ${row.qualityGrade}` : 'Standard Harvest',
    originCity: row.originCity || 'Ethiopia',
    isIntercityEligible: Boolean(row.intercityEligible),
    image: row.imageUrl || '/images/prod_tomatoes.jpg',
    description: '',
    storageNotes: 'Keep in ventilated produce crate.',
  };
  return {
    product,
    quantity: Math.max(1, Number(row.quantity || 1)),
  };
}

function canSyncCartForRole(role?: string | null): boolean {
  return role === 'BUYER' || role === 'ADMIN' || role === 'SUPERADMIN';
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);

  const lastSyncedUserIdRef = useRef<string | null>(null);
  const cartRef = useRef<CartItem[]>([]);
  cartRef.current = cart;

  // 1. Load guest/cached cart from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setCart(parsed);
          cartRef.current = parsed;
        }
      }
    } catch {
      // ignore parsing errors
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // 2. Persist cart locally as cache & guest cart store
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart, isLoaded]);

  const persistServerCart = useCallback(
    async (nextCart: CartItem[]) => {
      if (!isAuthenticated || !user || !canSyncCartForRole(user.role)) return;
      try {
        if (nextCart.length === 0) {
          await buyerApi.clearServerCart();
          return;
        }
        const payload = nextCart.map((item) => ({
          listingId: item.product.id,
          quantity: item.quantity,
        }));
        const res = await buyerApi.replaceCart(payload);
        if (Array.isArray(res?.data?.warnings) && res.data.warnings.length > 0) {
          setSyncWarnings(res.data.warnings);
        }
      } catch {
        // Retain optimistic local cart; next reload/login reconciles with server.
      }
    },
    [isAuthenticated, user]
  );

  const refreshCartFromServer = useCallback(async () => {
    if (!isAuthenticated || !user || !canSyncCartForRole(user.role)) return;
    setIsSyncing(true);
    try {
      const res = await buyerApi.getCart();
      const rows = Array.isArray(res?.data?.items) ? res.data.items : [];
      const warnings = Array.isArray(res?.data?.warnings) ? res.data.warnings : [];
      const mapped = rows.map(mapServerItemToCartItem);
      setCart(mapped);
      if (warnings.length > 0) {
        setSyncWarnings(warnings);
      }
    } catch {
      // ignore transient network error
    } finally {
      setIsSyncing(false);
    }
  }, [isAuthenticated, user]);

  // 3. Synchronize guest cart to PostgreSQL BuyerCartItem upon authentication; clear on logout
  useEffect(() => {
    if (!isLoaded || authLoading) return;

    if (isAuthenticated && user && canSyncCartForRole(user.role)) {
      if (lastSyncedUserIdRef.current === user.id) return;
      lastSyncedUserIdRef.current = user.id;

      const localItems = cartRef.current;
      let cancelled = false;
      setIsSyncing(true);

      const syncPromise =
        localItems.length > 0
          ? buyerApi.syncCart(
              localItems.map((item) => ({
                listingId: item.product.id,
                quantity: item.quantity,
              }))
            )
          : buyerApi.getCart();

      syncPromise
        .then((res) => {
          if (cancelled) return;
          const rows = Array.isArray(res?.data?.items) ? res.data.items : [];
          const warnings = Array.isArray(res?.data?.warnings) ? res.data.warnings : [];
          setCart(rows.map(mapServerItemToCartItem));
          if (warnings.length > 0) {
            setSyncWarnings(warnings);
          }
        })
        .catch(() => {
          // Allow retry on next auth update if initial sync fails
          if (!cancelled) {
            lastSyncedUserIdRef.current = null;
          }
        })
        .finally(() => {
          if (!cancelled) setIsSyncing(false);
        });

      return () => {
        cancelled = true;
      };
    }

    if (!isAuthenticated && lastSyncedUserIdRef.current !== null) {
      lastSyncedUserIdRef.current = null;
      setCart([]);
      setSyncWarnings([]);
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }, [isLoaded, authLoading, isAuthenticated, user]);

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      const safeQty = Math.max(1, Number(quantity) || 1);
      setCart((prev) => {
        const existing = prev.find((item) => item.product.id === product.id);
        const next = existing
          ? prev.map((item) =>
              item.product.id === product.id
                ? { ...item, quantity: item.quantity + safeQty }
                : item
            )
          : [...prev, { product, quantity: safeQty }];
        void persistServerCart(next);
        return next;
      });
    },
    [persistServerCart]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (quantity <= 0) {
        setCart((prev) => {
          const next = prev.filter((item) => item.product.id !== productId);
          void persistServerCart(next);
          return next;
        });
        return;
      }
      setCart((prev) => {
        const next = prev.map((item) =>
          item.product.id === productId ? { ...item, quantity } : item
        );
        void persistServerCart(next);
        return next;
      });
    },
    [persistServerCart]
  );

  const removeItem = useCallback(
    (productId: string) => {
      setCart((prev) => {
        const next = prev.filter((item) => item.product.id !== productId);
        void persistServerCart(next);
        return next;
      });
    },
    [persistServerCart]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    setSyncWarnings([]);
    if (isAuthenticated && user && canSyncCartForRole(user.role)) {
      buyerApi.clearServerCart().catch(() => {
        // ignore transient error
      });
    }
  }, [isAuthenticated, user]);

  const dismissSyncWarnings = useCallback(() => setSyncWarnings([]), []);

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        isCartDrawerOpen,
        setIsCartDrawerOpen,
        totalCartCount,
        subtotal,
        isSyncing,
        syncWarnings,
        dismissSyncWarnings,
        refreshCartFromServer,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
