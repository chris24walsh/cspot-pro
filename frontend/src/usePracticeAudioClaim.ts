import { useEffect, useRef } from "react";

const START = "cspot:practice-audio-start";

// Guitar previews and vocal arrangements share local practice audio ownership.
// This does not publish service, mixer, or shared timing commands.
export function usePracticeAudioClaim(stop: () => void) {
  const owner = useRef({});
  const callback = useRef(stop);
  callback.current = stop;
  useEffect(() => {
    const handle = (event: Event) => {
      if ((event as CustomEvent).detail !== owner.current) callback.current();
    };
    window.addEventListener(START, handle);
    return () => window.removeEventListener(START, handle);
  }, []);
  return () => window.dispatchEvent(new CustomEvent(START, { detail: owner.current }));
}
