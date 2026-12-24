import dotenv from "dotenv";
import path from "path";
import {
  defineConfig as ormConfig,
  postgres18,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

// Load the environment-specific .env file (same selection as src/config/env.ts)
const envFile =
  process.env.NODE_ENV === "test"
    ? ".env.test"
    : process.env.NODE_ENV === "production"
      ? ".env.production"
      : ".env.local";

dotenv.config({ path: path.resolve(process.cwd(), envFile), quiet: true });

// Fallback to .env if the specific file doesn't exist
if (!process.env.DATABASE_URL) {
  dotenv.config({ quiet: true });
}

export default definePrismaConfig({
  orm: ormConfig({
    contract: prisma7Schema("prisma/schema.prisma", {
      requiredCapabilities: [...postgres18, ...postgresDriver],
    }),
    output: "src/prisma",
    db: {
      connection: process.env["DATABASE_URL"]!,
    },
  }),
});
