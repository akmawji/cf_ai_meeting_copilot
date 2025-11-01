import { Agent } from "agents";

export interface AgentEnv {
  AI: Ai;
  VECTORIZE_INDEX: Vectorize;
}

type Turn = {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
};

export class MeetingAgent extends Agent {
  // Initialize database schema on first use
  async init() {
    await this.sql`
      CREATE TABLE IF NOT EXISTS turns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      )
    `;
  }

  // Get recent turns from SQL database
  async getRecentTurns(count: number = 20): Promise<Turn[]> {
    await this.init();
    const result = await this.sql<Turn[]>`SELECT * FROM turns ORDER BY timestamp DESC LIMIT ${count}`;
    return result.reverse(); // Return in chronological order
  }

  // Append a turn to the conversation
  async appendTurn(turn: Turn): Promise<void> {
    await this.init();
    await this.sql`INSERT INTO turns (role, content, timestamp) VALUES (${turn.role}, ${turn.content}, ${turn.timestamp || Date.now()})`;
    await this.setState({ lastUpdate: Date.now() });
  }

  // Get context (joined text of all turns)
  async getContext(): Promise<string> {
    const turns = await this.getRecentTurns(1000); // Get all turns
    return turns.map((t) => `${t.role}: ${t.content}`).join("\n");
  }

  // Get transcript (same as context)
  async getTranscript(): Promise<string> {
    return this.getContext();
  }

  // Handle incoming messages via WebSocket or HTTP
  async onMessage(message: any): Promise<void> {
    const env = this.ctx.env as AgentEnv;

    if (message.type === "chat") {
      const { message: userMessage, userId } = message;
      
      // Append user message
      await this.appendTurn({ role: "user", content: userMessage, timestamp: Date.now() });

      // Get recent turns for context
      const recentTurns = await this.getRecentTurns(20);

      // Generate embedding for semantic search
      let vectorContext = "";
      try {
        const embeddingResponse = await env.AI.run("@cf/baai/bge-base-en-v1.5", {
          text: [userMessage],
        });

        if (embeddingResponse && "data" in embeddingResponse && embeddingResponse.data.length > 0) {
          const embedding = embeddingResponse.data[0].embedding;
          const vectorResults = await env.VECTORIZE_INDEX.query(embedding, {
            topK: 3,
            returnValues: true,
          });

          if (vectorResults.matches && vectorResults.matches.length > 0) {
            const contextItems = vectorResults.matches
              .map((match) => match.metadata?.content as string)
              .filter(Boolean)
              .join("\n");
            if (contextItems) {
              vectorContext = `\n\nRelevant context from previous conversations:\n${contextItems}`;
            }
          }
        }
      } catch (e) {
        // Vectorize query is optional
      }

      // Compose messages for LLM
      const systemPrompt = `You are a helpful meeting assistant. Be concise and actionable.${vectorContext}`;
      const messages = [
        { role: "system", content: systemPrompt },
        ...recentTurns.map((t) => ({ role: t.role, content: t.content })),
        { role: "user", content: userMessage },
      ];

      // Call LLM with streaming
      const response = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages,
        stream: true,
      });

      // Stream response back via WebSocket
      let fullContent = "";
      let stream: ReadableStream | null = null;

      if (response instanceof ReadableStream) {
        stream = response;
      } else if (response && "stream" in response) {
        stream = response.stream as ReadableStream;
      }

      if (stream) {
        const reader = stream.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split("\n");

          for (const line of lines) {
            if (line.trim() === "") continue;
            if (line.startsWith("data: ")) {
              const data = line.slice(6);
              if (data === "[DONE]") continue;
              try {
                const parsed = JSON.parse(data);
                let token = "";
                if (parsed.response) token = parsed.response;
                else if (parsed.text) token = parsed.text;
                else if (typeof parsed === "string") token = parsed;

                if (token) {
                  fullContent += token;
                  // Send token via WebSocket to connected clients
                  await this.send({ type: "token", content: token });
                }
              } catch (e) {
                if (data && data !== "[DONE]") {
                  fullContent += data;
                  await this.send({ type: "token", content: data });
                }
              }
            } else if (line.trim()) {
              fullContent += line;
              await this.send({ type: "token", content: line });
            }
          }
        }
      }

      // Append assistant response
      await this.appendTurn({ role: "assistant", content: fullContent, timestamp: Date.now() });

      // Optionally store embedding in Vectorize
      if (fullContent && env.VECTORIZE_INDEX) {
        try {
          const embeddingResponse = await env.AI.run("@cf/baai/bge-base-en-v1.5", {
            text: [fullContent],
          });

          if (embeddingResponse && "data" in embeddingResponse && embeddingResponse.data.length > 0) {
            const embedding = embeddingResponse.data[0].embedding;
            await env.VECTORIZE_INDEX.upsert([
              {
                id: `${this.ctx.id}-${Date.now()}`,
                values: embedding,
                metadata: { roomId: this.ctx.id.toString(), content: fullContent, timestamp: Date.now() },
              },
            ]);
          }
        } catch (e) {
          // Vectorize upsert is optional
        }
      }

      await this.send({ type: "done" });
    }
  }

  // Handle HTTP requests for fallback
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Chat endpoint
    if (path === "/chat" && request.method === "POST") {
      const { message, userId } = await request.json<{ message: string; userId: string }>();
      await this.onMessage({ type: "chat", message, userId });
      // Return current state or response
      const state = await this.getState();
      return new Response(JSON.stringify({ ok: true, state }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Get transcript endpoint
    if (path === "/getTranscript" && request.method === "GET") {
      const transcript = await this.getTranscript();
      return new Response(JSON.stringify({ transcript }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Get recent turns endpoint
    if (path === "/getRecentTurns" && request.method === "GET") {
      const countParam = url.searchParams.get("count");
      const count = countParam ? parseInt(countParam, 10) : 20;
      const turns = await this.getRecentTurns(count);
      return new Response(JSON.stringify({ turns }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Default: use Agent's built-in fetch for WebSocket handling
    return super.fetch(request);
  }
}
