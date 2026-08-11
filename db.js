const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB (research database)');
  } catch (err) {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  }
};

// Research Paper Schema
const ResearchSchema = new mongoose.Schema({
  arxivId: { type: String, required: true, unique: true, index: true },
  title: String,
  authors: [{ name: String, affiliation: String, email: String }],
  abstract: String,
  sections: mongoose.Schema.Types.Mixed,
  figures: mongoose.Schema.Types.Mixed,
  references: mongoose.Schema.Types.Mixed,
  scrapedAt: Date,
  extraData: mongoose.Schema.Types.Mixed
}, { timestamps: true });

ResearchSchema.index({ title: 'text', abstract: 'text' });
const ResearchPaper = mongoose.model('ResearchPaper', ResearchSchema);

// Analytics Tracking Schema
const AnalyticsSchema = new mongoose.Schema({
  ipAddress: { type: String, required: true, unique: true, index: true },
  visitCount: { type: Number, default: 1 },
  lastVisit: { type: Date, default: Date.now },
  endpointsAccessed: { type: Map, of: Number } 
}, { timestamps: true });

const Analytics = mongoose.model('Analytics', AnalyticsSchema);

module.exports = { connectDB, ResearchPaper, Analytics };