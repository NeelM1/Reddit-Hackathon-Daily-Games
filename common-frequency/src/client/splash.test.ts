import { afterEach, describe, expect, it, vi } from 'vitest';

let requestExpandedModeMock: ReturnType<typeof vi.fn>;

vi.mock('@devvit/web/client', () => {
  requestExpandedModeMock = vi.fn();
  return {
    context: {
      username: 'test-user',
    },
    requestExpandedMode: requestExpandedModeMock,
  };
});

afterEach(() => {
  requestExpandedModeMock?.mockReset();
});

describe('Splash', () => {
  it('clicking "Tune In" requests expanded mode into the game', async () => {
    document.body.innerHTML = '<div id="root"></div>';

    await import('./splash');

    await new Promise((resolve) => setTimeout(resolve, 0));

    const tuneInButton = Array.from(document.querySelectorAll('button')).find(
      (button) => /tune in/i.test(button.textContent ?? '')
    );
    expect(tuneInButton).toBeTruthy();

    tuneInButton!.click();

    expect(requestExpandedModeMock).toHaveBeenCalledTimes(1);
    expect(requestExpandedModeMock).toHaveBeenCalledWith(
      expect.anything(),
      'game'
    );
  });
});
