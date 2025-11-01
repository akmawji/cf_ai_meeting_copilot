# Testing Guide

## ⚠️ Important: Agents SDK Availability

**Note:** The `agents` npm package may not be publicly available yet. Agents SDK might be:
- In beta/preview for Cloudflare partners
- Available through a private registry
- Or the package name might differ

**Options:**
1. **If Agents SDK is available**: Follow steps below
2. **If not available**: We can revert to the original Durable Objects approach (RoomDO)

## Prerequisites

1. **Cloudflare Account** - You'll need a Cloudflare account with Workers enabled
2. **Cloudflare API Token** - Create one at https://dash.cloudflare.com/profile/api-tokens
   - Needs permissions: `Account.Cloudflare Workers:Edit`
   - Or use `wrangler login` for interactive authentication

## Step-by-Step Testing

### 1. Install Dependencies

```bash
npm install
```

**If you get an error about `agents` package not found:**
- The Agents SDK may not be publicly available yet
- Check if you have access to Cloudflare's beta/preview programs
- Alternative: Revert to original DO-based implementation (I can help with this)

### 2. Set Up Cloudflare Authentication

Choose one method:

**Option A: API Token (recommended for CI/non-interactive)**
```bash
export CLOUDFLARE_API_TOKEN="your-api-token-here"
```

**Option B: Interactive Login**
```bash
npx wrangler login
```

### 3. Create Vectorize Index

```bash
npx wrangler vectorize create edge_meeting_memory --dimensions=768 --metric=cosine
```

### 4. Test Locally

```bash
npm run dev
```

This starts a local development server. You should see:
- Server running on `http://localhost:8787`
- Wrangler will proxy requests to your local Worker

**Open in browser:**
- Navigate to `http://localhost:8787`
- You should see the meeting copilot UI

### 5. Test Features

#### Chat Test
1. Enter a room name (e.g., "demo")
2. Enter a user name (e.g., "Noor")
3. Type a message like "What's the weather today?"
4. Click "Send"
5. Watch for streaming response (via WebSocket or SSE fallback)

#### Audio Transcription Test
1. Click "Choose File" and select an audio file
2. Click "Transcribe"
3. Should see transcription appear in the log

#### Workflow Test
1. Have some conversation in a room
2. Click "Finish & Summarize"
3. Should trigger the post-call workflow

### 6. Deploy to Cloudflare

Once local testing works:

```bash
npm run deploy
```

This will:
- Upload your Worker to Cloudflare
- Create Durable Objects (MeetingAgent)
- Return a public URL like `https://cf-ai-edge-meeting-copilot.<subdomain>.workers.dev`

### Troubleshooting

#### "Agents package not found" / "No matching version found for agents@^1.0.0"

The Agents SDK may not be publicly available on npm yet. You have two options:

**Option 1: Revert to Durable Objects (Original Implementation)**
If Agents SDK isn't available, we can restore the original `RoomDO` implementation that used:
- Direct Durable Objects (not Agents SDK)
- HTTP endpoints instead of WebSockets
- Manual storage management

**Option 2: Check Agents SDK Availability**
- Verify if you have access to Cloudflare beta programs
- Check Cloudflare dashboard for Agents SDK availability
- Contact Cloudflare support about Agents SDK access

#### "Vectorize index not found"
Make sure you created the index:
```bash
npx wrangler vectorize create edge_meeting_memory --dimensions=768 --metric=cosine
```

#### "Authentication required"
Set your API token:
```bash
export CLOUDFLARE_API_TOKEN="your-token"
```
Or use: `npx wrangler login`

#### WebSocket not connecting
- Check browser console for errors
- The app falls back to HTTP/SSE if WebSocket fails
- Verify the `/room/{roomId}` endpoint is working

#### Type errors
Generate types:
```bash
npm run types
```

#### Workers AI not responding
- Verify Workers AI is enabled in your Cloudflare account
- Check that you have Workers AI credits/quota
- Ensure model IDs are correct in code

### What to Expect

**On Success:**
- UI loads at `http://localhost:8787`
- Chat messages stream token-by-token
- Audio transcription works
- WebSocket connection established (check Network tab)
- Agent state persists between messages

**Check Browser Console:**
- Open DevTools (F12)
- Look for WebSocket connection messages
- Check for any JavaScript errors

### Testing Agents SDK Features

The refactored code uses Agents SDK, so you're testing:
- ✅ Real-time WebSocket communication
- ✅ SQLite-backed state management (`this.sql`)
- ✅ Agent state synchronization (`this.setState`)
- ✅ Built-in message routing (`onMessage`)

