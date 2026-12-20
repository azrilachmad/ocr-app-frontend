require('dotenv').config();
const app = require('./src/app');
const { testConnection } = require('./src/config/database');
const { syncModels } = require('./src/models');
const { seedDocumentTypes } = require('./src/seeders/documentTypes');
const { seedSuperAdmin } = require('./src/seeders/superadminSeeder');
const { startCleanupScheduler } = require('./src/services/cleanupService');
// KB no longer uses seeder data — it displays real OCR documents from the documents table

const PORT = process.env.PORT || 3001;

const startServer = async () => {
    try {
        // Test database connection
        await testConnection();

        // Sync models — use safe mode by default to prevent MySQL duplicate UNIQUE index accumulation.
        // Set DB_SYNC_ALTER=true explicitly only when schema alterations are needed.
        const syncMode = process.env.DB_SYNC_ALTER === 'true' ? 'alter' : 'safe';
        await syncModels(syncMode);

        // Seed default document types if none exist
        await seedDocumentTypes();

        // Seed default superadmin account
        await seedSuperAdmin();

        // Start periodic auto-cleanup for expired unsaved documents
        startCleanupScheduler();

        // KB data comes from real OCR documents — no seeding needed

        // Start server
        app.listen(PORT, () => {
            console.log(`
╔═══════════════════════════════════════════════════════╗
║                                                       ║
║   🚀 Synchro Scan Backend Server                      ║
║                                                       ║
║   Server running on: http://localhost:${PORT}           ║
║   Environment: ${process.env.NODE_ENV || 'development'}                         ║
║                                                       ║
╚═══════════════════════════════════════════════════════╝
            `);
        });
    } catch (error) {
        console.error('❌ Failed to start server:', error.message);
        process.exit(1);
    }
};

startServer();
