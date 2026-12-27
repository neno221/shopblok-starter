// Ours, on Base UI primitives (shadcn/ui base-nova styling).
// Non-interactive vertical or horizontal timeline using logical start positioning (`-start-6`,
// `start-0`) and `rtl:` offset mirroring so right-to-left timelines draw the rail on the right.
// A client component because it shares controlled or uncontrolled active step state with its
// items through React Context.
"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@shopblok/ui/lib/utils";

type TimelineContextValue = {
  activeStep: number;
  setActiveStep: (step: number) => void;
};

const TimelineContext = createContext<TimelineContextValue | undefined>(undefined);

function useTimeline() {
  const context = useContext(TimelineContext);
  if (!context) {
    throw new Error("useTimeline must be used within a Timeline");
  }
  return context;
}

interface TimelineProps extends useRender.ComponentProps<"div"> {
  defaultValue?: number;
  value?: number;
  onValueChange?: (value: number) => void;
  orientation?: "horizontal" | "vertical";
}

function Timeline({
  defaultValue = 1,
  value,
  onValueChange,
  orientation = "vertical",
  className,
  render,
  children,
  ...props
}: TimelineProps) {
  const [internalStep, setInternalStep] = useState(defaultValue);
  const activeStep = value ?? internalStep;

  const setActiveStep = useCallback(
    (step: number) => {
      if (value === undefined) {
        setInternalStep(step);
      }
      onValueChange?.(step);
    },
    [value, onValueChange],
  );

  const defaultProps = {
    "data-slot": "timeline",
    "data-orientation": orientation,
    className: cn(
      "group/timeline flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col",
      className,
    ),
    children,
  };

  const element = useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });

  return (
    <TimelineContext.Provider value={{ activeStep, setActiveStep }}>
      {element}
    </TimelineContext.Provider>
  );
}

function TimelineContent({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    "data-slot": "timeline-content",
    className: cn("text-xs text-muted-foreground", className),
    children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

function TimelineDate({ className, render, children, ...props }: useRender.ComponentProps<"time">) {
  const defaultProps = {
    "data-slot": "timeline-date",
    className: cn(
      "mb-1 block font-medium text-muted-foreground text-xs group-data-[orientation=vertical]/timeline:max-sm:h-4",
      className,
    ),
    children,
  };

  return useRender({
    defaultTagName: "time",
    render,
    props: mergeProps<"time">(defaultProps, props),
  });
}

function TimelineHeader({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    "data-slot": "timeline-header",
    className: cn(className),
    children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

function TimelineIndicator({
  className,
  children,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    "aria-hidden": true,
    "data-slot": "timeline-indicator",
    className: cn(
      "group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=vertical]/timeline:-start-6 group-data-[orientation=vertical]/timeline:-translate-x-1/2 rtl:group-data-[orientation=vertical]/timeline:translate-x-1/2 absolute size-4 rounded-full border-2 border-border bg-background group-data-[orientation=vertical]/timeline:top-0 group-data-[orientation=horizontal]/timeline:start-0 group-data-completed/timeline-item:border-primary group-data-active/timeline-item:ring-2 group-data-active/timeline-item:ring-primary group-data-active/timeline-item:ring-offset-2 group-data-active/timeline-item:ring-offset-background",
      className,
    ),
    children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

interface TimelineItemProps extends useRender.ComponentProps<"div"> {
  step: number;
}

function TimelineItem({ step, className, render, children, ...props }: TimelineItemProps) {
  const { activeStep } = useTimeline();

  const defaultProps = {
    "data-slot": "timeline-item",
    "data-active": step === activeStep || undefined,
    "data-completed": step <= activeStep || undefined,
    className: cn(
      "group/timeline-item relative flex flex-1 flex-col gap-0.5 group-data-[orientation=vertical]/timeline:ms-8 group-data-[orientation=horizontal]/timeline:mt-8 group-data-[orientation=horizontal]/timeline:not-last:pe-8 group-data-[orientation=vertical]/timeline:not-last:pb-6 has-[+[data-completed]]:**:data-[slot=timeline-separator]:bg-primary",
      className,
    ),
    children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

function TimelineSeparator({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div">) {
  const defaultProps = {
    "aria-hidden": true,
    "data-slot": "timeline-separator",
    className: cn(
      "group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=vertical]/timeline:-start-6 group-data-[orientation=vertical]/timeline:-translate-x-1/2 rtl:group-data-[orientation=vertical]/timeline:translate-x-1/2 absolute self-start bg-border group-last/timeline-item:hidden group-data-[orientation=horizontal]/timeline:h-px group-data-[orientation=vertical]/timeline:h-[calc(100%-1rem-0.25rem)] group-data-[orientation=horizontal]/timeline:w-[calc(100%-1rem-0.25rem)] group-data-[orientation=vertical]/timeline:w-px group-data-[orientation=horizontal]/timeline:translate-x-4.5 rtl:group-data-[orientation=horizontal]/timeline:-translate-x-4.5 group-data-[orientation=vertical]/timeline:translate-y-4.5",
      className,
    ),
    children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

function TimelineTitle({ className, render, children, ...props }: useRender.ComponentProps<"h3">) {
  const defaultProps = {
    "data-slot": "timeline-title",
    className: cn("font-medium text-sm", className),
    children,
  };

  return useRender({
    defaultTagName: "h3",
    render,
    props: mergeProps<"h3">(defaultProps, props),
  });
}

export {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
};
