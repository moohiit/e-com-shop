import { motion } from "framer-motion";

/**
 * Fades its children up into place the first time they scroll into view.
 * Wrapped in MotionConfig reducedMotion="user" on the home page, so people
 * who asked their system for less motion get no movement.
 */
export default function Reveal({ children, delay = 0, className, as = "div" }) {
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Tag>
  );
}
