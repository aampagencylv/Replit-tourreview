import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const businesses = pgTable("businesses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  email: text("email").notNull(),
  serviceTypes: text("service_types").array().default([]), // Business-defined service types
  webhookUrl: text("webhook_url"), // For Zapier integration
  googleReviewUrl: text("google_review_url"), // Google Business Profile review link
  tripadvisorReviewUrl: text("tripadvisor_review_url"), // TripAdvisor review link
  ratingThreshold: integer("rating_threshold").default(4).notNull(), // Minimum rating for public review prompt
  ratingStyle: text("rating_style").default("emoji").notNull(), // "emoji" or "stars" for initial rating choice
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
  customerName: text("customer_name").notNull(),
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

export type Business = typeof businesses.$inferSelect;
export type InsertBusiness = z.infer<typeof insertBusinessSchema>;
export type Campaign = typeof campaigns.$inferSelect;
export type InsertCampaign = z.infer<typeof insertCampaignSchema>;
export type Testimonial = typeof testimonials.$inferSelect;
export type InsertTestimonial = z.infer<typeof insertTestimonialSchema>;
export type ThankYouVideo = typeof thankYouVideos.$inferSelect;
export type InsertThankYouVideo = z.infer<typeof insertThankYouVideoSchema>;
export type Contact = typeof contacts.$inferSelect;
export type InsertContact = z.infer<typeof insertContactSchema>;
export type TestimonialRequest = typeof testimonialRequests.$inferSelect;
export type InsertTestimonialRequest = z.infer<typeof insertTestimonialRequestSchema>;
export type AutomationSchedule = typeof automationSchedules.$inferSelect;
export type InsertAutomationSchedule = z.infer<typeof insertAutomationScheduleSchema>;
