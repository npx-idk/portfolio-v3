"use client";

import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import {
  type CSSProperties,
  type ElementType,
  type JSX,
  memo,
  useMemo,
} from "react";

export type TextShimmerProps = {
  children: string;
  as?: ElementType;
  className?: string;
  duration?: number;
  spread?: number;
};

// Rustly: one motion component per tag, made once. Creating it during render
// remounted the element (and restarted the animation) on every parent render.
const motionComponents = new Map<ElementType, ElementType>();
const motionFor = (tag: ElementType): ElementType => {
  let component = motionComponents.get(tag);
  if (!component) {
    component = motion.create(tag as keyof JSX.IntrinsicElements) as ElementType;
    motionComponents.set(tag, component);
  }
  return component;
};

// Rustly: --background / --muted-foreground rather than the --color-* aliases,
// which resolve at :root to the portfolio's colours instead of the page's.
const ShimmerComponent = ({
  children,
  as: Component = "p",
  className,
  duration = 2,
  spread = 2,
}: TextShimmerProps) => {
  const MotionComponent = useMemo(() => motionFor(Component), [Component]);

  const dynamicSpread = useMemo(
    () => (children?.length ?? 0) * spread,
    [children, spread]
  );

  return (
    // Cached per tag by motionFor, so it is the same component on every render.
    // eslint-disable-next-line react-hooks/static-components
    <MotionComponent
      animate={{ backgroundPosition: "0% center" }}
      className={cn(
        "relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent",
        "[--bg:linear-gradient(90deg,#0000_calc(50%-var(--spread)),var(--background),#0000_calc(50%+var(--spread)))] [background-repeat:no-repeat,padding-box]",
        className
      )}
      initial={{ backgroundPosition: "100% center" }}
      style={
        {
          "--spread": `${dynamicSpread}px`,
          backgroundImage:
            "var(--bg), linear-gradient(var(--muted-foreground), var(--muted-foreground))",
        } as CSSProperties
      }
      transition={{
        repeat: Number.POSITIVE_INFINITY,
        duration,
        ease: "linear",
      }}
    >
      {children}
    </MotionComponent>
  );
};

export const Shimmer = memo(ShimmerComponent);
