import { invalidSettings } from "../src/backend/deployment/config.mjs";
const launch = !process.argv.includes("--runtime");
const failures = invalidSettings(process.env, launch);
if (failures.length) {
  console.error("Configuration incomplete. Check " + failures.join(", ") + ".");
  process.exitCode = 1;
} else
  console.log(
    "Configuration format passed. Verify provider access and approvals separately.",
  );
