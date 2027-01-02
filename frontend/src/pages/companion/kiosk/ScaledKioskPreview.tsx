import { useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Skeleton } from "@mui/material";

/** A booth screen at its design size, scaled down to whatever width it gets. */
export default function ScaledKioskPreview({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Box
      ref={ref}
      role="img"
      aria-label={label}
      sx={{
        width: "100%",
        aspectRatio: "16 / 9",
        position: "relative",
        overflow: "hidden",
        borderRadius: 1,
        border: 1,
        borderColor: "divider",
      }}
    >
      {width > 0 ? (
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 1920,
            height: 1080,
            transform: `scale(${width / 1920})`,
            transformOrigin: "top left",
            pointerEvents: "none",
          }}
        >
          {children}
        </Box>
      ) : (
        <Skeleton
          variant="rounded"
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            borderRadius: 0,
          }}
        />
      )}
    </Box>
  );
}
