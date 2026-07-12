// Loaded first (as a side-effect import) so DATABASE_URL / ANTHROPIC_API_KEY are
// present before any module that reads them at import time.
import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });
