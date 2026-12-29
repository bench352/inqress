import { type FormEvent, useState } from "react";
import { Box, Button, Stack, TextField } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useApi } from "../../../api";
import AppDialog from "@/components/AppDialog";
import type { ParticipantItem } from "../useEventDetail";

interface Props {
  open: boolean;
  participant: ParticipantItem;
  eventId: string;
  onClose: () => void;
}

export default function EditParticipantDialog({
  open,
  participant,
  eventId,
  onClose,
}: Props) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  const identityLocked =
    participant.managedBy?.overwritesDetails === true &&
    participant.detached !== true;
  const sourceName = participant.managedBy?.name ?? "the data source";
  const [title, setTitle] = useState(participant.title ?? "");
  const [name, setName] = useState(participant.name);
  const [email, setEmail] = useState(participant.email ?? "");
  const [rawPhone, setRawPhone] = useState(participant.rawPhone ?? "");
  const [attributeValues, setAttributeValues] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      participant.attributes.map((attribute) => [
        attribute.id,
        attribute.value,
      ]),
    ),
  );
  const [submitted, setSubmitted] = useState(false);
  const nameError = submitted && !name.trim();

  const mutation = useMutation({
    mutationFn: async () => {
      await api.put(`/api/events/${eventId}/participants/${participant.id}`, {
        title: title || null,
        name,
        email: email || null,
        rawPhone: rawPhone || null,
        attributes: participant.attributes
          .filter((attribute) => !attribute.locked)
          .map((attribute) => ({
            id: attribute.id,
            value: attributeValues[attribute.id] ?? attribute.value,
          })),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      enqueueSnackbar("Participant details saved.", { variant: "success" });
      onClose();
    },
    onError: () => {
      enqueueSnackbar("Could not save this participant. Try again.", {
        variant: "error",
      });
    },
  });

  const handleSave = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim()) return;
    mutation.mutate();
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Edit details"
      actions={
        <>
          <Button type="button" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="edit-participant-form"
            loading={mutation.isPending}
          >
            Save
          </Button>
        </>
      }
    >
      <Box
        component="form"
        id="edit-participant-form"
        onSubmit={handleSave}
        noValidate
      >
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
            disabled={identityLocked}
            placeholder="e.g. Mr., Mrs., Dr."
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            fullWidth
            required
            disabled={identityLocked}
            error={nameError}
            helperText={
              nameError
                ? "Enter the participant's name."
                : identityLocked
                  ? `Managed by ${sourceName}. Detach to edit.`
                  : undefined
            }
          />
          <TextField
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            fullWidth
            type="email"
            disabled={identityLocked}
            placeholder="Optional"
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Phone"
            value={rawPhone}
            onChange={(e) => setRawPhone(e.target.value)}
            fullWidth
            disabled={identityLocked}
            placeholder="Optional"
            slotProps={{ inputLabel: { shrink: true } }}
          />
          {participant.attributes.map((attribute) => (
            <TextField
              key={attribute.id}
              label={attribute.name}
              value={attributeValues[attribute.id] ?? attribute.value}
              onChange={(e) =>
                setAttributeValues((current) => ({
                  ...current,
                  [attribute.id]: e.target.value,
                }))
              }
              fullWidth
              disabled={attribute.locked}
              placeholder="Optional"
              helperText={
                attribute.locked
                  ? `From ${sourceName}. Detach to edit.`
                  : identityLocked
                    ? "Not in the sheet."
                    : undefined
              }
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { maxLength: 200 },
              }}
            />
          ))}
        </Stack>
      </Box>
    </AppDialog>
  );
}
