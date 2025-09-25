import type { InsertExternalReview } from '@shared/schema';

interface DataForSEOCredentials {
  username: string;
  password: string;
}

interface GoogleMyBusinessCredentials {
  apiKey: string;
  clientId?: string;
  clientSecret?: string;
}

interface GoogleReviewResponse {
  rating?: number;
  review_text?: string;
  review_datetime?: string;
  reviewer_name?: string;
  reviewer_image?: string;
  review_id?: string;
  source_url?: string;
  response_url?: string;
  can_respond?: boolean;
}

interface TripAdvisorReviewResponse {
  rating?: number;
  review_text?: string;
  review_datetime?: string;
  reviewer_name?: string;
  reviewer_image?: string;
  review_id?: string;
  source_url?: string;
}

export class DataForSEOService {
  private credentials: DataForSEOCredentials;
  private gmbCredentials: GoogleMyBusinessCredentials;

  constructor() {
    this.credentials = {
      username: process.env.DATAFORSEO_USERNAME || '',
      password: process.env.DATAFORSEO_PASSWORD || ''
    };

    this.gmbCredentials = {
      apiKey: process.env.GOOGLE_MY_BUSINESS_API_KEY || process.env.GOOGLE_PLACES_API_KEY || '',
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || ''
    };

    if (!this.credentials.username || !this.credentials.password) {
      console.warn('DataForSEO credentials not found in environment variables');
    }
  }

  private async makeRequest(endpoint: string, data: any): Promise<any> {
    const auth = Buffer.from(`${this.credentials.username}:${this.credentials.password}`).toString('base64');
    
    const response = await fetch(`https://api.dataforseo.com/v3/${endpoint}`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(data)
    });

    if (!response.ok) {
      throw new Error(`DataForSEO API error: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    
    if (result.status_code !== 20000) {
      throw new Error(`DataForSEO error: ${result.status_message}`);
    }

    return result;
  }

  private async makeGetRequest(endpoint: string): Promise<any> {
    const auth = Buffer.from(`${this.credentials.username}:${this.credentials.password}`).toString('base64');
    
    const response = await fetch(`https://api.dataforseo.com/v3/${endpoint}`, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`DataForSEO API error: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    
    if (result.status_code !== 20000) {
      throw new Error(`DataForSEO error: ${result.status_message}`);
    }

    return result;
  }

  async getGoogleReviews(businessId: string, businessName: string, placeId?: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    try {
      console.log(`Fetching Google reviews for: ${businessName} (Place ID: ${placeId})`);
      
      // Step 1: Post a task to get reviews using the correct DataForSEO API
      const taskData = [{
        location_name: location,
        language_name: 'English',
        ...(placeId ? { place_id: placeId } : { keyword: businessName }),
        depth: 100, // Get up to 100 reviews
        sort_by: 'newest'
      }];

      console.log('Posting Google Reviews task with data:', JSON.stringify(taskData, null, 2));
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', taskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('Failed to create Google Reviews task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`Created task ID: ${taskId}, waiting for completion...`);
      
      // Step 2: Wait and retrieve results with proper completion detection
      let attempts = 0;
      const maxAttempts = 24; // Wait up to 2 minutes (24 * 5 seconds)
      
      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
        attempts++;
        
        try {
          console.log(`Attempt ${attempts}: Retrieving task results...`);
          const resultsResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${taskId}`);
          
          const task = resultsResponse.tasks?.[0];
          
          // Check if task is completed (regardless of items count)
          if (task?.status_code === 20000 && task?.result) {
            const reviews: GoogleReviewResponse[] = task.result[0]?.items || [];
            console.log(`Task completed: Retrieved ${reviews.length} Google reviews`);
            
            // Filter out reviews without review_id to ensure proper upserts
            const validReviews = reviews.filter(review => review.review_id);
            
            return validReviews.map((review): InsertExternalReview => ({
              businessId: businessId,
              source: 'google',
              sourceReviewId: review.review_id!, // Now guaranteed to exist
              reviewerName: review.reviewer_name || 'Anonymous',
              reviewerAvatar: review.reviewer_image || null,
              rating: review.rating || 3, // Default to neutral rating instead of positive
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment(review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
          
          // Check for task failure (exclude queue/processing statuses)
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40602) {
            console.log(`Task failed with status ${task.status_code}: ${task.status_message}`);
            return [];
          }
          
          console.log(`Attempt ${attempts}: Task still processing (status: ${task?.status_code || 'pending'}), waiting...`);
        } catch (getError) {
          console.log(`Attempt ${attempts}: Error retrieving results:`, getError);
        }
      }
      
      console.log('Task did not complete within timeout period');
      return [];

    } catch (error) {
      console.error('Error fetching Google reviews:', error);
      return [];
    }
  }

  async getTripAdvisorReviews(businessId: string, businessName: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    try {
      console.log(`Fetching TripAdvisor reviews for: ${businessName}`);
      
      // Step 1: Post a task to get TripAdvisor reviews using the correct DataForSEO API
      const taskData = [{
        location_name: location,
        language_name: 'English',
        keyword: businessName,
        depth: 100,
        sort_by: 'newest'
      }];

      console.log('Posting TripAdvisor Reviews task with data:', JSON.stringify(taskData, null, 2));
      const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', taskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('Failed to create TripAdvisor Reviews task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`Created TripAdvisor task ID: ${taskId}, waiting for completion...`);
      
      // Step 2: Wait and retrieve results with proper completion detection
      let attempts = 0;
      const maxAttempts = 24; // Wait up to 2 minutes
      
      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
        attempts++;
        
        try {
          console.log(`Attempt ${attempts}: Retrieving TripAdvisor task results...`);
          const resultsResponse = await this.makeGetRequest(`business_data/tripadvisor/reviews/task_get/${taskId}`);
          
          const task = resultsResponse.tasks?.[0];
          
          // Check if task is completed (regardless of items count)
          if (task?.status_code === 20000 && task?.result) {
            const reviews: TripAdvisorReviewResponse[] = task.result[0]?.items || [];
            console.log(`TripAdvisor task completed: Retrieved ${reviews.length} reviews`);
            
            // Filter out reviews without review_id to ensure proper upserts
            const validReviews = reviews.filter(review => review.review_id);
            
            return validReviews.map((review): InsertExternalReview => ({
              businessId: businessId,
              source: 'tripadvisor',
              sourceReviewId: review.review_id!, // Now guaranteed to exist
              reviewerName: review.reviewer_name || 'Anonymous',
              reviewerAvatar: review.reviewer_image || null,
              rating: review.rating || 3, // Default to neutral rating instead of positive
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment(review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
          
          // Check for task failure (exclude queue/processing statuses)
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40602) {
            console.log(`TripAdvisor task failed with status ${task.status_code}: ${task.status_message}`);
            return [];
          }
          
          console.log(`Attempt ${attempts}: TripAdvisor task still processing (status: ${task?.status_code || 'pending'}), waiting...`);
        } catch (getError) {
          console.log(`Attempt ${attempts}: Error retrieving TripAdvisor results:`, getError);
        }
      }
      
      console.log('TripAdvisor task did not complete within timeout period');
      return [];

    } catch (error) {
      console.error('Error fetching TripAdvisor reviews:', error);
      return [];
    }
  }

  private determineSentiment(rating: number): string {
    if (rating >= 4) return 'positive';
    if (rating >= 3) return 'neutral';
    return 'negative';
  }

  // Google My Business API integration for response URLs and management
  private async getGoogleMyBusinessResponseUrl(placeId: string, reviewId: string): Promise<string | null> {
    if (!this.gmbCredentials.apiKey) {
      console.warn('Google My Business API key not configured');
      return null;
    }

    try {
      // Use Google My Business API to get response URL
      const response = await fetch(
        `https://mybusiness.googleapis.com/v4/accounts/{accountId}/locations/{locationId}/reviews/${reviewId}?key=${this.gmbCredentials.apiKey}`
      );

      if (response.ok) {
        const reviewData = await response.json();
        return reviewData.reviewReply?.updateTime ? 
          `https://business.google.com/reviews/l/${placeId}` : 
          `https://business.google.com/reviews/l/${placeId}`;
      }
    } catch (error) {
      console.warn('Failed to get Google My Business response URL:', error);
    }

    // Fallback to standard Google Business review URL
    return `https://business.google.com/reviews/l/${placeId}`;
  }

  // Enhanced Google reviews with response URLs
  private async enhanceGoogleReviewsWithResponseUrls(
    reviews: InsertExternalReview[], 
    placeId?: string
  ): Promise<InsertExternalReview[]> {
    if (!placeId) return reviews;

    const enhancedReviews = await Promise.all(
      reviews.map(async (review) => {
        if (review.source === 'google') {
          const responseUrl = await this.getGoogleMyBusinessResponseUrl(placeId, review.sourceReviewId);
          const metadata = JSON.parse(review.metadata || '{}');
          
          return {
            ...review,
            metadata: JSON.stringify({
              ...metadata,
              responseUrl,
              canRespond: true,
              placeId
            })
          };
        }
        return review;
      })
    );

    return enhancedReviews;
  }

  // Lightweight sync - just get review count + 10 recent reviews for dashboard display
  async lightweightSyncBusinessReviews(
    businessId: string, 
    businessName: string, 
    placeId?: string,
    sources: string[] = ['google', 'tripadvisor']
  ): Promise<{
    google: { reviews: InsertExternalReview[]; totalCount: number };
    tripadvisor: { reviews: InsertExternalReview[]; totalCount: number };
    totalReviews: number;
  }> {
    const results = {
      google: { reviews: [] as InsertExternalReview[], totalCount: 0 },
      tripadvisor: { reviews: [] as InsertExternalReview[], totalCount: 0 },
      totalReviews: 0
    };

    if (sources.includes('google')) {
      console.log(`Lightweight Google sync for ${businessName} - getting count + 10 recent reviews`);
      // For now, use existing method and truncate to 10 reviews
      const googleReviews = await this.getGoogleReviews(businessId, businessName, placeId);
      const enhancedReviews = await this.enhanceGoogleReviewsWithResponseUrls(googleReviews.slice(0, 10), placeId);
      results.google = { reviews: enhancedReviews, totalCount: googleReviews.length };
      results.totalReviews += googleReviews.length;
    }

    if (sources.includes('tripadvisor')) {
      console.log(`Lightweight TripAdvisor sync for ${businessName} - getting count + 10 recent reviews`);
      // For now, use existing method and truncate to 10 reviews
      const tripAdvisorReviews = await this.getTripAdvisorReviews(businessId, businessName);
      results.tripadvisor = { reviews: tripAdvisorReviews.slice(0, 10), totalCount: tripAdvisorReviews.length };
      results.totalReviews += tripAdvisorReviews.length;
    }

    console.log(`Lightweight sync complete: ${results.totalReviews} total reviews available, ${results.google.reviews.length + results.tripadvisor.reviews.length} fetched for preview`);
    return results;
  }

  // Comprehensive sync with pagination for background processing
  async comprehensiveSyncBusinessReviews(
    businessId: string, 
    businessName: string, 
    placeId?: string,
    sources: string[] = ['google', 'tripadvisor'],
    previousCounts: { google: number; tripadvisor: number } = { google: 0, tripadvisor: 0 },
    batchSize: number = 50
  ): Promise<{
    google: InsertExternalReview[];
    tripadvisor: InsertExternalReview[];
    totalReviews: number;
    isComplete: boolean;
    nextOffset?: { google: number; tripadvisor: number };
  }> {
    const results = {
      google: [] as InsertExternalReview[],
      tripadvisor: [] as InsertExternalReview[],
      totalReviews: 0,
      isComplete: true,
      nextOffset: undefined as { google: number; tripadvisor: number } | undefined
    };

    console.log(`Starting comprehensive sync for ${businessName} - batch size: ${batchSize}, previous counts: G:${previousCounts.google}, TA:${previousCounts.tripadvisor}`);

    if (sources.includes('google')) {
      console.log(`Comprehensive Google sync for ${businessName} - fetching new reviews beyond ${previousCounts.google}`);
      
      // Get all Google reviews (DataForSEO handles pagination internally)
      const googleReviews = await this.getGoogleReviews(businessId, businessName, placeId);
      
      // Filter to only new reviews beyond previous count (incremental sync)
      const newGoogleReviews = googleReviews.slice(previousCounts.google);
      
      // Enhance with Google My Business response URLs
      const enhancedGoogleReviews = await this.enhanceGoogleReviewsWithResponseUrls(newGoogleReviews, placeId);
      
      results.google = enhancedGoogleReviews;
      results.totalReviews += googleReviews.length; // Total count including existing
    }

    if (sources.includes('tripadvisor')) {
      console.log(`Comprehensive TripAdvisor sync for ${businessName} - fetching new reviews beyond ${previousCounts.tripadvisor}`);
      
      // Get all TripAdvisor reviews  
      const tripAdvisorReviews = await this.getTripAdvisorReviews(businessId, businessName);
      
      // Filter to only new reviews beyond previous count (incremental sync)
      const newTripAdvisorReviews = tripAdvisorReviews.slice(previousCounts.tripadvisor);
      
      results.tripadvisor = newTripAdvisorReviews;
      results.totalReviews += tripAdvisorReviews.length; // Total count including existing
    }

    // For now, assume sync is complete in one batch (DataForSEO handles internal pagination)
    // In production, this would be enhanced with proper batch processing for very large datasets
    results.isComplete = true;
    
    console.log(`Comprehensive sync complete: ${results.google.length + results.tripadvisor.length} new reviews processed, ${results.totalReviews} total reviews available`);
    return results;
  }

  // Legacy method for backward compatibility - now calls lightweight sync
  async syncBusinessReviews(
    businessId: string, 
    businessName: string, 
    placeId?: string,
    sources: string[] = ['google', 'tripadvisor']
  ): Promise<{
    google: InsertExternalReview[];
    tripadvisor: InsertExternalReview[];
    totalReviews: number;
  }> {
    console.log(`Legacy sync method called - using lightweight sync for ${businessName}`);
    const lightweightResults = await this.lightweightSyncBusinessReviews(businessId, businessName, placeId, sources);
    
    return {
      google: lightweightResults.google.reviews,
      tripadvisor: lightweightResults.tripadvisor.reviews,
      totalReviews: lightweightResults.totalReviews
    };
  }

  // Method to post a response to a Google review
  async respondToGoogleReview(
    placeId: string, 
    reviewId: string, 
    responseText: string
  ): Promise<boolean> {
    if (!this.gmbCredentials.apiKey) {
      throw new Error('Google My Business API key required for responding to reviews');
    }

    try {
      const response = await fetch(
        `https://mybusiness.googleapis.com/v4/accounts/{accountId}/locations/{locationId}/reviews/${reviewId}/reply?key=${this.gmbCredentials.apiKey}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.gmbCredentials.apiKey}`
          },
          body: JSON.stringify({
            comment: responseText
          })
        }
      );

      return response.ok;
    } catch (error) {
      console.error('Failed to respond to Google review:', error);
      return false;
    }
  }
}

export const dataForSEOService = new DataForSEOService();