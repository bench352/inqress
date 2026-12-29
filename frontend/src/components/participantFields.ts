import type { AttributeDefinition } from "@/api/attributes";

export const PARTICIPANT_FIELDS = [
  "(Ignore)",
  "Title",
  "Name",
  "Phone",
  "Email",
] as const;

export type ParticipantField = (typeof PARTICIPANT_FIELDS)[number];

export interface MappingTarget {
  value: string;
  label: string;
}

export function mappingTargets(
  attributes: AttributeDefinition[],
): MappingTarget[] {
  return [
    ...PARTICIPANT_FIELDS.map((field) => ({
      value: field,
      label: field === "Name" ? "Name *" : field,
    })),
    ...attributes.flatMap((attribute) =>
      attribute.id === null
        ? []
        : [{ value: attribute.id, label: attribute.name }],
    ),
  ];
}

export function isBuiltInField(value: string): value is ParticipantField {
  return (PARTICIPANT_FIELDS as readonly string[]).includes(value);
}
