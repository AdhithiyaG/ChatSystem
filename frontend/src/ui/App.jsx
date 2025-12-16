import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export default function App() {
  const [username, setUsername] = useState('alice');
  const [userId, setUserId] = useState(null);
  const [peerId, setPeerId] = useState(null);
  const [chatId, setChatId] = useState('');
  const [autoChat, setAutoChat] = useState(true);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');

  const socket = useMemo(() => io(BACKEND_URL, { withCredentials: true }), []);

  useEffect(() => {
    return () => socket.close();
  }, [socket]);

  const pairToChatId = (a, b) => {
    const arr = [Number(a), Number(b)].sort((x, y) => x - y);
    return `chat-${arr[0]}-${arr[1]}`;
  };

  const login = async () => {
    const res = await fetch(`${BACKEND_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    });
    const data = await res.json();
    setUserId(data.userId);
    socket.emit('online', { userId: data.userId });
    // Pull pending messages for this user
    socket.emit('pull-pending', { userId: data.userId });
    // If auto chat and peer is known, compute chatId now
    if (autoChat && peerId) {
      setChatId(pairToChatId(data.userId, peerId));
    }
  };

  // Auto compute chatId when enabled and both ids set
  useEffect(() => {
    if (autoChat && userId && peerId) {
      setChatId(pairToChatId(userId, peerId));
    }
  }, [autoChat, userId, peerId]);

  // Fetch history when userId and chatId available
  useEffect(() => {
    const fetchHistory = async () => {
      if (!userId || !chatId) return;
      const mRes = await fetch(`${BACKEND_URL}/api/messages/${chatId}`);
      const hist = await mRes.json();
      setMessages(hist);
    };
    fetchHistory();
  }, [userId, chatId]);

  useEffect(() => {
    socket.on('receive-message', (msg) => {
      setMessages((prev) => [...prev, msg]);
    });
    socket.on('delivery-update', ({ messageId }) => {
      setMessages((prev) => prev.map(m => m._id === messageId ? { ...m, delivered: true } : m));
    });
    socket.on('stored-ack', ({ messageId }) => {
      setMessages((prev) => prev.map(m => m._id === messageId ? { ...m, stored: true } : m));
    });
  }, [socket]);

  const send = () => {
    if (!userId || !text) return;
    socket.emit('send-message', {
      chatId,
      senderId: userId,
      receiverId: peerId,
      text
    });
    // Optimistic append with temporary client-side marker
    setMessages((prev) => [...prev, {
      _id: Math.random().toString(36).slice(2),
      chatId,
      senderUserId: userId,
      receiverUserId: peerId,
      description: text,
      delivered: false,
      createdAt: Date.now(),
      optimistic: true
    }]);
    setText('');
  };

  return (
    <div style={{ fontFamily: 'system-ui', padding: 16 }}>
      <h2>WhatsApp LLD Web (No e2e / no typing / no calls / no status)</h2>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" />
        <button onClick={login}>Login</button>
        {userId ? <span style={{ color: '#555' }}>Your userId: <strong>{userId}</strong></span> : null}
      </div>

      <div style={{ marginTop: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <input value={peerId || ''} onChange={(e) => setPeerId(Number(e.target.value))} placeholder="peer userId" />
          <small style={{ color: '#777' }}>Set this to the OTHER user's userId.</small>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <input value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="chatId" disabled={autoChat} />
          <label style={{ color: '#555', marginTop: 4 }}>
            <input type="checkbox" checked={autoChat} onChange={(e) => setAutoChat(e.target.checked)} />
            &nbsp;Auto chatId from both userIds
          </label>
        </div>
      </div>

      <div style={{ marginTop: 20, border: '1px solid #ddd', padding: 12, minHeight: 200 }}>
        {messages.map((m) => (
          <div key={m._id} style={{ marginBottom: 8 }}>
            <strong>{m.senderUserId === userId ? 'You' : `User#${m.senderUserId}`}:</strong> {m.description}
            <span style={{ marginLeft: 8, color: '#888' }}>
              {m.delivered ? '✓ delivered' : m.stored ? 'stored' : ''}
            </span>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 12, display: 'flex', gap: 12 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" />
        <button onClick={send}>Send</button>
      </div>
    </div>
  );
}
