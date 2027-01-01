import type { ReactNode } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import {
  accentOnSurface,
  KIOSK_MARKS_SURFACE,
  kioskAccentClass,
  kioskContainedSx,
} from "./kioskStyles";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import EmailIcon from "@mui/icons-material/Email";
import MeetingRoomOutlinedIcon from "@mui/icons-material/MeetingRoomOutlined";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import TouchAppOutlinedIcon from "@mui/icons-material/TouchAppOutlined";

export const DEFAULT_KIOSK_MESSAGE =
  "Please present your QR code to the receptionist.";

interface Props {
  eventName?: string;
  sessionName?: string;
  message?: string;
  accentColor: string | null;
  coverUrl: string | null;
  onPhone?: () => void;
  onEmail?: () => void;
  onWalkIn?: () => void;
  footer?: ReactNode;
}

/**
 * The kiosk's idle screen, shared with the admin preview so both stay in step.
 * Fill it with a box of the kiosk's size; it fills whatever it is placed in.
 * Both callers mount the kiosk theme, so the variants and button styles apply.
 */
export default function CoverScreen({
  eventName,
  sessionName,
  message,
  accentColor,
  coverUrl,
  onPhone,
  onEmail,
  onWalkIn,
  footer,
}: Props) {
  return (
    <Box
      sx={{
        display: "flex",
        flex: 1,
        height: "100%",
        width: "100%",
        minWidth: 0,
      }}
    >
      {/* Left: cover, natural aspect, full height, capped at half the width */}
      {coverUrl && (
        <Box
          sx={{
            maxWidth: "50%",
            flex: "0 0 auto",
            alignSelf: "stretch",
            overflow: "hidden",
            bgcolor: "#111",
          }}
        >
          <Box
            component="img"
            src={coverUrl}
            alt=""
            sx={{ height: "100%", width: "auto", display: "block" }}
          />
        </Box>
      )}

      {/* Right */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          position: "relative",
          p: 4,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: 6,
        }}
      >
        <Box
          sx={{
            alignSelf: "stretch",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1.5,
          }}
        >
          <Typography
            variant="kioskEventName"
            sx={{
              color: accentOnSurface(
                accentColor ?? "#000000",
                KIOSK_MARKS_SURFACE,
              ),
              display: "-webkit-box",
              overflow: "hidden",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 3,
            }}
          >
            {eventName}
          </Typography>
          {sessionName && (
            <Stack
              aria-label={`Active session: ${sessionName}`}
              direction="row"
              spacing={1}
              sx={{
                maxWidth: "100%",
                minWidth: 0,
                px: 2,
                py: 1.5,
                bgcolor: "grey.100",
                borderRadius: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AccessTimeIcon
                aria-hidden
                sx={{
                  color: accentOnSurface(
                    accentColor ?? "#000000",
                    KIOSK_MARKS_SURFACE,
                  ),
                  flexShrink: 0,
                }}
              />
              <Typography variant="kioskSubtitle" noWrap sx={{ minWidth: 0 }}>
                {sessionName}
              </Typography>
            </Stack>
          )}
          <Typography variant="kioskBody">
            {message?.trim() || DEFAULT_KIOSK_MESSAGE}
          </Typography>
        </Box>

        <Stack spacing={2} sx={{ width: "100%", maxWidth: 420, mt: 2 }}>
          <Typography variant="kioskSectionHeading">
            Cannot scan QR code?
          </Typography>
          {onPhone && (
            <Button
              variant="contained"
              size="large"
              className={kioskAccentClass}
              startIcon={<PhoneAndroidIcon fontSize="inherit" />}
              onClick={onPhone}
              sx={{
                height: "70px",
                py: 1,
                fontSize: "1.5rem",
                ...kioskContainedSx(accentColor ?? "#000000"),
              }}
            >
              Check in with phone No.
            </Button>
          )}
          <Button
            variant="contained"
            size="large"
            className={kioskAccentClass}
            startIcon={<EmailIcon fontSize="inherit" />}
            onClick={onEmail}
            tabIndex={onEmail ? undefined : -1}
            sx={{
              height: "70px",
              py: 1,
              fontSize: "1.5rem",
              ...kioskContainedSx(accentColor ?? "#000000"),
            }}
          >
            Check in with email
          </Button>
          {onWalkIn && (
            <Button
              variant="outlined"
              size="large"
              startIcon={<MeetingRoomOutlinedIcon fontSize="inherit" />}
              onClick={onWalkIn}
              sx={{
                height: "70px",
                py: 1,
                fontSize: "1.5rem",
              }}
            >
              I'm a walk-in guest
            </Button>
          )}
          <Stack
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
              justifyContent: "center",
              color: "text.secondary",
            }}
          >
            <TouchAppOutlinedIcon fontSize="medium" />
            <Typography variant="kioskHint">
              Tap an option on the screen to continue
            </Typography>
          </Stack>
        </Stack>

        {footer}
      </Box>
    </Box>
  );
}
