import React, { useEffect, useMemo } from 'react';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { useThemeColors } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { homeRouteForRole } from '../index';
import { LoadingView } from '../../components/ui';

const PUBLIC_SHARED_SEGMENTS = new Set(['farmers', 'farmer', 'product', 'worker', 'legal', 'support', 'about', 'how-it-works']);
const BUYER_ONLY_SHARED_SEGMENTS = new Set(['addresses']);

export default function SharedLayout() {
  const theme = useThemeColors();
  const { isAuthenticated, isLoading, user } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();

  const routeSegment = useMemo(() => {
    const segs: string[] = Array.isArray(segments) ? (segments as readonly string[]).map(String) : [];
    const idx = segs.indexOf('shared');
    if (idx >= 0 && segs[idx + 1]) return String(segs[idx + 1]);
    return segs[1] ? String(segs[1]) : '';
  }, [segments]);

  const isPublicRoute = PUBLIC_SHARED_SEGMENTS.has(routeSegment);
  const isBuyerOnlyRoute = BUYER_ONLY_SHARED_SEGMENTS.has(routeSegment);
  const isAuthorizedBuyerRole =
    user?.role === 'BUYER' || user?.role === 'ADMIN' || user?.role === 'SUPERADMIN';

  const blockedUnauthenticated = !isPublicRoute && !isLoading && !isAuthenticated;
  const blockedWrongRole =
    !isLoading && isAuthenticated && isBuyerOnlyRoute && !isAuthorizedBuyerRole;

  useEffect(() => {
    if (blockedUnauthenticated) {
      const targetRedirect =
        pathname && pathname.startsWith('/shared/') ? pathname : '/shared/farmers';
      router.replace({
        pathname: '/(auth)/login',
        params: { redirect: targetRedirect },
      });
      return;
    }

    if (blockedWrongRole) {
      router.replace(homeRouteForRole(user?.role, user?.onboardingStatus));
    }
  }, [blockedUnauthenticated, blockedWrongRole, pathname, router, user]);

  if (!isPublicRoute && (isLoading || blockedUnauthenticated || blockedWrongRole)) {
    return <LoadingView label="Verifying access…" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
      }}
    />
  );
}
