import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { AccordionEntry } from "../../data/content";

interface AccordionGroupProps {
  items: AccordionEntry[];
  defaultOpenIndex?: number;
}

export function AccordionGroup({
  items,
  defaultOpenIndex = 0,
}: AccordionGroupProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(defaultOpenIndex);
  const triggerRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const last = items.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowDown") next = idx === last ? 0 : idx + 1;
    else if (e.key === "ArrowUp") next = idx === 0 ? last : idx - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;

    if (next !== null) {
      e.preventDefault();
      triggerRefs.current[next]?.focus();
    }
  };

  return (
    <div className="accordion-list">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        const triggerId = `faq-trigger-${item.num}`;
        const panelId = `faq-panel-${item.num}`;

        return (
          <div
            key={item.num}
            className="accordion-item"
            data-open={isOpen ? "true" : "false"}
          >
            <button
              ref={(el) => {
                triggerRefs.current[idx] = el;
              }}
              id={triggerId}
              className="accordion-trigger"
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
            >
              <span className="trigger-left">
                <span className="trigger-num">{item.num}</span>
                {item.title}
              </span>
              <span className="trigger-icon" aria-hidden="true">
                +
              </span>
            </button>

            <div
              id={panelId}
              role="region"
              aria-labelledby={triggerId}
              className="accordion-collapse"
              data-open={isOpen ? "true" : "false"}
              inert={!isOpen || undefined}
            >
              <div className="accordion-collapse-inner">
                <div className="accordion-body">
                  {item.body}
                  {item.linkLabel && item.linkHref ? (
                    <>
                      <a
                        href={item.linkHref}
                        target="_blank"
                        rel="noreferrer"
                        className="accordion-link"
                      >
                        {item.linkLabel}
                      </a>
                      .
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
