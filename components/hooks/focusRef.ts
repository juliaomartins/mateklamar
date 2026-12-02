import type {
  DomFocus,
  FocusTarget,
} from "@/lib/controller/ExperienceController";

/**
 * A ref callback that registers its element with the DomFocus registry.
 *
 * It handles both ref styles: React calls it with `null` on detach (this
 * callback returns no cleanup), and `SoundPermission` forwards refs by
 * calling them directly with the node or `null`. Build it inside `useMemo`
 * so the registration survives re-renders.
 */
export function focusRef(
  focus: DomFocus,
  target: FocusTarget,
): (node: HTMLElement | null) => void {
  let unregister: (() => void) | null = null;
  return (node) => {
    unregister?.();
    unregister = node ? focus.register(target, node) : null;
  };
}
