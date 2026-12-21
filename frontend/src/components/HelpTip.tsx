"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface HelpTipProps {
  text: string;
  children: React.ReactNode;
  dotted?: boolean;
  disabled?: boolean;
  className?: string;
}

export function HelpTip({
  text,
  children,
  dotted = false,
  disabled = false,
  className = "",
}: HelpTipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState<boolean>(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean } | null>(
    null
  );
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const show = () => {
    if (disabled) return;
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tooltipWidth = 264;
    const margin = 12;
    const centeredLeft = rect.left + rect.width / 2 - tooltipWidth / 2;
    const clampedLeft = Math.max(
      margin,
      Math.min(window.innerWidth - tooltipWidth - margin, centeredLeft)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 110 && rect.top > 110;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left: clampedLeft, placeAbove });
    setOpen(true);
  };

  const hide = () => setOpen(false);

  return (
    <>
      <span
        ref={triggerRef}
        className={`${dotted ? "tip-dotted" : "inline-flex items-center"} ${className}`.trim()}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </span>
      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            role="tooltip"
            className="cf-tooltip"
            style={{
              top: coords.top,
              left: coords.left,
              transform: coords.placeAbove ? "translateY(-100%)" : "none",
            }}
          >
            {text}
          </div>,
          document.body
        )}
    </>
  );
}
