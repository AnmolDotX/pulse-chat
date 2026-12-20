import { useState } from "react";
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

  return (
    <div className="accordion-list">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div
            key={item.num}
            className="accordion-item"
            data-open={isOpen ? "true" : "false"}
          >
            <button
              className="accordion-trigger"
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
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
              className="accordion-collapse"
              data-open={isOpen ? "true" : "false"}
              aria-hidden={!isOpen}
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
                        style={{
                          textDecoration: "underline",
                          color: "var(--accent)",
                        }}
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
