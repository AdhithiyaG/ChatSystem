import mongoose from 'mongoose';

const MessageSchema = new mongoose.Schema({
  chatId: { type: String, index: true, required: true },
  senderUserId: { type: Number, required: true },
  receiverUserId: { type: Number, required: false },
  description: { type: String, required: true },
  delivered: { type: Boolean, default: false },
  createdAt: { type: Number, required: true }
});

export const Message = mongoose.model('Message', MessageSchema);
