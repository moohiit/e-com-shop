// Environment first: app.js reads process.env while it is being imported, and
// imports run before any other code in this file.
import 'dotenv/config';
import http from 'http';
import app from './app.js';
import connectDB from './config/db.js';
import { setupSocket } from './config/socket.js';
import { startCheckoutSweeper } from './utils/paidCheckout.js';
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

// Render free-tier keep-alive (optional; the same loop runs in the sister
// project, Sastagram). Once this instance is awake it requests the listed
// public URLs every 10 minutes during 03:00-14:59 UTC (about 08:30-20:30 IST).
// A request that arrives through Render's proxy resets the 15-minute sleep
// timer, so the two sites keep each other awake all day and something outside
// only has to wake one of them each morning. Outside the window nothing is
// requested and the instance sleeps, which keeps two services inside the
// shared 750 free instance-hours a month.
//
// Configure on Render:
//   KEEP_ALIVE_URLS=https://shopease.mohitpatel.org/healthz,https://sastagram.mohitpatel.org/healthz
const keepAliveUrls = (process.env.KEEP_ALIVE_URLS || "")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
if (keepAliveUrls.length > 0) {
  const tick = () => {
    const hourUtc = new Date().getUTCHours();
    if (hourUtc < 3 || hourUtc >= 15) return;
    for (const url of keepAliveUrls) {
      fetch(url, { signal: AbortSignal.timeout(60_000) }).catch((error) =>
        console.error(`keep-alive ping failed (${url}):`, error.message)
      );
    }
  };
  tick();
  setInterval(tick, 10 * 60 * 1000).unref();
  console.log(`Keep-alive pinging ${keepAliveUrls.length} URL(s) during the IST daytime window`);
}
