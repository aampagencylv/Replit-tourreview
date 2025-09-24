import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const businesses = pgTable("businesses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  email: text("email").notNull(),
  webhookUrl: text("webhook_url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const campaigns = pgTable("campaigns", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").references(() => businesses.id).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  questions: text("questions").array(),
  webhookUrl: text("webhook_url"),
  isActive: boolean("is_active").default(true).notNull(),
  thankYouVideoUrl: text("thank_you_video_url"),
  googleReviewUrl: text("google_review_url"),
  backgroundVideoUrl: text("background_video_url"),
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

export type Business = typeof businesses.$inferSelect;
export type InsertBusiness = z.infer<typeof insertBusinessSchema>;
export type Campaign = typeof campaigns.$inferSelect;
export type InsertCampaign = z.infer<typeof insertCampaignSchema>;
export type Testimonial = typeof testimonials.$inferSelect;
export type InsertTestimonial = z.infer<typeof insertTestimonialSchema>;
export type ThankYouVideo = typeof thankYouVideos.$inferSelect;
export type InsertThankYouVideo = z.infer<typeof insertThankYouVideoSchema>;
