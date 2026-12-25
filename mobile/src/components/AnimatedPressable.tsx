import React, { useState } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from '../utils/motion';

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  /** Background color flashed on press-in (touch feedback, mobile-only). */
  pressedBg?: string;
}

/**
 * Tactile spring-scale pressable for cards, chips, and primary buttons.
 *
 * Uses the native driver for scale animation (zero JS-thread cost).
 * Disables scaling when Reduce Motion is enabled.
 * Flashes `pressedBg` on press-in so touch feels instantly responsive
 * without relying on hover states that don't exist on mobile.
 */
export function AnimatedPressable({
  children,
  style,
  scaleTo = 0.97,
  pressedBg,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: AnimatedPressableProps) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [pressed, setPressed] = useState(false);

  const animateScale = (toValue: number) => {
    if (reducedMotion || disabled || typeof Animated?.spring !== 'function') return;
    Animated.spring(scale, {
      toValue,
      speed: 36,
      bounciness: 3,
      useNativeDriver: true,
    }).start();
  };

  const bgStyle: ViewStyle | null =
    pressedBg && pressed ? { backgroundColor: pressedBg } : null;

  return (
    <Pressable
      disabled={disabled}
      onPressIn={(e) => {
        setPressed(true);
        animateScale(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        animateScale(1);
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View
        style={[
          style,
          bgStyle,
          !reducedMotion ? { transform: [{ scale }] } : null,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
