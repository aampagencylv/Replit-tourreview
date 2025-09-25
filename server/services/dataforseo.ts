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

  // Hybrid review sync - DataForSEO for all reviews + Google My Business for response URLs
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
    const results = {
      google: [] as InsertExternalReview[],
      tripadvisor: [] as InsertExternalReview[],
      totalReviews: 0
    };

    if (sources.includes('google')) {
      console.log(`Syncing Google reviews for ${businessName} using DataForSEO (comprehensive) + Google My Business (response URLs)`);
      
      // Step 1: Get ALL reviews from DataForSEO
      const googleReviews = await this.getGoogleReviews(businessId, businessName, placeId);
      
      // Step 2: Enhance with Google My Business response URLs
      const enhancedGoogleReviews = await this.enhanceGoogleReviewsWithResponseUrls(googleReviews, placeId);
      
      results.google = enhancedGoogleReviews;
      results.totalReviews += results.google.length;
    }

    if (sources.includes('tripadvisor')) {
      console.log(`Syncing TripAdvisor reviews for ${businessName} using DataForSEO`);
      const tripAdvisorReviews = await this.getTripAdvisorReviews(businessId, businessName);
      results.tripadvisor = tripAdvisorReviews;
      results.totalReviews += results.tripadvisor.length;
    }

    console.log(`Hybrid sync complete: ${results.totalReviews} total reviews found`);
    return results;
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