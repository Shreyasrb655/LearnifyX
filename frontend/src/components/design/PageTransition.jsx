import React from 'react';
import { useLocation, useOutlet } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

// Outgoing page fades out quickly; incoming page fades in and rises slightly.
const variants = {
  initial: { opacity: 0, y: 8 },
  enter: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } },
};

// Renders the current route's outlet with an enter/exit animation keyed by pathname.
// Layout chrome (header/footer) stays mounted; only this content transitions.
const PageTransition = () => {
  const location = useLocation();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className="flex-1 flex flex-col">{outlet}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        className="flex-1 flex flex-col"
        variants={variants}
        initial="initial"
        animate="enter"
        exit="exit"
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
};

export default PageTransition;
