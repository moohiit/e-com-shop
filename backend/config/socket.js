import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import Conversation from "../models/Conversation.js";
import User from "../models/User.js";

/** The sign-in cookie ("jwt") from a raw Cookie header, or null. */
const cookieToken = (header) => {
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === "jwt") return decodeURIComponent(rest.join("="));
  }
  return null;
};

export const setupSocket = (server, app) => {
  const io = new Server(server, {
    cors: {
      origin: [process.env.CLIENT_URL, "http://localhost:5173"],
      credentials: true,
    },
  });

  // Make io accessible in controllers via req.app.get("io")
  app.set("io", io);

  // Auth middleware for socket connections. Like the HTTP check (protect),
  // it looks the account up: a token outlives a deactivation.
  io.use(async (socket, next) => {
    // The site signs in with its httpOnly cookie (sent with the handshake);
    // other clients may pass a token instead.
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(" ")[1] ||
      cookieToken(socket.handshake.headers?.cookie);

    if (!token) {
      return next(new Error("Authentication required"));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return next(new Error("Invalid token"));
    }
    try {
      const user = await User.findById(decoded.id)
        .select("name isActive isEmailVerified isDemo")
        .lean();
      if (!user || !user.isActive || !user.isEmailVerified) {
        return next(new Error("Account not available"));
      }
      socket.userId = String(user._id);
      socket.userName = user.name;
      socket.isDemo = Boolean(user.isDemo);
      next();
    } catch {
      next(new Error("Could not check the account"));
    }
  });

  io.on("connection", (socket) => {
    // Join user's personal room
    socket.join(`user:${socket.userId}`);

    // Join a conversation room — verify the user is a participant first
    socket.on("joinConversation", async (conversationId) => {
      try {
        const conv = await Conversation.findById(conversationId).select("participants").lean();
        if (conv && conv.participants.some((p) => p.toString() === socket.userId)) {
          socket.join(`conversation:${conversationId}`);
        }
      } catch {
        // Silently ignore invalid IDs
      }
    });

    // Leave a conversation room
    socket.on("leaveConversation", (conversationId) => {
      socket.leave(`conversation:${conversationId}`);
    });

    // Typing indicators go only to a conversation this socket has joined
    // (joining checks that the user takes part in it). The shared demo
    // accounts send none: nothing is ever pushed because of a demo account.
    const mayAnnounce = (payload) =>
      !socket.isDemo &&
      typeof payload?.conversationId === "string" &&
      socket.rooms.has(`conversation:${payload.conversationId}`);

    socket.on("typing", (payload) => {
      if (!mayAnnounce(payload)) return;
      socket.to(`conversation:${payload.conversationId}`).emit("userTyping", {
        userId: socket.userId,
        userName: socket.userName,
      });
    });

    socket.on("stopTyping", (payload) => {
      if (!mayAnnounce(payload)) return;
      socket.to(`conversation:${payload.conversationId}`).emit("userStopTyping", {
        userId: socket.userId,
      });
    });

    socket.on("disconnect", () => {
      // Socket.io auto-cleans room membership on disconnect
    });
  });

  return io;
};
