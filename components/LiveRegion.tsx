/**
 * Screen-reader announcements for the Experience (Req 2.13, 10.10, 11.6,
 * 15.7, 15.8). Rendered once by HorrorLanding and driven by the controller;
 * every string comes from the caller (Brand_Copy_Module), never from here.
 *
 * Props contract:
 * - `politeMessage` / `assertiveMessage`: the text currently posted to each
 *   region. An empty string clears the region. Answers and progress go to
 *   polite; scare onset and exit go to assertive.
 * - `politeNonce` / `assertiveNonce` (optional, default 0): bump the number to
 *   post the same text again. Screen readers announce only DOM changes, so an
 *   identical string would otherwise be silent. A new nonce re-mounts the
 *   message node, which the region reports as a fresh addition. Re-rendering
 *   with an unchanged nonce and text leaves the node alone, so ordinary parent
 *   re-renders never cause a repeat announcement.
 *
 * Both regions stay mounted at all times, because a live region inserted
 * together with its content is often not announced.
 *
 * Roles: the polite region is `role="status"` with an explicit
 * `aria-live="polite"`; both say the same thing, and the explicit attribute
 * covers older assistive tech. The assertive region uses plain
 * `aria-live="assertive"` without `role="alert"`, because some screen readers
 * announce an alert role plus an explicit assertive live attribute twice.
 * Both are `aria-atomic` so the whole message is read, not a diff.
 *
 * The wrapper uses Tailwind's `sr-only` (clip-based), never `display: none`
 * or `aria-hidden`, which would silence the regions. No hooks and no browser
 * APIs, so it renders identically on the server and the client.
 *
 * `data-live-region` marks the wrapper so JumpScareOverlay leaves it out of
 * the `inert` it applies to the page; an inert live region is not announced,
 * and the scare-onset message must be heard (Req 15.8).
 */
export interface LiveRegionProps {
  politeMessage: string;
  assertiveMessage: string;
  politeNonce?: number;
  assertiveNonce?: number;
}

export function LiveRegion({
  politeMessage,
  assertiveMessage,
  politeNonce = 0,
  assertiveNonce = 0,
}: LiveRegionProps) {
  return (
    <div className="sr-only" data-live-region="">
      <div role="status" aria-live="polite" aria-atomic="true">
        {politeMessage === "" ? null : (
          <span key={politeNonce}>{politeMessage}</span>
        )}
      </div>
      <div aria-live="assertive" aria-atomic="true">
        {assertiveMessage === "" ? null : (
          <span key={assertiveNonce}>{assertiveMessage}</span>
        )}
      </div>
    </div>
  );
}
