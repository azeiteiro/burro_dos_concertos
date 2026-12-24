// Jest can't require() the ESM-only Prisma 8 packages (see jest.config.ts).
// The combinators just tag their arguments so predicates can be inspected in tests.
export const and = (...parts: unknown[]) => ({ and: parts });
export const or = (...parts: unknown[]) => ({ or: parts });
export const not = (part: unknown) => ({ not: part });
