import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRouter from "./routes/auth.js";
import rateLimit from "express-rate-limit";
import aiRouter from "./routes/ai.js";
import projectsRouter from "./routes/projects.js";
import tasksRouter from "./routes/tasks.js";
import collaborationRouter from "./routes/collaboration.js";
import notificationsRouter from "./routes/notifications.js";
import usersRouter from "./routes/users.js";
import workspaceRouter from "./routes/workspace.js";
import importRouter from "./routes/import.js";
import { generateDeadlineNotifications } from "./notifications.js";
import { database } from "./db.js";
import { requireOrigin, requireUser } from "./middleware/access.js";
import { subscribe } from "./events.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

const port = Number(process.env.PORT) || 5000;
const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

app.use(cors({ origin: clientUrl, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));

app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
app.use("/api/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  // Session checks and profile reads must not consume the login-attempt allowance.
  skip: (req) => req.method !== "POST" || !["/login", "/register", "/password", "/change-password", "/reset-password"].includes(req.path),
  message: { success: false, message: "Too many authentication attempts. Please try again in 15 minutes." },
}), authRouter);
app.use("/api/ai", requireOrigin, requireUser, rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false }), aiRouter);
app.get("/api/events", requireUser, (req,res) => subscribe(req,res,null));
app.use("/api/workspace", workspaceRouter);
app.use("/api/import", importRouter);
app.use("/api/users", usersRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/notifications", notificationsRouter);
app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "TaskFlow AI backend is running",
  });
});
app.get("/api/ready", async (_req,res) => {
  try { await database().query("SELECT 1"); res.json({success:true,message:"Database is reachable."}); }
  catch { res.status(503).json({success:false,message:"Database is unavailable."}); }
});
app.use("/api", collaborationRouter);

const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  console.error("Request failed:", error instanceof Error ? error.name : "unknown error");
  if (res.headersSent) { next(error); return; }
  if (error && typeof error === "object" && "type" in error && error.type === "entity.parse.failed") { res.status(400).json({success:false,message:"Invalid JSON."}); return; }
  if (error && typeof error === "object" && "type" in error && error.type === "entity.too.large") { res.status(413).json({success:false,message:"Request body is too large."}); return; }
  res.status(500).json({ success: false, message: "The request could not be completed." });
};
app.use(handleError);

const reminderTimer = setInterval(() => {
  void generateDeadlineNotifications().catch(() => console.error("Unable to generate deadline notifications"));
}, 60_000);
reminderTimer.unref();

app.listen(port, () => {
  console.log(`TaskFlow AI server running on http://localhost:${port}`);
});
