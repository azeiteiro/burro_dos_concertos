// Jest can't require() the ESM-only Prisma 8 packages, so `#/prisma/db` is mapped here
// (see jest.config.ts). Tests that exercise Prisma 8 queries mock it themselves.
export const db = {
  orm: { public: {} },
};
