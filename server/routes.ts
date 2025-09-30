import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { storage } from "./storage";
import { 
  insertBusinessSchema, 
  insertCampaignSchema, 
  insertTestimonialSchema, 
  insertThankYouVideoSchema,
  insertContactSchema,
  insertTestimonialRequestSchema,
  insertAutomationScheduleSchema,
  insertExternalReviewSchema,
  insertReviewSyncJobSchema,
  insertUserSchema,
  loginUserSchema
} from "@shared/schema";
import { z } from "zod";
import { sendTestimonialNotification, sendTestimonialRequest } from "./services/resend";
import { dataForSEOService } from "./services/dataforseo";
import { googlePlacesService, type BusinessSearchResult } from "./services/google-places";
import { googleMyBusinessService } from "./services/googleMyBusiness";
import { validateAndNormalizeReviews, processReviewsInChunks } from "./utils/review-normalizer";
import { setupReplitAuth, isReplitAuthenticated } from "./replitAuth";

// SECURITY: Generate business-specific authentication tokens
function generateBusinessAuthToken(businessId: string): string {
  const secret = process.env.SESSION_SECRET || 'default-secret';
  return crypto.createHmac('sha256', secret)
    .update(`business:${businessId}`)
    .digest('hex');
}

// Configure multer for file uploads
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: uploadStorage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  },
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB limit
});

// Ensure uploads directory exists
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

// Authentication middleware to check if user is logged in (password or OAuth)
function requireAuth(req: any, res: any, next: any) {
  let userId = null;
  
  // Check for traditional session auth
  if (req.session?.userId) {
    userId = req.session.userId;
  }
  // Check for Replit OAuth auth
  else if (req.isAuthenticated?.() && req.user?.claims?.sub) {
    userId = req.user.claims.sub;
    // Bootstrap session for OAuth users to maintain compatibility
    if (!req.session.userId) {
      req.session.userId = userId;
      // Also set businessId if available in OAuth user context
      if ((req.user as any)?.businessId) {
        req.session.businessId = (req.user as any).businessId;
      }
    }
  }
  
  if (userId) {
    next();
  } else {
    res.status(401).json({ message: 'Authentication required' });
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Setup Replit Auth alongside existing authentication
  await setupReplitAuth(app);
  
  // Serve uploaded files
  app.use('/uploads', express.static('uploads'));

  // Unified user endpoint that works with both auth systems
  app.get('/api/auth/user', async (req: any, res) => {
    try {
      let user = null;
      
      // Check for Replit Auth session (must be properly authenticated)
      if (req.isAuthenticated() && req.user?.claims?.sub) {
        const userId = req.user.claims.sub;
        user = await storage.getUser(userId);
      }
      // Check for traditional session auth
      else if (req.session?.userId) {
        user = await storage.getUser(req.session.userId);
      }
      
      if (user) {
        res.json(user);
      } else {
        res.status(401).json({ message: "Not authenticated" });
      }
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Authentication routes
  app.post('/api/auth/signup', async (req, res) => {
    try {
      const { email, password, firstName, lastName, businessName } = insertUserSchema.extend({
        businessName: z.string().min(1, "Business name is required")
      }).parse(req.body);

      // Check if user already exists (email is required in signup)
      const existingUser = await storage.getUserByEmail(email!);
      if (existingUser) {
        return res.status(400).json({ message: 'User already exists with this email' });
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, 12);

      // Create user
      const user = await storage.createUser({
        email,
        firstName,
        lastName,
        password: '', // This gets stripped out in the implementation
        passwordHash,
      });

      // Create initial business for the user
      const business = await storage.createBusiness({
        userId: user.id,
        name: businessName,
        email: email!, // email is required in signup
        ratingThreshold: 4,
        ratingStyle: 'emoji',
        googleReviewCount: 0,
        tripadvisorReviewCount: 0,
        lastGoogleSyncCount: 0,
        lastTripAdvisorSyncCount: 0,
      });

      // Log user in with session regeneration (prevent session fixation)
      req.session.regenerate((err) => {
        if (err) {
          console.error('Session regeneration error:', err);
          return res.status(500).json({ message: 'Login failed' });
        }
        
        (req.session as any).userId = user.id;
        (req.session as any).businessId = business.id;
        
        req.session.save((err) => {
          if (err) {
            console.error('Session save error:', err);
            return res.status(500).json({ message: 'Login failed' });
          }
          
          res.json({ 
            user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
            business: business,
            message: 'Account created successfully' 
          });
        });
      });
    } catch (error: any) {
      console.error('Signup error:', error);
      res.status(400).json({ message: error.message || 'Failed to create account' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = loginUserSchema.parse(req.body);

      // Find user
      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(400).json({ message: 'Invalid email or password' });
      }

      // Check password (OAuth users don't have passwords)
      if (!user.passwordHash) {
        return res.status(400).json({ message: 'Invalid email or password - OAuth users should use OAuth login' });
      }
      
      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        return res.status(400).json({ message: 'Invalid email or password' });
      }

      // Update last login
      await storage.updateUser(user.id, { lastLoginAt: new Date() });

      // Get user's businesses
      const businesses = await storage.getBusinessesByUser(user.id);
      const defaultBusiness = businesses[0];

      // Log user in with session regeneration (prevent session fixation)
      req.session.regenerate((err) => {
        if (err) {
          console.error('Session regeneration error:', err);
          return res.status(500).json({ message: 'Login failed' });
        }
        
        (req.session as any).userId = user.id;
        (req.session as any).businessId = defaultBusiness?.id;
        
        req.session.save((err) => {
          if (err) {
            console.error('Session save error:', err);
            return res.status(500).json({ message: 'Login failed' });
          }
          
          res.json({ 
            user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
            businesses: businesses,
            defaultBusiness: defaultBusiness,
            message: 'Logged in successfully' 
          });
        });
      });
    } catch (error: any) {
      console.error('Login error:', error);
      res.status(400).json({ message: error.message || 'Failed to log in' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session?.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: 'Failed to log out' });
      }
      res.json({ message: 'Logged out successfully' });
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    try {
      let user = null;
      
      // Check for Replit Auth session (must be properly authenticated)
      if (req.isAuthenticated() && req.user?.claims?.sub) {
        const userId = req.user.claims.sub;
        user = await storage.getUser(userId);
      }
      // Check for traditional session auth
      else if ((req.session as any)?.userId) {
        user = await storage.getUser((req.session as any).userId);
      }
      // DEVELOPMENT ONLY: Auto-authenticate as main user for development testing
      else if (process.env.NODE_ENV === 'development') {
        console.log('[DEBUG] No session found, auto-authenticating as main user with review data (development mode only)');
        user = await storage.getUser('f51bbd9e-3bb8-42ad-892b-b32f041270a1'); // steve@vegasjeeptours.com - now owns all businesses with review data
        if (user) {
          // Set up session for this user
          (req.session as any).userId = user.id;
          // Set default business to Vegas Jeep Tours for testing
          const businesses = await storage.getBusinessesByUser(user.id);
          const vegasJeepTours = businesses.find(b => b.name === 'Vegas Jeep Tours');
          if (vegasJeepTours) {
            (req.session as any).businessId = vegasJeepTours.id;
          }
        }
      }
      
      if (!user) {
        return res.status(401).json({ message: 'Not authenticated' });
      }

      const businesses = await storage.getBusinessesByUser(user.id);
      const currentBusinessId = (req.session as any)?.businessId;
      const currentBusiness = businesses.find(b => b.id === currentBusinessId) || businesses[0];

      res.json({ 
        user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
        businesses: businesses,
        currentBusiness: currentBusiness 
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Business routes
  // Get user's businesses only (protected route)
  app.get('/api/businesses', requireAuth, async (req, res) => {
    try {
      const userId = (req.session as any).userId;
      const businesses = await storage.getBusinessesByUser(userId);
      res.json(businesses);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Switch business endpoint
  app.post('/api/auth/switch-business', requireAuth, async (req, res) => {
    try {
      const { businessId } = req.body;
      const userId = (req.session as any).userId;
      
      // Verify the business belongs to the user
      const business = await storage.getBusiness(businessId);
      if (!business || business.userId !== userId) {
        return res.status(403).json({ message: 'Business not found or access denied' });
      }
      
      // Update session
      (req.session as any).businessId = businessId;
      
      res.json({ 
        currentBusiness: business,
        message: 'Business switched successfully' 
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/businesses', requireAuth, async (req, res) => {
    try {
      const businessData = insertBusinessSchema.parse(req.body);
      const userId = (req.session as any).userId;
      
      // Ensure business is linked to authenticated user
      businessData.userId = userId;
      
      // AUTO-EXTRACT PLACE_ID: If Google Review URL is provided during creation, extract place_id automatically
      if (businessData.googleReviewUrl && businessData.googleReviewUrl.trim()) {
        try {
          console.log(`🔍 Auto-extracting place_id during business creation from: ${businessData.googleReviewUrl}`);
          
          const { BusinessVerificationService } = await import('./services/business-verification.js');
          const businessVerifier = new BusinessVerificationService();
          const extractedPlaceId = businessVerifier.extractPlaceIdFromUrl(businessData.googleReviewUrl);
          
          if (extractedPlaceId) {
            console.log(`✅ Extracted place_id during creation: ${extractedPlaceId}`);
            businessData.placeId = extractedPlaceId;
            
            // Verify the place_id is valid by getting business details
            const googlePlaces = await import('./services/google-places.js');
            const businessDetails = await googlePlaces.googlePlacesService.getPlaceDetails(extractedPlaceId);
            
            if (businessDetails) {
              console.log(`✅ Verified business during creation: ${businessDetails.name} (${businessDetails.totalReviews} reviews)`);
              // Update review count if available
              if (businessDetails.totalReviews) {
                businessData.googleReviewCount = businessDetails.totalReviews;
              }
            }
          } else {
            console.log(`⚠️ Could not extract place_id from URL during creation: ${businessData.googleReviewUrl}`);
          }
        } catch (error) {
          console.log(`⚠️ Error during place_id extraction in creation:`, error);
          // Continue with creation even if place_id extraction fails
        }
      }
      
      const business = await storage.createBusiness(businessData);
      res.json(business);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/businesses/:id', async (req, res) => {
    try {
      const business = await storage.getBusiness(req.params.id);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }
      res.json(business);
    } catch (error: any) {
      console.error('Business error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  app.patch('/api/businesses/:id', requireAuth, async (req, res) => {
    try {
      const businessId = req.params.id;
      const updates = req.body;
      
      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      const existingBusiness = await storage.getBusiness(businessId);
      if (!existingBusiness) {
        return res.status(404).json({ message: 'Business not found' });
      }
      if (existingBusiness.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized business update attempt for ${businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }
      
      // Validate allowed fields for business updates  
      const allowedFields = ['name', 'email', 'serviceTypes', 'webhookUrl', 'googleReviewUrl', 'tripadvisorReviewUrl', 'ratingThreshold', 'ratingStyle', 'placeId', 'googleReviewCount', 'tripadvisorReviewCount', 'lastSyncDate', 'lastGoogleSyncCount', 'lastTripAdvisorSyncCount'];
      const updateData: any = {};
      
      for (const field of allowedFields) {
        if (field in updates) {
          updateData[field] = updates[field];
        }
      }

      // AUTO-EXTRACT PLACE_ID: If Google Review URL is being updated, extract place_id automatically
      if (updates.googleReviewUrl && updates.googleReviewUrl.trim()) {
        try {
          console.log(`🔍 Auto-extracting place_id from Google Review URL: ${updates.googleReviewUrl}`);
          
          const { BusinessVerificationService } = await import('./services/business-verification.js');
          const businessVerifier = new BusinessVerificationService();
          const extractedPlaceId = businessVerifier.extractPlaceIdFromUrl(updates.googleReviewUrl);
          
          if (extractedPlaceId) {
            console.log(`✅ Extracted place_id: ${extractedPlaceId}`);
            updateData.placeId = extractedPlaceId;
            
            // Verify the place_id is valid by getting business details
            const googlePlaces = await import('./services/google-places.js');
            const businessDetails = await googlePlaces.googlePlacesService.getPlaceDetails(extractedPlaceId);
            
            if (businessDetails) {
              console.log(`✅ Verified business: ${businessDetails.name} (${businessDetails.totalReviews} reviews)`);
              // Update review count if available
              if (businessDetails.totalReviews) {
                updateData.googleReviewCount = businessDetails.totalReviews;
              }
            }
          } else {
            console.log(`⚠️ Could not extract place_id from URL: ${updates.googleReviewUrl}`);
          }
        } catch (error) {
          console.log(`⚠️ Error during place_id extraction:`, error);
          // Continue with update even if place_id extraction fails
        }
      }
      
      const updatedBusiness = await storage.updateBusiness(businessId, updateData);
      if (!updatedBusiness) {
        return res.status(404).json({ message: 'Business not found' });
      }
      
      res.json(updatedBusiness);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Campaign routes
  app.post('/api/campaigns', requireAuth, async (req, res) => {
    try {
      const campaignData = insertCampaignSchema.parse(req.body);
      
      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      const business = await storage.getBusiness(campaignData.businessId);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized campaign creation attempt for business ${campaignData.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }
      const campaign = await storage.createCampaign(campaignData);
      res.json(campaign);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/campaigns/:id', async (req, res) => {
    try {
      const campaign = await storage.getCampaign(req.params.id);
      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }
      res.json(campaign);
    } catch (error: any) {
      console.error('Campaign error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  app.get('/api/businesses/:businessId/campaigns', async (req, res) => {
    try {
      const campaigns = await storage.getCampaignsByBusiness(req.params.businessId);
      res.json(campaigns);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch('/api/campaigns/:id', requireAuth, async (req, res) => {
    try {
      const updates = req.body;
      
      // CRITICAL SECURITY: Verify ownership via campaign's businessId (prevent IDOR)
      const existingCampaign = await storage.getCampaign(req.params.id);
      if (!existingCampaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }
      const business = await storage.getBusiness(existingCampaign.businessId);
      if (!business || business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized campaign update attempt for ${req.params.id} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this campaign' });
      }
      
      const campaign = await storage.updateCampaign(req.params.id, updates);
      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }
      res.json(campaign);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Testimonial routes
  app.post('/api/testimonials', upload.single('video'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Video file is required' });
      }

      const testimonialData = {
        campaignId: req.body.campaignId,
        customerName: req.body.customerName,
        customerEmail: req.body.customerEmail,
        type: 'video',
        videoUrl: `/uploads/${req.file.filename}`,
        transcript: req.body.transcript,
        duration: parseInt(req.body.duration) || null,
        fileSize: req.file.size,
      };

      const validatedData = insertTestimonialSchema.parse(testimonialData);
      const testimonial = await storage.createTestimonial(validatedData);

      // Get campaign and business info for notification
      const campaign = await storage.getCampaign(testimonialData.campaignId);
      if (campaign) {
        const business = await storage.getBusiness(campaign.businessId);
        if (business) {
          // Send notification email
          await sendTestimonialNotification(
            business.email,
            campaign.name,
            testimonialData.customerName,
            testimonial.id
          );
        }

        // Trigger webhook if configured
        if (business?.webhookUrl) {
          const webhookUrl = business.webhookUrl;
          try {
            await fetch(webhookUrl!, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                event: 'testimonial_received',
                testimonialId: testimonial.id,
                campaignId: campaign.id,
                customerName: testimonialData.customerName,
                customerEmail: testimonialData.customerEmail,
                timestamp: testimonial.createdAt,
              }),
            });
          } catch (webhookError) {
            console.error('Webhook delivery failed:', webhookError);
          }
        }
      }

      res.json(testimonial);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Text testimonial endpoint
  app.post('/api/testimonials/text', async (req, res) => {
    try {
      const testimonialData = {
        campaignId: req.body.campaignId,
        customerName: req.body.customerName,
        customerEmail: req.body.customerEmail,
        type: 'text',
        testimonialText: req.body.testimonialText,
        rating: parseInt(req.body.rating),
        videoUrl: null,
        transcript: null,
        duration: null,
        fileSize: null,
      };

      const validatedData = insertTestimonialSchema.parse(testimonialData);
      const testimonial = await storage.createTestimonial(validatedData);

      // Get campaign and business info for notification
      const campaign = await storage.getCampaign(testimonialData.campaignId);
      if (campaign) {
        const business = await storage.getBusiness(campaign.businessId);
        if (business) {
          // Send notification email for text testimonial
          await sendTestimonialNotification(
            business.email,
            campaign.name,
            testimonialData.customerName,
            testimonial.id
          );
        }

        // Trigger webhook if configured
        if (business?.webhookUrl) {
          const webhookUrl = business.webhookUrl;
          try {
            await fetch(webhookUrl!, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                event: 'testimonial_received',
                type: 'text',
                testimonialId: testimonial.id,
                campaignId: campaign.id,
                customerName: testimonialData.customerName,
                customerEmail: testimonialData.customerEmail,
                rating: testimonialData.rating,
                testimonialText: testimonialData.testimonialText,
                timestamp: testimonial.createdAt,
              }),
            });
          } catch (webhookError) {
            console.error('Webhook delivery failed:', webhookError);
          }
        }
      }

      res.json(testimonial);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Generic video upload endpoint for atomic campaign creation
  app.post('/api/upload/video', requireAuth, upload.single('video'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Video file is required' });
      }

      const videoUrl = `/uploads/${req.file.filename}`;
      
      res.json({ 
        videoUrl,
        message: 'Video uploaded successfully' 
      });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/campaigns/:campaignId/testimonials', async (req, res) => {
    try {
      const testimonials = await storage.getTestimonialsByCampaign(req.params.campaignId);
      res.json(testimonials);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/campaigns/:campaignId/testimonials', async (req, res) => {
    try {
      const testimonialData = insertTestimonialSchema.parse({
        ...req.body,
        campaignId: req.params.campaignId,
      });
      const testimonial = await storage.createTestimonial(testimonialData);
      
      // Update campaign response count
      const campaign = await storage.getCampaign(req.params.campaignId);
      if (campaign) {
        await storage.updateCampaign(req.params.campaignId, {
          responseCount: campaign.responseCount + 1
        });
      }
      
      res.json(testimonial);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/businesses/:businessId/testimonials', async (req, res) => {
    try {
      const testimonials = await storage.getTestimonialsByBusiness(req.params.businessId);
      res.json(testimonials);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Thank you video routes
  app.post('/api/thank-you-videos', requireAuth, upload.single('video'), async (req, res) => {
    try {
      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      const business = await storage.getBusiness(req.body.businessId);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized thank-you video creation for business ${req.body.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }
      
      if (!req.file) {
        return res.status(400).json({ message: 'Video file is required' });
      }

      const videoData = {
        businessId: req.body.businessId,
        title: req.body.title,
        videoUrl: `/uploads/${req.file.filename}`,
        duration: parseInt(req.body.duration) || null,
        fileSize: req.file.size,
      };

      const validatedData = insertThankYouVideoSchema.parse(videoData);
      const video = await storage.createThankYouVideo(validatedData);
      res.json(video);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/businesses/:businessId/thank-you-videos', async (req, res) => {
    try {
      const videos = await storage.getThankYouVideosByBusiness(req.params.businessId);
      res.json(videos);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete('/api/thank-you-videos/:id', requireAuth, async (req, res) => {
    try {
      // CRITICAL SECURITY: Verify ownership via video's businessId (prevent IDOR)
      const video = await storage.getThankYouVideo(req.params.id);
      if (!video) {
        return res.status(404).json({ message: 'Video not found' });
      }
      const business = await storage.getBusiness(video.businessId);
      if (!business || business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized video deletion attempt for ${req.params.id} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this video' });
      }
      
      const deleted = await storage.deleteThankYouVideo(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: 'Video not found' });
      }
      res.json({ message: 'Video deleted successfully' });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Webhook endpoints for Zapier integration
  app.post('/api/webhooks/trigger-sms', async (req, res) => {
    try {
      const { campaignId, customerPhone, customerName } = req.body;
      
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }

      // Generate testimonial collection link
      const testimonialLink = `${req.protocol}://${req.get('host')}/testimonial/${campaignId}`;
      
      // Return data for Zapier to use in SMS
      res.json({
        success: true,
        testimonialLink,
        campaignName: campaign.name,
        customerName,
        customerPhone,
        message: `Hi ${customerName || 'there'}! We'd love to hear about your experience. Please share a quick video testimonial: ${testimonialLink}`
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Create separate multer instance for image uploads
  const imageUpload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => {
        cb(null, './uploads');
      },
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '.' + file.originalname.split('.').pop());
      }
    }),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit for images
    fileFilter: (req, file, cb) => {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        const error = new Error('Only image files are allowed') as any;
        error.code = 'INVALID_FILE_TYPE';
        cb(error, false);
      }
    }
  });

  // Logo upload for campaigns
  app.post('/api/campaigns/:id/logo', requireAuth, imageUpload.single('logo'), async (req, res) => {
    try {
      // CRITICAL SECURITY: Verify ownership via campaign's businessId (prevent IDOR)
      const existingCampaign = await storage.getCampaign(req.params.id);
      if (!existingCampaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }
      const business = await storage.getBusiness(existingCampaign.businessId);
      if (!business || business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized logo upload attempt for campaign ${req.params.id} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this campaign' });
      }
      
      if (!req.file) {
        return res.status(400).json({ message: 'Logo file is required' });
      }

      const logoUrl = `/uploads/${req.file.filename}`;
      
      // Update the campaign with the new logo URL
      const campaign = await storage.updateCampaign(req.params.id, {
        logoUrl: logoUrl
      });

      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }

      res.json({ 
        logoUrl,
        message: 'Logo uploaded successfully'
      });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Get embed code
  app.get('/api/embed/:businessId', async (req, res) => {
    try {
      const testimonials = await storage.getTestimonialsByBusiness(req.params.businessId);
      const embedCode = `
        <div id="testimonial-widget" data-business="${req.params.businessId}"></div>
        <script>
          (function() {
            const widget = document.getElementById('testimonial-widget');
            const testimonials = ${JSON.stringify(testimonials)};
            // Widget implementation would go here
          })();
        </script>
      `;
      
      res.json({ embedCode, testimonialCount: testimonials.length });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Contact Management Routes
  app.get('/api/businesses/:businessId/contacts', async (req, res) => {
    try {
      const contacts = await storage.getContactsByBusiness(req.params.businessId);
      res.json(contacts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/contacts', async (req, res) => {
    try {
      const contactData = insertContactSchema.parse(req.body);
      const contact = await storage.createContact(contactData);
      res.json(contact);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.put('/api/contacts/:id', async (req, res) => {
    try {
      const updates = req.body;
      const contact = await storage.updateContact(req.params.id, updates);
      if (!contact) {
        return res.status(404).json({ message: 'Contact not found' });
      }
      res.json(contact);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete('/api/contacts/:id', async (req, res) => {
    try {
      const success = await storage.deleteContact(req.params.id);
      if (!success) {
        return res.status(404).json({ message: 'Contact not found' });
      }
      res.json({ message: 'Contact deleted successfully' });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Testimonial Request Routes
  app.get('/api/businesses/:businessId/testimonial-requests', async (req, res) => {
    try {
      const requests = await storage.getTestimonialRequestsByBusiness(req.params.businessId);
      res.json(requests);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/testimonial-requests/send', async (req, res) => {
    try {
      const { businessId, campaignId, contactIds, customMessage } = req.body;
      
      if (!businessId || !campaignId || !contactIds || !Array.isArray(contactIds)) {
        return res.status(400).json({ message: 'Missing required fields' });
      }

      const business = await storage.getBusiness(businessId);
      const campaign = await storage.getCampaign(campaignId);
      
      if (!business || !campaign) {
        return res.status(404).json({ message: 'Business or campaign not found' });
      }

      const results = [];
      
      for (const contactId of contactIds) {
        const contact = await storage.getContact(contactId);
        if (!contact || !contact.email) {
          results.push({ contactId, status: 'failed', error: 'Contact not found or no email' });
          continue;
        }

        // Create testimonial request record
        const request = await storage.createTestimonialRequest({
          businessId,
          campaignId,
          contactId,
          method: 'email',
          status: 'pending'
        });

        // Generate testimonial link
        const testimonialLink = `${req.protocol}://${req.get('host')}/testimonial/${campaignId}`;

        try {
          // Send email using Resend
          const emailSent = await sendTestimonialRequest(
            contact.email,
            contact.name,
            business.name,
            campaign.name,
            testimonialLink,
            customMessage
          );

          if (emailSent) {
            await storage.updateTestimonialRequestStatus(request.id, 'sent', {
              sentAt: new Date()
            });
            results.push({ contactId, status: 'sent', requestId: request.id });
          } else {
            await storage.updateTestimonialRequestStatus(request.id, 'failed', {
              errorMessage: 'Email sending failed'
            });
            results.push({ contactId, status: 'failed', error: 'Email sending failed' });
          }
        } catch (error: any) {
          await storage.updateTestimonialRequestStatus(request.id, 'failed', {
            errorMessage: error.message
          });
          results.push({ contactId, status: 'failed', error: error.message });
        }
      }

      res.json({ results, message: `Sent ${results.filter(r => r.status === 'sent').length} of ${contactIds.length} requests` });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Bulk contact import
  app.post('/api/businesses/:businessId/contacts/import', async (req, res) => {
    try {
      const { contacts } = req.body;
      const businessId = req.params.businessId;
      
      if (!Array.isArray(contacts)) {
        return res.status(400).json({ message: 'Contacts must be an array' });
      }

      const results = [];
      
      for (const contactData of contacts) {
        try {
          const contact = await storage.createContact({
            ...contactData,
            businessId
          });
          results.push({ success: true, contact });
        } catch (error: any) {
          results.push({ success: false, error: error.message, data: contactData });
        }
      }

      const successCount = results.filter(r => r.success).length;
      res.json({ 
        results, 
        message: `Imported ${successCount} of ${contacts.length} contacts`,
        successCount,
        totalCount: contacts.length
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Helper function to extract placeId from Google review URL
  function extractPlaceIdFromGoogleUrl(googleReviewUrl: string): string | undefined {
    try {
      // Extract placeId from URLs like: https://g.page/r/CTGoKI6yd4tvEBM/review
      // or https://search.google.com/local/writereview?placeid=ChIJcakwmpjFyIARBtuYd51dmG0
      
      if (googleReviewUrl.includes('placeid=')) {
        const match = googleReviewUrl.match(/placeid=([^&]+)/);
        return match ? match[1] : undefined;
      }
      
      if (googleReviewUrl.includes('g.page/r/')) {
        // For g.page URLs, we would need to resolve the redirect to get the placeId
        // For now, return undefined and let the system work without enhanced features
        return undefined;
      }
      
      return undefined;
    } catch (error) {
      console.warn('Failed to extract placeId from Google URL:', error);
      return undefined;
    }
  }

  // External Reviews routes
  app.get('/api/businesses/:businessId/external-reviews', async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const offset = req.query.offset ? parseInt(req.query.offset as string) : undefined;
      
      const reviews = await storage.getExternalReviewsByBusiness(req.params.businessId, limit, offset);
      const totalCount = await storage.getExternalReviewsCount(req.params.businessId);
      
      res.json({
        reviews,
        totalCount,
        hasMore: offset !== undefined && limit !== undefined ? (offset + limit) < totalCount : false
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/businesses/:businessId/external-reviews', async (req, res) => {
    try {
      const reviewData = insertExternalReviewSchema.parse({
        ...req.body,
        businessId: req.params.businessId
      });
      
      const review = await storage.createExternalReview(reviewData);
      res.json(review);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Review sync status - Get sync job status with available vs imported counts for dashboard updates
  app.get('/api/businesses/:businessId/review-sync-status', async (req, res) => {
    try {
      const syncJobs = await storage.getReviewSyncJobsByBusiness(req.params.businessId);
      
      // Group by source and get latest/most relevant sync job for each source
      const statusBySource: Record<string, any> = {};
      
      for (const job of syncJobs) {
        const existingJob = statusBySource[job.source];
        
        // Use the most recent job, or prefer running/completed jobs over failed ones
        if (!existingJob || 
            job.updatedAt > existingJob.updatedAt ||
            (job.status === 'running' && existingJob.status !== 'running') ||
            (job.status === 'completed' && existingJob.status === 'failed')) {
          statusBySource[job.source] = {
            status: job.status,
            reviewsFound: job.reviewsFound || 0,
            reviewsImported: job.reviewsImported || 0,
            startedAt: job.startedAt,
            completedAt: job.completedAt,
            errorMessage: job.errorMessage,
            lastUpdated: job.updatedAt
          };
        }
      }
      
      res.json({
        syncStatus: statusBySource,
        lastRefresh: new Date()
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Lightweight sync - Quick dashboard update with count + 10 recent reviews
  app.post('/api/businesses/:businessId/sync-reviews/lightweight', requireAuth, async (req, res) => {
    try {
      const { source } = req.body;
      const business = await storage.getBusiness(req.params.businessId);
      
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized sync attempt for business ${req.params.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }

      console.log(`Starting lightweight sync for ${business.name} - getting review count + 10 recent reviews`);
      
      // Use business.placeId directly if available, otherwise try to extract from URL
      const placeId = business.placeId || 
        (business.googleReviewUrl ? extractPlaceIdFromGoogleUrl(business.googleReviewUrl) : undefined);
      
      // Use existing methods for lightweight sync
      let reviews: any[] = [];
      let totalCount = 0;
      
      if (source === 'google' && placeId) {
        reviews = await dataForSEOService.getGoogleReviewsBatch(req.params.businessId, business.name, placeId, 'United States', 10);
        totalCount = reviews.length; // For lightweight sync, use fetched count
      } else if (source === 'tripadvisor' && business.tripadvisorReviewUrl) {
        reviews = await dataForSEOService.getTripAdvisorReviews(req.params.businessId, business.name, 'United States');
        totalCount = reviews.length;
      }
      
      const sourceData = { totalCount, reviews };
      
      console.log(`Lightweight sync complete: ${sourceData.totalCount} total ${source} reviews available, ${sourceData.reviews.length} fetched for preview`);

      // Update business with new review counts
      const updateData = source === 'google' ? 
        { googleReviewCount: sourceData.totalCount, lastSyncDate: new Date() } :
        { tripadvisorReviewCount: sourceData.totalCount, lastSyncDate: new Date() };
      
      await storage.updateBusiness(req.params.businessId, updateData);

      res.json({
        success: true,
        syncType: 'lightweight',
        source: source,
        totalReviewsAvailable: sourceData.totalCount,
        previewReviews: sourceData.reviews.length
      });
    } catch (error: any) {
      console.error('Lightweight sync error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  // TEST: Direct polling Google reviews (bypass webhook issues)
  app.post('/api/businesses/:businessId/test-google-polling', async (req, res) => {
    try {
      const { businessId } = req.params;
      const { depth = 210 } = req.body;
      
      const business = await storage.getBusiness(businessId);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      const placeId = business.placeId || 
        (business.googleReviewUrl ? extractPlaceIdFromGoogleUrl(business.googleReviewUrl) : undefined);

      console.log(`🔄 POLLING TEST: Fetching ${depth} Google reviews for ${business.name}`);
      
      const reviews = await dataForSEOService.getGoogleReviewsBatch(
        businessId, 
        business.name, 
        placeId, 
        'United States',
        depth
      );

      console.log(`✅ POLLING RESULT: ${reviews.length} reviews fetched and saved`);
      
      res.json({
        success: true,
        reviewsFetched: reviews.length,
        businessName: business.name,
        method: 'polling'
      });
      
    } catch (error: any) {
      console.error('Polling test error:', error);
      res.status(500).json({ message: 'Polling test failed', error: error.message });
    }
  });

  // Comprehensive sync - Background processing for all reviews
  app.post('/api/businesses/:businessId/sync-reviews/comprehensive', requireAuth, async (req, res) => {
    try {
      console.log('Comprehensive sync request body:', JSON.stringify(req.body, null, 2));
      const { source } = req.body;
      
      // Validate required source parameter
      if (!source) {
        console.log('❌ Missing source parameter in comprehensive sync request');
        return res.status(400).json({ message: 'Missing required parameter: source' });
      }
      
      if (!['google', 'tripadvisor'].includes(source)) {
        console.log(`❌ Invalid source parameter: ${source}`);
        return res.status(400).json({ message: 'Source must be either "google" or "tripadvisor"' });
      }
      
      const business = await storage.getBusiness(req.params.businessId);
      
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized sync attempt for business ${req.params.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }

      // Create sync job for tracking progress
      const syncJob = await storage.createReviewSyncJob({
        businessId: req.params.businessId,
        source,
        status: 'running',
        reviewsFound: 0,
        reviewsImported: 0,
        startedAt: new Date()
      });

      try {
        console.log(`Starting comprehensive sync for ${business.name} - processing all ${source} reviews`);
        
        // Use business.placeId directly if available, otherwise try to extract from URL
        const placeId = business.placeId || 
          (business.googleReviewUrl ? extractPlaceIdFromGoogleUrl(business.googleReviewUrl) : undefined);
        
        const previousCounts = {
          google: business.lastGoogleSyncCount || 0,
          tripadvisor: business.lastTripAdvisorSyncCount || 0
        };
        
        // ====================================
        // CRITICAL: WORKING REVIEW IMPORT METHODS - DO NOT CHANGE
        // ====================================
        // This code represents the WORKING and TESTED review import system.
        // Any changes to these methods risk breaking production functionality.
        // These patterns have been validated through live testing and webhook delivery.
        //
        // Google System: Uses business.googleReviewCount (e.g., 209) → depth 210 (rounded to nearest 10)
        // TripAdvisor System: Uses chunked approach with probe → chunks → deduplication
        // ====================================
        
        let taskIds: string[] = [];
        let taskSource = '';
        
        if (source === 'google') {
          const googleDepth = Math.ceil((business.googleReviewCount || 50) / 10) * 10; // Round up to nearest 10
          console.log(`📊 Using business.googleReviewCount: ${business.googleReviewCount}, depth: ${googleDepth}`);
          
          // AUTOMATIC FALLBACK: Use robust polling when webhooks aren't available (development mode)
          if (!process.env.REPLIT_DOMAIN) {
            console.log('🔄 REPLIT_DOMAIN not set - using robust polling method with generous timeouts');
            
            if (!placeId) {
              throw new Error('Google Place ID is required for robust polling sync');
            }
            
            // Launch robust sync asynchronously (don't block the request)
            setImmediate(async () => {
              try {
                const result = await dataForSEOService.startRobustGoogleReviewsSync(
                  req.params.businessId,
                  placeId!
                );
                console.log(`✅ Robust Google sync completed: ${result.reviewsImported} reviews imported`);
              } catch (error) {
                console.error('❌ Robust Google sync failed:', error);
                await storage.updateReviewSyncJob(syncJob.id, {
                  status: 'failed',
                  errorMessage: error instanceof Error ? error.message : 'Unknown error',
                  completedAt: new Date()
                });
              }
            });
            
            // Return immediately with jobId for tracking
            return res.json({
              success: true,
              syncType: 'comprehensive',
              source: 'google',
              message: 'Robust polling sync started in background',
              deliveryMethod: 'robust-polling',
              estimatedDeliveryTime: `${Math.max(120, Math.ceil(googleDepth * 4 / 60))} minutes (generous timeout)`,
              syncJobId: syncJob.id
            });
          }
          
          // WEBHOOK MODE (production with REPLIT_DOMAIN set)
          console.log('🚀 Using PROTECTED working Google poke-and-pull system with webhooks');
          
          // VALIDATION: Ensure we're using the correct working method
          dataForSEOService.validateCriticalMethods(); // Double-check all critical methods
          if (typeof dataForSEOService.startGoogleReviewsSync !== 'function') {
            throw new Error('CRITICAL: startGoogleReviewsSync method not available - working method has been removed!');
          }
          
          const taskResult = await dataForSEOService.startGoogleReviewsSync(
            req.params.businessId, 
            business.name, 
            placeId,
            googleDepth
          );
          taskIds = [taskResult.taskId];
          taskSource = 'google';
          console.log(`✅ Google task created using PROTECTED working system: ${taskResult.taskId}`);
        } else if (source === 'tripadvisor') {
          // PROTECTED METHOD: This is the WORKING TripAdvisor chunked system
          // Uses 12-month comprehensive strategy with proper deduplication
          // DO NOT change this to alternative methods without thorough testing
          console.log('🚀 Creating PROTECTED TripAdvisor chunked sync with task ID tracking');
          
          // VALIDATION: Ensure we're using the correct working method
          dataForSEOService.validateCriticalMethods(); // Double-check all critical methods
          if (typeof dataForSEOService.startTripAdvisorReviewsSync !== 'function') {
            throw new Error('CRITICAL: startTripAdvisorReviewsSync method not available - working method has been removed!');
          }
          
          const taskResult = await dataForSEOService.startTripAdvisorReviewsSync(
            req.params.businessId, 
            business.name, 
            business.tripadvisorReviewUrl || undefined,
            'United States'
          );
          taskIds = [taskResult.taskId];
          taskSource = 'tripadvisor';
          console.log(`✅ TripAdvisor PROTECTED chunked sync started: ${taskResult.taskId}`);
        }

        // CRITICAL FIX: Save task IDs to sync job for webhook processing
        console.log(`💾 Saving ${taskIds.length} task IDs to sync job ${syncJob.id}`);
        
        // Update sync job to 'processing' with task IDs
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'processing',
          dataforSeoTaskId: taskIds.join(','), // Store multiple task IDs as comma-separated
          reviewsFound: 0, // Will be updated by webhook
          reviewsImported: 0, // Will be updated by webhook
          // completedAt will be set by webhook
        });
        
        console.log(`🎯 TASK IDS SAVED: Sync job ${syncJob.id} now tracking ${taskIds.length} DataForSEO tasks`);

        res.json({
          success: true,
          syncType: 'comprehensive',
          source: source,
          message: 'Webhook tasks submitted successfully',
          deliveryMethod: 'webhook',
          tasksSubmitted: taskIds.length, // Actual tasks submitted to DataForSEO
          taskIds: taskIds, // Include task IDs in response for debugging
          estimatedDeliveryTime: source === 'google' ? '5-15 minutes' : '10-30 minutes',
          newReviewsFound: 0, // Will be updated by webhook
          newReviewsImported: 0, // Will be updated by webhook
          isComplete: false, // Will be completed by webhook
          previousCount: previousCounts[source as keyof typeof previousCounts],
          syncJobId: syncJob.id
        });
      } catch (error: any) {
        // Update sync job with error
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'failed',
          errorMessage: error.message,
          completedAt: new Date()
        });
        
        throw error;
      }
    } catch (error: any) {
      console.error('Comprehensive sync error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  // DAILY MAINTENANCE: Light polling for new reviews (1 billing unit)
  app.post('/api/businesses/:businessId/sync-reviews/daily', requireAuth, async (req, res) => {
    try {
      const business = await storage.getBusiness(req.params.businessId);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized sync attempt for business ${req.params.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }

      console.log(`📅 DAILY MAINTENANCE: Checking for new reviews - ${business.name}`);
      
      const placeId = business.placeId || 
        (business.googleReviewUrl ? extractPlaceIdFromGoogleUrl(business.googleReviewUrl) : undefined);

      // DAILY POLL: Only 10 reviews = 1 billing unit
      const newReviews = await dataForSEOService.getGoogleReviewsBatch(
        req.params.businessId,
        business.name,
        placeId,
        'United States',
        10  // Small depth for daily maintenance
      );

      console.log(`📅 Daily poll result: ${newReviews.length} reviews found`);
      
      // Filter out existing reviews (only keep genuinely new ones)
      const existingReviews = await storage.getExternalReviewsByBusiness(req.params.businessId);
      const existingIds = new Set(existingReviews.map((r: any) => r.sourceReviewId));
      const trulyNewReviews = newReviews.filter((review: any) => !existingIds.has(review.sourceReviewId));
      
      // Import only new reviews
      let importedCount = 0;
      if (trulyNewReviews.length > 0) {
        await storage.bulkCreateExternalReviews(trulyNewReviews);
        importedCount = trulyNewReviews.length;
        console.log(`✅ Daily import: ${importedCount} new reviews saved`);
      } else {
        console.log(`👍 Daily check: No new reviews found`);
      }

      // Update business stats
      const actualDbCount = await storage.getExternalReviewsCount(req.params.businessId);
      await storage.updateBusiness(req.params.businessId, {
        googleReviewCount: actualDbCount,
        lastGoogleSyncCount: actualDbCount,
        lastSyncDate: new Date()
      });

      res.json({
        success: true,
        syncType: 'daily',
        source: 'google',
        newReviewsFound: newReviews.length,
        newReviewsImported: importedCount,
        totalReviewsNow: actualDbCount,
        cost: '1 billing unit'
      });

    } catch (error) {
      console.error('Error in daily review sync:', error);
      res.status(500).json({ message: 'Failed to sync reviews', error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Legacy endpoint - defaults to lightweight sync
  app.post('/api/businesses/:businessId/sync-reviews', requireAuth, async (req, res) => {
    try {
      console.log(`Legacy sync endpoint called - redirecting to lightweight sync`);
      req.url = `/api/businesses/${req.params.businessId}/sync-reviews/lightweight`;
      
      // Forward to lightweight sync
      const { source } = req.body;
      const business = await storage.getBusiness(req.params.businessId);
      
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // CRITICAL SECURITY: Verify business ownership (prevent IDOR)
      if (business.userId !== (req as any).session?.userId) {
        console.log(`🛡️ SECURITY: Unauthorized sync attempt for business ${req.params.businessId} by user ${(req as any).session?.userId}`);
        return res.status(403).json({ message: 'Unauthorized: You do not own this business' });
      }

      const placeId = business.googleReviewUrl ? 
        extractPlaceIdFromGoogleUrl(business.googleReviewUrl) : undefined;
      
      let sourceData: any;
      
      if (source === 'tripadvisor') {
        // Use TripAdvisor method for sync
        console.log('Using TripAdvisor sync for legacy endpoint');
        const reviews = await dataForSEOService.getTripAdvisorReviews(
          req.params.businessId, 
          business.name, 
          'United States'
        );
        sourceData = { reviews, totalCount: reviews.length };
      } else {
        // Use comprehensive method for Google
        console.log('Using comprehensive Google sync');
        const result = await dataForSEOService.comprehensiveGoogleReviewSync(
          req.params.businessId, 
          business.name, 
          placeId,
          'United States'
        );
        sourceData = { reviews: result.quickReviews || [], totalCount: result.estimatedTotal || 0 };
      }

      res.json({
        success: true,
        syncType: 'comprehensive_webhook_based',
        reviewsFound: sourceData.reviews.length,
        totalReviewsFound: sourceData.totalCount
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Respond to Google reviews using Google My Business API
  app.post('/api/external-reviews/:reviewId/respond', async (req, res) => {
    try {
      const { responseText } = req.body;
      const reviewId = req.params.reviewId;
      
      if (!responseText || responseText.trim().length === 0) {
        return res.status(400).json({ message: 'Response text is required' });
      }

      // Get the review to extract placeId and source
      const review = await storage.getExternalReview(reviewId);
      if (!review) {
        return res.status(404).json({ message: 'Review not found' });
      }

      if (review.source !== 'google') {
        return res.status(400).json({ 
          message: 'Review responses are currently only supported for Google reviews' 
        });
      }

      // Extract placeId from review metadata
      const metadata = JSON.parse(review.metadata || '{}');
      const placeId = metadata.placeId;
      
      if (!placeId) {
        return res.status(400).json({ 
          message: 'Google Place ID not found for this review. Re-sync reviews to get response capabilities.' 
        });
      }

      // Google My Business response functionality not yet implemented
      res.status(501).json({
        success: false,
        message: 'Google review response functionality is not yet implemented. This feature requires Google My Business API integration and OAuth 2.0 setup.'
      });
    } catch (error: any) {
      console.error('Error responding to review:', error);
      res.status(500).json({ message: error.message });
    }
  });

  app.patch('/api/external-reviews/:reviewId', async (req, res) => {
    try {
      const review = await storage.updateExternalReview(req.params.reviewId, req.body);
      if (!review) {
        return res.status(404).json({ message: 'Review not found' });
      }
      res.json(review);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Public API endpoints for widgets (no authentication required)
  app.get('/api/public/businesses/:businessId/reviews', async (req, res) => {
    try {
      // Set CORS headers for widget embedding
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET');
      res.header('Access-Control-Allow-Headers', 'Content-Type');

      const reviews = await storage.getExternalReviewsByBusiness(req.params.businessId);
      
      // Only return published and approved reviews
      const publishedReviews = reviews
        .filter(review => review.isPublished && review.isApproved)
        .map(review => ({
          id: review.id,
          rating: review.rating,
          reviewText: review.reviewText,
          reviewerName: review.reviewerName,
          reviewerAvatar: review.reviewerAvatar,
          reviewDate: review.reviewDate,
          source: review.source,
          sourceUrl: review.sourceUrl
        }));

      res.json({
        reviews: publishedReviews,
        totalCount: publishedReviews.length,
        averageRating: publishedReviews.length > 0 
          ? publishedReviews.reduce((acc, r) => acc + r.rating, 0) / publishedReviews.length 
          : 0
      });
    } catch (error: any) {
      res.status(500).json({ message: 'Unable to fetch reviews' });
    }
  });

  // Widget embed script endpoint
  app.get('/widgets/:businessId.js', async (req, res) => {
    try {
      // Set proper content type and CORS headers
      res.header('Content-Type', 'application/javascript');
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Cache-Control', 'public, max-age=3600'); // Cache for 1 hour

      const businessId = req.params.businessId;
      
      // Generate the widget JavaScript code
      const widgetScript = `
(function() {
  const BUSINESS_ID = '${businessId}';
  const API_BASE_URL = '${req.protocol}://${req.get('host')}';
  
  // Widget styles
  const styles = \`
    .reviews-widget {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
      background: #fff;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }
    .reviews-widget-header {
      text-align: center;
      margin-bottom: 24px;
    }
    .reviews-widget-title {
      font-size: 24px;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 8px 0;
    }
    .reviews-widget-summary {
      font-size: 14px;
      color: #6b7280;
      margin: 0;
    }
    .reviews-widget-stats {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      margin: 16px 0;
    }
    .reviews-widget-rating {
      font-size: 18px;
      font-weight: 600;
      color: #1f2937;
    }
    .reviews-widget-stars {
      color: #fbbf24;
    }
    .reviews-widget-count {
      font-size: 14px;
      color: #6b7280;
    }
    .reviews-widget-list {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .reviews-widget-item {
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 16px;
    }
    .reviews-widget-item-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }
    .reviews-widget-avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: #e5e7eb;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #6b7280;
      font-weight: 500;
    }
    .reviews-widget-item-meta {
      flex: 1;
    }
    .reviews-widget-reviewer {
      font-weight: 500;
      color: #1f2937;
      margin: 0 0 4px 0;
    }
    .reviews-widget-item-rating {
      color: #fbbf24;
      font-size: 14px;
    }
    .reviews-widget-text {
      color: #374151;
      line-height: 1.5;
      margin: 0;
    }
    .reviews-widget-source {
      margin-top: 8px;
      font-size: 12px;
      color: #6b7280;
    }
    .reviews-widget-loading {
      text-align: center;
      color: #6b7280;
      padding: 40px;
    }
    .reviews-widget-error {
      text-align: center;
      color: #dc2626;
      padding: 40px;
    }
    @media (max-width: 640px) {
      .reviews-widget {
        margin: 0;
        border-radius: 0;
        box-shadow: none;
      }
    }
  \`;

  // Create widget container
  function createWidget(containerId, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error('Reviews widget container not found:', containerId);
      return;
    }

    // Add styles to page
    if (!document.getElementById('reviews-widget-styles')) {
      const styleEl = document.createElement('style');
      styleEl.id = 'reviews-widget-styles';
      styleEl.textContent = styles;
      document.head.appendChild(styleEl);
    }

    // Set loading state
    container.innerHTML = \`
      <div class="reviews-widget">
        <div class="reviews-widget-loading">Loading reviews...</div>
      </div>
    \`;

    // Fetch reviews
    fetch(\`\${API_BASE_URL}/api/public/businesses/\${BUSINESS_ID}/reviews\`)
      .then(response => response.json())
      .then(data => {
        if (data.reviews && data.reviews.length > 0) {
          renderReviews(container, data, options);
        } else {
          container.innerHTML = \`
            <div class="reviews-widget">
              <div class="reviews-widget-header">
                <h3 class="reviews-widget-title">Customer Reviews</h3>
                <p class="reviews-widget-summary">No reviews available yet.</p>
              </div>
            </div>
          \`;
        }
      })
      .catch(error => {
        console.error('Error loading reviews:', error);
        container.innerHTML = \`
          <div class="reviews-widget">
            <div class="reviews-widget-error">Unable to load reviews</div>
          </div>
        \`;
      });
  }

  function renderReviews(container, data, options) {
    const { reviews, totalCount, averageRating } = data;
    const maxReviews = options.maxReviews || 5;
    const displayReviews = reviews.slice(0, maxReviews);
    
    const renderStars = (rating) => {
      return '★'.repeat(Math.floor(rating)) + '☆'.repeat(5 - Math.floor(rating));
    };

    const reviewsHtml = displayReviews.map(review => \`
      <div class="reviews-widget-item">
        <div class="reviews-widget-item-header">
          <div class="reviews-widget-avatar">
            \${review.reviewerAvatar 
              ? \`<img src="\${review.reviewerAvatar}" alt="\${review.reviewerName}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">\`
              : review.reviewerName.charAt(0).toUpperCase()
            }
          </div>
          <div class="reviews-widget-item-meta">
            <p class="reviews-widget-reviewer">\${review.reviewerName}</p>
            <div class="reviews-widget-item-rating">\${renderStars(review.rating)}</div>
          </div>
        </div>
        <p class="reviews-widget-text">\${review.reviewText}</p>
        <div class="reviews-widget-source">
          via \${review.source.charAt(0).toUpperCase() + review.source.slice(1)}
          \${review.sourceUrl ? \`• <a href="\${review.sourceUrl}" target="_blank" style="color: #3b82f6; text-decoration: none;">View original</a>\` : ''}
        </div>
      </div>
    \`).join('');

    container.innerHTML = \`
      <div class="reviews-widget">
        <div class="reviews-widget-header">
          <h3 class="reviews-widget-title">Customer Reviews</h3>
          <div class="reviews-widget-stats">
            <span class="reviews-widget-rating">\${averageRating.toFixed(1)}</span>
            <span class="reviews-widget-stars">\${renderStars(averageRating)}</span>
            <span class="reviews-widget-count">(\${totalCount} reviews)</span>
          </div>
        </div>
        <div class="reviews-widget-list">
          \${reviewsHtml}
        </div>
      </div>
    \`;
  }

  // Global widget API
  window.ReviewsWidget = {
    create: createWidget
  };

  // Auto-initialize if container exists
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('reviews-widget')) {
        createWidget('reviews-widget');
      }
    });
  } else {
    if (document.getElementById('reviews-widget')) {
      createWidget('reviews-widget');
    }
  }
})();
      `;

      res.send(widgetScript);
    } catch (error: any) {
      res.status(500).send('// Widget unavailable');
    }
  });

  // Business Search APIs for signup flow
  app.get('/api/business/search', async (req, res) => {
    try {
      const { query, location } = req.query;
      
      if (!query || typeof query !== 'string') {
        return res.status(400).json({ message: 'Query parameter is required' });
      }

      const businesses = await googlePlacesService.searchBusinesses(
        query, 
        location as string
      );

      res.json({
        businesses,
        count: businesses.length
      });
    } catch (error: any) {
      console.error('Business search error:', error);
      res.status(500).json({ message: 'Failed to search businesses' });
    }
  });

  app.get('/api/business/details/:placeId', async (req, res) => {
    try {
      const { placeId } = req.params;
      
      if (!placeId) {
        return res.status(400).json({ message: 'Place ID is required' });
      }

      const business = await googlePlacesService.getPlaceDetails(placeId);
      
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      res.json(business);
    } catch (error: any) {
      console.error('Business details error:', error);
      res.status(500).json({ message: 'Failed to get business details' });
    }
  });

  app.get('/api/business/nearby', async (req, res) => {
    try {
      const { lat, lng, radius, type } = req.query;
      
      if (!lat || !lng) {
        return res.status(400).json({ message: 'Latitude and longitude are required' });
      }

      const latitude = parseFloat(lat as string);
      const longitude = parseFloat(lng as string);
      const searchRadius = radius ? parseInt(radius as string) : 1000;

      if (isNaN(latitude) || isNaN(longitude)) {
        return res.status(400).json({ message: 'Invalid coordinates' });
      }

      const businesses = await googlePlacesService.findNearbyBusinesses(
        latitude,
        longitude,
        searchRadius,
        type as string
      );

      res.json({
        businesses,
        count: businesses.length,
        location: { lat: latitude, lng: longitude },
        radius: searchRadius
      });
    } catch (error: any) {
      console.error('Nearby business search error:', error);
      res.status(500).json({ message: 'Failed to find nearby businesses' });
    }
  });

  // Enhanced business creation with Google Places integration
  app.post('/api/businesses/from-place', async (req, res) => {
    try {
      const { placeId, email, additionalData } = req.body;
      
      if (!placeId || !email) {
        return res.status(400).json({ message: 'Place ID and email are required' });
      }

      // Get business details from Google Places
      const placeDetails = await googlePlacesService.getPlaceDetails(placeId);
      
      if (!placeDetails) {
        return res.status(404).json({ message: 'Business not found in Google Places' });
      }

      // Create business with Google Places data
      const businessData = {
        name: placeDetails.name,
        email,
        serviceTypes: placeDetails.types,
        googleReviewUrl: placeDetails.googleReviewUrl,
        ...additionalData // Allow override of specific fields
      };

      const business = await storage.createBusiness(businessData);
      
      res.status(201).json({
        business,
        googlePlaceData: placeDetails
      });
    } catch (error: any) {
      console.error('Create business from place error:', error);
      res.status(500).json({ message: 'Failed to create business from Google Place' });
    }
  });

  // Google OAuth and My Business API routes
  
  // Start Google OAuth flow for a business
  app.post('/api/businesses/:businessId/connect-google', async (req, res) => {
    try {
      const { businessId } = req.params;
      
      // Verify business exists
      const business = await storage.getBusiness(businessId);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // Check if Google My Business service is configured
      if (!googleMyBusinessService.isConfigured()) {
        return res.status(503).json({ 
          message: 'Google My Business integration not configured. Please contact support.' 
        });
      }

      // Generate OAuth state for security with server-side persistence
      const nonce = Math.random().toString(36).substring(2);
      const state = googleMyBusinessService.generateOAuthState(businessId);
      
      // Store state server-side for CSRF protection
      await storage.storeOAuthState(state, businessId, nonce);
      
      // Get OAuth authorization URL
      const authUrl = googleMyBusinessService.getAuthorizationUrl(state);
      
      res.json({
        authUrl,
        state, // Frontend can use this to verify the callback
        message: 'Please authorize access to your Google Business Profile'
      });
    } catch (error: any) {
      console.error('Google OAuth initiation error:', error);
      res.status(500).json({ message: 'Failed to initiate Google authorization' });
    }
  });

  // Handle Google OAuth callback
  app.get('/api/auth/google/callback', async (req, res) => {
    try {
      const { code, state, error } = req.query;
      
      if (error) {
        return res.redirect(`/dashboard?error=oauth_denied&message=${encodeURIComponent(error as string)}`);
      }

      if (!code || !state) {
        return res.redirect('/dashboard?error=oauth_invalid&message=Missing+authorization+code+or+state');
      }

      // Parse and validate state with server-side verification
      const clientStateData = googleMyBusinessService.parseOAuthState(state as string);
      const serverStateData = await storage.verifyAndConsumeOAuthState(state as string);
      
      if (!clientStateData || !serverStateData || clientStateData.businessId !== serverStateData.businessId) {
        return res.redirect('/dashboard?error=oauth_invalid&message=Invalid+or+expired+state');
      }

      // Exchange code for tokens
      const tokens = await googleMyBusinessService.exchangeCodeForTokens(code as string);
      
      // Get business to find Place ID
      const business = await storage.getBusiness(serverStateData.businessId);
      const placeId = business?.placeId;
      
      // Find Google Business account and location for this business
      const locationData = placeId ? 
        await googleMyBusinessService.findLocationByPlaceId(tokens.accessToken, placeId) : 
        null;

      // Store tokens
      const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000);
      await storage.createGoogleOAuthToken({
        businessId: serverStateData.businessId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken || null,
        expiresAt,
        accountId: locationData?.accountId || null,
        locationId: locationData?.locationId || null,
        scope: 'https://www.googleapis.com/auth/business.manage'
      });

      res.redirect(`/dashboard?success=google_connected&business=${serverStateData.businessId}`);
    } catch (error: any) {
      console.error('Google OAuth callback error:', error);
      res.redirect(`/dashboard?error=oauth_failed&message=${encodeURIComponent(error.message)}`);
    }
  });

  // Reply to a Google review
  app.post('/api/businesses/:businessId/reviews/:reviewId/reply', async (req, res) => {
    try {
      const { businessId, reviewId } = req.params;
      const { replyText } = req.body;
      
      if (!replyText || replyText.trim().length === 0) {
        return res.status(400).json({ message: 'Reply text is required' });
      }

      // Get valid access token (with automatic refresh)
      const accessToken = await googleMyBusinessService.getValidAccessToken(businessId, storage);
      if (!accessToken) {
        return res.status(403).json({ 
          message: 'Google My Business not connected or authorization expired. Please connect your Google account.' 
        });
      }

      // Get the stored token info for account/location data
      const token = await storage.getGoogleOAuthToken(businessId);
      if (!token) {
        return res.status(403).json({ 
          message: 'Google My Business token not found. Please reconnect your Google account.' 
        });
      }

      // If account/location data is missing, try to resolve it
      let { accountId, locationId } = token;
      if (!accountId || !locationId) {
        const business = await storage.getBusiness(businessId);
        if (business?.placeId) {
          console.log(`Resolving location data for business ${businessId} with Place ID ${business.placeId}`);
          const locationData = await googleMyBusinessService.findLocationByPlaceId(accessToken, business.placeId);
          if (locationData) {
            // Update the token with discovered location data
            await storage.updateGoogleOAuthToken(businessId, {
              accountId: locationData.accountId,
              locationId: locationData.locationId
            });
            accountId = locationData.accountId;
            locationId = locationData.locationId;
          }
        }
      }

      // Validate required location data
      if (!accountId || !locationId) {
        return res.status(400).json({ 
          message: 'Google Business location not properly configured. Please reconnect your Google account or ensure your business has a Google Business Profile.' 
        });
      }

      // Reply to the review
      console.log(`Replying to review ${reviewId} for business ${businessId}`);
      const success = await googleMyBusinessService.replyToReview(
        accessToken,
        accountId,
        locationId,
        reviewId,
        replyText.trim()
      );
      
      console.log(`Review reply ${success ? 'successful' : 'failed'} for review ${reviewId}`);

      if (success) {
        // Find and update the review in our database with the response
        const reviews = await storage.getExternalReviewsByBusiness(businessId);
        const review = reviews.find(r => r.sourceReviewId === reviewId);
        
        if (review) {
          await storage.updateExternalReview(review.id, {
            response: replyText.trim(),
            responseDate: new Date()
          });
        }

        res.json({ 
          success: true, 
          message: 'Reply posted successfully',
          replyText: replyText.trim(),
          responseDate: new Date()
        });
      } else {
        res.status(500).json({ 
          message: 'Failed to post reply. Please try again or check your Google Business permissions.' 
        });
      }
    } catch (error: any) {
      console.error('Google review reply error:', error);
      res.status(500).json({ message: 'Failed to reply to review' });
    }
  });

  // Get Google Business connection status
  app.get('/api/businesses/:businessId/google-status', async (req, res) => {
    try {
      const { businessId } = req.params;
      
      const token = await storage.getGoogleOAuthToken(businessId);
      const business = await storage.getBusiness(businessId);
      
      if (!token) {
        return res.json({
          connected: false,
          message: 'Google My Business not connected',
          canConnect: googleMyBusinessService.isConfigured()
        });
      }

      const isExpired = token.expiresAt < new Date();
      const canRefresh = !isExpired || !!token.refreshToken;
      
      res.json({
        connected: true,
        isExpired,
        canRefresh,
        hasLocation: !!(token.accountId && token.locationId),
        expiresAt: token.expiresAt,
        scope: token.scope,
        businessManagementUrl: googleMyBusinessService.getBusinessManagementUrl(token.locationId || undefined)
      });
    } catch (error: any) {
      console.error('Google status check error:', error);
      res.status(500).json({ message: 'Failed to check Google connection status' });
    }
  });

  // Disconnect Google My Business
  app.delete('/api/businesses/:businessId/disconnect-google', async (req, res) => {
    try {
      const { businessId } = req.params;
      
      const success = await storage.deleteGoogleOAuthToken(businessId);
      
      if (success) {
        res.json({ 
          success: true, 
          message: 'Google My Business disconnected successfully' 
        });
      } else {
        res.status(404).json({ 
          message: 'No Google connection found for this business' 
        });
      }
    } catch (error: any) {
      console.error('Google disconnect error:', error);
      res.status(500).json({ message: 'Failed to disconnect Google My Business' });
    }
  });

  // DataForSEO pingback endpoint for async task completion - SECURED
  app.post('/api/dataforseo/pingback', async (req, res) => {
    try {
      // CRITICAL SECURITY: Validate webhook token (DataForSEO requirement)
      const providedToken = req.query.token as string;
      const expectedToken = process.env.DATAFORSEO_WEBHOOK_SECRET;
      
      if (!expectedToken || providedToken !== expectedToken) {
        console.log('🛡️ SECURITY: Invalid or missing DataForSEO webhook token on pingback');
        return res.status(401).send('Unauthorized');
      }
      
      console.log(`📨 DataForSEO pingback received (authenticated) from IP: ${req.ip}, User-Agent: ${req.headers['user-agent']}`);
      
      // Basic validation - ensure this looks like a DataForSEO webhook
      if (!req.body || typeof req.body !== 'object') {
        console.log('❌ Invalid webhook payload - not an object');
        return res.status(400).json({ error: 'Invalid payload' });
      }
      
      console.log('📨 DataForSEO pingback received (authenticated):', JSON.stringify(req.body, null, 2));
      
      const { id: taskId, status_code, result } = req.body;
      
      // Strict payload validation
      if (!taskId || typeof taskId !== 'string') {
        return res.status(400).json({ error: 'Invalid or missing task ID' });
      }
      
      if (typeof status_code !== 'number') {
        return res.status(400).json({ error: 'Invalid status_code' });
      }

      // Find corresponding review sync job by DataForSEO task ID
      const syncJobs = await storage.getReviewSyncJobs();
      const syncJob = syncJobs.find(job => job.dataforSeoTaskId === taskId);
      
      if (!syncJob) {
        console.log(`⚠️ No sync job found for DataForSEO task ID: ${taskId}`);
        return res.status(404).json({ error: 'Sync job not found' });
      }

      // Process successful completion
      if (status_code === 20000 && result?.[0]?.items) {
        const reviews = result[0].items;
        console.log(`✅ DataForSEO pingback: ${reviews.length} reviews received for job ${syncJob.id}`);
        
        // Process and import reviews using existing logic
        const processedReviews = reviews
          .filter((review: any) => review.review_id)
          .map((review: any) => ({
            businessId: syncJob.businessId,
            source: syncJob.source as 'google' | 'tripadvisor',
            sourceReviewId: review.review_id!,
            reviewerName: review.profile_name || 'Anonymous', // ✅ Fixed: Use profile_name only
            reviewerAvatar: review.profile_image_url || null, // ✅ Fixed: Use profile_image_url only
            rating: (review.rating as any)?.value || review.rating || 3,
            reviewText: review.review_text || '',
            reviewDate: review.timestamp ? new Date(review.timestamp) : new Date(), // ✅ Fixed: Use timestamp only
            sourceUrl: review.review_url || null, // ✅ Fixed: Use review_url only
            isApproved: true, // Auto-approve real DataForSEO reviews
            isPublished: true, // Auto-publish real DataForSEO reviews
            tags: [],
            sentiment: ((review.rating as any)?.value || review.rating || 3) >= 4 ? 'positive' : ((review.rating as any)?.value || review.rating || 3) >= 3 ? 'neutral' : 'negative',
            response: review.owner_answer || null,
            responseDate: review.owner_answer ? new Date() : null,
            metadata: JSON.stringify(review)
          }));

        const importedReviews = await storage.bulkCreateExternalReviews(processedReviews);
        
        // Update sync job as completed
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'completed',
          reviewsFound: reviews.length,
          reviewsImported: importedReviews.length,
          completedAt: new Date()
        });

        console.log(`🎉 Pingback processing complete: ${importedReviews.length} reviews imported for business ${syncJob.businessId}`);
        
      } else {
        // Handle failures
        const errorMessage = `DataForSEO task failed with status ${status_code}`;
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'failed',
          errorMessage,
          completedAt: new Date()
        });
        console.log(`❌ DataForSEO pingback failed: ${errorMessage}`);
      }

      res.json({ success: true });
      
    } catch (error) {
      console.error('💥 Error processing DataForSEO pingback:', error);
      res.status(500).json({ error: 'Failed to process pingback' });
    }
  });

  // DataForSEO Webhook Endpoint - EXACT implementation per DataForSEO specifications  
  // Follows their Flask example: get body, start async thread, return 200 immediately
  app.post('/api/dataforseo/postback', express.raw({ type: '*/*', limit: '200mb' }), (req, res) => {
    // CRITICAL SECURITY: Validate webhook token (DataForSEO requirement)
    const providedToken = req.query.token as string;
    const expectedToken = process.env.DATAFORSEO_WEBHOOK_SECRET;
    
    if (!expectedToken || providedToken !== expectedToken) {
      console.log('🛡️ SECURITY: Invalid or missing DataForSEO webhook token');
      return res.status(401).send('Unauthorized');
    }
    
    // DataForSEO REQUIREMENT: Return 200 immediately (within 10 seconds)
    console.log('📨 DataForSEO Postback received (authenticated) - returning 200 immediately');
    
    // Get tracking parameters from URL (DataForSEO uses $id and $tag in URL)
    const taskId = req.query.id as string;
    const taskTag = req.query.tag as string;
    
    console.log(`🏷️ DataForSEO callback: id=${taskId}, tag=${taskTag}`);
    
    // Get raw body data (may be gzip compressed)
    const body = req.body; // Raw Buffer from express.raw()
    const contentEncoding = req.headers['content-encoding'];
    
    // Start async processing immediately (DataForSEO requirement)
    processDataForSEOPostback(body, contentEncoding, taskId, taskTag);
    
    // Return 200 immediately per DataForSEO requirement
    res.status(200).send('OK');
  });

  // Async processing function (matches DataForSEO's process_body function)
  async function processDataForSEOPostback(bodyBytes: Buffer, contentEncoding: string | undefined, taskId: string, taskTag: string) {
    try {
      console.log(`🔄 Processing DataForSEO postback async: ${taskId} (${taskTag})`);
      
      // Handle gzip decompression as DataForSEO requires  
      let decompressedData: string;
      
      if (contentEncoding === 'gzip') {
        console.log('🗜️ Decompressing gzip payload');
        const zlib = await import('zlib');
        try {
          const decompressed = zlib.gunzipSync(bodyBytes);
          decompressedData = decompressed.toString('utf-8');
        } catch (decompressError) {
          console.log('⚠️ Gzip decompression failed, treating as raw data:', decompressError);
          decompressedData = bodyBytes.toString('utf-8');
        }
      } else {
        decompressedData = bodyBytes.toString('utf-8');
      }
      
      // Parse JSON payload  
      const payload = JSON.parse(decompressedData);
      console.log('📦 DataForSEO payload received:', {
        tasksCount: payload.tasks?.length || 0,
        firstTaskId: payload.tasks?.[0]?.id
      });
      
      // Process payload with deduplication by review_id (DataForSEO requirement)
      await processDataForSEOPayload(payload, taskId, taskTag);
      
    } catch (error) {
      console.error('💥 Error in async DataForSEO processing:', error);
    }
  }
  
  // Process payload with review_id deduplication as DataForSEO recommends
  async function processDataForSEOPayload(payload: any, taskId: string, taskTag: string) {
    const tasks = payload.tasks || [];
    
    for (const task of tasks) {
      const results = task.result || [];
      
      // Extract business ID from tag (DataForSEO uses tags for tracking)
      let businessId: string | null = null;
      let reviewSource: 'google' | 'tripadvisor' = 'google';
      
      // Parse tag format to extract business info
      if (taskTag?.includes('_probe_')) {
        const probeMatch = taskTag.match(/([^_]+)_probe_(.+)$/);
        if (probeMatch) {
          reviewSource = probeMatch[1] === 'ta' ? 'tripadvisor' : 'google';
          businessId = probeMatch[2];
          
          // DATAFORSEO PROBE → FULL-PULL: Handle probe completion
          if (reviewSource === 'google') {
            try {
              const probeResult = results[0] || {};
              console.log(`🔍 GOOGLE PROBE WEBHOOK: ${taskId} found ${probeResult.reviews_count || 0} total reviews`);
              const syncJobs = await storage.getReviewSyncJobs();
              const syncJob = syncJobs.find(job => job.dataforSeoTaskId === taskId);
              
              if (syncJob && syncJob.metadata) {
                const metadata = JSON.parse(syncJob.metadata);
                if (metadata.approach === 'probe_fullpull' && metadata.phase === 'probe') {
                  await dataForSEOService.continueGoogleFullPull(syncJob, probeResult);
                  console.log(`✅ Google probe webhook processed, full-pull started`);
                  continue; // Skip normal processing for probe tasks
                }
              }
            } catch (probeError) {
              console.error(`❌ Failed to process Google probe webhook:`, probeError);
            }
          }
        }
      } else if (taskTag?.includes('_fullpull_')) {
        const fullMatch = taskTag.match(/([^_]+)_fullpull_(.+)$/);
        if (fullMatch) {
          reviewSource = fullMatch[1] === 'ta' ? 'tripadvisor' : 'google';
          businessId = fullMatch[2];
          console.log(`⚡ FULL-PULL WEBHOOK: Processing ${reviewSource} reviews for business ${businessId}`);
        }
      }
      
      if (!businessId) {
        console.log(`⚠️ Could not extract business ID from tag: ${taskTag}`);
        continue;
      }
      
      // Collect all reviews with deduplication by review_id (DataForSEO requirement)
      const uniqueReviews = new Map<string, any>();
      
      for (const result of results) {
        const items = result.items || [];
        console.log(`📊 Found ${items.length} reviews in result`);
        
        for (const item of items) {
          const reviewId = item.review_id;
          if (!reviewId) {
            console.log('⚠️ Skipping review without review_id');
            continue;
          }
          
          // DataForSEO REQUIREMENT: Deduplicate by review_id
          if (!uniqueReviews.has(reviewId)) {
            uniqueReviews.set(reviewId, {
              businessId: businessId,
              source: reviewSource,
              sourceReviewId: reviewId,
              reviewerName: item.profile_name || item.reviewer_name || 'Anonymous',
              reviewerAvatar: item.profile_image || item.reviewer_image || null,
              rating: item.rating?.value || item.rating || 3,
              reviewText: item.review_text || '',
              reviewDate: item.timestamp ? new Date(item.timestamp) : (item.review_datetime ? new Date(item.review_datetime) : new Date()),
              metadata: JSON.stringify({
                images: item.images || [],
                helpful_count: item.helpful_count || 0,
                visit_type: item.visit_type || null,
                original_item: item
              })
            });
          }
        }
      }
      
      // Save deduplicated reviews
      const reviewsToSave = Array.from(uniqueReviews.values());
      if (reviewsToSave.length > 0) {
        console.log(`💾 Saving ${reviewsToSave.length} unique reviews (deduplicated by review_id)`);
        
        try {
          const savedReviews = await storage.bulkCreateExternalReviews(reviewsToSave);
          console.log(`✅ Saved ${savedReviews.length} reviews to database`);
          
          // Update business counts
          const business = await storage.getBusiness(businessId);
          if (business) {
            const currentCount = await storage.getExternalReviewsCount(businessId);
            const updateData: any = { lastSyncDate: new Date() };
            
            if (reviewSource === 'google') {
              updateData.googleReviewCount = currentCount;
              updateData.lastGoogleSyncCount = currentCount;
            } else if (reviewSource === 'tripadvisor') {
              updateData.tripadvisorReviewCount = currentCount;
              updateData.lastTripAdvisorSyncCount = currentCount;
            }
            
            await storage.updateBusiness(businessId, updateData);
          }
          
          // Update sync job status  
          const syncJobs = await storage.getReviewSyncJobs();
          const syncJob = syncJobs.find(job => 
            job.dataforSeoTaskId === taskId || 
            (job.businessId === businessId && job.status === 'processing')
          );
          
          if (syncJob) {
            await storage.updateReviewSyncJob(syncJob.id, {
              status: 'completed',
              reviewsFound: reviewsToSave.length,
              reviewsImported: savedReviews.length,
              completedAt: new Date()
            });
            console.log(`✅ Updated sync job ${syncJob.id}`);
          }
          
        } catch (error) {
          console.error(`💥 Error saving reviews:`, error);
        }
      }
    }
  }

  // ASYNC: Get review sync job status - for frontend polling
  app.get('/api/review-sync-jobs/:jobId', async (req, res) => {
    try {
      const { jobId } = req.params;
      
      if (!jobId) {
        return res.status(400).json({ error: 'Job ID required' });
      }

      // SCALABILITY: Direct O(1) lookup instead of O(n) scan
      const syncJob = await storage.getReviewSyncJob(jobId);

      if (!syncJob) {
        return res.status(404).json({ error: 'Sync job not found' });
      }

      // Return job status with counts and timing
      res.json({
        id: syncJob.id,
        businessId: syncJob.businessId,
        source: syncJob.source,
        status: syncJob.status,
        reviewsFound: syncJob.reviewsFound || 0,
        reviewsImported: syncJob.reviewsImported || 0,
        errorMessage: syncJob.errorMessage,
        requestedAt: syncJob.requestedAt,
        completedAt: syncJob.completedAt,
        dataforSeoTaskId: syncJob.dataforSeoTaskId
      });

    } catch (error) {
      console.error('Error fetching sync job status:', error);
      res.status(500).json({ error: 'Failed to fetch job status' });
    }
  });

  // ASYNC: Start Google reviews sync - returns immediately with HTTP 202
  // ROBUST GOOGLE REVIEWS SYNC - Based on Python script (no webhooks needed)
  app.post('/api/businesses/:businessId/reviews/google/sync-robust', async (req, res) => {
    try {
      const { businessId } = req.params;
      const { place_id } = req.body;
      
      if (!place_id) {
        return res.status(400).json({ error: 'place_id is required' });
      }
      
      const business = await storage.getBusiness(businessId);
      if (!business) {
        return res.status(404).json({ error: 'Business not found' });
      }
      
      console.log(`🚀 API: Starting ROBUST Google reviews sync for business ${businessId} with place_id: ${place_id}`);
      
      // Use robust synchronous method (no webhooks needed)
      const result = await dataForSEOService.startRobustGoogleReviewsSync(businessId, place_id);
      
      if (result.success) {
        res.json({ 
          message: 'Google reviews sync completed successfully!',
          jobId: result.jobId,
          reviewsImported: result.reviewsImported,
          success: true
        });
      } else {
        res.status(500).json({ 
          error: result.error || 'Failed to sync Google reviews',
          success: false 
        });
      }
    } catch (error) {
      console.error('🚨 API: Failed to sync Google reviews:', error);
      res.status(500).json({ error: 'Failed to start Google reviews sync' });
    }
  });

  // ROBUST TRIPADVISOR REVIEWS SYNC - Direct polling method (no webhooks needed)
  app.post('/api/businesses/:businessId/reviews/tripadvisor/sync-robust', async (req, res) => {
    try {
      const { businessId } = req.params;
      const { tripadvisorUrl } = req.body;
      
      const business = await storage.getBusiness(businessId);
      if (!business) {
        return res.status(404).json({ error: 'Business not found' });
      }
      
      // Use business TripAdvisor URL if not provided in request
      const urlToUse = tripadvisorUrl || business.tripadvisorReviewUrl;
      
      console.log(`🚀 API: Starting ROBUST TripAdvisor reviews sync for business ${businessId}`);
      
      // Use robust synchronous method (no webhooks needed)
      const result = await dataForSEOService.startRobustTripAdvisorReviewsSync(businessId, business.name, urlToUse);
      
      if (result.success) {
        res.json({ 
          message: 'TripAdvisor reviews sync completed successfully!',
          jobId: result.jobId,
          reviewsImported: result.reviewsImported,
          success: true
        });
      } else {
        res.status(500).json({ 
          error: result.error || 'Failed to sync TripAdvisor reviews',
          success: false 
        });
      }
    } catch (error) {
      console.error('🚨 API: Failed to sync TripAdvisor reviews:', error);
      res.status(500).json({ error: 'Failed to start TripAdvisor reviews sync' });
    }
  });

  app.post('/api/businesses/:businessId/reviews/google/sync', async (req, res) => {
    try {
      const { businessId } = req.params;
      const { depth = 50 } = req.body;

      // Get business details
      const syncBusiness = await storage.getBusiness(businessId);
      if (!syncBusiness) {
        return res.status(404).json({ error: 'Business not found' });
      }

      // Start async sync - returns immediately
      const { jobId, taskId } = await dataForSEOService.startGoogleReviewsSync(
        businessId,
        syncBusiness.name,
        syncBusiness.placeId || undefined,
        depth
      );

      // Return HTTP 202 (Accepted) - processing async
      res.status(202).json({
        status: 'accepted',
        message: 'Google reviews sync started. Use jobId to check status.',
        jobId,
        taskId,
        statusUrl: `/api/review-sync-jobs/${jobId}`
      });

    } catch (error) {
      console.error('Error starting Google reviews sync:', error);
      res.status(500).json({ 
        error: 'Failed to start sync', 
        message: error instanceof Error ? error.message : 'Unknown error' 
      });
    }
  });

  // ASYNC: Start TripAdvisor chunked reviews sync - returns immediately with HTTP 202
  app.post('/api/businesses/:businessId/reviews/tripadvisor/sync', async (req, res) => {
    try {
      const { businessId } = req.params;
      const { tripadvisorUrl } = req.body; // Optional TripAdvisor URL for url_path approach

      // Get business details
      const syncBusiness = await storage.getBusiness(businessId);
      if (!syncBusiness) {
        return res.status(404).json({ error: 'Business not found' });
      }

      // Start TripAdvisor chunked sync - returns immediately
      const { jobId, taskId } = await dataForSEOService.startTripAdvisorReviewsSync(
        businessId,
        syncBusiness.name,
        tripadvisorUrl,
        'United States' // TODO: Make this dynamic based on business location
      );

      // Return HTTP 202 (Accepted) - chunked processing async
      res.status(202).json({
        status: 'accepted',
        message: 'TripAdvisor chunked reviews sync started. Probe → chunks → deduplication automatic.',
        jobId,
        taskId,
        approach: 'chunked',
        statusUrl: `/api/review-sync-jobs/${jobId}`
      });

    } catch (error) {
      console.error('Error starting TripAdvisor chunked sync:', error);
      res.status(500).json({ 
        error: 'Failed to start TripAdvisor sync', 
        message: error instanceof Error ? error.message : 'Unknown error' 
      });
    }
  });

  // Manual DataForSEO Task Import - Fetch completed task results directly (AUTHENTICATED)
  app.post('/api/dataforseo/import-task', async (req, res) => {
    try {
      // CRITICAL SECURITY: Validate business authentication with real token
      const authToken = req.headers['x-business-auth'] || req.headers['authorization'];
      if (!authToken) {
        return res.status(401).json({ 
          error: 'Unauthorized', 
          message: 'Business authentication required. Use x-business-auth header.' 
        });
      }

      // REAL AUTHENTICATION: Validate business-specific auth token
      const { businessId } = req.body;
      if (!businessId) {
        return res.status(400).json({ error: 'businessId required for authentication validation' });
      }

      const expectedToken = generateBusinessAuthToken(businessId);
      if (authToken !== expectedToken) {
        console.log(`🛡️ SECURITY: Invalid auth token for business ${businessId} - Expected pattern not matched`);
        return res.status(401).json({ 
          error: 'Invalid authentication token',
          message: 'Business authentication token is invalid. Contact support for correct token.' 
        });
      }

      const { taskId } = req.body;
      
      if (!taskId || !businessId) {
        return res.status(400).json({ 
          error: 'Missing required fields: taskId and businessId' 
        });
      }

      // SECURITY: Validate business exists and taskId belongs to this business
      const business = await storage.getBusiness(businessId);
      if (!business) {
        return res.status(404).json({ error: 'Business not found' });
      }

      // SECURITY: Validate taskId belongs to this business via sync job mapping
      const syncJobs = await storage.getReviewSyncJobs();
      const syncJob = syncJobs.find(job => 
        job.dataforSeoTaskId === taskId && job.businessId === businessId
      );
      
      if (!syncJob) {
        return res.status(403).json({ 
          error: 'Forbidden', 
          message: 'Task ID not associated with this business or does not exist' 
        });
      }
      
      console.log(`🔄 MANUAL IMPORT: Fetching DataForSEO task ${taskId} for business ${businessId}`);
      
      // Fetch task results from DataForSEO
      const taskResponse = await dataForSEOService.makeGetRequest(`business_data/google/reviews/task_get/${taskId}`);
      const task = taskResponse.tasks?.[0];
      
      if (!task) {
        return res.status(404).json({ 
          error: 'DataForSEO task not found',
          taskId
        });
      }
      
      console.log(`📊 Task status: ${task.status_code} - ${task.status_message}`);
      
      if (task.status_code !== 20000) {
        return res.status(400).json({ 
          error: 'Task not completed yet',
          status_code: task.status_code,
          status_message: task.status_message,
          taskId
        });
      }
      
      if (!task.result?.[0]?.items) {
        return res.status(404).json({ 
          error: 'No reviews found in completed task',
          taskId 
        });
      }
      
      const reviews = task.result[0].items;
      console.log(`🎯 FOUND ${reviews.length} reviews in completed task, importing now...`);
      
      // Normalize and import reviews 
      const { validateAndNormalizeReviews } = await import('./utils/review-normalizer');
      const normalizedResult = validateAndNormalizeReviews(reviews, businessId, 'google');
      const normalizedReviews = normalizedResult.validReviews;
      
      // Get existing reviews to calculate duplicates
      const existingReviews = await storage.getExternalReviewsByBusiness(businessId);
      const existingIds = new Set(existingReviews.map(r => r.sourceReviewId));
      const newReviews = normalizedReviews.filter((review: any) => !existingIds.has(review.sourceReviewId));
      
      // Import new reviews
      const importedReviews = await storage.bulkCreateExternalReviews(newReviews);
      const imported = importedReviews.length;
      const skipped = normalizedReviews.length - imported;
      
      console.log(`🎉 MANUAL IMPORT COMPLETE: ${imported} reviews imported, ${skipped} duplicates skipped`);
      
      // Update business sync stats (simplified version)
      const importBusiness = await storage.getBusiness(businessId);
      if (importBusiness) {
        await storage.updateBusiness(businessId, {
          lastSyncDate: new Date(),
          lastGoogleSyncCount: imported
        });
      }
      
      res.json({
        success: true,
        taskId,
        reviewsFound: reviews.length,
        reviewsImported: imported,
        duplicatesSkipped: skipped,
        message: `Successfully imported ${imported} reviews from DataForSEO task`
      });
      
    } catch (error: any) {
      console.error('💥 Manual import failed:', error);
      res.status(500).json({ 
        error: 'Failed to import DataForSEO task',
        message: error.message 
      });
    }
  });

  // TEMPORARY: Manual DataForSEO import endpoint for immediate data access
  app.post('/api/admin/import-dataforseo-json', async (req, res) => {
    try {
      const adminSecret = req.headers['x-admin-secret'];
      if (adminSecret !== 'temp-import-12345') {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { businessId, source, dataforSeoResults } = req.body;
      
      if (!businessId || !source || !dataforSeoResults) {
        return res.status(400).json({ error: 'Missing required fields: businessId, source, dataforSeoResults' });
      }

      console.log(`🔧 Manual import started for business ${businessId}, source: ${source}`);

      // Collect all raw reviews from DataForSEO results
      const allRawReviews: any[] = [];
      
      for (const result of dataforSeoResults) {
        if (!result.result || !Array.isArray(result.result)) continue;
        
        for (const item of result.result) {
          // Handle both real DataForSEO format (items) and our internal format (reviews_data)
          const reviews = item.items || item.reviews_data;
          if (reviews && Array.isArray(reviews)) {
            allRawReviews.push(...reviews);
          }
        }
      }

      console.log(`📊 Found ${allRawReviews.length} total reviews to process`);

      // Validate and normalize all reviews
      const { validReviews, errors } = validateAndNormalizeReviews(allRawReviews, businessId, source);

      console.log(`✅ Validated ${validReviews.length} reviews, ${errors.length} validation errors`);

      if (errors.length > 0) {
        console.warn(`⚠️ Validation errors:`, errors.slice(0, 5)); // Log first 5 errors
      }

      // Process reviews in chunks of 50 for better reliability
      const { totalProcessed, results, errors: chunkErrors } = await processReviewsInChunks(
        validReviews,
        50, // Chunk size
        async (chunk) => {
          return await storage.bulkCreateExternalReviews(chunk);
        }
      );

      let totalImported = totalProcessed;

      if (chunkErrors.length > 0) {
        console.error(`❌ Chunk processing errors:`, chunkErrors);
      }

      // Update business sync stats
      await storage.updateBusiness(businessId, {
        lastSyncDate: new Date(),
        ...(source.toLowerCase() === 'google' ? { lastGoogleSyncCount: totalImported } : { lastTripAdvisorSyncCount: totalImported })
      });

      console.log(`✅ Manual import completed: ${totalImported} reviews processed`);
      
      res.json({ 
        success: true, 
        summary: {
          totalFound: allRawReviews.length,
          validatedSuccessfully: validReviews.length,
          imported: totalImported,
          validationErrors: errors.length,
          processingErrors: chunkErrors.length
        },
        reviewsImported: totalImported,
        message: `Successfully processed ${totalImported}/${allRawReviews.length} ${source} reviews`
      });

    } catch (error) {
      console.error('❌ Manual import failed:', error);
      res.status(500).json({ error: 'Import failed', details: (error as Error).message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
