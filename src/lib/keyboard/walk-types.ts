// Data recorded by the Tab walk and handed to the (pure) keyboard checks.

/** Box in page (document) coordinates, in CSS pixels. */
export type PageBox = { x: number; y: number; width: number; height: number };

/** What we record about the focused element after one Tab press. */
export type FocusStep = {
  /** Stable per-element number for this page load; used to spot loops. */
  key: number;
  /** Unique CSS selector; shadow DOM parts are joined with ` >>> `. */
  selector: string;
  /** Outer HTML (cut to a sane length in the page; to 300 chars later). */
  html: string;
  elementId: string | null;
  /** The `tabindex` attribute as a number, or null if absent/invalid. */
  tabIndex: number | null;
  box: PageBox;
  /** Completely outside the viewport while focused. */
  offscreen: boolean;
  zeroSize: boolean;
  /** Every sample point on it is covered by another element. */
  covered: boolean;
  /** Did outline/box-shadow/border/background change on focus? null = no baseline recorded. */
  styleChanged: boolean | null;
};

export type WalkOutcome =
  /** Focus came back to the first element. */
  | 'complete'
  /** Tab and Shift+Tab both stay inside a loop that doesn't include the first element. */
  | 'trap'
  /** Tab loops, but Shift+Tab can get out. */
  | 'loop-escapable'
  /** Hit maxTabs without finishing. */
  | 'max-tabs'
  /** The first Tab press focused nothing. */
  | 'no-focusable';

export type KeyboardWalk = {
  /** Each element in the order it got focus (no repeats). */
  steps: FocusStep[];
  outcome: WalkOutcome;
  /** For 'trap' / 'loop-escapable': index in `steps` where the loop starts. */
  loopStart: number | null;
  tabPresses: number;
};

export type ClickableInfo = { selector: string; html: string; elementId: string | null };

export type ClickableScan = {
  /** Clickable-looking elements that never got focus (outermost only). */
  clickables: ClickableInfo[];
  /** True if the page had more elements than we checked. */
  capped: boolean;
};
