import { WorkflowEntrypoint, WorkflowEvent, WorkflowStep } from "cloudflare:workers";

export interface Env {
  POSTCALL: WorkflowEntrypoint;
  AI: Ai;
  VECTORIZE_INDEX: Vectorize;
}

type ActionItem = {
  owner: string;
  task: string;
  due_date_guess: string;
  rationale: string;
};

export class PostCallWorkflow extends WorkflowEntrypoint<Env, { roomId: string; transcript: string }> {
  async run(event: WorkflowEvent<{ roomId: string; transcript: string }>, step: WorkflowStep, env: Env) {
    const { roomId, transcript } = event.payload;

    // Step 1: Summarize with 7 bullets
    const summary = await step.do("summarize", async () => {
      const response = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [
          {
            role: "system",
            content: "You are a meeting assistant. Summarize the meeting transcript in exactly 7 bullet points:\n1. Goals\n2. Decisions\n3. Risks\n4. Next Steps\n5-7. Additional relevant points"
          },
          {
            role: "user",
            content: `Summarize this meeting transcript:\n\n${transcript}`
          }
        ],
        stream: false
      });

      if (response && "response" in response) {
        return response.response as string;
      }
      throw new Error("Summary generation failed");
    });

    // Step 2: Extract actions in JSON mode
    const actions = await step.do("extract-actions", async () => {
      const response = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [
          {
            role: "system",
            content: "You are a meeting assistant. Extract action items from the transcript. Return ONLY a valid JSON array of objects with fields: owner, task, due_date_guess, rationale. Example: [{\"owner\": \"John\", \"task\": \"Review proposal\", \"due_date_guess\": \"2024-12-25\", \"rationale\": \"Need to complete before holiday\"}]"
          },
          {
            role: "user",
            content: `Extract action items from this transcript:\n\n${transcript}`
          }
        ],
        stream: false,
        response_format: { type: "json_object" }
      });

      if (response && "response" in response) {
        try {
          const text = response.response as string;
          // Clean JSON response - extract array if wrapped in markdown
          let jsonText = text.trim();
          
          // Remove markdown code blocks if present
          if (jsonText.startsWith("```")) {
            const lines = jsonText.split("\n");
            jsonText = lines.slice(1, -1).join("\n").trim();
          }
          
          // Try parsing as array directly
          try {
            const parsed = JSON.parse(jsonText);
            if (Array.isArray(parsed)) {
              return parsed as ActionItem[];
            }
            // If object with actions key
            if (typeof parsed === "object" && "actions" in parsed) {
              return parsed.actions as ActionItem[];
            }
          } catch {
            // Try extracting JSON array from text
            const jsonMatch = jsonText.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
              return JSON.parse(jsonMatch[0]) as ActionItem[];
            }
          }
          
          // Fallback: return empty array
          return [] as ActionItem[];
        } catch (e) {
          return [] as ActionItem[];
        }
      }
      return [] as ActionItem[];
    });

    // Step 3: Embed and upsert to Vectorize
    await step.do("embed-memory", async () => {
      const summaryText = `Summary:\n${summary}\n\nActions:\n${JSON.stringify(actions, null, 2)}`;
      
      // Generate embedding
      const embeddingResponse = await env.AI.run("@cf/baai/bge-base-en-v1.5", {
        text: [summaryText],
      });

      if (!embeddingResponse || !("data" in embeddingResponse) || embeddingResponse.data.length === 0) {
        throw new Error("Failed to generate embedding");
      }

      const embedding = embeddingResponse.data[0].embedding;
      const id = `postcall:${roomId}:${Date.now()}`;

      // Upsert to Vectorize
      await env.VECTORIZE_INDEX.upsert([
        {
          id,
          values: embedding,
          metadata: {
            type: "postcall",
            roomId,
            summary,
            actions,
          },
        },
      ]);

      return { id };
    });

    return { ok: true };
  }
}
