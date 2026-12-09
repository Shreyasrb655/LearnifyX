import app from './src/app.js';
import { env } from './src/config/environment.js';
import { testConnection } from './src/config/database.js';
import { lanAddresses } from './src/utils/lan.js';
import http from 'node:http';
import { initSocket } from './src/realtime/socket.js';
import { startClassTestTicker } from './src/services/classTestService.js';

async function startServer() {
  // Test database connection
  await testConnection();

  // Start listening
  // 0.0.0.0 on PORT: reachable from other LAN devices locally, and what Render expects (it sets PORT).
  // Phase 13 C: one HTTP server for the API and Socket.IO (live test monitoring).
  const server = http.createServer(app);
  initSocket(server);
  // class-tests: "starting now" / "result ready" notifications and expired attempts, every 10 s.
  startClassTestTicker();
  server.listen(env.PORT, '0.0.0.0', () => {
    console.log(`\n🚀 LearnifyX API Server`);
    console.log(`   Environment: ${env.NODE_ENV}`);
    console.log(`   Port:        ${env.PORT}`);
    if (env.IS_PRODUCTION) {
      console.log(`   Allowed browser origins: ${env.CORS_ORIGIN}`);
      console.log('');
      return;
    }
    console.log(`   URL:         http://localhost:${env.PORT}`);
    console.log(`   Health:      http://localhost:${env.PORT}/api/health`);
    for (const ip of lanAddresses()) {
      console.log(`   LAN:         http://${ip}:${env.PORT}  (app for other devices: http://${ip}:5173)`);
    }
    console.log('');
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
