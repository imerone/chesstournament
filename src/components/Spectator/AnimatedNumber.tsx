import React, { useEffect, useState } from 'react'

interface AnimatedNumberProps {
  value: number
  decimals?: number
  suffix?: string
  durationMs?: number
}

/**
 * Lightweight count-up animation for stat cards, respecting prefers-reduced-motion.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 0,
  suffix = '',
  durationMs = 320,
}) => {
  const [display, setDisplay] = useState(value)

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      !Number.isFinite(value)
    ) {
      setDisplay(value)
      return
    }

    let rafId = 0
    const start = performance.now()
    const from = 0

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(from + (value - from) * eased)
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [value, durationMs])

  const formatted =
    decimals > 0
      ? display.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')
      : String(Math.round(display))

  return (
    <span className="sp-tabular">
      {formatted}
      {suffix}
    </span>
  )
}
