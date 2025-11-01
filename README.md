# Edge Meeting Copilot

Hi, my name is **Karim**, aka Future Cloudflare intern.
This is what I built: 
<img width="788" height="601" alt="image" src="https://github.com/user-attachments/assets/648edc64-99ed-4cc3-babf-e8747553efec" />

## What it does:
### During the Meeting (Real-Time Assistant)
Conversational AI Agent
Answers questions using current conversation context
Streams responses token-by-token
Maintains session state per room
- Semantic Memory Retrieval
   You ask: "What did we decide about the API changes?"      → System creates embedding of your question   → Searches Vectorize for semantically similar past conversations   → Finds relevant context: "We decided to use REST instead of GraphQL"   → Includes that context in the LLM prompt   → Gives you an informed answer
- Live Transcription
Upload audio → Whisper transcribes → Text appears in chat
Can ask questions about the transcription in real time
- Persistent Conversation State
All messages stored in SQLite-backed Durable Object
Each room maintains separate conversation history
Context preserved across the meeting
## After the Meeting (Automated Processing)
When you click "Finish & Summarize", a Cloudflare Workflow runs automatically:
- Step 1: Generate Structured Summary
Extracts:
Goals discussed
Decisions made
Risks identified
Next Steps planned
3 additional relevant points
- Step 2: Extract Action Items (JSON)
Parses the transcript and extracts:
[  {    "owner": "Sarah",    "task": "Review the API documentation",    "due_date_guess": "2024-12-15",    "rationale": "Need to complete before the sprint review"  },  {    "owner": "Mike",    "task": "Update the database schema",    "due_date_guess": "2024-12-20",    "rationale": "Blocking feature development"  }]
- Step 3: Store in Semantic Memory
Creates embeddings of the summary and action items
Stores in Vectorize with metadata (room ID, timestamp, type)
Makes the content searchable across future meetings

## Problems it solves:
1. Lost Context Between Meetings
Problem: "What did we decide last month?" "Who was supposed to do X?"
Solution: Vectorize stores summaries and decisions. When you ask "What did we decide about the Q2 roadmap?", it searches past meetings semantically.
2. Missing Action Items & Accountability
Problem: Action items get lost or forgotten.
Solution: Post-meeting workflow extracts:
Owner
Task description
Due date estimate
Rationale
All stored in Vectorize for future reference.
3. Time-Consuming Meeting Documentation
Problem: Transcribing, summarizing, extracting tasks, and formatting takes 15–30 minutes per meeting.
Solution: Automated workflow runs after the meeting and produces structured output.
4. Inability to Query Past Meetings
Problem: Notes are in silos, hard to search across meetings.
Solution: Semantic search finds relevant past discussions by meaning, not just keywords.
5. Real-Time Meeting Support
Problem: No live assistance during meetings.
Solution: AI assistant available during the meeting to answer questions, clarify decisions, and help with context.

I built Edge Meeting Copilot to prove you can ship a real, privacy-first AI product that lives entirely on Cloudflare's edge—no extra infra, no excuses. Chat streams from Llama 3.3 on Workers AI in milliseconds, voice flows through Whisper v3 Turbo, and a Workflow stitches post-call steps into durable, observable execution. Short-term state lives in a Durable Object (SQLite-backed storage), while long-term memory lands in Vectorize for crisp recall. It's a vertical slice of how I think: ship fast, keep it simple, and lean into Cloudflare-native primitives so the app is global by default and resilient by design.

## Quickstart

```bash
npm i
npm run dev
npx wrangler deploy
```

### Create Vectorize Index

Before deploying, create the Vectorize index:

```bash
npx wrangler vectorize create edge_meeting_memory --dimensions=768 --metric=cosine
```

### Streaming & Model IDs

The app uses Server-Sent Events (SSE) for token streaming from Llama 3.3. Model IDs used:

- **Chat**: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (with `stream: true`)
- **ASR**: `@cf/openai/whisper-large-v3-turbo`
- **Embeddings**: `@cf/baai/bge-base-en-v1.5`

## Architecture

Built with **[Cloudflare Agents SDK](https://developers.cloudflare.com/agents/)** for stateful, real-time AI interactions:

- **Agents SDK**: MeetingAgent extends Agent class with built-in state management, WebSocket support, and SQL database
- **LLM**: Workers AI with streaming chat and transcription  
- **Durable Objects**: SQLite-backed storage for short-term conversation state (via Agents SDK)
- **Vectorize**: Semantic memory for long-term recall and context retrieval
- **Workflows**: Post-call processing pipeline with summarization and action item extraction

## Try it live

After deploying with `npx wrangler deploy`, your Worker will be available at:

```
https://cf-ai-edge-meeting-copilot.<your-subdomain>.workers.dev
```

_(Replace with your actual deployed URL after deployment)_

## Assignment Checklist

- LLM ✓
- Workflow ✓
- Chat/Voice ✓
- Memory ✓

## Dev Tips

### Worker Type Definitions

If Worker types aren't recognized in your IDE, generate type definitions from your `wrangler.toml`:

```bash
npx wrangler types
```

This generates `worker-configuration.d.ts` with types for your bindings. Include it in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "types": ["@cloudflare/workers-types", "./worker-configuration.d.ts"]
  }
}
```

See [Workers TypeScript documentation](https://developers.cloudflare.com/workers/languages/typescript/) for more details.

## Links

- [Agents SDK](https://developers.cloudflare.com/agents/) - Build stateful AI agents with WebSocket support
- [Workers AI Models](https://developers.cloudflare.com/workers-ai/models/)
- [Whisper Speech-to-Text](https://developers.cloudflare.com/workers-ai/models/whisper/)
- [Durable Objects with SQLite](https://developers.cloudflare.com/durable-objects/platform/sqlite/)
- [Vectorize](https://developers.cloudflare.com/vectorize/)
- [Workflows](https://developers.cloudflare.com/workflows/)
