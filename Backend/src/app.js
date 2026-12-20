const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

// Import routes
const authRoutes = require('./routes/auth');
const documentRoutes = require('./routes/documents');
const statsRoutes = require('./routes/stats');
const settingsRoutes = require('./routes/settings');
const ocrRoutes = require('./routes/ocr');
const adminRoutes = require('./routes/admin');
const chatRoutes = require('./routes/chat');
const kbRoutes = require('./routes/kb');

// Import middleware
const { errorHandler, notFound } = require('./middleware/errorHandler');

// Import queue service (Fitur #6: Async Queue)
const { initQueue } = require('./services/queueService');

const app = express();

// Initialize async OCR queue (non-blocking — degrades gracefully if Redis unavailable)
initQueue().catch(err => console.warn('Queue init skipped:', err.message));

// Trust first proxy (Nginx) so req.ip reflects x-forwarded-for
app.set('trust proxy', 1);

// Security: Helmet for setting secure HTTP headers
app.use(helmet({
    contentSecurityPolicy: false, // Disable for API-only server
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' } // Allow cross-origin resource loading for images
}));

// Rate limiting - general API
const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV === 'development' ? 10000 : 500, // 500 requests per window per IP
    message: {
        success: false,
        message: 'Too many requests, please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false
});

// Rate limiting - auth endpoints (stricter)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV === 'development' ? 1000 : 50, // 50 login attempts per window
    message: {
        success: false,
        message: 'Too many login attempts, please try again after 15 minutes.'
    },
    standardHeaders: true,
    legacyHeaders: false
});

// Rate limiting - OCR processing (prevent abuse)
const ocrLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: process.env.NODE_ENV === 'development' ? 100 : 30, // 30 OCR requests per minute
    message: {
        success: false,
        message: 'Too many OCR requests, please slow down.'
    },
    standardHeaders: true,
    legacyHeaders: false
});

// CORS configuration with enhanced logging and validation
const getAllowedOrigins = () => {
    const origins = process.env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()).filter(Boolean) || [];
    console.log('[CORS] Environment:', process.env.NODE_ENV);
    console.log('[CORS] Allowed origins:', origins.length > 0 ? origins : 'ALL (development mode)');
    return origins;
};

const allowedOrigins = getAllowedOrigins();

const corsOptions = {
    origin: function (origin, callback) {
        // Allow requests with no origin (mobile apps, curl, Postman, etc.)
        if (!origin) {
            return callback(null, true);
        }

        // In development, allow all origins
        if (process.env.NODE_ENV !== 'production') {
            return callback(null, true);
        }

        // In production, check against allowed origins
        if (allowedOrigins.length === 0) {
            console.warn('[CORS] WARNING: No ALLOWED_ORIGINS configured in production!');
            return callback(new Error('CORS not configured. Set ALLOWED_ORIGINS in .env'));
        }

        if (allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        // Log blocked origin for debugging
        console.warn(`[CORS] Blocked request from origin: ${origin}`);
        console.warn(`[CORS] Allowed origins are: ${allowedOrigins.join(', ')}`);
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
    exposedHeaders: ['Set-Cookie'],
    maxAge: 86400, // 24 hours - cache preflight requests
    optionsSuccessStatus: 200 // Some legacy browsers choke on 204
};

// Apply CORS middleware
app.use(cors(corsOptions));

// Explicit OPTIONS preflight handler for all routes (belt and suspenders approach)
app.options('*', cors(corsOptions));

// Cookie parser
app.use(cookieParser());

// Body parsers with size limits
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static files (for uploaded documents) - protected from listing
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), {
    dotfiles: 'deny',
    index: false
}));

// KB files (for knowledge base raw documents)
app.use('/kb-files', express.static(path.join(__dirname, '../kb-files'), {
    dotfiles: 'deny',
    index: false
}));

// Prevent browsers and CDNs (e.g. Cloudflare) from caching dynamic API responses
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.set('Surrogate-Control', 'no-store');
    next();
});

// Health check (no rate limiting)
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'Synchro Scan API is running',
        timestamp: new Date().toISOString()
    });
});

// Apply rate limiters to routes
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/ocr', ocrLimiter);
app.use('/api', generalLimiter);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/ocr', ocrRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/kb', kbRoutes);

// 404 handler
app.use(notFound);

// Error handler
app.use(errorHandler);

module.exports = app;

