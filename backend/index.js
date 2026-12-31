// Environment first: app.js reads process.env while it is being imported, and
// imports run before any other code in this file.
import 'dotenv/config';
import http from 'http';
import app from './app.js';
import connectDB from './config/db.js';
import { setupSocket } from './config/socket.js';
import { startCheckoutSweeper } from './utils/paidCheckout.js';
import { startKeepAlive } from './utils/keepAlive.js';
import path from 'path';
import express from 'express';


const PORT = process.env.PORT || 5000;
const __dirname = path.resolve();
app.use(express.static(path.join(__dirname, '/frontend/dist')));
app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.resolve(__dirname, "frontend", "dist", "index.html"));
});

const startServer = async () => {
  await connectDB();
  const server = http.createServer(app);
  setupSocket(server, app);
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
  // Online payments the browser never reported (see utils/paidCheckout.js).
  startCheckoutSweeper();
};

startServer();

// Render free-tier keep-alive, 10:00-19:00 IST (see utils/keepAlive.js).
startKeepAlive();
