import { useEffect, useRef } from "react";

export function useScanSound() {
  const contextRef = useRef<AudioContext | null>(null);

  useEffect(() => () => {
    const context = contextRef.current;
    contextRef.current = null;
    if (context) void context.close().catch(() => {});
  }, []);

  const unlock = () => {
    try {
      if (!contextRef.current) contextRef.current = new AudioContext();
      if (contextRef.current.state === "suspended") {
        void contextRef.current.resume().catch(() => {});
      }
    } catch {
      // Visual feedback remains available when audio is unsupported.
    }
  };

  const play = (added: boolean) => {
    const context = contextRef.current;
    if (!context || context.state !== "running") return;
    const notes = added ? [660, 880] : [330, 220];
    notes.forEach((frequency, index) => {
      const start = context.currentTime + index * 0.09;
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      oscillator.frequency.value = frequency;
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.09, start + 0.01);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      oscillator.connect(volume);
      volume.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.1);
    });
  };

  return { unlock, play };
}
