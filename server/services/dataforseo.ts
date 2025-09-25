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

  async getGoogleReviews(businessId: string, businessName: string, placeId?: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    try {
      // Use the correct Google Maps Reviews endpoint with place_id
      if (placeId) {
        console.log(`Using Google Maps Reviews API for place ID: ${placeId}`);
        try {
          // Use the correct Google My Business Info endpoint with minimal parameters
          const reviewsData = [{
            place_id: placeId,
            language_name: 'English',
            location_name: 'United States'
          }];

          console.log('Calling Google My Business Info API with data:', JSON.stringify(reviewsData, null, 2));
          const reviewsResult = await this.makeRequest('business_data/google/my_business_info/live', reviewsData);
          
          console.log('Maps Reviews API response:', JSON.stringify(reviewsResult, null, 2));
          
          if (!reviewsResult.tasks?.[0]?.result?.[0]?.reviews) {
            console.log('No reviews found with Maps Reviews API, falling back to search method');
          } else {
            const reviews: GoogleReviewResponse[] = reviewsResult.tasks[0].result[0].reviews;
            console.log(`Found ${reviews.length} reviews using Maps Reviews API`);
            
            return reviews.map((review): InsertExternalReview => ({
              businessId: businessId,
              source: 'google',
              sourceReviewId: review.review_id || `google-${Date.now()}-${Math.random()}`,
              reviewerName: review.reviewer_name || 'Anonymous',
              reviewerAvatar: review.reviewer_image || null,
              rating: review.rating || 5,
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment(review.rating || 5),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
        } catch (mapsApiError) {
          console.error('Error with Maps Reviews API:', mapsApiError);
          console.log('Falling back to search method due to Maps API error');
        }
      }

      // Fallback to original search method if no place ID or Maps API fails
      console.log(`Falling back to search method for: ${businessName}`);
      
      // First, search for the business
      const searchData = [{
        keyword: `${businessName} reviews`,
        location_name: location,
        language_name: 'English',
        device: 'desktop',
        os: 'windows'
      }];

      const searchResult = await this.makeRequest('serp/google/organic/live/advanced', searchData);
      
      if (!searchResult.tasks?.[0]?.result?.[0]?.items) {
        return [];
      }

      // Look for Google Business Profile in results
      const businessResult = searchResult.tasks[0].result[0].items.find((item: any) => 
        item.type === 'local_pack' || item.type === 'knowledge_graph'
      );

      if (!businessResult) {
        return [];
      }

      // Get business data with reviews
      const businessDataRequest = [{
        keyword: businessName,
        location_name: location,
        language_name: 'English'
      }];

      const businessData = await this.makeRequest('business_data/google/my_business_info/live', businessDataRequest);
      
      if (!businessData.tasks?.[0]?.result?.[0]?.reviews) {
        return [];
      }

      const reviews: GoogleReviewResponse[] = businessData.tasks[0].result[0].reviews;

      return reviews.map((review): InsertExternalReview => ({
        businessId: businessId,
        source: 'google',
        sourceReviewId: review.review_id || `google-${Date.now()}-${Math.random()}`,
        reviewerName: review.reviewer_name || 'Anonymous',
        reviewerAvatar: review.reviewer_image || null,
        rating: review.rating || 5,
        reviewText: review.review_text || '',
        reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
        sourceUrl: review.source_url || null,
        isApproved: false,
        isPublished: false,
        tags: [],
        sentiment: this.determineSentiment(review.rating || 5),
        response: null,
        responseDate: null,
        metadata: JSON.stringify(review)
      }));

    } catch (error) {
      console.error('Error fetching Google reviews:', error);
      return [];
    }
  }

  async getTripAdvisorReviews(businessId: string, businessName: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    try {
      // Search for TripAdvisor business page
      const searchData = [{
        keyword: `${businessName} tripadvisor reviews`,
        location_name: location,
        language_name: 'English',
        device: 'desktop',
        os: 'windows'
      }];

      const searchResult = await this.makeRequest('serp/google/organic/live/advanced', searchData);
      
      if (!searchResult.tasks?.[0]?.result?.[0]?.items) {
        return [];
      }

      // Find TripAdvisor URL
      const tripAdvisorResult = searchResult.tasks[0].result[0].items.find((item: any) => 
        item.domain && item.domain.includes('tripadvisor')
      );

      if (!tripAdvisorResult?.url) {
        return [];
      }

      // Get TripAdvisor reviews using business data
      const tripAdvisorRequest = [{
        url: tripAdvisorResult.url,
        location_name: location,
        language_name: 'English'
      }];

      const tripAdvisorData = await this.makeRequest('business_data/tripadvisor/reviews/live', tripAdvisorRequest);
      
      if (!tripAdvisorData.tasks?.[0]?.result?.[0]?.reviews) {
        return [];
      }

      const reviews: TripAdvisorReviewResponse[] = tripAdvisorData.tasks[0].result[0].reviews;

      return reviews.map((review): InsertExternalReview => ({
        businessId: businessId,
        source: 'tripadvisor',
        sourceReviewId: review.review_id || `tripadvisor-${Date.now()}-${Math.random()}`,
        reviewerName: review.reviewer_name || 'Anonymous',
        reviewerAvatar: review.reviewer_image || null,
        rating: review.rating || 5,
        reviewText: review.review_text || '',
        reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
        sourceUrl: review.source_url || tripAdvisorResult.url,
        isApproved: false,
        isPublished: false,
        tags: [],
        sentiment: this.determineSentiment(review.rating || 5),
        response: null,
        responseDate: null,
        metadata: JSON.stringify(review)
      }));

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