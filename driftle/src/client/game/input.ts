/**
 * Unified input: keyboard (arrows / WASD / Space / R) and on-screen touch pads both write into
 * the same InputState, so the HUD can light up whatever is held regardless of device.
 */
import type { InputKey, InputState } from '../../shared/sim/input';

export type { InputKey, InputState } from '../../shared/sim/input';
export { createInput, releaseAll } from '../../shared/sim/input';

const KEYMAP: Record<string, InputKey> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'brake',
  ShiftLeft: 'brake',
};

export type InputBindings = {
  /** R: back onto the road, clock keeps running */
  onRecover: () => void;
  /** F: full restart from the grid */
  onRestart: () => void;
  /** C: cycle camera */
  onCamera: () => void;
  /** G: show/hide ghosts */
  onGhosts: () => void;
  /** Fired on any key/touch so audio can unlock on a user gesture. */
  onGesture: () => void;
  /** While false (menus open), driving keys are ignored. */
  enabled: () => boolean;
};

export const bindKeyboard = (input: InputState, bindings: InputBindings): (() => void) => {
  const isTyping = (e: KeyboardEvent): boolean => {
    const t = e.target;
    return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
  };
  const down = (e: KeyboardEvent) => {
    if (isTyping(e)) return;
    bindings.onGesture();
    const actions: Record<string, () => void> = {
      KeyR: bindings.onRecover,
      KeyF: bindings.onRestart,
      KeyC: bindings.onCamera,
      KeyG: bindings.onGhosts,
    };
    const action = actions[e.code];
    if (action) {
      if (!e.repeat) action();
      e.preventDefault();
      return;
    }
    const key = KEYMAP[e.code];
    if (!key || !bindings.enabled()) return;
    e.preventDefault();
    input[key] = true;
  };
  const up = (e: KeyboardEvent) => {
    const key = KEYMAP[e.code];
    if (!key) return;
    input[key] = false;
  };
  const blur = () => {
    input.up = input.down = input.left = input.right = input.brake = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
  };
};

