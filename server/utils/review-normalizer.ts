import { z } from "zod";
import { type InsertExternalReview } from "@shared/schema";

// Zod schema for validating normalized reviews
const normalizedReviewSchema = z.object({
  businessId: z.string().uuid(),
  source: z.string().toLowerCase(),
  sourceReviewId: z.string().min(1),
  reviewerName: z.string().min(1),
  reviewerAvatar: z.string().url().nullable(),
  rating: z.number().int().min(1).max(5),
  reviewText: z.string(),
  reviewDate: z.date().refine(d => !isNaN(d.getTime()), 'Invalid reviewDate'),
  sourceUrl: z.string().url().nullable(),
  isApproved: z.boolean(),
  isPublished: z.boolean(),
  tags: z.array(z.string()).default([]),
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  response: z.string().nullable(),
  responseDate: z.date().nullable(),
  metadata: z.string(),
  lastSyncedAt: z.date(),
  createdAt: z.date(),
  updatedAt: z.date()
});

export type NormalizedReview = z.infer<typeof normalizedReviewSchema>;

interface RawReviewData {
  review_id?: string;
  id?: string;
  profile_name?: string;
  reviewer_name?: string;
  profile_image_url?: string;
  reviewer_image?: { url?: string };
  rating?: number | { value?: number };
  review_text?: string;
  timestamp?: string;
  review_url?: string;
  url?: string;
  owner_answer?: string;
  images?: any[];
  helpful_count?: number;
  [key: string]: any;
}

/**
 * Normalizes raw review data from DataForSEO or internal sources
 * Handles both Google and TripAdvisor formats
 */
export function normalizeReview(
  rawReview: RawReviewData,
  businessId: string,
  source: string
): NormalizedReview {
  // Extract rating value (handle both object and number formats)
  const rating = typeof rawReview.rating === 'object' 
    ? rawReview.rating?.value || 5
    : rawReview.rating || 5;

  // Ensure rating is within valid range
  const normalizedRating = Math.max(1, Math.min(5, Math.floor(rating)));

  // Generate fallback sourceReviewId if missing
  const sourceReviewId = rawReview.review_id || 
                        rawReview.id || 
                        `${rawReview.profile_name || rawReview.reviewer_name}_${rawReview.timestamp}` ||
                        `generated_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  // Parse review date with fallback for invalid dates
  let reviewDate: Date;
  try {
    reviewDate = rawReview.timestamp ? new Date(rawReview.timestamp) : new Date();
    if (isNaN(reviewDate.getTime())) {
      reviewDate = new Date(); // Fallback to current date for invalid timestamps
    }
  } catch {
    reviewDate = new Date(); // Fallback for any parsing errors
  }

  // Determine sentiment based on rating
  const sentiment = normalizedRating >= 4 ? 'positive' : 
                   normalizedRating >= 3 ? 'neutral' : 'negative';

  // Handle reviewer avatar
  const reviewerAvatar = rawReview.profile_image_url || 
                        rawReview.reviewer_image?.url || 
                        null;

  const now = new Date();

  const normalizedReview: NormalizedReview = {
    businessId,
    source: source.toLowerCase(),
    sourceReviewId,
    reviewerName: rawReview.profile_name || rawReview.reviewer_name || 'Anonymous',
    reviewerAvatar: reviewerAvatar && reviewerAvatar.startsWith('http') ? reviewerAvatar : null,
    rating: normalizedRating,
    reviewText: rawReview.review_text || '',
    reviewDate,
    sourceUrl: rawReview.review_url || rawReview.url || null,
    isApproved: true, // Auto-approve imported reviews
    isPublished: true, // Auto-publish imported reviews
    tags: [],
    sentiment: sentiment as 'positive' | 'neutral' | 'negative',
    response: rawReview.owner_answer || null,
    responseDate: rawReview.owner_answer ? now : null,
    metadata: JSON.stringify({
      images: rawReview.images || [],
      helpful_count: rawReview.helpful_count || 0,
      extended_metadata: rawReview
    }),
    lastSyncedAt: now,
    createdAt: now,
    updatedAt: now
  };

  return normalizedReview;
}

/**
 * Validates and normalizes a batch of reviews
 * Returns successful reviews and validation errors
 */
export function validateAndNormalizeReviews(
  rawReviews: RawReviewData[],
  businessId: string,
  source: string
): {
  validReviews: InsertExternalReview[];
  errors: Array<{ index: number; error: string; review: RawReviewData }>;
} {
  const validReviews: InsertExternalReview[] = [];
  const errors: Array<{ index: number; error: string; review: RawReviewData }> = [];

  rawReviews.forEach((rawReview, index) => {
    try {
      const normalized = normalizeReview(rawReview, businessId, source);
      const validated = normalizedReviewSchema.parse(normalized);
      validReviews.push(validated);
    } catch (error) {
      errors.push({
        index,
        error: error instanceof Error ? error.message : 'Unknown validation error',
        review: rawReview
      });
    }
  });

  return { validReviews, errors };
}

/**
 * Processes reviews in chunks to avoid overwhelming the database
 */
export async function processReviewsInChunks<T>(
  items: T[],
  chunkSize: number,
  processor: (chunk: T[]) => Promise<any[]>
): Promise<{
  totalProcessed: number;
  results: any[];
  errors: any[];
}> {
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }

  let totalProcessed = 0;
  const results: any[] = [];
  const errors: any[] = [];

  for (const chunk of chunks) {
    try {
      const chunkResults = await processor(chunk);
      results.push(...chunkResults);
      totalProcessed += chunkResults.length;
    } catch (error) {
      console.error(`Chunk processing failed:`, error);
      errors.push({
        error: error instanceof Error ? error.message : 'Unknown chunk error',
        chunkSize: chunk.length
      });
    }
  }

  return { totalProcessed, results, errors };
}