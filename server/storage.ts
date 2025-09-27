import { 
  type Business, type InsertBusiness,
  type Campaign, type InsertCampaign,
  type Testimonial, type InsertTestimonial,
  type ThankYouVideo, type InsertThankYouVideo,
  type Contact, type InsertContact,
  type TestimonialRequest, type InsertTestimonialRequest,
  type AutomationSchedule, type InsertAutomationSchedule,
  type ExternalReview, type InsertExternalReview,
  type ReviewWidget, type InsertReviewWidget,
  type ReviewSyncJob, type InsertReviewSyncJob,
  type GoogleOAuthToken, type InsertGoogleOAuthToken,
  type User, type InsertUser,
  businesses, campaigns, testimonials, thankYouVideos, contacts, testimonialRequests, automationSchedules,
  externalReviews, reviewWidgets, reviewSyncJobs, googleOAuthTokens, users
} from "@shared/schema";
import { randomUUID } from "crypto";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { eq, and, sql } from "drizzle-orm";

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByExternalId(externalUserId: string, authProvider: string): Promise<User | undefined>;
  createUser(user: InsertUser & { passwordHash: string }): Promise<User>;
  createOAuthUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>): Promise<User | undefined>;
  updateUserPassword(id: string, passwordHash: string): Promise<void>;
  upsertUser(user: { id: string; email?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null; }): Promise<User>;
  
  // Business methods
  getBusiness(id: string): Promise<Business | undefined>;
  getBusinessByEmail(email: string): Promise<Business | undefined>;
  getAllBusinesses(): Promise<Business[]>;
  getBusinessesByUser(userId: string): Promise<Business[]>;
  createBusiness(business: InsertBusiness): Promise<Business>;
  updateBusiness(id: string, updates: Partial<Business>): Promise<Business | undefined>;
  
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
  
  // Contact methods
  getContact(id: string): Promise<Contact | undefined>;
  getContactsByBusiness(businessId: string): Promise<Contact[]>;
  createContact(contact: InsertContact): Promise<Contact>;
  updateContact(id: string, updates: Partial<Contact>): Promise<Contact | undefined>;
  deleteContact(id: string): Promise<boolean>;
  
  // Testimonial Request methods
  getTestimonialRequest(id: string): Promise<TestimonialRequest | undefined>;
  getTestimonialRequestsByBusiness(businessId: string): Promise<TestimonialRequest[]>;
  getTestimonialRequestsByCampaign(campaignId: string): Promise<TestimonialRequest[]>;
  createTestimonialRequest(request: InsertTestimonialRequest): Promise<TestimonialRequest>;
  updateTestimonialRequestStatus(id: string, status: string, data?: { sentAt?: Date, openedAt?: Date, respondedAt?: Date, errorMessage?: string }): Promise<TestimonialRequest | undefined>;
  
  // Automation Schedule methods
  getAutomationSchedule(id: string): Promise<AutomationSchedule | undefined>;
  getAutomationSchedulesByBusiness(businessId: string): Promise<AutomationSchedule[]>;
  createAutomationSchedule(schedule: InsertAutomationSchedule): Promise<AutomationSchedule>;
  updateAutomationSchedule(id: string, updates: Partial<AutomationSchedule>): Promise<AutomationSchedule | undefined>;
  deleteAutomationSchedule(id: string): Promise<boolean>;
  
  // External Review methods
  getExternalReview(id: string): Promise<ExternalReview | undefined>;
  getExternalReviewsByBusiness(businessId: string, limit?: number, offset?: number): Promise<ExternalReview[]>;
  getExternalReviewsBySource(businessId: string, source: string): Promise<ExternalReview[]>;
  createExternalReview(review: InsertExternalReview): Promise<ExternalReview>;
  updateExternalReview(id: string, updates: Partial<ExternalReview>): Promise<ExternalReview | undefined>;
  deleteExternalReview(id: string): Promise<boolean>;
  bulkCreateExternalReviews(reviews: InsertExternalReview[]): Promise<ExternalReview[]>;
  getExternalReviewsCount(businessId: string): Promise<number>;
  getRecentExternalReviews(businessId: string, limit?: number): Promise<ExternalReview[]>;
  
  // Review Widget methods
  getReviewWidget(id: string): Promise<ReviewWidget | undefined>;
  getReviewWidgetsByBusiness(businessId: string): Promise<ReviewWidget[]>;
  createReviewWidget(widget: InsertReviewWidget): Promise<ReviewWidget>;
  updateReviewWidget(id: string, updates: Partial<ReviewWidget>): Promise<ReviewWidget | undefined>;
  deleteReviewWidget(id: string): Promise<boolean>;
  
  // Review Sync Job methods
  getReviewSyncJob(id: string): Promise<ReviewSyncJob | undefined>;
  getReviewSyncJobs(): Promise<ReviewSyncJob[]>;
  getReviewSyncJobsByBusiness(businessId: string): Promise<ReviewSyncJob[]>;
  createReviewSyncJob(job: InsertReviewSyncJob): Promise<ReviewSyncJob>;
  updateReviewSyncJob(id: string, updates: Partial<ReviewSyncJob>): Promise<ReviewSyncJob | undefined>;
  
  // Google OAuth Token methods
  getGoogleOAuthToken(businessId: string): Promise<GoogleOAuthToken | undefined>;
  createGoogleOAuthToken(token: InsertGoogleOAuthToken): Promise<GoogleOAuthToken>;
  updateGoogleOAuthToken(businessId: string, updates: Partial<GoogleOAuthToken>): Promise<GoogleOAuthToken | undefined>;
  deleteGoogleOAuthToken(businessId: string): Promise<boolean>;
  
  // OAuth state management for CSRF protection
  storeOAuthState(state: string, businessId: string, nonce: string): Promise<void>;
  verifyAndConsumeOAuthState(state: string): Promise<{ businessId: string; nonce: string } | null>;
  cleanupExpiredOAuthStates(): Promise<void>;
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

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0];
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    return result[0];
  }

  async getUserByExternalId(externalUserId: string, authProvider: string): Promise<User | undefined> {
    const result = await this.db.select().from(users)
      .where(and(eq(users.externalUserId, externalUserId), eq(users.authProvider, authProvider)))
      .limit(1);
    return result[0];
  }

  async createUser(userData: InsertUser & { passwordHash: string }): Promise<User> {
    const { password, ...userDataWithoutPassword } = userData as any;
    const result = await this.db.insert(users).values(userDataWithoutPassword).returning();
    return result[0];
  }

  async createOAuthUser(userData: InsertUser): Promise<User> {
    const { password, ...userDataWithoutPassword } = userData as any;
    const result = await this.db.insert(users).values(userDataWithoutPassword).returning();
    return result[0];
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    const result = await this.db.update(users).set(updates).where(eq(users.id, id)).returning();
    return result[0];
  }

  async updateUserPassword(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  // Required by Replit Auth - upserts user based on external ID
  async upsertUser(userData: { id: string; email?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null; }): Promise<User> {
    const result = await this.db
      .insert(users)
      .values({
        id: userData.id,
        email: userData.email,
        firstName: userData.firstName,
        lastName: userData.lastName,
        profileImageUrl: userData.profileImageUrl,
        authProvider: 'replit',
        externalUserId: userData.id,
        passwordHash: null, // OAuth users don't have passwords
        isEmailVerified: true, // OAuth users are pre-verified
        emailVerificationToken: null,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        lastLoginAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: userData.email,
          firstName: userData.firstName,
          lastName: userData.lastName,
          profileImageUrl: userData.profileImageUrl,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  }

  // Business methods
  async getBusiness(id: string): Promise<Business | undefined> {
    const result = await this.db.select().from(businesses).where(eq(businesses.id, id)).limit(1);
    return result[0];
  }

  async getBusinessesByUser(userId: string): Promise<Business[]> {
    return await this.db.select().from(businesses).where(eq(businesses.userId, userId));
  }

  async getBusinessByEmail(email: string): Promise<Business | undefined> {
    const result = await this.db.select().from(businesses).where(eq(businesses.email, email)).limit(1);
    return result[0];
  }

  async getAllBusinesses(): Promise<Business[]> {
    return await this.db.select().from(businesses);
  }

  async createBusiness(insertBusiness: InsertBusiness): Promise<Business> {
    const result = await this.db.insert(businesses).values(insertBusiness).returning();
    return result[0];
  }

  async updateBusiness(id: string, updates: Partial<Business>): Promise<Business | undefined> {
    const result = await this.db.update(businesses).set(updates).where(eq(businesses.id, id)).returning();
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

  // Contact methods
  async getContact(id: string): Promise<Contact | undefined> {
    const result = await this.db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
    return result[0];
  }

  async getContactsByBusiness(businessId: string): Promise<Contact[]> {
    return await this.db.select().from(contacts).where(eq(contacts.businessId, businessId));
  }

  async createContact(insertContact: InsertContact): Promise<Contact> {
    const result = await this.db.insert(contacts).values(insertContact).returning();
    return result[0];
  }

  async updateContact(id: string, updates: Partial<Contact>): Promise<Contact | undefined> {
    const result = await this.db.update(contacts).set(updates).where(eq(contacts.id, id)).returning();
    return result[0];
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.db.delete(contacts).where(eq(contacts.id, id));
    return result.rowCount > 0;
  }

  // Testimonial Request methods
  async getTestimonialRequest(id: string): Promise<TestimonialRequest | undefined> {
    const result = await this.db.select().from(testimonialRequests).where(eq(testimonialRequests.id, id)).limit(1);
    return result[0];
  }

  async getTestimonialRequestsByBusiness(businessId: string): Promise<TestimonialRequest[]> {
    return await this.db.select().from(testimonialRequests).where(eq(testimonialRequests.businessId, businessId));
  }

  async getTestimonialRequestsByCampaign(campaignId: string): Promise<TestimonialRequest[]> {
    return await this.db.select().from(testimonialRequests).where(eq(testimonialRequests.campaignId, campaignId));
  }

  async createTestimonialRequest(insertRequest: InsertTestimonialRequest): Promise<TestimonialRequest> {
    const result = await this.db.insert(testimonialRequests).values(insertRequest).returning();
    return result[0];
  }

  async updateTestimonialRequestStatus(id: string, status: string, data?: { sentAt?: Date, openedAt?: Date, respondedAt?: Date, errorMessage?: string }): Promise<TestimonialRequest | undefined> {
    const updates: any = { status };
    if (data?.sentAt) updates.sentAt = data.sentAt;
    if (data?.openedAt) updates.openedAt = data.openedAt;
    if (data?.respondedAt) updates.respondedAt = data.respondedAt;
    if (data?.errorMessage) updates.errorMessage = data.errorMessage;
    
    const result = await this.db.update(testimonialRequests).set(updates).where(eq(testimonialRequests.id, id)).returning();
    return result[0];
  }

  // Automation Schedule methods
  async getAutomationSchedule(id: string): Promise<AutomationSchedule | undefined> {
    const result = await this.db.select().from(automationSchedules).where(eq(automationSchedules.id, id)).limit(1);
    return result[0];
  }

  async getAutomationSchedulesByBusiness(businessId: string): Promise<AutomationSchedule[]> {
    return await this.db.select().from(automationSchedules).where(eq(automationSchedules.businessId, businessId));
  }

  async createAutomationSchedule(insertSchedule: InsertAutomationSchedule): Promise<AutomationSchedule> {
    const result = await this.db.insert(automationSchedules).values(insertSchedule).returning();
    return result[0];
  }

  async updateAutomationSchedule(id: string, updates: Partial<AutomationSchedule>): Promise<AutomationSchedule | undefined> {
    const result = await this.db.update(automationSchedules).set(updates).where(eq(automationSchedules.id, id)).returning();
    return result[0];
  }

  async deleteAutomationSchedule(id: string): Promise<boolean> {
    const result = await this.db.delete(automationSchedules).where(eq(automationSchedules.id, id));
    return result.rowCount > 0;
  }

  // External Review methods
  async getExternalReview(id: string): Promise<ExternalReview | undefined> {
    const result = await this.db.select().from(externalReviews).where(eq(externalReviews.id, id)).limit(1);
    return result[0];
  }

  async getExternalReviewsByBusiness(businessId: string, limit?: number, offset?: number): Promise<ExternalReview[]> {
    const baseQuery = this.db.select().from(externalReviews)
      .where(eq(externalReviews.businessId, businessId))
      .orderBy(sql`${externalReviews.reviewDate} DESC`);
    
    if (limit && offset) {
      return await baseQuery.limit(limit).offset(offset);
    } else if (limit) {
      return await baseQuery.limit(limit);
    } else {
      return await baseQuery;
    }
  }

  async getExternalReviewsBySource(businessId: string, source: string): Promise<ExternalReview[]> {
    return await this.db.select().from(externalReviews)
      .where(and(eq(externalReviews.businessId, businessId), eq(externalReviews.source, source)));
  }

  async createExternalReview(insertReview: InsertExternalReview): Promise<ExternalReview> {
    const result = await this.db.insert(externalReviews).values(insertReview).returning();
    return result[0];
  }

  async updateExternalReview(id: string, updates: Partial<ExternalReview>): Promise<ExternalReview | undefined> {
    const result = await this.db.update(externalReviews).set(updates).where(eq(externalReviews.id, id)).returning();
    return result[0];
  }

  async deleteExternalReview(id: string): Promise<boolean> {
    const result = await this.db.delete(externalReviews).where(eq(externalReviews.id, id));
    return result.rowCount > 0;
  }

  async bulkCreateExternalReviews(reviews: InsertExternalReview[]): Promise<ExternalReview[]> {
    if (reviews.length === 0) {
      console.log('Bulk insert: No reviews to process');
      return [];
    }
    
    console.log(`Bulk insert: Processing ${reviews.length} reviews`);
    
    try {
      const result = await this.db.insert(externalReviews)
        .values(
          reviews.map(r => ({
            ...r,
            // Handle empty tags array to avoid type ambiguity
            ...(r.tags && r.tags.length ? { tags: r.tags } : { tags: [] })
          }))
        )
        .onConflictDoUpdate({
          target: [externalReviews.businessId, externalReviews.source, externalReviews.sourceReviewId],
          set: {
            rating: sql`excluded.rating`,
            reviewText: sql`excluded.review_text`,
            reviewDate: sql`excluded.review_date`,
            reviewerName: sql`excluded.reviewer_name`,
            reviewerAvatar: sql`excluded.reviewer_avatar`,
            sourceUrl: sql`excluded.source_url`,
            metadata: sql`excluded.metadata`,
            updatedAt: sql`now()`
          }
        })
        .returning();
      
      console.log(`Bulk insert: Successfully processed ${result.length} rows`);
      return result;
    } catch (error) {
      console.error('Bulk insert failed:', error);
      throw error;
    }
  }

  async getExternalReviewsCount(businessId: string): Promise<number> {
    const result = await this.db.select({ count: sql`count(*)`.mapWith(Number) })
      .from(externalReviews)
      .where(eq(externalReviews.businessId, businessId));
    return result[0].count;
  }

  async getRecentExternalReviews(businessId: string, limit: number = 10): Promise<ExternalReview[]> {
    return await this.db.select().from(externalReviews)
      .where(eq(externalReviews.businessId, businessId))
      .orderBy(sql`${externalReviews.reviewDate} DESC`)
      .limit(limit);
  }

  // Review Widget methods
  async getReviewWidget(id: string): Promise<ReviewWidget | undefined> {
    const result = await this.db.select().from(reviewWidgets).where(eq(reviewWidgets.id, id)).limit(1);
    return result[0];
  }

  async getReviewWidgetsByBusiness(businessId: string): Promise<ReviewWidget[]> {
    return await this.db.select().from(reviewWidgets).where(eq(reviewWidgets.businessId, businessId));
  }

  async createReviewWidget(widget: InsertReviewWidget): Promise<ReviewWidget> {
    const result = await this.db.insert(reviewWidgets).values(widget).returning();
    return result[0];
  }

  async updateReviewWidget(id: string, updates: Partial<ReviewWidget>): Promise<ReviewWidget | undefined> {
    const result = await this.db.update(reviewWidgets).set(updates).where(eq(reviewWidgets.id, id)).returning();
    return result[0];
  }

  async deleteReviewWidget(id: string): Promise<boolean> {
    const result = await this.db.delete(reviewWidgets).where(eq(reviewWidgets.id, id)).returning();
    return result.length > 0;
  }

  async getReviewSyncJob(id: string): Promise<ReviewSyncJob | undefined> {
    const result = await this.db.select().from(reviewSyncJobs).where(eq(reviewSyncJobs.id, id)).limit(1);
    return result[0];
  }

  async getReviewSyncJobs(): Promise<ReviewSyncJob[]> {
    return await this.db.select().from(reviewSyncJobs);
  }

  async getReviewSyncJobsByBusiness(businessId: string): Promise<ReviewSyncJob[]> {
    return await this.db.select().from(reviewSyncJobs).where(eq(reviewSyncJobs.businessId, businessId));
  }

  async createReviewSyncJob(insertJob: InsertReviewSyncJob): Promise<ReviewSyncJob> {
    // Use upsert to handle duplicate DataForSEO task IDs gracefully
    const result = await this.db.insert(reviewSyncJobs).values(insertJob)
      .onConflictDoUpdate({
        target: [reviewSyncJobs.source, reviewSyncJobs.dataforSeoTaskId],
        set: {
          status: insertJob.status || 'pending',
          updatedAt: new Date(),
          // Update other relevant fields if provided
          ...(insertJob.taskDepth && { taskDepth: insertJob.taskDepth }),
          ...(insertJob.metadata && { metadata: insertJob.metadata }),
        }
      })
      .returning();
    return result[0];
  }

  async updateReviewSyncJob(id: string, updates: Partial<ReviewSyncJob>): Promise<ReviewSyncJob | undefined> {
    try {
      const result = await this.db.update(reviewSyncJobs).set(updates).where(eq(reviewSyncJobs.id, id)).returning();
      return result[0];
    } catch (error: any) {
      // Handle unique constraint violation on (source, dataforSeoTaskId)
      if (error.code === '23505' && error.constraint === 'source_task_unique') {
        console.log(`[INFO] DataForSEO task ID already exists, checking if it's the same job...`);
        
        // If we're trying to set a dataforSeoTaskId that already exists, 
        // check if it's the same sync job or a different one
        if (updates.dataforSeoTaskId) {
          const existingJob = await this.db.select()
            .from(reviewSyncJobs)
            .where(eq(reviewSyncJobs.id, id))
            .limit(1);
            
          if (existingJob[0]) {
            // If this is the same job trying to update with the same task ID, just return it
            const currentJob = existingJob[0];
            if (currentJob.dataforSeoTaskId === updates.dataforSeoTaskId) {
              console.log(`[INFO] Same job updating with same task ID, skipping duplicate update`);
              return currentJob;
            }
            
            // Different task ID conflict - remove the task ID from updates and proceed
            console.log(`[WARN] Task ID conflict detected, updating job without task ID change`);
            const { dataforSeoTaskId, ...safeUpdates } = updates;
            const result = await this.db.update(reviewSyncJobs).set(safeUpdates).where(eq(reviewSyncJobs.id, id)).returning();
            return result[0];
          }
        }
      }
      
      // Re-throw other errors
      throw error;
    }
  }

  // Google OAuth Token methods
  async getGoogleOAuthToken(businessId: string): Promise<GoogleOAuthToken | undefined> {
    const result = await this.db.select().from(googleOAuthTokens).where(eq(googleOAuthTokens.businessId, businessId)).limit(1);
    return result[0];
  }

  async createGoogleOAuthToken(token: InsertGoogleOAuthToken): Promise<GoogleOAuthToken> {
    const result = await this.db.insert(googleOAuthTokens).values(token).returning();
    return result[0];
  }

  async updateGoogleOAuthToken(businessId: string, updates: Partial<GoogleOAuthToken>): Promise<GoogleOAuthToken | undefined> {
    const result = await this.db.update(googleOAuthTokens).set(updates).where(eq(googleOAuthTokens.businessId, businessId)).returning();
    return result[0];
  }

  async deleteGoogleOAuthToken(businessId: string): Promise<boolean> {
    const result = await this.db.delete(googleOAuthTokens).where(eq(googleOAuthTokens.businessId, businessId)).returning();
    return result.length > 0;
  }

  // OAuth state methods (in-memory for temporary OAuth states)
  private oauthStates = new Map<string, { businessId: string; timestamp: number; nonce: string }>();

  async storeOAuthState(state: string, businessId: string, nonce: string): Promise<void> {
    this.oauthStates.set(state, { businessId, timestamp: Date.now(), nonce });
  }

  async verifyAndConsumeOAuthState(state: string): Promise<{ businessId: string; nonce: string } | null> {
    const stateData = this.oauthStates.get(state);
    if (!stateData) return null;
    
    // Check if state has expired (30 minutes)
    if (Date.now() - stateData.timestamp > 30 * 60 * 1000) {
      this.oauthStates.delete(state);
      return null;
    }
    
    // Consume state (single use)
    this.oauthStates.delete(state);
    return { businessId: stateData.businessId, nonce: stateData.nonce };
  }

  async cleanupExpiredOAuthStates(): Promise<void> {
    const now = Date.now();
    for (const [state, data] of Array.from(this.oauthStates.entries())) {
      if (now - data.timestamp > 30 * 60 * 1000) {
        this.oauthStates.delete(state);
      }
    }
  }
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  protected businesses: Map<string, Business>;
  protected campaigns: Map<string, Campaign>;
  private testimonials: Map<string, Testimonial>;
  private thankYouVideos: Map<string, ThankYouVideo>;
  private contacts: Map<string, Contact>;
  private testimonialRequests: Map<string, TestimonialRequest>;
  private automationSchedules: Map<string, AutomationSchedule>;
  private externalReviews: Map<string, ExternalReview>;
  private reviewWidgets: Map<string, ReviewWidget>;
  private reviewSyncJobs: Map<string, ReviewSyncJob>;
  private googleOAuthTokens: Map<string, GoogleOAuthToken>;
  private oauthStates: Map<string, { businessId: string; timestamp: number; nonce: string }>;

  constructor() {
    this.users = new Map();
    this.businesses = new Map();
    this.campaigns = new Map();
    this.testimonials = new Map();
    this.thankYouVideos = new Map();
    this.contacts = new Map();
    this.testimonialRequests = new Map();
    this.automationSchedules = new Map();
    this.externalReviews = new Map();
    this.reviewWidgets = new Map();
    this.reviewSyncJobs = new Map();
    this.googleOAuthTokens = new Map();
    this.oauthStates = new Map();
  }

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find((user) => user.email === email);
  }

  async getUserByExternalId(externalUserId: string, authProvider: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find((user) => 
      user.externalUserId === externalUserId && user.authProvider === authProvider
    );
  }

  async createUser(userData: InsertUser & { passwordHash: string }): Promise<User> {
    const id = randomUUID();
    const { password, ...userDataWithoutPassword } = userData as any;
    const user: User = {
      ...userDataWithoutPassword,
      id,
      isEmailVerified: false,
      emailVerificationToken: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(id, user);
    return user;
  }

  async createOAuthUser(userData: InsertUser): Promise<User> {
    const id = randomUUID();
    const { password, ...userDataWithoutPassword } = userData as any;
    const user: User = {
      ...userDataWithoutPassword,
      id,
      passwordHash: null, // OAuth users don't have passwords
      isEmailVerified: true, // OAuth users are pre-verified
      emailVerificationToken: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      lastLoginAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(id, user);
    return user;
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user) return undefined;
    
    const updatedUser = { ...user, ...updates, updatedAt: new Date() };
    this.users.set(id, updatedUser);
    return updatedUser;
  }

  async updateUserPassword(id: string, passwordHash: string): Promise<void> {
    const user = this.users.get(id);
    if (user) {
      this.users.set(id, { ...user, passwordHash, updatedAt: new Date() });
    }
  }

  // Required by Replit Auth - upserts user based on external ID
  async upsertUser(userData: { id: string; email?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null; }): Promise<User> {
    const existingUser = this.users.get(userData.id);
    
    if (existingUser) {
      // Update existing user
      const updatedUser: User = {
        ...existingUser,
        email: userData.email || existingUser.email,
        firstName: userData.firstName || existingUser.firstName,
        lastName: userData.lastName || existingUser.lastName,
        profileImageUrl: userData.profileImageUrl || existingUser.profileImageUrl,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      };
      this.users.set(userData.id, updatedUser);
      return updatedUser;
    } else {
      // Create new user
      const user: User = {
        id: userData.id,
        email: userData.email ?? null,
        firstName: userData.firstName ?? null,
        lastName: userData.lastName ?? null,
        profileImageUrl: userData.profileImageUrl ?? null,
        authProvider: 'replit',
        externalUserId: userData.id,
        passwordHash: null, // OAuth users don't have passwords
        isEmailVerified: true, // OAuth users are pre-verified
        emailVerificationToken: null,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        lastLoginAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.users.set(userData.id, user);
      return user;
    }
  }

  // Business methods
  async getBusiness(id: string): Promise<Business | undefined> {
    return this.businesses.get(id);
  }

  async getBusinessesByUser(userId: string): Promise<Business[]> {
    return Array.from(this.businesses.values()).filter((business) => business.userId === userId);
  }

  async getBusinessByEmail(email: string): Promise<Business | undefined> {
    return Array.from(this.businesses.values()).find(
      (business) => business.email === email,
    );
  }

  async getAllBusinesses(): Promise<Business[]> {
    return Array.from(this.businesses.values());
  }

  async createBusiness(insertBusiness: InsertBusiness): Promise<Business> {
    const id = randomUUID();
    const business: Business = {
      ...insertBusiness,
      id,
      serviceTypes: insertBusiness.serviceTypes ?? [],
      webhookUrl: insertBusiness.webhookUrl ?? null,
      googleReviewUrl: insertBusiness.googleReviewUrl ?? null,
      tripadvisorReviewUrl: insertBusiness.tripadvisorReviewUrl ?? null,
      ratingThreshold: insertBusiness.ratingThreshold ?? 4,
      ratingStyle: insertBusiness.ratingStyle ?? 'emoji',
      // Initialize tracking fields
      placeId: insertBusiness.placeId ?? null,
      googleReviewCount: insertBusiness.googleReviewCount ?? 0,
      tripadvisorReviewCount: insertBusiness.tripadvisorReviewCount ?? 0,
      lastSyncDate: insertBusiness.lastSyncDate ?? null,
      lastGoogleSyncCount: insertBusiness.lastGoogleSyncCount ?? 0,
      lastTripAdvisorSyncCount: insertBusiness.lastTripAdvisorSyncCount ?? 0,
      createdAt: new Date(),
    };
    this.businesses.set(id, business);
    return business;
  }

  async updateBusiness(id: string, updates: Partial<Business>): Promise<Business | undefined> {
    const business = this.businesses.get(id);
    if (!business) return undefined;
    
    const updatedBusiness = { ...business, ...updates };
    this.businesses.set(id, updatedBusiness);
    return updatedBusiness;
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
      logoUrl: insertCampaign.logoUrl ?? null,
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
      customerName: insertTestimonial.customerName ?? null,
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

  // Contact methods
  async getContact(id: string): Promise<Contact | undefined> {
    return this.contacts.get(id);
  }

  async getContactsByBusiness(businessId: string): Promise<Contact[]> {
    return Array.from(this.contacts.values()).filter(
      (contact) => contact.businessId === businessId
    );
  }

  async createContact(insertContact: InsertContact): Promise<Contact> {
    const id = randomUUID();
    const contact: Contact = {
      ...insertContact,
      id,
      campaignId: insertContact.campaignId ?? null,
      email: insertContact.email ?? null,
      phone: insertContact.phone ?? null,
      product: insertContact.product ?? null,
      serviceType: insertContact.serviceType ?? null,
      activityDate: insertContact.activityDate ?? null,
      purchaseDate: insertContact.purchaseDate ?? null,
      notes: insertContact.notes ?? null,
      tags: insertContact.tags ?? [],
      isActive: insertContact.isActive ?? true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.contacts.set(id, contact);
    return contact;
  }

  async updateContact(id: string, updates: Partial<Contact>): Promise<Contact | undefined> {
    const contact = this.contacts.get(id);
    if (!contact) return undefined;
    
    const updatedContact = { ...contact, ...updates, updatedAt: new Date() };
    this.contacts.set(id, updatedContact);
    return updatedContact;
  }

  async deleteContact(id: string): Promise<boolean> {
    return this.contacts.delete(id);
  }

  // Testimonial Request methods
  async getTestimonialRequest(id: string): Promise<TestimonialRequest | undefined> {
    return this.testimonialRequests.get(id);
  }

  async getTestimonialRequestsByBusiness(businessId: string): Promise<TestimonialRequest[]> {
    return Array.from(this.testimonialRequests.values()).filter(
      (request) => request.businessId === businessId
    );
  }

  async getTestimonialRequestsByCampaign(campaignId: string): Promise<TestimonialRequest[]> {
    return Array.from(this.testimonialRequests.values()).filter(
      (request) => request.campaignId === campaignId
    );
  }

  async createTestimonialRequest(insertRequest: InsertTestimonialRequest): Promise<TestimonialRequest> {
    const id = randomUUID();
    const request: TestimonialRequest = {
      ...insertRequest,
      id,
      status: insertRequest.status ?? "pending",
      sentAt: insertRequest.sentAt ?? null,
      openedAt: insertRequest.openedAt ?? null,
      respondedAt: insertRequest.respondedAt ?? null,
      errorMessage: insertRequest.errorMessage ?? null,
      testimonialId: insertRequest.testimonialId ?? null,
      createdAt: new Date(),
    };
    this.testimonialRequests.set(id, request);
    return request;
  }

  async updateTestimonialRequestStatus(id: string, status: string, data?: { sentAt?: Date, openedAt?: Date, respondedAt?: Date, errorMessage?: string }): Promise<TestimonialRequest | undefined> {
    const request = this.testimonialRequests.get(id);
    if (!request) return undefined;
    
    const updates: any = { status };
    if (data?.sentAt) updates.sentAt = data.sentAt;
    if (data?.openedAt) updates.openedAt = data.openedAt;
    if (data?.respondedAt) updates.respondedAt = data.respondedAt;
    if (data?.errorMessage) updates.errorMessage = data.errorMessage;
    
    const updatedRequest = { ...request, ...updates };
    this.testimonialRequests.set(id, updatedRequest);
    return updatedRequest;
  }

  // Automation Schedule methods
  async getAutomationSchedule(id: string): Promise<AutomationSchedule | undefined> {
    return this.automationSchedules.get(id);
  }

  async getAutomationSchedulesByBusiness(businessId: string): Promise<AutomationSchedule[]> {
    return Array.from(this.automationSchedules.values()).filter(
      (schedule) => schedule.businessId === businessId
    );
  }

  async createAutomationSchedule(insertSchedule: InsertAutomationSchedule): Promise<AutomationSchedule> {
    const id = randomUUID();
    const schedule: AutomationSchedule = {
      ...insertSchedule,
      id,
      isActive: insertSchedule.isActive ?? true,
      delayHours: insertSchedule.delayHours ?? 0,
      contactTags: insertSchedule.contactTags ?? [],
      emailTemplate: insertSchedule.emailTemplate ?? null,
      smsTemplate: insertSchedule.smsTemplate ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.automationSchedules.set(id, schedule);
    return schedule;
  }

  async updateAutomationSchedule(id: string, updates: Partial<AutomationSchedule>): Promise<AutomationSchedule | undefined> {
    const schedule = this.automationSchedules.get(id);
    if (!schedule) return undefined;
    
    const updatedSchedule = { ...schedule, ...updates, updatedAt: new Date() };
    this.automationSchedules.set(id, updatedSchedule);
    return updatedSchedule;
  }

  async deleteAutomationSchedule(id: string): Promise<boolean> {
    return this.automationSchedules.delete(id);
  }

  // External Review methods
  async getExternalReview(id: string): Promise<ExternalReview | undefined> {
    return this.externalReviews.get(id);
  }

  async getExternalReviewsByBusiness(businessId: string, limit?: number, offset?: number): Promise<ExternalReview[]> {
    const reviews = Array.from(this.externalReviews.values())
      .filter((review) => review.businessId === businessId)
      .sort((a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime()); // Newest first
    
    if (limit !== undefined) {
      const start = offset || 0;
      return reviews.slice(start, start + limit);
    }
    
    return reviews;
  }

  async getExternalReviewsBySource(businessId: string, source: string): Promise<ExternalReview[]> {
    return Array.from(this.externalReviews.values()).filter(
      (review) => review.businessId === businessId && review.source === source
    );
  }

  async createExternalReview(insertReview: InsertExternalReview): Promise<ExternalReview> {
    const id = randomUUID();
    const review: ExternalReview = {
      ...insertReview,
      id,
      reviewerAvatar: insertReview.reviewerAvatar ?? null,
      sourceUrl: insertReview.sourceUrl ?? null,
      isApproved: insertReview.isApproved ?? false,
      isPublished: insertReview.isPublished ?? false,
      tags: insertReview.tags ?? null,
      sentiment: insertReview.sentiment ?? null,
      response: insertReview.response ?? null,
      responseDate: insertReview.responseDate ?? null,
      metadata: insertReview.metadata ?? null,
      lastSyncedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.externalReviews.set(id, review);
    return review;
  }

  async updateExternalReview(id: string, updates: Partial<ExternalReview>): Promise<ExternalReview | undefined> {
    const review = this.externalReviews.get(id);
    if (!review) return undefined;
    
    const updatedReview = { ...review, ...updates, updatedAt: new Date() };
    this.externalReviews.set(id, updatedReview);
    return updatedReview;
  }

  async deleteExternalReview(id: string): Promise<boolean> {
    return this.externalReviews.delete(id);
  }

  // Bulk operations for efficiency with large datasets
  async bulkCreateExternalReviews(reviews: InsertExternalReview[]): Promise<ExternalReview[]> {
    const createdReviews: ExternalReview[] = [];
    
    for (const insertReview of reviews) {
      // Check for existing review by sourceReviewId to avoid duplicates
      const existingReview = Array.from(this.externalReviews.values()).find(
        (review) => review.businessId === insertReview.businessId && 
                   review.sourceReviewId === insertReview.sourceReviewId &&
                   review.source === insertReview.source
      );
      
      if (existingReview) {
        // Update existing review with latest data
        const updatedReview = await this.updateExternalReview(existingReview.id, {
          ...insertReview,
          lastSyncedAt: new Date(),
          updatedAt: new Date()
        });
        if (updatedReview) {
          createdReviews.push(updatedReview);
        }
      } else {
        // Create new review
        const newReview = await this.createExternalReview(insertReview);
        createdReviews.push(newReview);
      }
    }
    
    return createdReviews;
  }

  async getExternalReviewsCount(businessId: string): Promise<number> {
    return Array.from(this.externalReviews.values()).filter(
      (review) => review.businessId === businessId
    ).length;
  }

  async getRecentExternalReviews(businessId: string, limit: number = 10): Promise<ExternalReview[]> {
    return Array.from(this.externalReviews.values())
      .filter((review) => review.businessId === businessId)
      .sort((a, b) => new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime())
      .slice(0, limit);
  }

  // Review Widget methods
  async getReviewWidget(id: string): Promise<ReviewWidget | undefined> {
    return this.reviewWidgets.get(id);
  }

  async getReviewWidgetsByBusiness(businessId: string): Promise<ReviewWidget[]> {
    return Array.from(this.reviewWidgets.values()).filter(
      (widget) => widget.businessId === businessId
    );
  }

  async createReviewWidget(insertWidget: InsertReviewWidget): Promise<ReviewWidget> {
    const id = randomUUID();
    const widget: ReviewWidget = {
      ...insertWidget,
      id,
      isActive: insertWidget.isActive ?? true,
      displayRating: insertWidget.displayRating ?? 5,
      maxReviews: insertWidget.maxReviews ?? 10,
      sources: insertWidget.sources || null,
      embedCode: insertWidget.embedCode || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.reviewWidgets.set(id, widget);
    return widget;
  }

  async updateReviewWidget(id: string, updates: Partial<ReviewWidget>): Promise<ReviewWidget | undefined> {
    const widget = this.reviewWidgets.get(id);
    if (!widget) return undefined;
    
    const updatedWidget = { ...widget, ...updates, updatedAt: new Date() };
    this.reviewWidgets.set(id, updatedWidget);
    return updatedWidget;
  }

  async deleteReviewWidget(id: string): Promise<boolean> {
    return this.reviewWidgets.delete(id);
  }

  // Review Sync Job methods
  async getReviewSyncJob(id: string): Promise<ReviewSyncJob | undefined> {
    return this.reviewSyncJobs.get(id);
  }

  async getReviewSyncJobs(): Promise<ReviewSyncJob[]> {
    return Array.from(this.reviewSyncJobs.values());
  }

  async getReviewSyncJobsByBusiness(businessId: string): Promise<ReviewSyncJob[]> {
    return Array.from(this.reviewSyncJobs.values()).filter(
      (job) => job.businessId === businessId
    );
  }

  async createReviewSyncJob(insertJob: InsertReviewSyncJob): Promise<ReviewSyncJob> {
    const id = randomUUID();
    const job: ReviewSyncJob = {
      id,
      businessId: insertJob.businessId,
      source: insertJob.source,
      status: insertJob.status ?? 'pending',
      errorMessage: insertJob.errorMessage ?? null,
      reviewsFound: insertJob.reviewsFound ?? null,
      reviewsImported: insertJob.reviewsImported ?? null,
      startedAt: insertJob.startedAt ?? null,
      completedAt: insertJob.completedAt ?? null,
      nextSyncAt: insertJob.nextSyncAt ?? null,
      requestedAt: insertJob.requestedAt ?? null,
      taskDepth: insertJob.taskDepth ?? null,
      maxPollingMinutes: insertJob.maxPollingMinutes ?? null,
      dataforSeoTaskId: insertJob.dataforSeoTaskId ?? null,
      pollingStartedAt: null,
      lastPolledAt: null,
      processedAt: null,
      metadata: insertJob.metadata ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.reviewSyncJobs.set(id, job);
    return job;
  }

  async updateReviewSyncJob(id: string, updates: Partial<ReviewSyncJob>): Promise<ReviewSyncJob | undefined> {
    const job = this.reviewSyncJobs.get(id);
    if (!job) return undefined;
    
    const updatedJob = { ...job, ...updates };
    this.reviewSyncJobs.set(id, updatedJob);
    return updatedJob;
  }

  // Google OAuth Token methods
  async getGoogleOAuthToken(businessId: string): Promise<GoogleOAuthToken | undefined> {
    return this.googleOAuthTokens.get(businessId);
  }

  async createGoogleOAuthToken(insertToken: InsertGoogleOAuthToken): Promise<GoogleOAuthToken> {
    const id = randomUUID();
    const token: GoogleOAuthToken = {
      id,
      businessId: insertToken.businessId,
      accessToken: insertToken.accessToken,
      refreshToken: insertToken.refreshToken || null,
      expiresAt: insertToken.expiresAt,
      accountId: insertToken.accountId || null,
      locationId: insertToken.locationId || null,
      scope: insertToken.scope,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.googleOAuthTokens.set(insertToken.businessId, token);
    return token;
  }

  async updateGoogleOAuthToken(businessId: string, updates: Partial<GoogleOAuthToken>): Promise<GoogleOAuthToken | undefined> {
    const token = this.googleOAuthTokens.get(businessId);
    if (!token) return undefined;
    
    const updatedToken = { ...token, ...updates, updatedAt: new Date() };
    this.googleOAuthTokens.set(businessId, updatedToken);
    return updatedToken;
  }

  async deleteGoogleOAuthToken(businessId: string): Promise<boolean> {
    return this.googleOAuthTokens.delete(businessId);
  }

  // OAuth state management for CSRF protection
  async storeOAuthState(state: string, businessId: string, nonce: string): Promise<void> {
    this.oauthStates.set(state, {
      businessId,
      timestamp: Date.now(),
      nonce
    });
  }

  async verifyAndConsumeOAuthState(state: string): Promise<{ businessId: string; nonce: string } | null> {
    const stateData = this.oauthStates.get(state);
    if (!stateData) return null;

    // Check if state is older than 10 minutes
    if (Date.now() - stateData.timestamp > 10 * 60 * 1000) {
      this.oauthStates.delete(state);
      return null;
    }

    // Consume state (single use)
    this.oauthStates.delete(state);
    return stateData;
  }

  async cleanupExpiredOAuthStates(): Promise<void> {
    const now = Date.now();
    for (const [state, data] of Array.from(this.oauthStates.entries())) {
      if (now - data.timestamp > 10 * 60 * 1000) {
        this.oauthStates.delete(state);
      }
    }
  }
}


export const storage = new DatabaseStorage();
