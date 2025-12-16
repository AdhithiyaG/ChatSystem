import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { Message } from './store.js';

dotenv.config();

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/whatsapp_lld_web';
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';

const ALLOWED_ORIGINS = FRONTEND_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);

// Online users map: userId -> socket
const onlineUsers = new Map();

async function main() {
  await mongoose.connect(MONGO_URI);

  const app = express();
  app.use(cors({
    origin: ALLOWED_ORIGINS.length > 1 ? ALLOWED_ORIGINS : (ALLOWED_ORIGINS[0] || undefined),
    credentials: true
  }));
  app.use(cookieParser());
  app.use(express.json());

  // Basic health routes
  app.get('/', (req, res) => {
    res.send('WhatsApp LLD Web Backend is running');
  });
  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  // Simple auth stub: login via username -> userId
  const users = new Map(); // username -> userId
  let userSeq = 1;

  app.post('/api/login', (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    let userId = users.get(username);
    if (!userId) {
      userId = userSeq++;
      users.set(username, userId);
    }
    res.json({ userId, username });
  });

  app.get('/api/messages/:chatId', async (req, res) => {
    const { chatId } = req.params;
    const messages = await Message.find({ chatId }).sort({ createdAt: 1 }).lean();
    res.json(messages);
  });

  // Create HTTP server and WebSocket server
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: ALLOWED_ORIGINS.length > 1 ? ALLOWED_ORIGINS : (ALLOWED_ORIGINS[0] || undefined),
      credentials: true
    }
  });

  io.on('connection', (socket) => {
    console.log('[socket] connection', { sid: socket.id });
    // Client should emit 'online' with { userId }
    socket.on('online', ({ userId }) => {
      if (!userId) return;
      onlineUsers.set(userId, socket);
      socket.data.userId = userId;
      console.log('[socket] online', { userId, sid: socket.id });
    });

    // Send message: { chatId, senderId, receiverId, text }
    socket.on('send-message', async ({ chatId, senderId, receiverId, text }) => {
      if (!chatId || !senderId || !text) return;
      console.log('[socket] send-message', { chatId, senderId, receiverId, textLen: text.length });
      // Control scope: no e2e, no typing, no calls, no status
      // Case handling
      const msgDoc = new Message({
        chatId: String(chatId),
        senderUserId: senderId,
        receiverUserId: receiverId || null,
        description: text,
        delivered: false,
        createdAt: Date.now()
      });
      await msgDoc.save();

      const payload = {
        _id: msgDoc._id,
        chatId: msgDoc.chatId,
        senderUserId: msgDoc.senderUserId,
        receiverUserId: msgDoc.receiverUserId,
        description: msgDoc.description,
        delivered: false,
        createdAt: msgDoc.createdAt
      };

      // Case 1: receiver online -> emit immediately after save
      if (receiverId && onlineUsers.has(receiverId)) {
        const rSocket = onlineUsers.get(receiverId);
        rSocket.emit('receive-message', payload);
        console.log('[deliver] immediate', { to: receiverId, msgId: String(msgDoc._id) });
        // Update as delivered
        msgDoc.delivered = true;
        await msgDoc.save();
        // Notify sender of delivery
        socket.emit('delivery-update', { messageId: msgDoc._id, delivered: true });
      } else {
        // Case 2: receiver offline -> store only; when they come online we'll deliver pending
        // Sender gets ack that message is stored
        socket.emit('stored-ack', { messageId: msgDoc._id });
        console.log('[store] receiver offline', { receiverId, msgId: String(msgDoc._id) });
      }
    });

    // When a user comes online, push undelivered messages addressed to them
    socket.on('pull-pending', async ({ userId }) => {
      if (!userId) return;
       console.log('[socket] pull-pending', { userId });
      const pending = await Message.find({ receiverUserId: userId, delivered: false }).sort({ createdAt: 1 });
      for (const msg of pending) {
        socket.emit('receive-message', {
          _id: msg._id,
          chatId: msg.chatId,
          senderUserId: msg.senderUserId,
          receiverUserId: msg.receiverUserId,
          description: msg.description,
          delivered: false,
          createdAt: msg.createdAt
        });
        msg.delivered = true;
        await msg.save();
        // Optionally notify sender if online
        const sSock = onlineUsers.get(msg.senderUserId);
        if (sSock) sSock.emit('delivery-update', { messageId: msg._id, delivered: true });
        console.log('[deliver] pending', { to: userId, msgId: String(msg._id) });
      }
    });

    socket.on('disconnect', () => {
      const uid = socket.data.userId;
      if (uid) {
        // Ensure the mapping points to this socket before deleting
        const current = onlineUsers.get(uid);
        if (current === socket) onlineUsers.delete(uid);
      }
      console.log('[socket] disconnect', { sid: socket.id, userId: socket.data.userId });
    });
  });

  server.listen(PORT, () => {
    console.log(`Backend listening on http://localhost:${PORT}`);
    console.log('[env]', { PORT, MONGO_URI, FRONTEND_ORIGIN, ALLOWED_ORIGINS });
  });
}

main().catch((err) => {
  console.error('Fatal backend error:', err);
  process.exit(1);
});
