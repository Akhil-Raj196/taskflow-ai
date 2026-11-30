
import { Router } from "express";
import OpenAI from "openai";
import { z } from "zod";
import { describeAiError } from "../aiError.js";

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  context: z.object({
  projects: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
  tasks: z.array(z.record(z.string(), z.unknown())).max(200).default([]),
  members: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
    }).default({
    projects: [],
    tasks: [],
    members: [],
    }),
});

router.post("/chat", async (req, res) => {
  try {
    const parsed = chatSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid chat request.",
      });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        success: false,
        message: "AI service is not configured. Set OPENAI_API_KEY on the backend.",
      });
    }

    const { message, context } = parsed.data;

    const contextData = JSON.stringify(context);

    if (contextData.length > 30000) {
      return res.status(413).json({
        success: false,
        message: "Project context is too large.",
      });
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-5.5",
      instructions: `
        You are TaskFlow AI, an intelligent project management assistant.

        Help users understand their projects, tasks, team workload,
        deadlines and productivity.

        Use the supplied application data as your source of truth.
        Do not invent projects, tasks, team members or statistics.
        If information is missing, clearly say so.

        Give practical, concise and structured answers.
        Do not claim that you have modified or created tasks.
        You may suggest actions, but wait for user confirmation
        before any changes are made.
      `,
      input: `
        Application data:
        ${contextData}

        User question:
        ${message}
      `,
    });

    return res.json({
      success: true,
      reply: response.output_text,
    });
  } catch (error) {
    const { status, message } = describeAiError(error);
    console.error("AI chat request failed", { status, category: error instanceof Error ? error.constructor.name : "unknown" });
    return res.status(status).json({ success: false, message });
  }
});

export default router;
