import OpenAI from "openai";

export interface AiErrorResponse {
  status: number;
  message: string;
}

/** Return actionable errors without exposing provider responses or credentials. */
export function describeAiError(error: unknown): AiErrorResponse {
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return { status: 504, message: "The AI service timed out. Please try again." };
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return { status: 502, message: "Unable to connect to the AI service. Check the backend network connection." };
  }
  if (error instanceof OpenAI.APIError) {
    if (error.status === 401) {
      return { status: 502, message: "The OpenAI API key was rejected. Check OPENAI_API_KEY in the backend configuration." };
    }
    if (error.status === 403 || error.status === 404) {
      return { status: 502, message: "The OpenAI project cannot access the configured model. Check OPENAI_MODEL and project permissions." };
    }
    if (error.status === 429) {
      return error.code === "insufficient_quota"
        ? { status: 503, message: "The OpenAI project has insufficient quota. Check API billing and usage limits." }
        : { status: 503, message: "The OpenAI request limit was reached. Please try again later." };
    }
    if (error.status && error.status >= 500) {
      return { status: 502, message: "The AI service is temporarily unavailable. Please try again." };
    }
  }
  return { status: 500, message: "Unable to generate an AI response. Please try again." };
}
