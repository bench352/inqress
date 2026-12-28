import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  Card,
  CardActionArea,
  Chip,
  Divider,
  Grid,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import type { ParticipantItem } from "../useEventDetail";

interface Props {
  participants: ParticipantItem[];
  onOpen: (participantId: string) => void;
}

// Vertical gutter between card rows — matches Grid `spacing={2}` (2 x 8px), so
// each measured band carries its own bottom gap and rows stay pixel-identical.
const BAND_GAP_PX = 16;
// Rough height of one band before it is measured: a walk-in card (name row +
// code) plus the row gap. measureElement refines every rendered row, so this
// only sizes offscreen rows.
const ROW_ESTIMATE_PX = 120;

export default function WalkInSection({ participants, onOpen }: Props) {
  const theme = useTheme();
  const cols = useMediaQuery(theme.breakpoints.up("sm")) ? 2 : 1;

  // Hold the callback in a ref so cards keep a stable handler across renders.
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });
  const handleOpen = useCallback((participantId: string) => {
    onOpenRef.current(participantId);
  }, []);

  // One band == one visual row of `cols` cards; chunking keeps the two-column
  // layout and gutters identical to the previous single Grid container.
  const bands = useMemo(() => {
    const out: ParticipantItem[][] = [];
    for (let i = 0; i < participants.length; i += cols) {
      out.push(participants.slice(i, i + cols));
    }
    return out;
  }, [participants, cols]);

  // A window virtualizer positions rows in document space, so it needs the
  // sizer's absolute Y offset (scrollMargin). Sections above resize on
  // measureElement corrections and on every check-in, which shifts this one;
  // observe <body> so any document-height change re-measures the offset.
  const sizerRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const hasRows = participants.length > 0;
  useLayoutEffect(() => {
    const el = sizerRef.current;
    if (!hasRows || !el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      setScrollMargin((prev) => (Math.abs(prev - top) < 0.5 ? prev : top));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [hasRows]);

  const virtualizer = useWindowVirtualizer({
    count: bands.length,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 2,
    scrollMargin,
    // Key rows by their first participant so cached measurements follow content
    // when the list re-sorts or the column count changes, not just the index.
    getItemKey: (index) => bands[index]?.[0]?.id ?? index,
  });

  if (!hasRows) return null;

  return (
    <>
      <Divider>
        <Typography variant="h6" color="textSecondary">
          Walk-in guests
        </Typography>
      </Divider>

      <Box
        ref={sizerRef}
        sx={{
          position: "relative",
          width: "100%",
          // Drop the trailing band gap so the section height matches the old
          // Grid container exactly (rows + gutters between them, none after).
          height: Math.max(virtualizer.getTotalSize() - BAND_GAP_PX, 0),
        }}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => (
          <Box
            key={virtualRow.key}
            ref={virtualizer.measureElement}
            data-index={virtualRow.index}
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${virtualRow.start - scrollMargin}px)`,
              paddingBottom: `${BAND_GAP_PX}px`,
            }}
          >
            <Grid container spacing={2}>
              {bands[virtualRow.index].map((p) => (
                <Grid key={p.id} size={{ xs: 12, sm: 6 }}>
                  <Card variant="outlined" sx={{ height: "100%" }}>
                    <CardActionArea
                      onClick={() => handleOpen(p.id)}
                      sx={{ p: 2 }}
                    >
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: "center" }}
                      >
                        <Typography
                          variant="h6"
                          sx={{ fontWeight: 600, flex: 1, minWidth: 0 }}
                        >
                          {p.title ? `${p.title} ` : ""}
                          {p.name}
                        </Typography>
                        {p.walkInWaiting && (
                          <Chip label="Waiting" color="warning" size="small" />
                        )}
                      </Stack>
                      <Typography
                        sx={{
                          mt: 0.5,
                          fontFamily: "monospace",
                          fontWeight: 700,
                          fontSize: 20,
                          letterSpacing: "0.08em",
                        }}
                      >
                        {p.walkInCode}
                      </Typography>
                    </CardActionArea>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Box>
        ))}
      </Box>
    </>
  );
}
