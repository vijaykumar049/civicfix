import React, { useEffect, useState } from 'react';

export default function AnimatedCounter({ value = 0, suffix = '', duration = 900 }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const target = Number(value) || 0;
    const isFloat = !Number.isInteger(target);
    const startTime = performance.now();

    let rafId;
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = target * eased;
      setDisplay(isFloat ? Number(current.toFixed(1)) : Math.round(current));
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return (
    <span>
      {display}
      {suffix}
    </span>
  );
}
