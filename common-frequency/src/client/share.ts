import { showToast } from '@devvit/web/client';

export const copyText = async (text: string, confirmation: string) => {
  try {
    await navigator.clipboard.writeText(text);
    showToast(confirmation);
  } catch {
    showToast('Copy blocked here — long-press to copy instead');
  }
};

export const BAND_SWATCH: Record<number, string> = {
  4: 'bg-band-four',
  3: 'bg-band-three',
  2: 'bg-band-two',
  0: 'bg-board-deep',
};
