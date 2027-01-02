import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { Box, keyframes, Slide } from "@mui/material";
import type { TransitionProps } from "@mui/material/transitions";

/** Fade-to-white step lengths: out, then in, scaled for the booth screen. */
export const FADE_OUT_MS = 250;
export const FADE_IN_MS = 400;
/** The walk-in option's slide step lengths, scaled for the booth screen. */
const SLIDE_IN_MS = 300;
export const SLIDE_OUT_MS = 250;
/** Small notice and alert cards; same scale as the slide. */
export const CARD_ENTER_MS = 300;
export const CARD_EXIT_MS = 250;

const layerSx = { position: "absolute", inset: 0 } as const;

const slideUp = keyframes`
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
`;
const slideDown = keyframes`
  from { transform: translateY(0); }
  to { transform: translateY(100%); }
`;
const revealFade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

/** The fullScreen Dialog transition the phone and email options open with. */
export const SlideUpTransition = forwardRef(function SlideUpTransition(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>,
) {
  return (
    <Slide
      direction="up"
      ref={ref}
      {...props}
      timeout={{ enter: SLIDE_IN_MS, exit: SLIDE_OUT_MS }}
    />
  );
});

type Phase =
  | { kind: "idle" }
  | {
      kind: "fade-out";
      base: ReactNode;
      top: ReactNode | null;
      topAnim: "in" | "out" | null;
    }
  | { kind: "fade-in"; node: ReactNode }
  | { kind: "slide-in"; home: ReactNode }
  | { kind: "cover"; home: ReactNode }
  | { kind: "slide-out"; walkin: ReactNode };

interface Props {
  screenKey: string;
  /** False while the boot screen covers the kiosk; the first frame fades in once true. */
  booted: boolean;
  /** Bumped after an option fades out, to fade the frame it covered back in. */
  reveal: number;
  children: (container: HTMLElement | null) => ReactNode;
}

/**
 * Animates the kiosk between screens: the guest's options slide up over home
 * and slide back down; every other screen change fades out to white and the
 * next screen fades in (it mounts at fade-in start, so its sound plays then).
 * The new screen never paints before the outgoing one has faded out.
 */
export function KioskScreenTransition({
  screenKey,
  booted,
  reveal,
  children,
}: Props) {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const fresh = children(containerEl);

  // Only written in effects; the transition start reads the last committed
  // frame so the outgoing screen keeps its component instance while it leaves.
  const latestRef = useRef({ key: screenKey, node: fresh });
  const lastRef = useRef({ key: screenKey, node: fresh });

  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [shownKey, setShownKey] = useState(screenKey);
  const [revealState, setRevealState] = useState({
    token: reveal,
    key: 0,
    animating: false,
  });

  // Phases that render the current frame (everything but the fades).
  const freshDisplayed =
    (phase.kind === "idle" && screenKey === shownKey) ||
    phase.kind === "slide-in" ||
    phase.kind === "cover" ||
    phase.kind === "slide-out";

  useEffect(() => {
    latestRef.current = { key: screenKey, node: fresh };
    if (freshDisplayed) lastRef.current = { key: screenKey, node: fresh };
  });

  useEffect(() => {
    if (phase.kind === "slide-in") {
      const timer = window.setTimeout(() => {
        setPhase({ kind: "cover", home: phase.home });
        setShownKey("walkin");
      }, SLIDE_IN_MS);
      return () => window.clearTimeout(timer);
    }
    if (phase.kind === "slide-out") {
      const timer = window.setTimeout(
        () => setPhase({ kind: "idle" }),
        SLIDE_OUT_MS,
      );
      return () => window.clearTimeout(timer);
    }
    if (phase.kind === "fade-out") {
      const timer = window.setTimeout(() => {
        const latest = latestRef.current;
        setShownKey(latest.key);
        setPhase({ kind: "fade-in", node: latest.node });
      }, FADE_OUT_MS);
      return () => window.clearTimeout(timer);
    }
    if (phase.kind === "fade-in") {
      const timer = window.setTimeout(
        () => setPhase({ kind: "idle" }),
        FADE_IN_MS,
      );
      return () => window.clearTimeout(timer);
    }
  }, [phase]);

  useEffect(() => {
    if (!revealState.animating) return;
    const timer = window.setTimeout(
      () =>
        setRevealState((state) => ({
          ...state,
          animating: false,
        })),
      FADE_IN_MS,
    );
    return () => window.clearTimeout(timer);
  }, [revealState.animating, revealState.key]);

  // Adjusting state during render keeps the mismatched frame from painting.
  // The outgoing screen is the last committed frame, held in a ref so keeping
  // its component instance alive across renders does not re-trigger state.
  if (reveal !== revealState.token) {
    const animate = phase.kind === "idle" && screenKey === shownKey;
    setRevealState({
      token: reveal,
      key: animate ? revealState.key + 1 : revealState.key,
      animating: animate,
    });
  }
  let nextPhase: Phase | null = null;
  let nextShownKey = shownKey;
  /* eslint-disable react-hooks/refs -- reads the last committed frame to leave with */
  if (phase.kind === "idle" && screenKey !== shownKey) {
    const last = lastRef.current.node;
    if (shownKey === "home" && screenKey === "walkin") {
      nextPhase = { kind: "slide-in", home: last };
    } else if (shownKey === "walkin" && screenKey === "home") {
      nextPhase = { kind: "slide-out", walkin: last };
      nextShownKey = "home";
    } else {
      nextPhase = { kind: "fade-out", base: last, top: null, topAnim: null };
    }
  } else if (phase.kind === "fade-in" && screenKey !== shownKey) {
    nextPhase = {
      kind: "fade-out",
      base: phase.node,
      top: null,
      topAnim: null,
    };
  } else if (phase.kind === "slide-in" && screenKey !== "walkin") {
    nextPhase = {
      kind: "fade-out",
      base: phase.home,
      top: lastRef.current.node,
      topAnim: "in",
    };
  } else if (phase.kind === "cover" && screenKey !== "walkin") {
    const last = lastRef.current.node;
    if (screenKey === "home") {
      nextPhase = { kind: "slide-out", walkin: last };
      nextShownKey = "home";
    } else {
      nextPhase = {
        kind: "fade-out",
        base: phase.home,
        top: last,
        topAnim: null,
      };
    }
  } else if (phase.kind === "slide-out" && screenKey !== "home") {
    nextPhase = {
      kind: "fade-out",
      base: lastRef.current.node,
      top: phase.walkin,
      topAnim: "out",
    };
  }
  if (nextPhase !== null) {
    setPhase(nextPhase);
    if (nextShownKey !== shownKey) setShownKey(nextShownKey);
    return null;
  }
  /* eslint-enable react-hooks/refs */

  let base: ReactNode;
  let top: ReactNode | null = null;
  let topAnim: "in" | "out" | null = null;
  let opacity: 0 | 1;
  let duration: number;

  if (phase.kind === "idle") {
    base = fresh;
    opacity = booted ? 1 : 0;
    duration = booted ? FADE_IN_MS : 0;
  } else if (phase.kind === "fade-out") {
    base = phase.base;
    top = phase.top;
    topAnim = phase.topAnim;
    opacity = 0;
    duration = FADE_OUT_MS;
  } else if (phase.kind === "fade-in") {
    base = phase.node;
    opacity = 1;
    duration = FADE_IN_MS;
  } else if (phase.kind === "slide-in") {
    base = phase.home;
    top = fresh;
    topAnim = "in";
    opacity = 1;
    duration = 0;
  } else if (phase.kind === "cover") {
    base = phase.home;
    top = fresh;
    opacity = 1;
    duration = 0;
  } else {
    base = fresh;
    top = phase.walkin;
    topAnim = "out";
    opacity = 1;
    duration = 0;
  }

  return (
    <Box
      ref={setContainerEl}
      style={{
        opacity,
        transitionProperty: "opacity",
        transitionDuration: `${duration}ms`,
        transitionTimingFunction: "ease",
      }}
      sx={{
        position: "relative",
        height: "100dvh",
        overflow: "hidden",
        bgcolor: "background.paper",
      }}
    >
      <Box sx={{ ...layerSx, zIndex: 0 }}>
        <Box
          key={revealState.key}
          sx={{
            width: "100%",
            height: "100%",
            animation: revealState.animating
              ? `${revealFade} ${FADE_IN_MS}ms ease`
              : undefined,
          }}
        >
          {base}
        </Box>
      </Box>
      {top !== null && (
        <Box
          sx={{
            ...layerSx,
            zIndex: 1,
            animation:
              topAnim === "in"
                ? `${slideUp} ${SLIDE_IN_MS}ms ease-out`
                : topAnim === "out"
                  ? `${slideDown} ${SLIDE_OUT_MS}ms ease-in forwards`
                  : undefined,
          }}
        >
          {top}
        </Box>
      )}
    </Box>
  );
}

/**
 * Fades whatever the dialog renders back out to white and the next phase back
 * in, so a phase change never jumps.
 */
export function KioskPhaseFade({
  phaseKey,
  children,
}: {
  phaseKey: string;
  children: ReactNode;
}) {
  const latestRef = useRef({ key: phaseKey, node: children });
  const lastRef = useRef({ key: phaseKey, node: children });
  const [stage, setStage] = useState<"idle" | "out" | "in">("idle");
  const [shownKey, setShownKey] = useState(phaseKey);
  const [frozen, setFrozen] = useState<ReactNode>(null);

  useEffect(() => {
    latestRef.current = { key: phaseKey, node: children };
    if (stage === "idle") lastRef.current = { key: phaseKey, node: children };
  });

  useEffect(() => {
    if (stage === "out") {
      const timer = window.setTimeout(() => {
        const latest = latestRef.current;
        setFrozen(latest.node);
        setShownKey(latest.key);
        setStage("in");
      }, FADE_OUT_MS);
      return () => window.clearTimeout(timer);
    }
    if (stage === "in") {
      const timer = window.setTimeout(() => setStage("idle"), FADE_IN_MS);
      return () => window.clearTimeout(timer);
    }
  }, [stage]);

  if (phaseKey !== shownKey && stage !== "out") {
    if (stage === "idle") {
      // The outgoing phase is the last committed frame.
      setFrozen(lastRef.current.node);
    }
    setStage("out");
    return null;
  }

  let base: ReactNode;
  let opacity: 0 | 1;
  let duration: number;
  if (stage === "idle") {
    base = children;
    opacity = 1;
    duration = 0;
  } else if (stage === "out") {
    base = frozen;
    opacity = 0;
    duration = FADE_OUT_MS;
  } else {
    base = frozen;
    opacity = 1;
    duration = FADE_IN_MS;
  }

  return (
    <Box
      style={{
        opacity,
        transitionProperty: "opacity",
        transitionDuration: `${duration}ms`,
        transitionTimingFunction: "ease",
      }}
      sx={{ height: "100%", width: "100%" }}
    >
      {base}
    </Box>
  );
}
