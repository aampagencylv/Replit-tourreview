import { 
  type Business, type InsertBusiness,
  type Campaign, type InsertCampaign,
  type Testimonial, type InsertTestimonial,
  type ThankYouVideo, type InsertThankYouVideo
} from "@shared/schema";
import { randomUUID } from "crypto";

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
