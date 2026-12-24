import dotenv from "dotenv";
import path from "path";

// Load the environment-specific .env file. Importing this module for its side effect makes
// any module that reads process.env at import time independent of import order.
const envFile =
  process.env.NODE_ENV === "test"
    ? ".env.test"
    : process.env.NODE_ENV === "production"
      ? ".env.production"
      : ".env.local";

dotenv.config({ path: path.resolve(process.cwd(), envFile) });

// Fallback to .env if specific file doesn't exist
if (!process.env.DATABASE_URL) {
  dotenv.config();
}
