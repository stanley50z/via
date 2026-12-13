declare global {
  interface Navigator {
    // Keyboard Lock API; Chromium only.
    keyboard?: {
      lock(): Promise<void>;
      unlock(): void;
    };
  }
}

// The macro recorder calls lockKeyboard() when recording starts, so fullscreen
// recording can capture keys the browser reserves (Esc, browser shortcuts).
// The lock is best effort. Chrome rejects it outside a top-level document, as
// in the website's /config/ iframe, and other browsers lack the API. Ordinary
// keys still record through keydown/keyup, so failure never stops recording.
export const lockKeyboard = async () => {
  try {
    await navigator.keyboard?.lock();
  } catch (error) {
    console.warn('Recording without Keyboard Lock:', error);
  }
};

// The macro recorder calls unlockKeyboard() when recording stops or unmounts.
export const unlockKeyboard = () => {
  navigator.keyboard?.unlock();
};
