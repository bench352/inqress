import { Divider, Grid, Typography } from "@mui/material";

interface Props {
  attributes: { id: string; name: string; value: string }[];
}

export default function AttributeValueGrid({ attributes }: Props) {
  return (
    <>
      <Divider sx={{ my: 1.5 }} />
      <Grid component="dl" container spacing={1.5} sx={{ m: 0 }}>
        {attributes.map((attribute) => {
          const empty = attribute.value.trim() === "";
          return (
            <Grid key={attribute.id} size={{ xs: 12, sm: 6 }}>
              <Typography
                component="dt"
                variant="caption"
                color="text.secondary"
              >
                {attribute.name}
              </Typography>
              <Typography
                component="dd"
                variant="body1"
                color={empty ? "text.secondary" : undefined}
                sx={{ m: 0, overflowWrap: "anywhere" }}
              >
                {empty ? "-" : attribute.value}
              </Typography>
            </Grid>
          );
        })}
      </Grid>
    </>
  );
}
