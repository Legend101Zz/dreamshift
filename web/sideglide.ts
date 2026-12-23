// While the sidebar glides in or out (⌘B / top-left fold button): its content keeps the open width and container-query
// thresholds stay frozen (web/css/sidebar-toggle.css) until `.app`'s `grid-template-columns` transition actually ends,
// with a generous fallback timer for reduced motion or interrupted transitions (#7572).

export const SIDE_GLIDE_FALLBACK_MS = 500;
const NARROW_250 = 250;
const NARROW_220 = 220;

export type TransitionLikeEvent = { target: unknown; propertyName?: string };

export type SideGlideEnv = {
  app: () => {
    addEventListener(type: string, fn: (e: TransitionLikeEvent) => void): void;
    removeEventListener(type: string, fn: (e: TransitionLikeEvent) => void): void;
  } | null;
  sideWidth: () => number;
  openTargetWidth: () => number;
  setGlideWidth: (px: string | null) => void;
  toggleBodyClass: (name: string, on: boolean) => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
};

/** Estimate the sidebar's open width when opening from collapsed (e.g. first open after reload with sideOff=1). */
export function estimateOpenSideWidth(rootSideW: string, viewportWidth: number): number {
  const parsed = Number.parseFloat(rootSideW);
  const compact = viewportWidth > 0 && viewportWidth <= 980;
  const base = Number.isFinite(parsed) && parsed > 0 ? parsed : compact ? 260 : 304;
  if (viewportWidth <= 0) return base;
  return Math.min(base, viewportWidth * (compact ? 0.34 : 0.4));
}

export function createSideGlide(env: SideGlideEnv) {
  const setTimer = env.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = env.clearTimer ?? ((id) => clearTimeout(id));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cleanupListener: (() => void) | null = null;

  const finish = () => {
    if (timer !== undefined) {
      clearTimer(timer);
      timer = undefined;
    }
    if (cleanupListener) {
      cleanupListener();
      cleanupListener = null;
    }
    env.toggleBodyClass('side-anim', false);
    env.toggleBodyClass('side-narrow-250', false);
    env.toggleBodyClass('side-narrow-220', false);
  };

  return () => {
    if (timer !== undefined) {
      clearTimer(timer);
      timer = undefined;
    }
    if (cleanupListener) {
      cleanupListener();
      cleanupListener = null;
    }

    const w = env.sideWidth();
    let refWidth = w;
    if (w > 0) {
      env.setGlideWidth(`${w}px`);
    } else {
      // Opening from collapsed (including reload with sideOff=1): clear any stale width so CSS uses live --side-open-w.
      env.setGlideWidth(null);
      refWidth = env.openTargetWidth();
    }

    env.toggleBodyClass('side-narrow-250', refWidth > 0 && refWidth <= NARROW_250);
    env.toggleBodyClass('side-narrow-220', refWidth > 0 && refWidth <= NARROW_220);
    env.toggleBodyClass('side-anim', true);

    const app = env.app();
    if (app) {
      const onEnd = (e: TransitionLikeEvent) => {
        if (e.target !== app) return;
        if (e.propertyName && e.propertyName !== 'grid-template-columns') return;
        finish();
      };
      app.addEventListener('transitionend', onEnd);
      app.addEventListener('transitioncancel', onEnd);
      cleanupListener = () => {
        app.removeEventListener('transitionend', onEnd);
        app.removeEventListener('transitioncancel', onEnd);
      };
    }

    timer = setTimer(finish, SIDE_GLIDE_FALLBACK_MS);
  };
}

const browserSideGlide = createSideGlide({
  app: () => document.querySelector<HTMLElement>('.app'),
  sideWidth: () => document.querySelector<HTMLElement>('.app > .side')?.getBoundingClientRect().width ?? 0,
  openTargetWidth: () => estimateOpenSideWidth(document.documentElement.style.getPropertyValue('--side-w'), window.innerWidth),
  setGlideWidth: (px) => {
    if (px === null) document.documentElement.style.removeProperty('--side-glide-w');
    else document.documentElement.style.setProperty('--side-glide-w', px);
  },
  toggleBodyClass: (name, on) => void document.body.classList.toggle(name, on),
});

export const sideGlide = () => browserSideGlide();
