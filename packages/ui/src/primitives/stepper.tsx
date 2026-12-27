// Ours, on Base UI primitives (shadcn/ui base-nova styling).
// Composable multi-step primitive supporting both tabbed workflows and navigation lists via three
// capabilities: `role` override on the root, pass-through props on `StepperNav` (such as
// `aria-label`), and `render` on `StepperItem` for `<li>` rendering. Triggers meet the 44 × 44 px
// target size (`min-h-11 min-w-11`), use
// logical start alignment, wrapping titles (`leading-snug`), and full-strength focus rings.
// Tab/panel IDs are scoped via `useId()`; arrow keys traverse enabled triggers in DOM order
// and swap left/right in RTL (from `dir` or Base UI's `DirectionProvider`).
// A client component because it manages active step state via React Context, generates unique
// IDs with `useId`, and handles keyboard focus navigation across step triggers.
"use client";

import type { HTMLAttributes, KeyboardEvent, ReactNode } from "react";
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDirection } from "@base-ui/react/direction-provider";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@shopblok/ui/lib/utils";

type StepperOrientation = "horizontal" | "vertical";
type StepState = "active" | "completed" | "inactive" | "loading";

type StepIndicators = {
  active?: ReactNode;
  completed?: ReactNode;
  inactive?: ReactNode;
  loading?: ReactNode;
};

interface StepperContextValue {
  activeStep: number;
  setActiveStep: (step: number) => void;
  stepsCount: number;
  orientation: StepperOrientation;
  rtl: boolean;
  baseId: string;
  getTriggers: () => HTMLElement[];
  focusNext: (current: HTMLElement) => void;
  focusPrev: (current: HTMLElement) => void;
  focusFirst: () => void;
  focusLast: () => void;
  indicators: StepIndicators;
}

interface StepItemContextValue {
  step: number;
  state: StepState;
  isDisabled: boolean;
  isLoading: boolean;
}

const StepperContext = createContext<StepperContextValue | undefined>(undefined);
const StepItemContext = createContext<StepItemContextValue | undefined>(undefined);
const EMPTY_INDICATORS: StepIndicators = {};

function useStepper() {
  const ctx = useContext(StepperContext);
  if (!ctx) {
    throw new Error("useStepper must be used within a Stepper");
  }
  return ctx;
}

function useStepItem() {
  const ctx = useContext(StepItemContext);
  if (!ctx) {
    throw new Error("useStepItem must be used within a StepperItem");
  }
  return ctx;
}

/** Recursively count `StepperItem` descendants across navs, fragments, and wrappers. */
function countStepItems(children: ReactNode): number {
  let total = 0;
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === StepperItem) {
      total += 1;
    } else {
      total += countStepItems(child.props.children);
    }
  }
  return total;
}

interface StepperProps extends HTMLAttributes<HTMLDivElement> {
  defaultValue?: number;
  value?: number;
  onValueChange?: (value: number) => void;
  orientation?: StepperOrientation;
  indicators?: StepIndicators;
}

function Stepper({
  defaultValue = 1,
  value,
  onValueChange,
  orientation = "horizontal",
  className,
  children,
  indicators = EMPTY_INDICATORS,
  dir,
  role = "tablist",
  ...props
}: StepperProps) {
  const directionFromContext = useDirection();
  const rtl = (dir === "rtl" || dir === "ltr" ? dir : directionFromContext) === "rtl";
  const [internalStep, setInternalStep] = useState(defaultValue);
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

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

  // Query enabled triggers on demand so DOM order stays exact and nested steppers stay isolated.
  const getTriggers = useCallback(() => {
    const root = rootRef.current;
    if (!root) return [];
    const nodes = root.querySelectorAll<HTMLElement>(
      "[data-slot=stepper-trigger]:not(:disabled):not([aria-disabled='true'])",
    );
    return Array.from(nodes).filter((node) => node.closest("[data-slot=stepper]") === root);
  }, []);

  const moveFocus = useCallback(
    (current: HTMLElement, delta: number) => {
      const triggers = getTriggers();
      if (triggers.length === 0) return;
      const index = triggers.indexOf(current);
      const targetIndex =
        index === -1
          ? delta > 0
            ? 0
            : triggers.length - 1
          : (index + delta + triggers.length) % triggers.length;
      triggers[targetIndex]?.focus();
    },
    [getTriggers],
  );

  const focusNext = useCallback((current: HTMLElement) => moveFocus(current, 1), [moveFocus]);
  const focusPrev = useCallback((current: HTMLElement) => moveFocus(current, -1), [moveFocus]);
  const focusFirst = useCallback(() => {
    getTriggers()[0]?.focus();
  }, [getTriggers]);
  const focusLast = useCallback(() => {
    getTriggers().at(-1)?.focus();
  }, [getTriggers]);

  const contextValue = useMemo<StepperContextValue>(
    () => ({
      activeStep,
      setActiveStep,
      stepsCount: countStepItems(children),
      orientation,
      rtl,
      baseId,
      getTriggers,
      focusNext,
      focusPrev,
      focusFirst,
      focusLast,
      indicators,
    }),
    [
      activeStep,
      setActiveStep,
      children,
      orientation,
      rtl,
      baseId,
      getTriggers,
      focusNext,
      focusPrev,
      focusFirst,
      focusLast,
      indicators,
    ],
  );

  return (
    <StepperContext.Provider value={contextValue}>
      <div
        ref={rootRef}
        role={role}
        aria-orientation={role === "tablist" ? orientation : undefined}
        data-slot="stepper"
        data-orientation={orientation}
        dir={dir}
        className={cn("w-full", className)}
        {...props}
      >
        {children}
      </div>
    </StepperContext.Provider>
  );
}

type StepperItemProps = useRender.ComponentProps<"div"> & {
  step: number;
  completed?: boolean;
  disabled?: boolean;
  loading?: boolean;
};

function StepperItem({
  step,
  completed = false,
  disabled = false,
  loading = false,
  className,
  children,
  render,
  ...props
}: StepperItemProps) {
  const { activeStep } = useStepper();

  const state: StepState =
    completed || step < activeStep ? "completed" : step === activeStep ? "active" : "inactive";
  const isLoading = loading && step === activeStep;

  const defaultProps = {
    "data-slot": "stepper-item",
    "data-state": state,
    ...(isLoading ? { "data-loading": true } : {}),
    className: cn(
      "group/step flex items-center justify-center not-last:flex-1 group-data-[orientation=horizontal]/stepper-nav:flex-row group-data-[orientation=vertical]/stepper-nav:flex-col",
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
    <StepItemContext.Provider value={{ step, state, isDisabled: disabled, isLoading }}>
      {element}
    </StepItemContext.Provider>
  );
}

type StepperTriggerProps = useRender.ComponentProps<"button">;

function StepperTrigger({ className, children, tabIndex, render, ...props }: StepperTriggerProps) {
  const { step, state, isDisabled, isLoading } = useStepItem();
  const {
    activeStep,
    setActiveStep,
    baseId,
    orientation,
    rtl,
    focusNext,
    focusPrev,
    focusFirst,
    focusLast,
  } = useStepper();

  const isSelected = activeStep === step;
  const nextArrow = orientation === "horizontal" && rtl ? "ArrowLeft" : "ArrowRight";
  const prevArrow = orientation === "horizontal" && rtl ? "ArrowRight" : "ArrowLeft";

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    if (event.key === nextArrow || event.key === "ArrowDown") {
      event.preventDefault();
      focusNext(event.currentTarget);
    } else if (event.key === prevArrow || event.key === "ArrowUp") {
      event.preventDefault();
      focusPrev(event.currentTarget);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusFirst();
    } else if (event.key === "End") {
      event.preventDefault();
      focusLast();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setActiveStep(step);
    }
  };

  const defaultProps = {
    role: "tab",
    id: `${baseId}-tab-${step}`,
    "aria-selected": isSelected,
    "aria-controls": `${baseId}-panel-${step}`,
    tabIndex: typeof tabIndex === "number" ? tabIndex : isSelected ? 0 : -1,
    "data-slot": "stepper-trigger",
    "data-state": state,
    ...(isLoading ? { "data-loading": true } : {}),
    disabled: isDisabled,
    className: cn(
      "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-start outline-none focus-visible:z-10 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60",
      "gap-2.5 rounded-full",
      className,
    ),
    onClick: () => {
      if (isDisabled) return;
      setActiveStep(step);
    },
    onKeyDown,
    children,
  };

  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(defaultProps, props),
  });
}

function StepperIndicator({ children, className }: React.ComponentProps<"div">) {
  const { state, isLoading } = useStepItem();
  const { indicators } = useStepper();

  const customIndicator = (isLoading ? indicators.loading : undefined) ?? indicators[state];
  const content = customIndicator ?? children;

  return (
    <div
      data-slot="stepper-indicator"
      data-state={state}
      className={cn(
        "relative flex size-6 shrink-0 items-center justify-center overflow-hidden border-background bg-accent text-accent-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:ring-2 data-[state=active]:ring-primary data-[state=active]:ring-offset-2 data-[state=active]:ring-offset-background data-[state=completed]:bg-primary data-[state=completed]:text-primary-foreground",
        "rounded-full text-xs",
        className,
      )}
    >
      <div className="absolute">{content}</div>
    </div>
  );
}

function StepperSeparator({ className }: React.ComponentProps<"div">) {
  const { state } = useStepItem();

  return (
    <div
      data-slot="stepper-separator"
      data-state={state}
      className={cn(
        "m-0.5 rounded-full bg-border group-data-[orientation=horizontal]/stepper-nav:h-px group-data-[orientation=horizontal]/stepper-nav:flex-1 group-data-[orientation=vertical]/stepper-nav:h-12 group-data-[orientation=vertical]/stepper-nav:w-px",
        className,
      )}
    />
  );
}

function StepperTitle({ children, className }: React.ComponentProps<"h3">) {
  const { state } = useStepItem();

  return (
    <h3
      data-slot="stepper-title"
      data-state={state}
      className={cn("text-sm leading-snug font-medium", className)}
    >
      {children}
    </h3>
  );
}

function StepperDescription({ children, className }: React.ComponentProps<"div">) {
  const { state } = useStepItem();

  return (
    <div
      data-slot="stepper-description"
      data-state={state}
      className={cn("text-xs text-muted-foreground", className)}
    >
      {children}
    </div>
  );
}

function StepperNav({ children, className, ...props }: HTMLAttributes<HTMLElement>) {
  const { activeStep, orientation } = useStepper();

  return (
    <nav
      data-slot="stepper-nav"
      data-state={activeStep}
      data-orientation={orientation}
      className={cn(
        "group/stepper-nav inline-flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    >
      {children}
    </nav>
  );
}

function StepperPanel({ children, className }: React.ComponentProps<"div">) {
  const { activeStep } = useStepper();

  return (
    <div data-slot="stepper-panel" data-state={activeStep} className={cn("w-full", className)}>
      {children}
    </div>
  );
}

interface StepperContentProps extends HTMLAttributes<HTMLDivElement> {
  value: number;
  forceMount?: boolean;
}

function StepperContent({ value, forceMount, children, className, ...props }: StepperContentProps) {
  const { activeStep, baseId } = useStepper();
  const isActive = value === activeStep;

  if (!forceMount && !isActive) {
    return null;
  }

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      {...props}
      data-slot="stepper-content"
      data-state={activeStep}
      className={cn("w-full", className, !isActive && forceMount && "hidden")}
      hidden={!isActive && forceMount}
    >
      {children}
    </div>
  );
}

export {
  useStepper,
  useStepItem,
  Stepper,
  StepperItem,
  StepperTrigger,
  StepperIndicator,
  StepperSeparator,
  StepperTitle,
  StepperDescription,
  StepperPanel,
  StepperContent,
  StepperNav,
  type StepperProps,
  type StepperItemProps,
  type StepperTriggerProps,
  type StepperContentProps,
};
