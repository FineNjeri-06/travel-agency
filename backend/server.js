const express = require('express');
const https = require('https');
const http = require('http');
const fs = require('fs');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();

// SSL Configuration
let sslOptions = null;
let isHTTPS = false;

// Check if SSL certificates exist
const sslKeyPath = process.env.SSL_KEY_PATH || './ssl/key.pem';
const sslCertPath = process.env.SSL_CERT_PATH || './ssl/cert.pem';

if (process.env.ENABLE_HTTPS === 'true' && fs.existsSync(sslKeyPath) && fs.existsSync(sslCertPath)) {
    sslOptions = {
        key: fs.readFileSync(sslKeyPath),
        cert: fs.readFileSync(sslCertPath),
        // For production with full certificate chain
        ca: process.env.SSL_CA_PATH ? fs.readFileSync(process.env.SSL_CA_PATH) : null,
        // Modern TLS settings
        minVersion: 'TLSv1.2',
        ciphers: [
            'ECDHE-ECDSA-AES128-GCM-SHA256',
            'ECDHE-RSA-AES128-GCM-SHA256',
            'ECDHE-ECDSA-AES256-GCM-SHA384',
            'ECDHE-RSA-AES256-GCM-SHA384'
        ].join(':'),
        honorCipherOrder: true
    };
    isHTTPS = true;
    console.log('🔒 HTTPS mode enabled');
} else {
    console.log('⚠️  Running in HTTP mode (SSL certificates not found)');
    if (process.env.NODE_ENV === 'production') {
        console.warn('WARNING: Production environment without HTTPS!');
    }
}

// Middleware
app.use(cors({
    origin: process.env.CLIENT_URL || ['http://localhost:5500', 'https://yourdomain.com'],
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Security Headers (important for HTTPS)
app.use((req, res, next) => {
    // HSTS (HTTP Strict Transport Security)
    if (isHTTPS || req.headers['x-forwarded-proto'] === 'https') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    
    // Other security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    
    // Content Security Policy
    res.setHeader('Content-Security-Policy',
        "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' https://js.stripe.com; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: https:; " +
        "font-src 'self'; " +
        "connect-src 'self' https://api.safaricom.co.ke https://api.stripe.com;"
    );
    
    next();
});

// Import routes
const mpesaRoutes = require('./routes/mpesa');
const paymentRoutes = require('./routes/payment');

// Use routes
app.use('/api/mpesa', mpesaRoutes);
app.use('/api/payments', paymentRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        message: 'Server is running',
        protocol: req.protocol,
        secure: req.secure || req.headers['x-forwarded-proto'] === 'https'
    });
});

// Force HTTPS redirect (for production behind reverse proxy)
app.use((req, res, next) => {
    if (process.env.FORCE_HTTPS === 'true' && req.headers['x-forwarded-proto'] !== 'https' && !req.secure) {
        return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        success: false,
        message: 'Something went wrong!',
        error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

const PORT = process.env.PORT || 5000;

// Start server (HTTP or HTTPS)
if (isHTTPS) {
    const httpsServer = https.createServer(sslOptions, app);
    httpsServer.listen(PORT, () => {
        console.log(`🔒 HTTPS Server running on https://localhost:${PORT}`);
        console.log(`📱 M-Pesa Environment: ${process.env.MPESA_ENVIRONMENT || 'sandbox'}`);
    });
    
    // Optional: Also start HTTP server to redirect to HTTPS
    if (process.env.REDIRECT_HTTP === 'true') {
        const httpApp = express();
        httpApp.use((req, res) => {
            res.redirect(301, `https://${req.headers.host}${req.url}`);
        });
        const httpPort = process.env.HTTP_PORT || 80;
        http.createServer(httpApp).listen(httpPort, () => {
            console.log(`🔄 HTTP to HTTPS redirect on port ${httpPort}`);
        });
    }
} else {
    app.listen(PORT, () => {
        console.log(`⚠️  HTTP Server running on http://localhost:${PORT}`);
        console.log(`💡 Run with HTTPS: Set ENABLE_HTTPS=true and provide SSL certificates`);
    });
}