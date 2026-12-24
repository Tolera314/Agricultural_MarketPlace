import { useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, UIManager } from 'react-native';

if (
  Platform.OS === 'android' &&
  !(globalThis as { nativeFabricUIManager?: unknown }).nativeFabricUIManager &&
  typeof UIManager?.setLayoutAnimationEnabledExperimental === 'function'
) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // New Architecture (Fabric) enables LayoutAnimation automatically.
  }
}

/**
 * Subscribe to the OS reduced-motion accessibility setting so decorative animations
 * step aside cleanly when the user prefers reduced motion.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    if (typeof AccessibilityInfo?.isReduceMotionEnabled === 'function') {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((val) => {
          if (active) setReduced(Boolean(val));
        })
        .catch(() => {});
    }

    const sub =
      typeof AccessibilityInfo?.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener('reduceMotionChanged', (val: boolean) => {
            setReduced(Boolean(val));
          })
        : null;

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

export function triggerLayoutTransition(reducedMotion = false): void {
  if (reducedMotion) return;
  if (typeof LayoutAnimation?.configureNext === 'function' && LayoutAnimation.Presets?.easeInEaseOut) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }
}
