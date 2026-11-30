import "dotenv/config";
import { database } from "./db.js";

const email=process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run grant-admin -- user@example.com");
  process.exitCode=1;
} else {
  const pool=database();
  try {
    const result=await pool.query("UPDATE users SET role='admin',updated_at=now() WHERE lower(email)=$1",[email]);
    if(!result.rowCount){console.error("No registered user with that email was found.");process.exitCode=1;}
    else console.log("Administrator role granted.");
  } finally {await pool.end();}
}
