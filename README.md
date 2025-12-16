# Web Chat (Node + React + Mongo)

This folder contains a minimal chat implementation with control scope:
- No end-to-end encryption
- No voice/video calls
- No status video view
- No typing indication

It implements two delivery cases:
1. Sender online + receiver online: message is stored in DB, then delivered immediately via WebSocket and marked delivered.
2. Sender online + receiver offline: message is stored only; when receiver comes online and pulls pending, messages are delivered and marked delivered (with sender notified if online).

## Structure
- backend: Node.js + Express + Socket.IO + Mongoose
- frontend: React + socket.io-client + Vite

## Backend
- Env vars: `PORT=4000`, `MONGO_URI=mongodb://127.0.0.1:27017/whatsapp_lld_web`, `FRONTEND_ORIGIN`
  - Vite default port is 5173, so set `FRONTEND_ORIGIN=http://localhost:5173`
  - You can allow multiple origins: `FRONTEND_ORIGIN="http://localhost:5173,http://localhost:3000"`
- API:
  - `POST /api/login` { username } -> { userId }
  - `GET /api/messages/:chatId` -> message history
- WebSocket events:
  - client -> server: `online { userId }`
  - client -> server: `send-message { chatId, senderId, receiverId, text }`
  - client -> server: `pull-pending { userId }`
  - server -> client: `receive-message { ... }`
  - server -> client: `delivery-update { messageId, delivered }`
  - server -> client: `stored-ack { messageId }`

## Frontend
- Simple UI to login, set peer `userId`, set `chatId`, send & receive messages.
- After login your `userId` is shown at the top. Set the "peer userId" field to the OTHER user's ID.
- By default, the UI auto-generates `chatId` as `chat-<minUserId>-<maxUserId>`. You can uncheck to set custom `chatId`.

## Run (PowerShell)
1. Start MongoDB locally (e.g., `mongod` or Docker). Ensure it listens at `mongodb://127.0.0.1:27017`.
2. Backend:
   ```powershell
   cd web\backend
   npm install
  $env:PORT=4000; $env:MONGO_URI="mongodb://127.0.0.1:27017/whatsapp_lld_web"; $env:FRONTEND_ORIGIN="http://localhost:5173"
   npm run dev
   ```
3. Frontend:
   ```powershell
   cd ..\frontend
   npm install
   $env:VITE_BACKEND_URL="http://localhost:4000"
   npm start
   ```
4. Open `http://localhost:5173`, login with usernames (e.g., alice, bob). Set peer `userId` accordingly and chatId (e.g., `chat-1`). Test online/offline cases by opening two browser windows and toggling login.
