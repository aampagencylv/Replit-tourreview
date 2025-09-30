import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, boolean, integer, uniqueIndex, index, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// User accounts table - supports both password and OAuth authentication
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").unique(), // Made nullable for OAuth users who might not have email
  passwordHash: text("password_hash"), // Made nullable for OAuth users
  firstName: text("first_name"),
  lastName: text("last_name"),
  profileImageUrl: varchar("profile_image_url"), // For OAuth profile pictures
  authProvider: text("auth_provider").default("password"), // 'password', 'replit', etc.
  externalUserId: text("external_user_id"), // For OAuth provider user IDs
  isEmailVerified: boolean("is_email_verified").default(false).notNull(),
  emailVerificationToken: text("email_verification_token"),
  resetPasswordToken: text("reset_password_token"),
  resetPasswordExpires: timestamp("reset_password_expires"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  emailIndex: uniqueIndex("users_email_idx").on(table.email),
  externalUserIndex: uniqueIndex("users_external_user_idx").on(table.externalUserId, table.authProvider),
}));

// Session storage table (reusing existing user_sessions table for compatibility)
export const sessions = pgTable(
  "user_sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

export const businesses = pgTable("businesses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id).notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  serviceTypes: text("service_types").array().default([]), // Business-defined service types
  webhookUrl: text("webhook_url"), // For Zapier integration
  googleReviewUrl: text("google_review_url"), // Google Business Profile review link
  tripadvisorReviewUrl: text("tripadvisor_review_url"), // TripAdvisor review link
  ratingThreshold: integer("rating_threshold").default(4).notNull(), // Minimum rating for public review prompt
  ratingStyle: text("rating_style").default("emoji").notNull(), // "emoji" or "stars" for initial rating choice
  // Review count tracking for two-stage polling strategy
  placeId: text("place_id"), // Google Places ID for enhanced integration
  googleReviewCount: integer("google_review_count").default(0).notNull(), // Total Google reviews
  tripadvisorReviewCount: integer("tripadvisor_review_count").default(0).notNull(), // Total TripAdvisor reviews
  lastSyncDate: timestamp("last_sync_date"), // Last time reviews were synced
  lastGoogleSyncCount: integer("last_google_sync_count").default(0).notNull(), // Previous sync count for incremental updates
  lastTripAdvisorSyncCount: integer("last_tripadvisor_sync_count").default(0).notNull(), // Previous sync count for incremental updates
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const campaigns = pgTable("campaigns", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  serviceType: text("service_type").notNull(), // Any service type - user-defined
  requestVideoUrl: text("request_video_url").notNull(), // Business owner's video request
  logoUrl: text("logo_url"), // Business logo for video overlay
  isActive: boolean("is_active").default(true).notNull(),
  thankYouVideoUrl: text("thank_you_video_url"), // Post-submission thank you video
  responseCount: integer("response_count").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const testimonials = pgTable("testimonials", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").references(() => campaigns.id).notNull(),
  customerName: text("customer_name"),
  customerEmail: text("customer_email"),
  type: text("type").notNull(), // "video" or "text"
  videoUrl: text("video_url"), // Optional for text testimonials
  testimonialText: text("testimonial_text"), // For text testimonials
  rating: integer("rating"), // 1-5 stars for text testimonials
  transcript: text("transcript"),
  duration: integer("duration"),
  fileSize: integer("file_size"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const thankYouVideos = pgTable("thank_you_videos", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  title: text("title").notNull(),
  videoUrl: text("video_url").notNull(),
  duration: integer("duration"),
  fileSize: integer("file_size"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const contacts = pgTable("contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  campaignId: varchar("campaign_id").references(() => campaigns.id), // Link contact to specific campaign
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  product: text("product"), // Product booked/bought  
  serviceType: text("service_type"), // Which service this contact received
  activityDate: timestamp("activity_date"), // Date of activity
  purchaseDate: timestamp("purchase_date"), // Date of purchase
  tags: text("tags").array().default([]),
  notes: text("notes"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const testimonialRequests = pgTable("testimonial_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  campaignId: varchar("campaign_id").references(() => campaigns.id).notNull(),
  contactId: varchar("contact_id").references(() => contacts.id).notNull(),
  method: text("method").notNull(), // "email" or "sms"
  status: text("status").notNull().default("pending"), // "pending", "sent", "opened", "responded", "failed"
  sentAt: timestamp("sent_at"),
  openedAt: timestamp("opened_at"),
  respondedAt: timestamp("responded_at"),
  errorMessage: text("error_message"),
  testimonialId: varchar("testimonial_id").references(() => testimonials.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const automationSchedules = pgTable("automation_schedules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  campaignId: varchar("campaign_id").references(() => campaigns.id).notNull(),
  name: text("name").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  triggerType: text("trigger_type").notNull(), // "immediate", "delayed", "recurring"
  delayHours: integer("delay_hours").default(0), // For delayed triggers
  methods: text("methods").array().notNull(), // ["email", "sms"]
  contactTags: text("contact_tags").array().default([]), // Filter by contact tags
  emailTemplate: text("email_template"),
  smsTemplate: text("sms_template"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// External reviews from Google, TripAdvisor via DataForSEO
export const externalReviews = pgTable("external_reviews", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  source: text("source").notNull(), // "google", "tripadvisor", "yelp", etc.
  sourceReviewId: text("source_review_id").notNull(), // Original review ID from platform
  reviewerName: text("reviewer_name").notNull(),
  reviewerAvatar: text("reviewer_avatar"), // Profile image URL
  rating: integer("rating").notNull(), // 1-5 stars
  reviewText: text("review_text").notNull(),
  reviewDate: timestamp("review_date").notNull(), // When review was posted
  sourceUrl: text("source_url"), // Link to original review
  isApproved: boolean("is_approved").default(false).notNull(), // Manual approval
  isPublished: boolean("is_published").default(false).notNull(), // Show on website
  tags: text("tags").array().default([]), // Custom tags for categorization
  sentiment: text("sentiment"), // "positive", "negative", "neutral"
  response: text("response"), // Business response to review
  responseDate: timestamp("response_date"), // When business responded
  metadata: text("metadata"), // JSON string for additional data
  lastSyncedAt: timestamp("last_synced_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  // Unique constraint to prevent duplicate reviews from same source
  businessSourceReview: uniqueIndex("business_source_review_unique").on(table.businessId, table.source, table.sourceReviewId),
  // Performance indexes for scalability (non-unique)
  businessSourceIndex: index("business_source_idx").on(table.businessId, table.source),
  businessDateIndex: index("business_date_idx").on(table.businessId, table.reviewDate),
  sourceIndex: index("source_idx").on(table.source),
}));

// Review widgets for embedding on websites
export const reviewWidgets = pgTable("review_widgets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  name: text("name").notNull(),
  widgetType: text("widget_type").notNull(), // "carousel", "grid", "list", "single"
  settings: text("settings").notNull(), // JSON string with display settings
  displayRating: integer("display_rating").default(3).notNull(), // Min rating to show
  maxReviews: integer("max_reviews").default(10).notNull(),
  sources: text("sources").array().default(["google", "tripadvisor"]), // Which sources to include
  isActive: boolean("is_active").default(true).notNull(),
  embedCode: text("embed_code"), // Generated HTML/JS embed code
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Review sync jobs for tracking DataForSEO imports
export const reviewSyncJobs = pgTable("review_sync_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  source: text("source").notNull(), // "google", "tripadvisor"
  status: text("status").notNull().default("pending"), // "pending", "running", "completed", "failed", "queued_timeout"
  reviewsFound: integer("reviews_found").default(0),
  reviewsImported: integer("reviews_imported").default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  nextSyncAt: timestamp("next_sync_at"), // For automatic syncing
  requestedAt: timestamp("requested_at"), // When sync was requested  
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  // Async job tracking fields for DataForSEO integration
  dataforSeoTaskId: varchar("dataforseo_task_id"), // Track external DataForSEO task ID
  taskDepth: integer("task_depth").default(50), // Track depth of DataForSEO request
  pollingStartedAt: timestamp("polling_started_at"), // When polling began
  maxPollingMinutes: integer("max_polling_minutes").default(45), // Time budget instead of attempt count
  lastPolledAt: timestamp("last_polled_at"), // Last polling attempt timestamp
  processedAt: timestamp("processed_at"), // When webhook/task was processed (idempotency)
  metadata: text("metadata"), // JSON string for TripAdvisor chunked tracking and other metadata
}, (table) => ({
  // Unique constraint to prevent duplicate task processing
  sourceTaskUnique: uniqueIndex("source_task_unique").on(table.source, table.dataforSeoTaskId),
  // Performance indexes for scalability (non-unique)
  businessStatusIndex: index("business_status_idx").on(table.businessId, table.status),
  statusIndex: index("status_idx").on(table.status),
}));

// Google OAuth tokens storage for businesses
export const googleOAuthTokens = pgTable("google_oauth_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at").notNull(),
  accountId: text("account_id"), // Google Business account ID
  locationId: text("location_id"), // Google Business location ID
  scope: text("scope").notNull(), // OAuth scopes granted
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertBusinessSchema = createInsertSchema(businesses).omit({
  id: true,
  createdAt: true,
});

export const insertCampaignSchema = createInsertSchema(campaigns).omit({
  id: true,
  responseCount: true,
  createdAt: true,
});

export const insertTestimonialSchema = createInsertSchema(testimonials).omit({
  id: true,
  createdAt: true,
});

export const insertThankYouVideoSchema = createInsertSchema(thankYouVideos).omit({
  id: true,
  createdAt: true,
});

export const insertContactSchema = createInsertSchema(contacts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  // Accept ISO date strings and transform to Date objects
  activityDate: z.string().optional().transform((val) => val ? new Date(val) : undefined),
  purchaseDate: z.string().optional().transform((val) => val ? new Date(val) : undefined),
});

export const insertTestimonialRequestSchema = createInsertSchema(testimonialRequests).omit({
  id: true,
  createdAt: true,
});

export const insertAutomationScheduleSchema = createInsertSchema(automationSchedules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertExternalReviewSchema = createInsertSchema(externalReviews).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastSyncedAt: true,
});

export const insertReviewWidgetSchema = createInsertSchema(reviewWidgets).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertReviewSyncJobSchema = createInsertSchema(reviewSyncJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  pollingStartedAt: true,
  lastPolledAt: true,
  processedAt: true
});

export const insertGoogleOAuthTokenSchema = createInsertSchema(googleOAuthTokens).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  passwordHash: true,
  isEmailVerified: true,
  emailVerificationToken: true,
  resetPasswordToken: true,
  resetPasswordExpires: true,
  lastLoginAt: true,
}).extend({
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const loginUserSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type LoginUser = z.infer<typeof loginUserSchema>;
export type Business = typeof businesses.$inferSelect;
export type InsertBusiness = z.infer<typeof insertBusinessSchema>;
export type Campaign = typeof campaigns.$inferSelect;
export type InsertCampaign = z.infer<typeof insertCampaignSchema>;
export type Testimonial = typeof testimonials.$inferSelect;
export type InsertTestimonial = z.infer<typeof insertTestimonialSchema>;
export type ExternalReview = typeof externalReviews.$inferSelect;
export type InsertExternalReview = z.infer<typeof insertExternalReviewSchema>;
export type ReviewWidget = typeof reviewWidgets.$inferSelect;
export type InsertReviewWidget = z.infer<typeof insertReviewWidgetSchema>;
export type ReviewSyncJob = typeof reviewSyncJobs.$inferSelect;
export type InsertReviewSyncJob = z.infer<typeof insertReviewSyncJobSchema>;
export type ThankYouVideo = typeof thankYouVideos.$inferSelect;
export type InsertThankYouVideo = z.infer<typeof insertThankYouVideoSchema>;
export type Contact = typeof contacts.$inferSelect;
export type InsertContact = z.infer<typeof insertContactSchema>;
export type TestimonialRequest = typeof testimonialRequests.$inferSelect;
export type InsertTestimonialRequest = z.infer<typeof insertTestimonialRequestSchema>;
export type AutomationSchedule = typeof automationSchedules.$inferSelect;
export type InsertAutomationSchedule = z.infer<typeof insertAutomationScheduleSchema>;
export type GoogleOAuthToken = typeof googleOAuthTokens.$inferSelect;
export type InsertGoogleOAuthToken = z.infer<typeof insertGoogleOAuthTokenSchema>;
