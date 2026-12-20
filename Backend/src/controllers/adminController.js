const jwt = require('jsonwebtoken');
const { User, Document, Settings, SystemConfig, ActivityLog } = require('../models');
const { Op, fn, col } = require('sequelize');
const bcrypt = require('bcryptjs');
const { COOKIE_OPTIONS, getClearCookieOptions } = require('../config/cookieConfig');
const { logFromController } = require('../middleware/activityLogger');

/**
 * GET /api/admin/stats
 * Get admin dashboard statistics
 */
const getDashboardStats = async (req, res, next) => {
    try {
        // User stats
        const totalUsers = await User.count({ where: { role: { [Op.ne]: 'superadmin' } } });
        const activeUsers = await User.count({ where: { isActive: true, role: { [Op.ne]: 'superadmin' } } });
        const inactiveUsers = await User.count({ where: { isActive: false } });

        // Document/Scan stats
        const totalDocuments = await Document.count();
        const completedScans = await Document.count({ where: { status: 'completed' } });
        const processingScans = await Document.count({ where: { status: 'processing' } });
        const failedScans = await Document.count({ where: { status: 'failed' } });

        // Success rate
        const successRate = totalDocuments > 0
            ? parseFloat(((completedScans / totalDocuments) * 100).toFixed(1))
            : 0;

        // Scans today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const scansToday = await Document.count({
            where: { scannedAt: { [Op.gte]: today } }
        });

        // Storage usage - sum all file sizes
        const allDocs = await Document.findAll({
            attributes: ['fileSize'],
            where: { fileSize: { [Op.ne]: null } },
            raw: true
        });
        let totalStorageBytes = 0;
        allDocs.forEach(doc => {
            if (doc.fileSize) {
                const sizeStr = doc.fileSize.toString().toLowerCase();
                const num = parseFloat(sizeStr);
                if (!isNaN(num)) {
                    if (sizeStr.includes('gb')) totalStorageBytes += num * 1024 * 1024 * 1024;
                    else if (sizeStr.includes('mb')) totalStorageBytes += num * 1024 * 1024;
                    else if (sizeStr.includes('kb')) totalStorageBytes += num * 1024;
                    else totalStorageBytes += num; // assume bytes
                }
            }
        });

        // Users logged in today
        const activeToday = await User.count({
            where: {
                lastLoginAt: { [Op.gte]: today },
                role: { [Op.ne]: 'superadmin' }
            }
        });

        // Recent users (last 5 registered)
        const recentUsers = await User.findAll({
            where: { role: { [Op.ne]: 'superadmin' } },
            order: [['createdAt', 'DESC']],
            limit: 5,
            attributes: ['id', 'name', 'email', 'role', 'isActive', 'lastLoginAt', 'createdAt']
        });

        res.json({
            success: true,
            data: {
                totalUsers,
                activeUsers,
                inactiveUsers,
                totalDocuments,
                completedScans,
                processingScans,
                failedScans,
                successRate,
                scansToday,
                storageUsage: totalStorageBytes,
                activeToday,
                recentUsers
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/users
 * List all users (paginated, searchable)
 */
const getUsers = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            role = '',
            status = ''
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        // Build where clause
        const where = { role: { [Op.ne]: 'superadmin' } };

        if (search) {
            where[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } }
            ];
        }

        if (role && role !== 'all') {
            where.role = role;
        }

        if (status === 'active') {
            where.isActive = true;
        } else if (status === 'inactive') {
            where.isActive = false;
        }

        const { rows: users, count: total } = await User.findAndCountAll({
            where,
            order: [['createdAt', 'DESC']],
            limit: parseInt(limit),
            offset,
            attributes: ['id', 'name', 'email', 'role', 'isActive', 'features', 'lastLoginAt', 'createdAt', 'updatedAt']
        });

        // Parse features if returned as string
        const parsedUsers = users.map(u => {
            const userJson = u.toJSON ? u.toJSON() : u;
            if (typeof userJson.features === 'string') {
                try {
                    userJson.features = JSON.parse(userJson.features);
                } catch (e) {
                    userJson.features = {};
                }
            }
            return userJson;
        });

        res.json({
            success: true,
            data: {
                users: parsedUsers,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/users/:id
 * Get user detail
 */
const getUserById = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id, {
            attributes: ['id', 'name', 'email', 'role', 'isActive', 'features', 'lastLoginAt', 'createdAt', 'updatedAt']
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        // Count user's documents
        const documentCount = await Document.count({ where: { userId: user.id } });

        // Ensure features is an object
        const userJson = user.toJSON();
        if (typeof userJson.features === 'string') {
            try {
                userJson.features = JSON.parse(userJson.features);
            } catch (e) {
                userJson.features = {};
            }
        }

        res.json({
            success: true,
            data: {
                ...userJson,
                documentCount
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/admin/users
 * Create a new user
 */
const createUser = async (req, res, next) => {
    try {
        const { email, password, name, role = 'user' } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters.'
            });
        }

        // Check if email exists
        const existing = await User.findOne({ where: { email } });
        if (existing) {
            return res.status(400).json({
                success: false,
                message: 'Email already registered.'
            });
        }

        // Prevent creating superadmin
        const userRole = role === 'superadmin' ? 'admin' : role;

        const user = await User.create({
            email,
            password,
            name,
            role: userRole
        });

        // Create default settings
        await Settings.create({ userId: user.id });

        res.status(201).json({
            success: true,
            message: 'User created successfully.',
            data: user.toJSON()
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/users/:id
 * Update user details
 */
const updateUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        // Prevent modifying superadmin
        if (user.role === 'superadmin') {
            return res.status(403).json({
                success: false,
                message: 'Cannot modify superadmin account.'
            });
        }

        const { name, email, role, isActive } = req.body;
        const updates = {};

        if (name !== undefined) updates.name = name;
        if (email !== undefined) {
            // Check if email already used by another user
            const existing = await User.findOne({ where: { email, id: { [Op.ne]: user.id } } });
            if (existing) {
                return res.status(400).json({
                    success: false,
                    message: 'Email already in use by another user.'
                });
            }
            updates.email = email;
        }
        if (role !== undefined && role !== 'superadmin') updates.role = role;
        if (isActive !== undefined) updates.isActive = isActive;

        await user.update(updates);

        res.json({
            success: true,
            message: 'User updated successfully.',
            data: user.toJSON()
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/users/:id/reset-password
 * Reset user password
 */
const resetUserPassword = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        if (user.role === 'superadmin') {
            return res.status(403).json({
                success: false,
                message: 'Cannot reset superadmin password from here.'
            });
        }

        const { newPassword } = req.body;

        if (!newPassword || newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'New password must be at least 6 characters.'
            });
        }

        await user.update({ password: newPassword });

        res.json({
            success: true,
            message: 'Password reset successfully.'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * DELETE /api/admin/users/:id
 * Delete a user
 */
const deleteUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        if (user.role === 'superadmin') {
            return res.status(403).json({
                success: false,
                message: 'Cannot delete superadmin account.'
            });
        }

        // Delete associated settings and documents
        await Settings.destroy({ where: { userId: user.id } });
        await Document.destroy({ where: { userId: user.id } });
        await user.destroy();

        res.json({
            success: true,
            message: 'User deleted successfully.'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/users/:id/features
 * Update feature toggles for a user
 */
const updateUserFeatures = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        const { features } = req.body;

        if (!features || typeof features !== 'object') {
            return res.status(400).json({
                success: false,
                message: 'Features must be a valid object.'
            });
        }

        // Ensure current features is an object (Sequelize sometimes returns JSON columns as string depending on DB dialect)
        let currentFeatures = user.features || {};
        if (typeof currentFeatures === 'string') {
            try {
                currentFeatures = JSON.parse(currentFeatures);
            } catch (e) {
                console.error('Error parsing user features:', currentFeatures);
                currentFeatures = { knowledgeBase: false, batchScan: true }; // Fallback default
            }
        }

        // Merge with existing features
        const updatedFeatures = { ...currentFeatures, ...features };

        // Save back to DB (force stringify so MySQL stores it correctly)
        await user.update({ features: JSON.stringify(updatedFeatures) });

        res.json({
            success: true,
            message: 'Features updated successfully.',
            data: { features: updatedFeatures }
        });
    } catch (error) {
        next(error);
    }
};

// --- User Document Types Management (Admin) ---

/**
 * GET /api/admin/users/:id/document-types
 * Get all document types for a specific user
 */
const getUserDocumentTypes = async (req, res, next) => {
    try {
        const userId = req.params.id;
        const user = await User.findByPk(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const documentTypes = await DocumentType.findAll({
            where: { userId },
            order: [['name', 'ASC']]
        });

        res.json({
            success: true,
            data: documentTypes
        });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/admin/users/:id/document-types
 * Create new document type for a specific user
 */
const createUserDocumentType = async (req, res, next) => {
    try {
        const userId = req.params.id;
        const user = await User.findByPk(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const { name, description, fields, active } = req.body;

        if (!name) {
            return res.status(400).json({ success: false, message: 'Document type name is required.' });
        }

        const documentType = await DocumentType.create({
            userId,
            name,
            description,
            fields: fields || [],
            active: active !== undefined ? active : true
        });

        res.status(201).json({
            success: true,
            message: 'Document type created successfully.',
            data: documentType
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/users/:id/document-types/:typeId
 * Update document type for a specific user
 */
const updateUserDocumentType = async (req, res, next) => {
    try {
        const { id: userId, typeId } = req.params;

        const documentType = await DocumentType.findOne({
            where: { id: typeId, userId }
        });

        if (!documentType) {
            return res.status(404).json({ success: false, message: 'Document type not found for this user.' });
        }

        const { name, description, fields, active } = req.body;

        if (name !== undefined) documentType.name = name;
        if (description !== undefined) documentType.description = description;
        if (fields !== undefined) documentType.fields = fields;
        if (active !== undefined) documentType.active = active;

        await documentType.save();

        res.json({
            success: true,
            message: 'Document type updated successfully.',
            data: documentType
        });
    } catch (error) {
        next(error);
    }
};

/**
 * DELETE /api/admin/users/:id/document-types/:typeId
 * Delete document type for a specific user
 */
const deleteUserDocumentType = async (req, res, next) => {
    try {
        const { id: userId, typeId } = req.params;

        const documentType = await DocumentType.findOne({
            where: { id: typeId, userId }
        });

        if (!documentType) {
            return res.status(404).json({ success: false, message: 'Document type not found for this user.' });
        }

        await documentType.destroy();

        res.json({
            success: true,
            message: 'Document type deleted successfully.'
        });
    } catch (error) {
        next(error);
    }
};


/**
 * GET /api/admin/activity
 * Get activity logs with filtering and pagination.
 * Query params: page, limit, search, action, userId, startDate, endDate
 */
const getActivityLog = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 20,
            search = '',
            action = '',
            userId = '',
            startDate = '',
            endDate = ''
        } = req.query;
        const offset = (parseInt(page) - 1) * parseInt(limit);

        // Build WHERE clause for activity_logs
        const where = {};

        if (action) {
            where.action = action;
        }

        if (userId) {
            where.userId = parseInt(userId);
        }

        // Date range filter
        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) {
                where.createdAt[Op.gte] = new Date(startDate);
            }
            if (endDate) {
                // End of the day
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                where.createdAt[Op.lte] = end;
            }
        }

        // User search filter (by name or email via include)
        const userWhere = {};
        if (search) {
            userWhere[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } }
            ];
        }

        const { rows: logs, count: total } = await ActivityLog.findAndCountAll({
            where,
            include: [{
                model: User,
                as: 'user',
                attributes: ['id', 'name', 'email', 'role'],
                where: search ? userWhere : undefined
            }],
            order: [['createdAt', 'DESC']],
            limit: parseInt(limit),
            offset
        });

        res.json({
            success: true,
            data: {
                activity: logs,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/documents
 * List all documents across all users (paginated, searchable, filterable)
 */
const getDocuments = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            status = '',
            documentType = ''
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        // Build where clause
        const where = {};

        if (status && status !== 'all') {
            where.status = status;
        }

        if (documentType && documentType !== 'all') {
            where.documentType = documentType;
        }

        if (search) {
            where[Op.or] = [
                { fileName: { [Op.like]: `%${search}%` } }
            ];
        }

        const { rows: documents, count: total } = await Document.findAndCountAll({
            where,
            order: [['scannedAt', 'DESC']],
            limit: parseInt(limit),
            offset,
            include: [{
                model: User,
                attributes: ['id', 'name', 'email'],
                as: 'user'
            }]
        });

        res.json({
            success: true,
            data: {
                documents,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * DELETE /api/admin/documents/:id
 * Delete any document by ID (admin)
 */
const adminDeleteDocument = async (req, res, next) => {
    try {
        const document = await Document.findByPk(req.params.id);

        if (!document) {
            return res.status(404).json({
                success: false,
                message: 'Document not found.'
            });
        }

        // Delete file from storage if exists
        const fs = require('fs');
        if (document.filePath && fs.existsSync(document.filePath)) {
            fs.unlinkSync(document.filePath);
        }

        await document.destroy();

        res.json({
            success: true,
            message: 'Document deleted successfully.'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Default system configuration
 */
const DEFAULT_CONFIG = {
    max_upload_size: { value: '10', description: 'Maximum upload file size in MB' },
    allowed_file_types: { value: 'jpg,jpeg,png,pdf,webp', description: 'Comma-separated list of allowed file extensions' },
    max_scans_per_day: { value: '100', description: 'Maximum scans per user per day' },
    auto_delete_unsaved_days: { value: '7', description: 'Auto-delete unsaved scans after N days' },
    allowed_ai_models: { value: 'gemini-3.8-flash,gemini-3.1-pro,gemini-3.8-flash-lite-tts,gemini-2.5-flash', description: 'Comma-separated list of allowed AI models' },
    maintenance_mode: { value: 'false', description: 'Enable maintenance mode (disable scanning)' }
};

/**
 * GET /api/admin/system-config
 * Get all system configuration settings
 */
const getSystemConfig = async (req, res, next) => {
    try {
        let configs = await SystemConfig.findAll({ order: [['key', 'ASC']] });

        // Initialize defaults if empty
        if (configs.length === 0) {
            const entries = Object.entries(DEFAULT_CONFIG).map(([key, { value, description }]) => ({
                key, value, description
            }));
            await SystemConfig.bulkCreate(entries);
            configs = await SystemConfig.findAll({ order: [['key', 'ASC']] });
        }

        res.json({
            success: true,
            data: configs
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/system-config
 * Update system configuration (accepts object of key-value pairs)
 */
const updateSystemConfig = async (req, res, next) => {
    try {
        const updates = req.body; // { key1: value1, key2: value2, ... }

        for (const [key, value] of Object.entries(updates)) {
            await SystemConfig.upsert({
                key,
                value: String(value),
                description: DEFAULT_CONFIG[key]?.description || ''
            });
        }

        const configs = await SystemConfig.findAll({ order: [['key', 'ASC']] });

        res.json({
            success: true,
            message: 'System configuration updated successfully.',
            data: configs
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/scan-statistics
 * Get aggregated scan statistics across all users
 */
const getScanStatistics = async (req, res, next) => {
    try {
        const { startDate, endDate } = req.query;

        // Date range (default last 30 days)
        const end = endDate ? new Date(endDate + 'T23:59:59.999+07:00') : new Date();
        const start = startDate
            ? new Date(startDate + 'T00:00:00.000+07:00')
            : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

        // Daily scan trend
        const { literal } = require('sequelize');
        const dailyScans = await Document.findAll({
            where: {
                scannedAt: { [Op.between]: [start, end] }
            },
            attributes: [
                [literal("DATE(scanned_at + INTERVAL 7 HOUR)"), 'date'],
                [fn('COUNT', col('id')), 'total'],
                [literal("SUM(CASE WHEN status = 'saved' THEN 1 ELSE 0 END)"), 'saved'],
                [literal("SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END)"), 'verified'],
                [literal("SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END)"), 'failed']
            ],
            group: [literal("DATE(scanned_at + INTERVAL 7 HOUR)")],
            order: [[literal("DATE(scanned_at + INTERVAL 7 HOUR)"), 'ASC']],
            raw: true
        });

        // By document type
        const byType = await Document.findAll({
            attributes: [
                'documentType',
                [fn('COUNT', col('id')), 'count']
            ],
            group: ['documentType'],
            order: [[fn('COUNT', col('id')), 'DESC']],
            raw: true
        });

        const totalDocs = byType.reduce((sum, t) => sum + parseInt(t.count), 0);
        const typeBreakdown = byType.map(t => ({
            type: t.documentType,
            count: parseInt(t.count),
            percentage: totalDocs > 0 ? parseFloat(((parseInt(t.count) / totalDocs) * 100).toFixed(1)) : 0
        }));

        // Top users by scan count
        const topUsers = await Document.findAll({
            attributes: [
                'userId',
                [fn('COUNT', col('Document.id')), 'scanCount']
            ],
            include: [{
                model: User,
                attributes: ['name', 'email'],
                as: 'user'
            }],
            group: ['userId', 'user.id', 'user.name', 'user.email'],
            order: [[fn('COUNT', col('Document.id')), 'DESC']],
            limit: 10,
            raw: true,
            nest: true
        });

        // Average scans per day in the range
        const daysDiff = Math.max(1, Math.ceil((end - start) / (24 * 60 * 60 * 1000)));
        const totalScansInRange = dailyScans.reduce((sum, d) => sum + parseInt(d.total), 0);
        const avgPerDay = parseFloat((totalScansInRange / daysDiff).toFixed(1));

        res.json({
            success: true,
            data: {
                dailyScans,
                typeBreakdown,
                topUsers,
                summary: {
                    totalScansInRange,
                    avgPerDay,
                    daysInRange: daysDiff
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/admin/impersonate/:userId
 * Start impersonating a user — admin "logs in" as target user
 */
const impersonateUser = async (req, res, next) => {
    try {
        const targetUserId = parseInt(req.params.userId);
        const adminId = req.user.id;

        // Cannot impersonate yourself
        if (targetUserId === adminId) {
            return res.status(400).json({
                success: false,
                message: 'Cannot impersonate yourself.'
            });
        }

        // Find target user
        const targetUser = await User.findByPk(targetUserId);

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: 'Target user not found.'
            });
        }

        // Cannot impersonate superadmin
        if (targetUser.role === 'superadmin') {
            return res.status(403).json({
                success: false,
                message: 'Cannot impersonate a superadmin account.'
            });
        }

        // Target user must be active
        if (!targetUser.isActive) {
            return res.status(400).json({
                success: false,
                message: 'Cannot impersonate a deactivated account.'
            });
        }

        // Backup current admin token to admin_token cookie
        const currentToken = req.cookies?.token;
        if (currentToken) {
            res.cookie('admin_token', currentToken, COOKIE_OPTIONS);
        }

        // Generate impersonation token with impersonatorId embedded
        const impersonationToken = jwt.sign(
            { userId: targetUserId, impersonatorId: adminId },
            process.env.JWT_SECRET,
            { expiresIn: '2h' } // Shorter expiry for safety
        );

        // Set impersonation token as the active token
        res.cookie('token', impersonationToken, {
            ...COOKIE_OPTIONS,
            maxAge: 2 * 60 * 60 * 1000 // 2 hours
        });

        // Log impersonation event (fire-and-forget)
        logFromController(req, 'IMPERSONATE', 'admin/impersonate', {
            userId: adminId,
            resourceId: String(targetUserId),
            details: { targetEmail: targetUser.email, targetName: targetUser.name }
        });

        res.json({
            success: true,
            message: `Now impersonating ${targetUser.name || targetUser.email}.`,
            data: {
                user: targetUser.toJSON(),
                isImpersonating: true,
                impersonator: {
                    id: req.user.id,
                    name: req.user.name,
                    email: req.user.email,
                    role: req.user.role
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * POST /api/admin/stop-impersonate
 * Stop impersonating — restore admin session
 */
const stopImpersonate = async (req, res, next) => {
    try {
        // Must be in an impersonation session
        if (!req.isImpersonating) {
            return res.status(400).json({
                success: false,
                message: 'You are not currently impersonating any user.'
            });
        }

        // Log stop-impersonation event (fire-and-forget)
        logFromController(req, 'STOP_IMPERSONATE', 'admin/impersonate', {
            userId: req.impersonatorId,
            resourceId: String(req.userId),
            details: { impersonatedUserId: req.userId }
        });

        // Restore admin token from admin_token cookie
        const adminToken = req.cookies?.admin_token;

        if (!adminToken) {
            // Fallback: generate fresh token for the impersonator
            const impersonator = await User.findByPk(req.impersonatorId);
            if (!impersonator) {
                return res.status(401).json({
                    success: false,
                    message: 'Original admin account not found.'
                });
            }

            const freshToken = jwt.sign(
                { userId: impersonator.id },
                process.env.JWT_SECRET,
                { expiresIn: '24h' }
            );
            res.cookie('token', freshToken, COOKIE_OPTIONS);
            res.clearCookie('admin_token', getClearCookieOptions());

            return res.json({
                success: true,
                message: 'Impersonation ended. Restored to admin session.',
                data: {
                    user: impersonator.toJSON()
                }
            });
        }

        // Restore the backup admin token
        res.cookie('token', adminToken, COOKIE_OPTIONS);
        res.clearCookie('admin_token', getClearCookieOptions());

        // Verify and decode admin token to return admin user data
        try {
            const decoded = jwt.verify(adminToken, process.env.JWT_SECRET);
            const admin = await User.findByPk(decoded.userId);
            if (admin) {
                return res.json({
                    success: true,
                    message: 'Impersonation ended. Restored to admin session.',
                    data: {
                        user: admin.toJSON()
                    }
                });
            }
        } catch (tokenError) {
            // admin_token expired or invalid, fall through to error
        }

        return res.status(401).json({
            success: false,
            message: 'Admin session expired. Please log in again.'
        });
    } catch (error) {
        next(error);
    }
};

/**
 * PUT /api/admin/users/:id/api-key
 * Set or update AI settings for a user (stored in Settings table)
 */
const updateUserApiKey = async (req, res, next) => {
    try {
        const userId = req.params.id;
        const { apiKey, aiModel, confidenceThreshold, languageDetection, autoCorrect, temperature, topP } = req.body;

        const user = await User.findByPk(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        // Find or create settings for this user
        let settings = await Settings.findOne({ where: { userId } });
        if (!settings) {
            settings = await Settings.create({ userId });
        }

        const updateData = {};
        if (apiKey !== undefined) updateData.apiKey = apiKey || null;
        if (aiModel !== undefined) updateData.aiModel = aiModel;
        if (confidenceThreshold !== undefined) updateData.confidenceThreshold = confidenceThreshold / 100;
        if (temperature !== undefined) updateData.temperature = temperature;
        if (topP !== undefined) updateData.topP = topP;
        if (languageDetection !== undefined) updateData.languageDetection = languageDetection;
        if (autoCorrect !== undefined) updateData.autoCorrect = autoCorrect;

        await settings.update(updateData);

        res.json({
            success: true,
            message: 'User AI settings updated successfully.',
            data: { hasApiKey: !!settings.apiKey }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/users/:id/api-key
 * Get all AI settings for a user
 */
const getUserApiKey = async (req, res, next) => {
    try {
        const userId = req.params.id;
        const settings = await Settings.findOne({ where: { userId } });
        
        res.json({
            success: true,
            data: {
                hasApiKey: !!(settings && settings.apiKey),
                apiKey: settings?.apiKey || '',
                aiModel: settings?.aiModel || 'gemini-3.8-flash',
                confidenceThreshold: settings?.confidenceThreshold !== undefined ? Math.round(Number(settings.confidenceThreshold) * 100) : 85,
                temperature: settings?.temperature !== undefined ? parseFloat(settings.temperature) : 0.20,
                topP: settings?.topP !== undefined ? parseFloat(settings.topP) : 0.80,
                languageDetection: settings?.languageDetection || 'ID',
                autoCorrect: settings?.autoCorrect !== false
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Helper: escape single CSV field
 */
const escapeCsv = (val) => {
    if (val === null || val === undefined) return '';
    const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
};

/**
 * GET /api/admin/activity/export
 * Export filtered activity logs to CSV or Excel (.xlsx)
 */
const exportActivityLog = async (req, res, next) => {
    try {
        const { action = '', search = '', startDate = '', endDate = '', format = 'csv' } = req.query;
        const fmt = String(format).toLowerCase();
        if (!['csv', 'xlsx'].includes(fmt)) {
            return res.status(400).json({ success: false, message: 'Invalid export format. Use csv or xlsx.' });
        }

        const where = {};
        if (action && action !== 'all') where.action = action;
        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) where.createdAt[Op.gte] = new Date(startDate + 'T00:00:00.000+07:00');
            if (endDate) where.createdAt[Op.lte] = new Date(endDate + 'T23:59:59.999+07:00');
        }

        const userWhere = search
            ? { [Op.or]: [{ name: { [Op.like]: `%${search}%` } }, { email: { [Op.like]: `%${search}%` } }] }
            : undefined;

        const logs = await ActivityLog.findAll({
            where,
            include: [{
                model: User,
                as: 'user',
                attributes: ['id', 'name', 'email', 'role'],
                where: userWhere
            }],
            order: [['createdAt', 'DESC']],
            limit: 5000
        });

        const stamp = new Date().toISOString().slice(0, 10);

        if (fmt === 'csv') {
            const headers = ['Time', 'User Name', 'User Email', 'Role', 'Action', 'Resource', 'Resource ID', 'IP Address', 'Details'];
            const lines = [headers.join(',')];
            for (const log of logs) {
                lines.push([
                    escapeCsv(log.createdAt ? new Date(log.createdAt).toISOString() : ''),
                    escapeCsv(log.user?.name || ''),
                    escapeCsv(log.user?.email || ''),
                    escapeCsv(log.user?.role || ''),
                    escapeCsv(log.action || ''),
                    escapeCsv(log.resource || ''),
                    escapeCsv(log.resourceId || ''),
                    escapeCsv(log.ipAddress || ''),
                    escapeCsv(log.details || '')
                ].join(','));
            }
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="activity-log-${stamp}.csv"`);
            return res.send('\uFEFF' + lines.join('\r\n'));
        }

        const ExcelJS = require('exceljs');
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Activity Log');
        ws.columns = [
            { header: 'Time', key: 'time', width: 24 },
            { header: 'User Name', key: 'userName', width: 22 },
            { header: 'User Email', key: 'userEmail', width: 28 },
            { header: 'Role', key: 'role', width: 14 },
            { header: 'Action', key: 'action', width: 18 },
            { header: 'Resource', key: 'resource', width: 18 },
            { header: 'Resource ID', key: 'resourceId', width: 16 },
            { header: 'IP Address', key: 'ipAddress', width: 18 },
            { header: 'Details', key: 'details', width: 45 }
        ];
        ws.getRow(1).font = { bold: true };
        for (const log of logs) {
            ws.addRow({
                time: log.createdAt ? new Date(log.createdAt).toISOString() : '',
                userName: log.user?.name || '-',
                userEmail: log.user?.email || '-',
                role: log.user?.role || '-',
                action: log.action || '-',
                resource: log.resource || '-',
                resourceId: log.resourceId || '-',
                ipAddress: log.ipAddress || '-',
                details: log.details ? (typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details)) : ''
            });
        }
        const buffer = await wb.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="activity-log-${stamp}.xlsx"`);
        return res.send(Buffer.from(buffer));
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/admin/scan-statistics/export
 * Export global scan statistics (summary, daily trend, type breakdown, top users) to CSV or Excel (.xlsx)
 */
const exportScanStatistics = async (req, res, next) => {
    try {
        const { startDate, endDate, format = 'xlsx' } = req.query;
        const fmt = String(format).toLowerCase();
        if (!['csv', 'xlsx'].includes(fmt)) {
            return res.status(400).json({ success: false, message: 'Invalid export format. Use csv or xlsx.' });
        }

        const end = endDate ? new Date(endDate + 'T23:59:59.999+07:00') : new Date();
        const start = startDate
            ? new Date(startDate + 'T00:00:00.000+07:00')
            : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

        const { literal } = require('sequelize');
        const dailyScans = await Document.findAll({
            where: { scannedAt: { [Op.between]: [start, end] } },
            attributes: [
                [literal("DATE(scanned_at + INTERVAL 7 HOUR)"), 'date'],
                [fn('COUNT', col('id')), 'total'],
                [literal("SUM(CASE WHEN status = 'saved' THEN 1 ELSE 0 END)"), 'saved'],
                [literal("SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END)"), 'verified'],
                [literal("SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END)"), 'failed']
            ],
            group: [literal("DATE(scanned_at + INTERVAL 7 HOUR)")],
            order: [[literal("DATE(scanned_at + INTERVAL 7 HOUR)"), 'ASC']],
            raw: true
        });

        const byType = await Document.findAll({
            attributes: ['documentType', [fn('COUNT', col('id')), 'count']],
            group: ['documentType'],
            order: [[fn('COUNT', col('id')), 'DESC']],
            raw: true
        });
        const totalDocs = byType.reduce((sum, t) => sum + parseInt(t.count, 10), 0);
        const typeBreakdown = byType.map((t) => ({
            type: t.documentType,
            count: parseInt(t.count, 10),
            percentage: totalDocs > 0 ? parseFloat(((parseInt(t.count, 10) / totalDocs) * 100).toFixed(1)) : 0
        }));

        const topUsers = await Document.findAll({
            attributes: ['userId', [fn('COUNT', col('Document.id')), 'scanCount']],
            include: [{ model: User, attributes: ['name', 'email'], as: 'user' }],
            group: ['userId', 'user.id', 'user.name', 'user.email'],
            order: [[fn('COUNT', col('Document.id')), 'DESC']],
            limit: 10,
            raw: true,
            nest: true
        });

        const daysDiff = Math.max(1, Math.ceil((end - start) / (24 * 60 * 60 * 1000)));
        const totalScansInRange = dailyScans.reduce((sum, d) => sum + parseInt(d.total, 10), 0);
        const avgPerDay = parseFloat((totalScansInRange / daysDiff).toFixed(1));
        const stamp = new Date().toISOString().slice(0, 10);

        if (fmt === 'csv') {
            const lines = [];
            lines.push('=== SUMMARY ===');
            lines.push('Metric,Value');
            lines.push(`Start Date,${escapeCsv(start.toISOString().slice(0, 10))}`);
            lines.push(`End Date,${escapeCsv(end.toISOString().slice(0, 10))}`);
            lines.push(`Total Scans (Period),${totalScansInRange}`);
            lines.push(`Avg Scans / Day,${avgPerDay}`);
            lines.push(`Days in Range,${daysDiff}`);
            lines.push('');
            lines.push('=== DAILY SCAN TREND ===');
            lines.push('Date,Total,Saved,Verified,Failed');
            for (const d of dailyScans) {
                lines.push([escapeCsv(d.date), d.total, d.saved, d.verified, d.failed].join(','));
            }
            lines.push('');
            lines.push('=== DOCUMENT TYPES ===');
            lines.push('Document Type,Count,Percentage (%)');
            for (const t of typeBreakdown) {
                lines.push([escapeCsv(t.type), t.count, t.percentage].join(','));
            }
            lines.push('');
            lines.push('=== TOP USERS ===');
            lines.push('Rank,Name,Email,Scan Count');
            topUsers.forEach((u, i) => {
                lines.push([i + 1, escapeCsv(u.user?.name || '-'), escapeCsv(u.user?.email || '-'), u.scanCount].join(','));
            });
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="scan-statistics-${stamp}.csv"`);
            return res.send('\uFEFF' + lines.join('\r\n'));
        }

        const ExcelJS = require('exceljs');
        const wb = new ExcelJS.Workbook();

        const wsSum = wb.addWorksheet('Summary');
        wsSum.columns = [{ header: 'Metric', key: 'metric', width: 28 }, { header: 'Value', key: 'value', width: 24 }];
        wsSum.getRow(1).font = { bold: true };
        wsSum.addRows([
            { metric: 'Start Date', value: start.toISOString().slice(0, 10) },
            { metric: 'End Date', value: end.toISOString().slice(0, 10) },
            { metric: 'Total Scans (Period)', value: totalScansInRange },
            { metric: 'Average Scans / Day', value: avgPerDay },
            { metric: 'Days in Range', value: daysDiff }
        ]);

        const wsDaily = wb.addWorksheet('Daily Trend');
        wsDaily.columns = [
            { header: 'Date', key: 'date', width: 16 },
            { header: 'Total', key: 'total', width: 12 },
            { header: 'Saved', key: 'saved', width: 12 },
            { header: 'Verified', key: 'verified', width: 12 },
            { header: 'Failed', key: 'failed', width: 12 }
        ];
        wsDaily.getRow(1).font = { bold: true };
        for (const d of dailyScans) {
            wsDaily.addRow({
                date: String(d.date),
                total: parseInt(d.total, 10),
                saved: parseInt(d.saved, 10),
                verified: parseInt(d.verified, 10),
                failed: parseInt(d.failed, 10)
            });
        }

        const wsType = wb.addWorksheet('Document Types');
        wsType.columns = [
            { header: 'Document Type', key: 'type', width: 26 },
            { header: 'Count', key: 'count', width: 14 },
            { header: 'Percentage (%)', key: 'percentage', width: 18 }
        ];
        wsType.getRow(1).font = { bold: true };
        wsType.addRows(typeBreakdown);

        const wsUsers = wb.addWorksheet('Top Users');
        wsUsers.columns = [
            { header: 'Rank', key: 'rank', width: 8 },
            { header: 'Name', key: 'name', width: 24 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Scan Count', key: 'scanCount', width: 14 }
        ];
        wsUsers.getRow(1).font = { bold: true };
        topUsers.forEach((u, i) => {
            wsUsers.addRow({
                rank: i + 1,
                name: u.user?.name || '-',
                email: u.user?.email || '-',
                scanCount: parseInt(u.scanCount, 10)
            });
        });

        const buffer = await wb.xlsx.writeBuffer();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="scan-statistics-${stamp}.xlsx"`);
        return res.send(Buffer.from(buffer));
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getDashboardStats,
    getUsers,
    getUserById,
    createUser,
    updateUser,
    resetUserPassword,
    deleteUser,
    updateUserFeatures,
    getActivityLog,
    exportActivityLog,
    getDocuments,
    adminDeleteDocument,
    getSystemConfig,
    updateSystemConfig,
    getScanStatistics,
    exportScanStatistics,
    getUserDocumentTypes,
    createUserDocumentType,
    updateUserDocumentType,
    deleteUserDocumentType,
    impersonateUser,
    stopImpersonate,
    updateUserApiKey,
    getUserApiKey
};

