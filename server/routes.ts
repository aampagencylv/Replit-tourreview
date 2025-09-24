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
  insertThankYouVideoSchema 
} from "@shared/schema";
import { sendTestimonialNotification } from "./services/resend";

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
      const business = await storage.getBusiness(req.params.id);
      if (!business) {
        return res.status(404).json({ message: 'Business not found' });
      }
      res.json(business);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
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
      const campaign = await storage.getCampaign(req.params.id);
      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }
      res.json(campaign);
    } catch (error: any) {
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
        if (campaign.webhookUrl || business?.webhookUrl) {
          const webhookUrl = campaign.webhookUrl || business?.webhookUrl;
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
        if (campaign.webhookUrl || business?.webhookUrl) {
          const webhookUrl = campaign.webhookUrl || business?.webhookUrl;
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

  app.get('/api/campaigns/:campaignId/testimonials', async (req, res) => {
    try {
      const testimonials = await storage.getTestimonialsByCampaign(req.params.campaignId);
      res.json(testimonials);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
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

  // Background video upload for campaigns
  app.post('/api/campaigns/:id/background-video', upload.single('backgroundVideo'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Background video file is required' });
      }

      const backgroundVideoUrl = `/uploads/${req.file.filename}`;
      
      // Update the campaign with the new background video URL
      const campaign = await storage.updateCampaign(req.params.id, {
        backgroundVideoUrl
      });

      if (!campaign) {
        return res.status(404).json({ message: 'Campaign not found' });
      }

      res.json({ 
        backgroundVideoUrl,
        message: 'Background video uploaded successfully'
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

  const httpServer = createServer(app);
  return httpServer;
}
