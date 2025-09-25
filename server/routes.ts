import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import multer from 'multer';
import path from 'path';
import fs from 'fs';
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
  insertReviewSyncJobSchema
} from "@shared/schema";
import { sendTestimonialNotification, sendTestimonialRequest } from "./services/resend";
import { dataForSEOService } from "./services/dataforseo";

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

export async function registerRoutes(app: Express): Promise<Server> {
  // Serve uploaded files
  app.use('/uploads', express.static('uploads'));

  // Business routes
  app.post('/api/businesses', async (req, res) => {
    try {
      const businessData = insertBusinessSchema.parse(req.body);
      const business = await storage.createBusiness(businessData);
      res.json(business);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/businesses/:id', async (req, res) => {
    try {
      console.log(`Looking for business: ${req.params.id}`);
      const business = await storage.getBusiness(req.params.id);
      console.log(`Business result:`, business);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }
      res.json(business);
    } catch (error: any) {
      console.error('Business error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  app.patch('/api/businesses/:id', async (req, res) => {
    try {
      const businessId = req.params.id;
      const updates = req.body;
      
      // Validate allowed fields for business updates  
      const allowedFields = ['name', 'email', 'serviceTypes', 'webhookUrl', 'googleReviewUrl', 'tripadvisorReviewUrl', 'ratingThreshold', 'ratingStyle'];
      const updateData: any = {};
      
      for (const field of allowedFields) {
        if (field in updates) {
          updateData[field] = updates[field];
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
  app.post('/api/campaigns', async (req, res) => {
    try {
      const campaignData = insertCampaignSchema.parse(req.body);
      const campaign = await storage.createCampaign(campaignData);
      res.json(campaign);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/campaigns/:id', async (req, res) => {
    try {
      console.log(`Looking for campaign: ${req.params.id}`);
      const campaign = await storage.getCampaign(req.params.id);
      console.log(`Campaign result:`, campaign);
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

  app.patch('/api/campaigns/:id', async (req, res) => {
    try {
      const updates = req.body;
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
  app.post('/api/upload/video', upload.single('video'), async (req, res) => {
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
  app.post('/api/thank-you-videos', upload.single('video'), async (req, res) => {
    try {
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

  app.delete('/api/thank-you-videos/:id', async (req, res) => {
    try {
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
  app.post('/api/campaigns/:id/logo', imageUpload.single('logo'), async (req, res) => {
    try {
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

  // External Reviews routes
  app.get('/api/businesses/:businessId/external-reviews', async (req, res) => {
    try {
      const reviews = await storage.getExternalReviewsByBusiness(req.params.businessId);
      res.json(reviews);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/businesses/:businessId/sync-reviews', async (req, res) => {
    try {
      const { source } = req.body;
      const business = await storage.getBusiness(req.params.businessId);
      
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }

      // Create sync job
      const syncJob = await storage.createReviewSyncJob({
        businessId: req.params.businessId,
        source,
        status: 'running',
        reviewsFound: 0,
        reviewsImported: 0,
        startedAt: new Date()
      });

      try {
        // Sync reviews from DataForSEO
        const reviewData = await dataForSEOService.syncBusinessReviews(
          req.params.businessId, 
          business.name, 
          [source]
        );

        const reviews = source === 'google' ? reviewData.google : reviewData.tripadvisor;
        let importedCount = 0;

        // Save reviews to database
        for (const review of reviews) {
          try {
            await storage.createExternalReview(review);
            importedCount++;
          } catch (error) {
            console.error('Error saving review:', error);
          }
        }

        // Update sync job
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'completed',
          reviewsFound: reviews.length,
          reviewsImported: importedCount,
          completedAt: new Date()
        });

        res.json({
          success: true,
          reviewsFound: reviews.length,
          reviewsImported: importedCount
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

  const httpServer = createServer(app);
  return httpServer;
}
