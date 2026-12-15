import { useState } from 'react';

/**
 * Hover, focus and press state of a Pressable, as plain state. NativeWind drops a `style`
 * function when the Pressable also has a `className`, so night theme effects (lift ring, pressed
 * scale) read this instead. Spread `handlers` on the Pressable.
 */
export function useInteraction() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  return {
    hovered,
    focused,
    pressed,
    active: hovered || focused || pressed,
    handlers: {
      onHoverIn: () => setHovered(true),
      onHoverOut: () => setHovered(false),
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      onPressIn: () => setPressed(true),
      onPressOut: () => setPressed(false),
    },
  };
}
