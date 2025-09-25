import type { InsertExternalReview } from '@shared/schema';

interface DataForSEOCredentials {
  username: string;
  password: string;
}

interface GoogleReviewResponse {
  rating?: number;
  review_text?: string;
  review_datetime?: string;
  reviewer_name?: string;
  reviewer_image?: string;
  review_id?: string;
  source_url?: string;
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

  constructor() {
    this.credentials = {
      username: process.env.DATAFORSEO_USERNAME || '',
      password: process.env.DATAFORSEO_PASSWORD || ''
    };

    if (!this.credentials.username || !this.credentials.password) {
      throw new Error('DataForSEO credentials not found in environment variables');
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

  async getGoogleReviews(businessName: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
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
        businessId: '', // This will be set by the caller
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

  async getTripAdvisorReviews(businessName: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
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
        businessId: '', // This will be set by the caller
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

  async syncBusinessReviews(businessId: string, businessName: string, sources: string[] = ['google', 'tripadvisor']): Promise<{
    google: InsertExternalReview[];
    tripadvisor: InsertExternalReview[];
  }> {
    const results = {
      google: [] as InsertExternalReview[],
      tripadvisor: [] as InsertExternalReview[]
    };

    if (sources.includes('google')) {
      const googleReviews = await this.getGoogleReviews(businessName);
      results.google = googleReviews.map(review => ({ ...review, businessId }));
    }

    if (sources.includes('tripadvisor')) {
      const tripAdvisorReviews = await this.getTripAdvisorReviews(businessName);
      results.tripadvisor = tripAdvisorReviews.map(review => ({ ...review, businessId }));
    }

    return results;
  }
}

export const dataForSEOService = new DataForSEOService();