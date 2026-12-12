import React, { useEffect, useRef } from "react";
import { GC, MONO } from "./theme.js";
import { useIsMobile } from "./useViewport.js";
import "./matchReport.css";

export function ReportScore({ teams, scores, labels, unit, accent = GC.gold, opposing = GC.blueL, className = "" }) {
  return (
    <section className={`match-report-score ${className}`} aria-label={`最終比分 · ${unit}`}
      style={{ "--report-accent": accent, "--report-opposing": opposing, "--report-card": GC.card, "--report-line": GC.line, "--report-muted": GC.gray, "--report-mono": MONO }}>
      <div><strong>{teams[0]}</strong><span>{labels[0]}</span></div>
      <div className="match-report-tally"><b>{scores[0] ?? "—"} <em>:</em> {scores[1] ?? "—"}</b><span>{unit}</span></div>
      <div><strong>{teams[1]}</strong><span>{labels[1]}</span></div>
    </section>
  );
}

export function ReportTabs({ tabs, selected, onSelect, prefix, className = "" }) {
  const mobile = useIsMobile();
  const tabsRef = useRef(null);
  useEffect(() => {
    const nav = tabsRef.current;
    const active = nav?.querySelector('[aria-pressed="true"]');
    if (!mobile || !active) return;
    const reveal = () => {
      const bounds = nav.getBoundingClientRect();
      const button = active.getBoundingClientRect();
      if (button.left < bounds.left) nav.scrollLeft -= bounds.left - button.left;
      else if (button.right > bounds.right) nav.scrollLeft += button.right - bounds.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    // A resize can clamp scrollLeft before the observer sees a new width.
    window.addEventListener('resize', reveal);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reveal);
    };
  }, [selected, mobile]);

  return (
    <nav ref={tabsRef} className={`match-report-tabs ${className}`} data-mobile={mobile}
      aria-label="戰報分析" style={{ "--report-accent": GC.gold, "--report-card": GC.card2, "--report-line": GC.line, "--report-text": GC.blueL }}>
      {tabs.map(([key, label]) => (
        <button type="button" key={key} data-testid={`${prefix}-tab-${key}`}
          aria-pressed={selected === key} onClick={() => onSelect(key)}>{label}</button>
      ))}
    </nav>
  );
}
