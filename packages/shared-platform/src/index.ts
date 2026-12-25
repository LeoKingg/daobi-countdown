/**
 * Shared platform shell, safe-area helpers, and pluggable analytics adapter
 * for Douyin Xiaozhan / Web / Bilibili Toy.
 */

export interface AnalyticsEvent {
  name: string;
  props?: Record<string, string | number | boolean>;
  timestamp: number;
}

export interface AnalyticsAdapter {
  track(name: string, props?: Record<string, string | number | boolean>): void;
  getBufferedEvents(): AnalyticsEvent[];
}

export interface PlatformBridge {
  readonly platform: 'web' | 'douyin';
  readonly analytics: AnalyticsAdapter;
  isBrandModeRequested(): boolean;
  onVisibilityChange(cb: (hidden: boolean) => void): () => void;
  copyText(text: string): Promise<boolean>;
}

/**
 * Lightweight zero-backend analytics adapter that buffers key funnel events locally
 * (session_start, day_reached, augment_pick, ending_reached, share_click)
 * and can be swapped for Douyin / Umami / PostHog in 1 line later.
 */
export function createLocalAnalyticsAdapter(maxBuffer = 200): AnalyticsAdapter {
  const buffer: AnalyticsEvent[] = [];
  return {
    track(name, props) {
      buffer.push({ name, props, timestamp: Date.now() });
      if (buffer.length > maxBuffer) {
        buffer.shift();
      }
    },
    getBufferedEvents() {
      return [...buffer];
    },
  };
}

export function createWebPlatformBridge(
  analytics: AnalyticsAdapter = createLocalAnalyticsAdapter()
): PlatformBridge {
  return {
    platform: 'web',
    analytics,
    isBrandModeRequested() {
      if (typeof window === 'undefined') return false;
      return new URLSearchParams(window.location.search).get('brand') === '1';
    },
    onVisibilityChange(cb) {
      if (typeof document === 'undefined') return () => {};
      const handler = () => cb(document.hidden);
      document.addEventListener('visibilitychange', handler);
      return () => document.removeEventListener('visibilitychange', handler);
    },
    async copyText(text: string) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
