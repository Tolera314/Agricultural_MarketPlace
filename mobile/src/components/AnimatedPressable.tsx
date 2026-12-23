import React, { useState } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from '../utils/motion';

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}

/**
 * Tactile spring-scale pressable for cards, chips, and primary buttons.
 * Uses native driver and disables scaling when Reduce Motion is enabled.
 */
export function AnimatedPressable({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: AnimatedPressableProps) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));

  const animateScale = (toValue: number) => {
    if (reducedMotion || disabled || typeof Animated?.spring !== 'function') return;
    Animated.spring(scale, {
      toValue,
      speed: 32,
      bounciness: 4,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      disabled={disabled}
      onPressIn={(e) => {
        animateScale(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animateScale(1);
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View style={[style, !reducedMotion ? { transform: [{ scale }] } : null]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
