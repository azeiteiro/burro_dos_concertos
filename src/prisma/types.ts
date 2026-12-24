import type { FieldOutputTypes } from "./contract.d.js";

// Row types for each model (scalar fields only, relations excluded), derived from the
// emitted Prisma contract so they follow schema.prisma after `pnpm contract:emit`.
// The contract marks fields readonly; the app mutates rows in memory (e.g. edit flow), as it did
// with the Prisma 7 client types, so they are made writable here.
type Row<T> = { -readonly [K in keyof T]: T[K] };

export type User = Row<FieldOutputTypes["public"]["User"]>;
export type Concert = Row<FieldOutputTypes["public"]["Concert"]>;
export type ConcertResponse = Row<FieldOutputTypes["public"]["ConcertResponse"]>;

// Mirrors the `ResponseType` enum in schema.prisma. The contract only exposes it as a string
// union, so the runtime values live here.
export const ResponseType = {
  going: "going",
  interested: "interested",
  not_going: "not_going",
} as const;
export type ResponseType = (typeof ResponseType)[keyof typeof ResponseType];
