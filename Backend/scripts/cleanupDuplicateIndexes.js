/**
 * Cleanup duplicate UNIQUE indexes accumulated by Sequelize `sync({ alter: true })` on MySQL.
 * Safe to run multiple times: keeps the first index per column set and drops redundant duplicates.
 */
require('dotenv').config();
const { sequelize } = require('../src/config/database');

const cleanupDuplicateIndexes = async () => {
    try {
        await sequelize.authenticate();
        const dbName = sequelize.config.database;
        console.log(`🔍 Scanning duplicate indexes in database "${dbName}"...`);

        const [rows] = await sequelize.query(`
            SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE,
                   GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS cols
            FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = :dbName
              AND INDEX_NAME != 'PRIMARY'
            GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE
            ORDER BY TABLE_NAME, INDEX_NAME
        `, { replacements: { dbName } });

        const seen = new Map();
        const toDrop = [];

        for (const row of rows) {
            const key = `${row.TABLE_NAME}|${row.NON_UNIQUE}|${row.cols}`;
            if (seen.has(key)) {
                toDrop.push({ table: row.TABLE_NAME, index: row.INDEX_NAME, cols: row.cols });
            } else {
                seen.set(key, row.INDEX_NAME);
            }
        }

        if (toDrop.length === 0) {
            console.log('✅ No duplicate indexes found.');
            return;
        }

        console.log(`🧹 Found ${toDrop.length} duplicate index(es). Dropping...`);
        await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
        let dropped = 0;
        for (const item of toDrop) {
            try {
                await sequelize.query(`ALTER TABLE \`${item.table}\` DROP INDEX \`${item.index}\``);
                dropped++;
            } catch (err) {
                console.warn(`⚠️ Skipped ${item.table}.${item.index}: ${err.message}`);
            }
        }
        await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
        console.log(`✅ Dropped ${dropped}/${toDrop.length} duplicate index(es) successfully.`);
    } catch (error) {
        console.error('❌ Cleanup failed:', error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
};

cleanupDuplicateIndexes();
