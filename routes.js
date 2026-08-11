const express = require('express');
const router = express.Router();
const { ResearchPaper, Analytics } = require('./db');
const NodeCache = require('node-cache');

// Initialize in-memory cache (Standard Time To Live: 5 minutes)
const cache = new NodeCache({ stdTTL: 300, checkperiod: 320 });

// Analytics Tracking Middleware
router.use((req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress;
  const safePath = req.path.replace(/\./g, '_');

  // FIRE-AND-FORGET: Remove 'await'. Do not block the request for analytics.
  Analytics.findOneAndUpdate(
    { ipAddress: ip },
    { 
      $inc: { 
        visitCount: 1, 
        [`endpointsAccessed.${safePath}`]: 1 
      },
      $set: { lastVisit: new Date() }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).catch(err => console.error('Analytics log failed:', err.message));
  
  next();
});

/**
 * GET /papers
 */
router.get('/papers', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || '';

    // 1. Check Cache
    const cacheKey = `papers_${page}_${limit}_${search}`;
    const cachedResponse = cache.get(cacheKey);
    if (cachedResponse) {
      return res.json(cachedResponse);
    }

    const query = {};
    if (search) {
      query.$text = { $search: search };
    }

    // 2. Execute DB queries concurrently and use .lean()
    const [total, papers] = await Promise.all([
      ResearchPaper.countDocuments(query),
      ResearchPaper.find(query)
        .select('arxivId title authors abstract figures.length references.length scrapedAt createdAt')
        .skip((page - 1) * limit)
        .limit(limit)
        .sort({ createdAt: -1 })
        .lean() // Strips heavy Mongoose document wrappers
    ]);

    const response = {
      success: true,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      count: papers.length,
      data: papers
    };

    // 3. Set Cache
    cache.set(cacheKey, response);
    res.json(response);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /papers/:arxivId
 */
router.get('/papers/:arxivId', async (req, res) => {
  try {
    const arxivId = decodeURIComponent(req.params.arxivId);
    const cacheKey = `paper_${arxivId}`;
    
    const cachedPaper = cache.get(cacheKey);
    if (cachedPaper) {
      return res.json({ success: true, data: cachedPaper });
    }

    const paper = await ResearchPaper.findOne({ arxivId }).lean();

    if (!paper) {
      return res.status(404).json({ success: false, error: 'Paper not found' });
    }

    cache.set(cacheKey, paper);
    res.json({ success: true, data: paper });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /analytics/dashboard
 */
router.get('/analytics/dashboard', async (req, res) => {
  try {
    const cacheKey = 'analytics_dashboard';
    const cachedData = cache.get(cacheKey);
    
    if (cachedData) {
      return res.json({ success: true, data: cachedData });
    }

    // Offload metric calculations to the MongoDB Engine via Aggregation Pipeline
    // DO NOT use JS loops in Node memory for this.
    const stats = await Analytics.aggregate([
      {
        $group: {
          _id: null,
          totalUniqueIps: { $sum: 1 },
          totalVisits: { $sum: '$visitCount' },
          newUsers: {
            $sum: { $cond: [{ $eq: ['$visitCount', 1] }, 1, 0] }
          },
          returningUsers: {
            $sum: { $cond: [{ $gt: ['$visitCount', 1] }, 1, 0] }
          },
          totalReturningVisits: {
            $sum: {
              $cond: [
                { $gt: ['$visitCount', 1] },
                { $subtract: ['$visitCount', 1] },
                0
              ]
            }
          }
        }
      }
    ]);

    const result = stats[0] || {
      totalUniqueIps: 0, totalVisits: 0, newUsers: 0, returningUsers: 0, totalReturningVisits: 0
    };

    const responseData = {
      totalUniqueIps: result.totalUniqueIps,
      totalVisits: result.totalVisits,
      userBreakdown: {
        newUsers: result.newUsers,
        returningUsers: result.returningUsers,
        totalReturningVisits: result.totalReturningVisits
      }
    };

    // Cache this heavily (60 seconds) to prevent abuse
    cache.set(cacheKey, responseData, 60);

    res.json({ success: true, data: responseData });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;