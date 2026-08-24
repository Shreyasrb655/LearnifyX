import app from './src/app.js';
import { env } from './src/config/environment.js';
import { testConnection } from './src/config/database.js';

async function startServer() {
  // Test database connection
  await testConnection();

  // Start listening
  app.listen(env.PORT, () => {
    console.log(`\n🚀 LearnifyX API Server`);
    console.log(`   Environment: ${env.NODE_ENV}`);
    console.log(`   Port:        ${env.PORT}`);
    console.log(`   URL:         http://localhost:${env.PORT}`);
    console.log(`   Health:      http://localhost:${env.PORT}/api/health\n`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
