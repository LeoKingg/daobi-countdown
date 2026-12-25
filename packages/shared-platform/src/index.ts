/**
 * Shared platform shell & safe-area adapter for Douyin Xiaozhan / Web / Bilibili Toy.
 * Ready to wrap official `dy` SDK bridges once account authorization is enabled.
 */

export interface PlatformBridge {
  readonly platform: 'web' | 'douyin';
  isBrandModeRequested(): boolean;
  onVisibilityChange(cb: (hidden: boolean) => void): () => void;
  copyText(text: string): Promise<boolean>;
}

export function createWebPlatformBridge(): PlatformBridge {
  return {
    platform: 'web',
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
