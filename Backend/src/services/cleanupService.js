/**
 * Auto-Cleanup Service
 * Periodically removes unsaved documents older than `auto_delete_unsaved_days`
 * configured in SystemConfig (/admin/settings).
 */
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { Document, SystemConfig } = require('../models');

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
let cleanupTimer = null;

/**
 * Delete physical file safely if it exists.
 */
const safeUnlink = (filePath) => {
    if (!filePath) return;
    try {
        const resolved = path.isAbsolute(filePath)
            ? filePath
            : path.resolve(process.cwd(), filePath);
        if (fs.existsSync(resolved)) {
            fs.unlinkSync(resolved);
        }
    } catch (err) {
        console.warn(`[Cleanup] Failed to remove file ${filePath}:`, err.message);
    }
};

/**
 * Run a single cleanup pass based on SystemConfig `auto_delete_unsaved_days`.
 */
const runUnsavedCleanup = async () => {
    try {
        const cfg = await SystemConfig.findOne({ where: { key: 'auto_delete_unsaved_days' } });
        if (!cfg || !cfg.value || cfg.value.trim() === '') return { deleted: 0, skipped: true };

        const days = parseInt(cfg.value, 10);
        if (isNaN(days) || days <= 0) return { deleted: 0, skipped: true };

        const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const expiredDocs = await Document.findAll({
            where: {
                saved: false,
                status: { [Op.notIn]: ['saved', 'verified'] },
                createdAt: { [Op.lt]: cutoffDate }
            },
            attributes: ['id', 'filePath']
        });

        if (expiredDocs.length === 0) return { deleted: 0, skipped: false };

        for (const doc of expiredDocs) {
            safeUnlink(doc.filePath);
        }

        const ids = expiredDocs.map((d) => d.id);
        await Document.destroy({ where: { id: { [Op.in]: ids } } });

        console.log(`🧹 [Cleanup] Deleted ${ids.length} unsaved document(s) older than ${days} day(s).`);
        return { deleted: ids.length, skipped: false };
    } catch (err) {
        console.error('❌ [Cleanup] Error during unsaved document cleanup:', err.message);
        return { deleted: 0, error: err.message };
    }
};

/**
 * Start periodic cleanup scheduler (runs 30s after startup, then every 6 hours).
 */
const startCleanupScheduler = () => {
    if (cleanupTimer) return;
    setTimeout(() => {
        runUnsavedCleanup();
    }, 30 * 1000);

    cleanupTimer = setInterval(() => {
        runUnsavedCleanup();
    }, SIX_HOURS_MS);

    if (cleanupTimer.unref) cleanupTimer.unref();
    console.log('🕒 Auto-cleanup scheduler initialized (every 6 hours).');
};

module.exports = {
    runUnsavedCleanup,
    startCleanupScheduler
};
