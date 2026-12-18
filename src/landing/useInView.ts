import { useEffect, useRef, useState } from 'react';

/** True once the element has been scrolled to. */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setSeen(true); watcher.disconnect(); }
    }, { threshold });
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}
