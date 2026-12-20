import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { AccordionEntry } from "../../data/content";

interface AccordionGroupProps {
  items: AccordionEntry[];
  defaultOpenIndex?: number;
}

const EASE = [0.22, 1, 0.36, 1] as const;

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
              <motion.span
                className="trigger-icon"
                initial={false}
                animate={{ rotate: isOpen ? 45 : 0 }}
                transition={{ duration: 0.24, ease: EASE }}
              >
                +
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {isOpen ? (
                <motion.div
                  key="content"
                  className="accordion-panel-react"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: EASE }}
                  style={{ overflow: "hidden" }}
                >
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
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
