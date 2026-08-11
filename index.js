require('dotenv').config(); // Must be at the very top
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { connectDB } = require('./db');
const routes = require('./routes');
const path = require("path");

const app = express();

// Security headers
app.use(helmet()); 

// Only trust the immediate load balancer, prevents IP spoofing
app.set('trust proxy', 1);

app.use(express.static(path.join(__dirname, "dist")));

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  methods: ['GET'] // Ensure you don't need POST/PUT for this specific microservice
}));

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: 100,
  message: { success: false, error: 'Too many requests, please try again later.' }
});


app.use('/api/', apiLimiter);

app.use(express.json());

// Mount routes
app.use('/api', routes);


app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
});

const PORT = process.env.PORT || 5000;

// Await database connection BEFORE opening the server port
const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Express API Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server due to database connection error:', error);
    process.exit(1); // Kill the process if the DB fails to connect
  }
};

startServer();