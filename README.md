# Edge Meeting Copilot

Hi, my name is **Karim**, aka Future Cloudflare intern.
This is what I built: 
<img width="788" height="601" alt="image" src="https://github.com/user-attachments/assets/648edc64-99ed-4cc3-babf-e8747553efec" />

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
