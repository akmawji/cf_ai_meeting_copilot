/// <reference types="@cloudflare/workers-types" />

import { MeetingAgent } from "./meeting-agent";
import { PostCallWorkflow } from "./postcall.workflow";
import { AgentNamespace } from "agents";

export { MeetingAgent, PostCallWorkflow };

export interface Env {
  MeetingAgent: AgentNamespace<MeetingAgent>;
  AI: Ai;
  VECTORIZE_INDEX: Vectorize;
  POSTCALL: WorkflowEntrypoint;
}

// HTML UI - read at build time
const HTML_UI = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Cloudflare AI Meeting Copilot</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 800px;
      margin: 0 auto;
      padding: 20px;
      background: #f5f5f5;
    }
    .input-group {
      margin-bottom: 10px;
    }
    label {
      display: block;
      margin-bottom: 5px;
      font-weight: 500;
    }
    input[type="text"], input[type="file"] {
      width: 100%;
      padding: 8px;
      box-sizing: border-box;
      border: 1px solid #ddd;
      border-radius: 4px;
    }
    button {
      padding: 10px 20px;
      margin-right: 10px;
      margin-top: 10px;
      background: #0066ff;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
    }
    button:hover {
      background: #0052cc;
    }
    button:disabled {
      background: #ccc;
      cursor: not-allowed;
    }
    #log {
      margin-top: 20px;
      padding: 15px;
      background: white;
      border: 1px solid #ddd;
      border-radius: 4px;
      min-height: 200px;
      max-height: 500px;
      overflow-y: auto;
      white-space: pre-wrap;
      font-family: monospace;
      font-size: 14px;
    }
  </style>
</head>
<body>
  <h1>🤖 Cloudflare AI Meeting Copilot</h1>
  
  <div class="input-group">
    <label for="room">Room:</label>
    <input type="text" id="room" value="demo">
  </div>
  
  <div class="input-group">
    <label for="user">User:</label>
    <input type="text" id="user" value="Noor">
  </div>
  
  <div class="input-group">
    <label for="msg">Message:</label>
    <input type="text" id="msg" placeholder="Type your message...">
  </div>
  
  <div class="input-group">
    <label for="audio">Audio File:</label>
    <input type="file" id="audio" accept="audio/*">
  </div>
  
  <button id="sendBtn">Send</button>
  <button id="transcribeBtn">Transcribe</button>
  <button id="summarizeBtn">Finish & Summarize</button>
  
  <div id="log"></div>

  <script>
    const roomInput = document.getElementById('room');
    const userInput = document.getElementById('user');
    const msgInput = document.getElementById('msg');
    const audioInput = document.getElementById('audio');
    const sendBtn = document.getElementById('sendBtn');
    const transcribeBtn = document.getElementById('transcribeBtn');
    const summarizeBtn = document.getElementById('summarizeBtn');
    const log = document.getElementById('log');

    let ws = null;
    let currentRoom = null;

    function appendLog(text) {
      log.textContent += text;
      log.scrollTop = log.scrollHeight;
    }

    function connectWebSocket(roomId) {
      if (ws && ws.readyState === WebSocket.OPEN && currentRoom === roomId) {
        return; // Already connected to this room
      }

      if (ws) {
        ws.close();
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = \`\${protocol}//\${window.location.host}/room/\${roomId}\`;
      
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        appendLog(\`[Connected to room: \${roomId}]\\n\`);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'token' && data.content) {
            appendLog(data.content);
          } else if (data.type === 'done') {
            appendLog('\\n');
            sendBtn.disabled = false;
          }
        } catch (e) {
          appendLog(event.data);
        }
      };

      ws.onerror = (error) => {
        appendLog(\`[WebSocket error]\\n\`);
      };

      ws.onclose = () => {
        appendLog('[WebSocket closed]\\n');
      };

      currentRoom = roomId;
    }

    // Send button - Chat via WebSocket
    sendBtn.addEventListener('click', async () => {
      const room = roomInput.value.trim();
      const user = userInput.value.trim();
      const message = msgInput.value.trim();
      
      if (!message) {
        appendLog('Error: Please enter a message\\n');
        return;
      }

      appendLog(\`[\${user}] \${message}\\n\`);
      msgInput.value = '';
      sendBtn.disabled = true;

      // Connect WebSocket if needed
      connectWebSocket(room);

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'chat', message, userId: user }));
        appendLog('[Assistant] ');
      } else {
        // Fallback to HTTP if WebSocket not ready
        try {
          const response = await fetch(\`/api/chat?roomId=\${room}\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomId: room, user, message })
          });

          if (!response.ok) {
            throw new Error(\`HTTP \${response.status}\`);
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          
          appendLog('[Assistant] ');

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\\n');

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const data = line.slice(6);
                if (data === '[DONE]') continue;
                
                try {
                  const parsed = JSON.parse(data);
                  if (parsed.content) {
                    appendLog(parsed.content);
                  }
                } catch (e) {}
              }
            }
          }

          appendLog('\\n');
        } catch (error) {
          appendLog(\`\\nError: \${error.message}\\n\`);
        } finally {
          sendBtn.disabled = false;
        }
      }
    });

    // Transcribe button - Audio transcription
    transcribeBtn.addEventListener('click', async () => {
      const audioFile = audioInput.files[0];
      if (!audioFile) {
        appendLog('Error: Please select an audio file\\n');
        return;
      }

      transcribeBtn.disabled = true;
      appendLog('[Transcribing...]\\n');

      try {
        const formData = new FormData();
        formData.append('audio', audioFile);

        const response = await fetch('/api/stt', {
          method: 'POST',
          body: formData
        });

        if (!response.ok) {
          throw new Error(\`HTTP \${response.status}\`);
        }

        const result = await response.json();
        if (result.text) {
          appendLog(\`[Transcript] \${result.text}\\n\`);
          msgInput.value = result.text;
        } else {
          appendLog('[Transcript] No transcription returned\\n');
        }
      } catch (error) {
        appendLog(\`Error: \${error.message}\\n\`);
      } finally {
        transcribeBtn.disabled = false;
      }
    });

    // Finish & Summarize button - Start workflow
    summarizeBtn.addEventListener('click', async () => {
      const room = roomInput.value.trim();
      
      summarizeBtn.disabled = true;
      appendLog('[Starting post-call workflow...]\\n');

      try {
        const response = await fetch('/api/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId: room })
        });

        if (!response.ok) {
          throw new Error(\`HTTP \${response.status}\`);
        }

        const result = await response.json();
        if (result.ok) {
          appendLog('[Workflow] Started successfully\\n');
        }
      } catch (error) {
        appendLog(\`Error: \${error.message}\\n\`);
      } finally {
        summarizeBtn.disabled = false;
      }
    });

    // Allow Enter key to send message
    msgInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        sendBtn.click();
      }
    });
  </script>
</body>
</html>`;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // GET / → serve HTML UI
    if (path === "/" && request.method === "GET") {
      return new Response(HTML_UI, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    // WebSocket connection for Agent
    if (path.startsWith("/room/") && request.headers.get("Upgrade") === "websocket") {
      const roomId = path.split("/room/")[1];
      if (!roomId) {
        return new Response("Room ID required", { status: 400 });
      }

      // Get agent instance - AgentNamespace provides get() method
      const agentId = env.MeetingAgent.idFromName(roomId);
      const agent = env.MeetingAgent.get(agentId);
      return agent.fetch(request);
    }

    // POST /api/chat → HTTP fallback for chat
    if (path === "/api/chat" && request.method === "POST") {
      try {
        const body = await request.json<{
          roomId?: string;
          user: string;
          message: string;
        }>();
        const roomId = url.searchParams.get("roomId") || body.roomId;
        const { user, message } = body;

        if (!roomId || !message) {
          return new Response(JSON.stringify({ error: "Missing roomId or message" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const agentId = env.MeetingAgent.idFromName(roomId);
        const agent = env.MeetingAgent.get(agentId);
        // Call agent's chat method via HTTP
        const response = await agent.fetch(
          new Request(`http://agent/chat`, {
            method: "POST",
            body: JSON.stringify({ message, userId: user }),
          })
        );

        // Stream response
        const stream = new ReadableStream({
          async start(controller) {
            try {
              const text = await response.text();
              const result = JSON.parse(text);
              if (result.content) {
                // Stream tokens
                for (const char of result.content) {
                  controller.enqueue(
                    new TextEncoder().encode(`data: ${JSON.stringify({ content: char })}\n\n`)
                  );
                }
              }
              controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
              controller.close();
            } catch (error) {
              controller.error(error);
            }
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          },
        });
      } catch (error) {
        return new Response(
          JSON.stringify({ error: error instanceof Error ? error.message : "Chat failed" }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
    }

    // POST /api/stt → ASR via Whisper
    if (path === "/api/stt" && request.method === "POST") {
      try {
        let audioData: Uint8Array;

        const contentType = request.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
          const { audioBase64 } = await request.json<{ audioBase64: string }>();
          if (!audioBase64) {
            return new Response(JSON.stringify({ error: "Missing audioBase64" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const binaryString = atob(audioBase64);
          audioData = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            audioData[i] = binaryString.charCodeAt(i);
          }
        } else if (contentType.includes("multipart/form-data")) {
          const formData = await request.formData();
          const audioFile = formData.get("audio") as File;

          if (!audioFile) {
            return new Response(JSON.stringify({ error: "Missing audio file" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const arrayBuffer = await audioFile.arrayBuffer();
          audioData = new Uint8Array(arrayBuffer);
        } else {
          return new Response(JSON.stringify({ error: "Unsupported content type" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const response = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
          audio: Array.from(audioData),
        });

        let text = "";
        if (response && "text" in response) {
          text = response.text as string;
        } else if (response && "transcription" in response) {
          text = response.transcription as string;
        }

        return new Response(JSON.stringify({ text }), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        return new Response(
          JSON.stringify({ error: error instanceof Error ? error.message : "Transcription failed" }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
    }

    // POST /api/finish → trigger workflow
    if (path === "/api/finish" && request.method === "POST") {
      try {
        const { roomId } = await request.json<{ roomId: string }>();

        if (!roomId) {
          return new Response(JSON.stringify({ error: "Missing roomId" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        // Get full transcript from Agent
        const agentId = env.MeetingAgent.idFromName(roomId);
        const agent = env.MeetingAgent.get(agentId);
        const transcriptResponse = await agent.fetch(
          new Request("http://agent/getTranscript", { method: "GET" })
        );
        const { transcript } = await transcriptResponse.json<{ transcript: string }>();

        // Start workflow
        const execution = await env.POSTCALL.create({
          id: `postcall-${roomId}-${Date.now()}`,
          payload: { roomId, transcript },
        });

        return new Response(JSON.stringify({ ok: true, executionId: execution.id }), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        return new Response(
          JSON.stringify({ error: error instanceof Error ? error.message : "Workflow failed" }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
    }

    return new Response("Not found", { status: 404 });
  },
};
