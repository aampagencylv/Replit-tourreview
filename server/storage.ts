import { 
  type Business, type InsertBusiness,
  type Campaign, type InsertCampaign,
  type Testimonial, type InsertTestimonial,
  type ThankYouVideo, type InsertThankYouVideo,
  businesses, campaigns, testimonials, thankYouVideos
} from "@shared/schema";
import { randomUUID } from "crypto";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { eq, and } from "drizzle-orm";

export interface IStorage {
  // Business methods
  getBusiness(id: string): Promise<Business | undefined>;
  getBusinessByEmail(email: string): Promise<Business | undefined>;
  createBusiness(business: InsertBusiness): Promise<Business>;
  
  // Campaign methods
  getCampaign(id: string): Promise<Campaign | undefined>;
  getCampaignsByBusiness(businessId: string): Promise<Campaign[]>;
  createCampaign(campaign: InsertCampaign): Promise<Campaign>;
  updateCampaign(id: string, updates: Partial<Campaign>): Promise<Campaign | undefined>;
  
  // Testimonial methods
  getTestimonial(id: string): Promise<Testimonial | undefined>;
  getTestimonialsByCampaign(campaignId: string): Promise<Testimonial[]>;
  getTestimonialsByBusiness(businessId: string): Promise<Testimonial[]>;
  createTestimonial(testimonial: InsertTestimonial): Promise<Testimonial>;
  
  // Thank You Video methods
  getThankYouVideo(id: string): Promise<ThankYouVideo | undefined>;
  getThankYouVideosByBusiness(businessId: string): Promise<ThankYouVideo[]>;
  createThankYouVideo(video: InsertThankYouVideo): Promise<ThankYouVideo>;
  deleteThankYouVideo(id: string): Promise<boolean>;
}

export class DatabaseStorage implements IStorage {
  private db: ReturnType<typeof drizzle>;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL environment variable is required");
    }
    try {
      const sql = neon(process.env.DATABASE_URL);
      this.db = drizzle(sql);
    } catch (error) {
      throw new Error(`Database initialization failed: ${error}`);
    }
  }

  // Business methods
  async getBusiness(id: string): Promise<Business | undefined> {
    const result = await this.db.select().from(businesses).where(eq(businesses.id, id)).limit(1);
    return result[0];
  }

  async getBusinessByEmail(email: string): Promise<Business | undefined> {
    const result = await this.db.select().from(businesses).where(eq(businesses.email, email)).limit(1);
    return result[0];
  }

  async createBusiness(insertBusiness: InsertBusiness): Promise<Business> {
    const result = await this.db.insert(businesses).values(insertBusiness).returning();
    return result[0];
  }

  // Campaign methods
  async getCampaign(id: string): Promise<Campaign | undefined> {
    const result = await this.db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
    return result[0];
  }

  async getCampaignsByBusiness(businessId: string): Promise<Campaign[]> {
    return await this.db.select().from(campaigns).where(eq(campaigns.businessId, businessId));
  }

  async createCampaign(insertCampaign: InsertCampaign): Promise<Campaign> {
    const result = await this.db.insert(campaigns).values(insertCampaign).returning();
    return result[0];
  }

  async updateCampaign(id: string, updates: Partial<Campaign>): Promise<Campaign | undefined> {
    const result = await this.db.update(campaigns).set(updates).where(eq(campaigns.id, id)).returning();
    return result[0];
  }

  // Testimonial methods
  async getTestimonial(id: string): Promise<Testimonial | undefined> {
    const result = await this.db.select().from(testimonials).where(eq(testimonials.id, id)).limit(1);
    return result[0];
  }

  async getTestimonialsByCampaign(campaignId: string): Promise<Testimonial[]> {
    return await this.db.select().from(testimonials).where(eq(testimonials.campaignId, campaignId));
  }

  async getTestimonialsByBusiness(businessId: string): Promise<Testimonial[]> {
    return await this.db.select()
      .from(testimonials)
      .innerJoin(campaigns, eq(testimonials.campaignId, campaigns.id))
      .where(eq(campaigns.businessId, businessId))
      .then(results => results.map(row => row.testimonials));
  }

  async createTestimonial(insertTestimonial: InsertTestimonial): Promise<Testimonial> {
    const result = await this.db.insert(testimonials).values(insertTestimonial).returning();
    
    // Update campaign response count
    const campaign = await this.getCampaign(insertTestimonial.campaignId);
    if (campaign) {
      await this.db.update(campaigns)
        .set({ responseCount: campaign.responseCount + 1 })
        .where(eq(campaigns.id, insertTestimonial.campaignId));
    }
    
    return result[0];
  }

  // Thank You Video methods
  async getThankYouVideo(id: string): Promise<ThankYouVideo | undefined> {
    const result = await this.db.select().from(thankYouVideos).where(eq(thankYouVideos.id, id)).limit(1);
    return result[0];
  }

  async getThankYouVideosByBusiness(businessId: string): Promise<ThankYouVideo[]> {
    return await this.db.select().from(thankYouVideos).where(eq(thankYouVideos.businessId, businessId));
  }

  async createThankYouVideo(insertVideo: InsertThankYouVideo): Promise<ThankYouVideo> {
    const result = await this.db.insert(thankYouVideos).values(insertVideo).returning();
    return result[0];
  }

  async deleteThankYouVideo(id: string): Promise<boolean> {
    const result = await this.db.delete(thankYouVideos).where(eq(thankYouVideos.id, id));
    return result.rowCount > 0;
  }
}

export class MemStorage implements IStorage {
  private businesses: Map<string, Business>;
  private campaigns: Map<string, Campaign>;
  private testimonials: Map<string, Testimonial>;
  private thankYouVideos: Map<string, ThankYouVideo>;

  constructor() {
    this.businesses = new Map();
    this.campaigns = new Map();
    this.testimonials = new Map();
    this.thankYouVideos = new Map();
  }

  // Business methods
  async getBusiness(id: string): Promise<Business | undefined> {
    return this.businesses.get(id);
  }

  async getBusinessByEmail(email: string): Promise<Business | undefined> {
    return Array.from(this.businesses.values()).find(
      (business) => business.email === email,
    );
  }

  async createBusiness(insertBusiness: InsertBusiness): Promise<Business> {
    const id = randomUUID();
    const business: Business = {
      ...insertBusiness,
      id,
      webhookUrl: insertBusiness.webhookUrl ?? null,
      createdAt: new Date(),
    };
    this.businesses.set(id, business);
    return business;
  }

  // Campaign methods
  async getCampaign(id: string): Promise<Campaign | undefined> {
    return this.campaigns.get(id);
  }

  async getCampaignsByBusiness(businessId: string): Promise<Campaign[]> {
    return Array.from(this.campaigns.values()).filter(
      (campaign) => campaign.businessId === businessId
    );
  }

  async createCampaign(insertCampaign: InsertCampaign): Promise<Campaign> {
    const id = randomUUID();
    const campaign: Campaign = {
      ...insertCampaign,
      id,
      description: insertCampaign.description ?? null,
      questions: insertCampaign.questions ?? null,
      webhookUrl: insertCampaign.webhookUrl ?? null,
      thankYouVideoUrl: insertCampaign.thankYouVideoUrl ?? null,
      isActive: insertCampaign.isActive ?? true,
      responseCount: 0,
      createdAt: new Date(),
    };
    this.campaigns.set(id, campaign);
    return campaign;
  }

  async updateCampaign(id: string, updates: Partial<Campaign>): Promise<Campaign | undefined> {
    const campaign = this.campaigns.get(id);
    if (!campaign) return undefined;
    
    const updatedCampaign = { ...campaign, ...updates };
    this.campaigns.set(id, updatedCampaign);
    return updatedCampaign;
  }

  // Testimonial methods
  async getTestimonial(id: string): Promise<Testimonial | undefined> {
    return this.testimonials.get(id);
  }

  async getTestimonialsByCampaign(campaignId: string): Promise<Testimonial[]> {
    return Array.from(this.testimonials.values()).filter(
      (testimonial) => testimonial.campaignId === campaignId
    );
  }

  async getTestimonialsByBusiness(businessId: string): Promise<Testimonial[]> {
    const campaignIds = Array.from(this.campaigns.values())
      .filter(campaign => campaign.businessId === businessId)
      .map(campaign => campaign.id);
    
    return Array.from(this.testimonials.values()).filter(
      (testimonial) => campaignIds.includes(testimonial.campaignId)
    );
  }

  async createTestimonial(insertTestimonial: InsertTestimonial): Promise<Testimonial> {
    const id = randomUUID();
    const testimonial: Testimonial = {
      ...insertTestimonial,
      id,
      customerEmail: insertTestimonial.customerEmail ?? null,
      videoUrl: insertTestimonial.videoUrl ?? null,
      testimonialText: insertTestimonial.testimonialText ?? null,
      rating: insertTestimonial.rating ?? null,
      transcript: insertTestimonial.transcript ?? null,
      duration: insertTestimonial.duration ?? null,
      fileSize: insertTestimonial.fileSize ?? null,
      createdAt: new Date(),
    };
    this.testimonials.set(id, testimonial);
    
    // Update campaign response count
    const campaign = this.campaigns.get(insertTestimonial.campaignId);
    if (campaign) {
      campaign.responseCount += 1;
      this.campaigns.set(campaign.id, campaign);
    }
    
    return testimonial;
  }

  // Thank You Video methods
  async getThankYouVideo(id: string): Promise<ThankYouVideo | undefined> {
    return this.thankYouVideos.get(id);
  }

  async getThankYouVideosByBusiness(businessId: string): Promise<ThankYouVideo[]> {
    return Array.from(this.thankYouVideos.values()).filter(
      (video) => video.businessId === businessId
    );
  }

  async createThankYouVideo(insertVideo: InsertThankYouVideo): Promise<ThankYouVideo> {
    const id = randomUUID();
    const video: ThankYouVideo = {
      ...insertVideo,
      id,
      duration: insertVideo.duration ?? null,
      fileSize: insertVideo.fileSize ?? null,
      createdAt: new Date(),
    };
    this.thankYouVideos.set(id, video);
    return video;
  }

  async deleteThankYouVideo(id: string): Promise<boolean> {
    return this.thankYouVideos.delete(id);
  }
}

export const storage = new MemStorage();
