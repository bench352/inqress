import {
  Card,
  CardActionArea,
  Chip,
  Divider,
  Grid,
  Stack,
  Typography,
} from "@mui/material";
import type { ParticipantItem } from "../useEventDetail";

interface Props {
  participants: ParticipantItem[];
  onOpen: (participantId: string) => void;
}

export default function WalkInSection({ participants, onOpen }: Props) {
  return (
    <>
      <Divider>
        <Typography variant="h6" color="textSecondary">
          Walk-in guests
        </Typography>
      </Divider>

      <Grid container spacing={2}>
        {participants.map((p) => (
          <Grid key={p.id} size={{ xs: 12, sm: 6 }}>
            <Card variant="outlined" sx={{ height: "100%" }}>
              <CardActionArea onClick={() => onOpen(p.id)} sx={{ p: 2 }}>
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
    </>
  );
}
