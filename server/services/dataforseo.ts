import type { InsertExternalReview } from '@shared/schema';
import { googlePlacesService } from './google-places';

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

  // Quick initial pull: Get 10 reviews + total count for immediate dashboard update
  async getGoogleReviewsQuick(businessId: string, businessName: string, placeId?: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    return this.getGoogleReviewsBatch(businessId, businessName, placeId, location, 10);
  }

  // DataForSEO COST-OPTIMIZED: Always use multiples of 10 (billing units)
  async getGoogleReviewsBatch(businessId: string, businessName: string, placeId?: string, location: string = 'United States', depth: number = 50): Promise<InsertExternalReview[]> {
    try {
      console.log(`💰 DataForSEO COST-OPTIMIZED: ${depth} reviews (${depth/10} billing units) - ${businessName}`);
      
      // DataForSEO Official Format: place_id + location_name + language_name + depth + sort_by
      const reviewsTaskData = [{
        place_id: placeId,
        location_name: "Las Vegas,Nevada,United States", // DataForSEO format: "City,State,Country"
        language_name: "English",
        depth: depth, // Multiples of 10 for billing
        sort_by: "newest" // DataForSEO recommended sort
      }];

      console.log(`🚀 DataForSEO BATCH: depth=${depth} (optimized for multi-business platform)`, JSON.stringify(reviewsTaskData, null, 2));
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', reviewsTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('Failed to create Google Reviews task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`🎯 DataForSEO Task Created: ${taskId}, polling for ALL ${depth} reviews...`);
      
      // DataForSEO guidance: larger depth needs more time, use postback for production
      const maxAttempts = depth <= 50 ? 20 : 40; // Up to 8 minutes for large calls
      let waitTime = 3000; // Start with 3 seconds for faster batches
      
      for (let attempts = 1; attempts <= maxAttempts; attempts++) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
        
        try {
          console.log(`Attempt ${attempts}: Retrieving task results...`);
          const resultsResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${taskId}`);
          
          const task = resultsResponse.tasks?.[0];
          
          // Check if task is completed successfully
          if (task?.status_code === 20000 && task?.result) {
            const reviews: GoogleReviewResponse[] = task.result[0]?.items || [];
            console.log(`🎉 DataForSEO SUCCESS: Retrieved ${reviews.length}/${depth} Google reviews for ${businessName}`);
            
            // DataForSEO guidance: filter and dedupe by review_id
            const validReviews = reviews.filter(review => review.review_id);
            
            return validReviews.map((review): InsertExternalReview => ({
              businessId: businessId,
              source: 'google',
              sourceReviewId: review.review_id!,
              reviewerName: review.reviewer_name || 'Anonymous',
              reviewerAvatar: review.reviewer_image || null,
              rating: (review.rating as any)?.value || review.rating || 3,
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment((review.rating as any)?.value || review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
          
          // DataForSEO guidance: 40601 (Task Handed) and 40602 (Task In Queue) are RETRIABLE, not failures
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40601 && task.status_code !== 40602) {
            console.log(`❌ Task failed with status ${task.status_code}: ${task.status_message}`);
            return [];
          }
          
          // DataForSEO status meanings: 40601 = Task Handed, 40602 = In Queue (both retriable)
          const statusMsg = task?.status_code === 40601 ? 'Task Handed' : task?.status_code === 40602 ? 'In Queue' : 'pending';
          console.log(`⏳ Retriable status ${task?.status_code}: ${statusMsg}, waiting ${waitTime/1000}s...`);
          
          // Gradual backoff for smaller batches
          if (attempts > 5) {
            waitTime = Math.min(waitTime * 1.2, 8000); // Cap at 8 seconds for batches
          }
          
        } catch (getError) {
          console.log(`❌ Attempt ${attempts}: Error retrieving results:`, getError);
          waitTime = Math.min(waitTime * 1.5, 10000);
        }
      }
      
      console.log(`⏰ DataForSEO timeout after ${maxAttempts} attempts for depth ${depth} (consider postback_url for large calls)`);
      return [];

    } catch (error) {
      console.error(`💥 DataForSEO API error (depth ${depth}):`, error);
      return [];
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
    
    // Accept both 20000 (success) and 20100 (created) for task_post operations
    if (result.status_code !== 20000 && result.status_code !== 20100) {
      throw new Error(`DataForSEO error: ${result.status_code} - ${result.status_message}`);
    }

    return result;
  }

  async makeGetRequest(endpoint: string): Promise<any> {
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
    
    // GET requests should only succeed with 20000
    if (result.status_code !== 20000) {
      console.log(`DataForSEO GET error details:`, JSON.stringify(result, null, 2));
      throw new Error(`DataForSEO error: ${result.status_code} - ${result.status_message}`);
    }

    return result;
  }

  // Legacy method - now uses quick approach for immediate results
  async getGoogleReviews(businessId: string, businessName: string, placeId?: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    // Use the quick method for immediate results
    return this.getGoogleReviewsQuick(businessId, businessName, placeId, location);
  }

  // Two-step comprehensive sync: Quick first, then background batching
  async comprehensiveGoogleReviewSync(businessId: string, businessName: string, placeId?: string, location: string = 'United States'): Promise<{
    quickReviews: InsertExternalReview[];
    batchProcessingStarted: boolean;
    estimatedTotal: number;
  }> {
    try {
      console.log(`🚀 Starting comprehensive Google review sync for: ${businessName}`);
      
      // Step 1: Quick pull for immediate dashboard update
      console.log(`📊 Step 1: Fetching quick reviews (10) for immediate dashboard update...`);
      const quickReviews = await this.getGoogleReviewsQuick(businessId, businessName, placeId, location);
      console.log(`✅ Quick sync completed: ${quickReviews.length} reviews retrieved`);
      
      // Step 2: Estimate total and start background batch processing
      const estimatedTotal = 350; // Vegas Jeep Tours estimate - could be retrieved from API metadata
      console.log(`📈 Estimated total reviews: ${estimatedTotal}`);
      
      // Start background batch processing (async - don't wait)
      setImmediate(() => {
        this.backgroundBatchProcess(businessId, businessName, placeId, location, quickReviews.length, estimatedTotal);
      });
      
      return {
        quickReviews,
        batchProcessingStarted: true,
        estimatedTotal
      };
      
    } catch (error) {
      console.error(`💥 Error in comprehensive Google review sync:`, error);
      return {
        quickReviews: [],
        batchProcessingStarted: false,
        estimatedTotal: 0
      };
    }
  }

  // Background batch processing - runs in chunks of 20
  private async backgroundBatchProcess(
    businessId: string, 
    businessName: string, 
    placeId?: string, 
    location: string = 'United States',
    alreadyProcessed: number = 0,
    estimatedTotal: number = 350
  ): Promise<void> {
    try {
      console.log(`🔄 Starting background batch processing for ${businessName}`);
      console.log(`📊 Already processed: ${alreadyProcessed}, Estimated total: ${estimatedTotal}`);
      
      const batchSize = 50; // Cost-optimized: 5 billing units per batch
      const remainingToProcess = Math.max(0, estimatedTotal - alreadyProcessed);
      const numberOfBatches = Math.ceil(remainingToProcess / batchSize);
      
      console.log(`📦 Planning ${numberOfBatches} batches of ${batchSize} reviews each`);
      
      for (let batchNumber = 1; batchNumber <= numberOfBatches; batchNumber++) {
        try {
          console.log(`\n🔸 Processing batch ${batchNumber}/${numberOfBatches}...`);
          
          const batchReviews = await this.getGoogleReviewsBatch(businessId, businessName, placeId, location, batchSize);
          console.log(`✅ Batch ${batchNumber} completed: ${batchReviews.length} reviews`);
          
          // CRITICAL FIX: Actually save reviews to database!
          if (batchReviews.length > 0) {
            const { storage } = await import('../storage');
            await storage.bulkCreateExternalReviews(batchReviews);
            console.log(`💾 Saved ${batchReviews.length} reviews to database`);
          }
          
          // Small delay between batches to be respectful to APIs
          if (batchNumber < numberOfBatches) {
            console.log(`⏳ Waiting 10 seconds before next batch...`);
            await new Promise(resolve => setTimeout(resolve, 10000));
          }
          
        } catch (batchError) {
          console.error(`❌ Error in batch ${batchNumber}:`, batchError);
          // Continue with next batch even if one fails
        }
      }
      
      console.log(`🎉 Background batch processing completed for ${businessName}!`);
      
    } catch (error) {
      console.error(`💥 Error in background batch processing:`, error);
    }
  }

  async getTripAdvisorReviews(businessId: string, businessName: string, location: string = 'United States'): Promise<InsertExternalReview[]> {
    try {
      console.log(`Fetching TripAdvisor reviews for: ${businessName}`);
      
      // Use task-based approach with correct DataForSEO parameters
      const taskData = [{
        location_name: location,

        keyword: businessName,
        depth: 100,

      }];

      console.log('Posting TripAdvisor Reviews task with data:', JSON.stringify(taskData, null, 2));
      const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', taskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('Failed to create TripAdvisor Reviews task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`Created TripAdvisor task ID: ${taskId}, waiting for completion...`);
      
      // Extended polling with exponential backoff for TripAdvisor review tasks
      let attempts = 0;
      const maxAttempts = 60; // Wait up to 5 minutes
      let waitTime = 5000; // Start with 5 seconds
      
      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
        attempts++;
        
        try {
          console.log(`Attempt ${attempts}: Retrieving TripAdvisor task results...`);
          const resultsResponse = await this.makeGetRequest(`business_data/tripadvisor/reviews/task_get/${taskId}`);
          
          const task = resultsResponse.tasks?.[0];
          
          // Check if task is completed successfully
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
              rating: (review.rating as any)?.value || review.rating || 3, // Default to neutral rating instead of positive
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment((review.rating as any)?.value || review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
          
          // Check for task failure (excluding processing status 40602)
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40602) {
            console.log(`TripAdvisor task failed with status ${task.status_code}: ${task.status_message}`);
            return [];
          }
          
          console.log(`Attempt ${attempts}: TripAdvisor task still processing (status: ${task?.status_code || 'pending'}), waiting ${waitTime/1000}s...`);
          
          // Exponential backoff: increase wait time gradually
          if (attempts > 10) {
            waitTime = Math.min(waitTime * 1.2, 15000); // Cap at 15 seconds
          }
          
        } catch (getError) {
          console.log(`Attempt ${attempts}: Error retrieving TripAdvisor results:`, getError);
          
          // Increase wait time on errors
          waitTime = Math.min(waitTime * 1.5, 20000);
        }
      }
      
      console.log('TripAdvisor task did not complete within 5-minute timeout period');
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

  // METADATA DISCOVERY: Get total review count from Google Places or DataForSEO business info
  private async getBusinessReviewCount(
    businessName: string,
    placeId?: string,
    location: string = 'United States'
  ): Promise<number | null> {
    try {
      // Strategy 1: Try Google Places Details first (free, reliable)
      if (placeId) {
        console.log(`🔍 Metadata Discovery: Checking Google Places for review count (Place ID: ${placeId})`);
        try {
          const placeDetails = await googlePlacesService.getPlaceDetails(placeId);
          if (placeDetails?.totalReviews && placeDetails.totalReviews > 0) {
            console.log(`✅ Google Places: Found ${placeDetails.totalReviews} reviews`);
            return placeDetails.totalReviews;
          }
        } catch (error) {
          console.log(`⚠️ Google Places failed, trying DataForSEO business info:`, error);
        }
      }

      // Strategy 2: Fallback to DataForSEO business info (small cost)
      console.log(`🔍 Metadata Discovery: Checking DataForSEO business info for review count`);
      try {
        const businessInfoData = [{
          location_name: location,
  
          ...(placeId ? { place_id: placeId } : { keyword: businessName })
        }];

        const taskResponse = await this.makeRequest('business_data/google/maps/business_info/task_post', businessInfoData);
        
        if (taskResponse.tasks?.[0]?.id) {
          const taskId = taskResponse.tasks[0].id;
          
          // Simple polling for business info (usually faster than reviews)
          for (let attempts = 1; attempts <= 10; attempts++) {
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            const resultsResponse = await this.makeGetRequest(`business_data/google/maps/business_info/task_get/${taskId}`);
            const task = resultsResponse.tasks?.[0];
            
            if (task?.status_code === 20000 && task?.result?.[0]?.items?.[0]) {
              const businessInfo = task.result[0].items[0];
              const reviewCount = businessInfo.user_ratings_total || businessInfo.reviews_count || 0;
              
              if (reviewCount > 0) {
                console.log(`✅ DataForSEO Business Info: Found ${reviewCount} reviews`);
                return reviewCount;
              }
            }
          }
        }
      } catch (error) {
        console.log(`⚠️ DataForSEO business info failed:`, error);
      }

      console.log(`❌ Metadata Discovery: Could not determine review count`);
      return null;
      
    } catch (error) {
      console.error(`💥 Error in metadata discovery:`, error);
      return null;
    }
  }

  // WEBHOOK-BASED CHUNKING: DataForSEO recommended approach for large review imports
  private calculateReviewChunks(totalReviews: number, maxChunkSize: number = 2000): Array<{ chunkIndex: number, depth: number }> {
    const chunks: Array<{ chunkIndex: number, depth: number }> = [];
    
    if (totalReviews <= 0) return chunks;
    
    // DataForSEO recommendation: Use 2000-review chunks for large businesses
    let remaining = totalReviews;
    let chunkIndex = 0;
    
    while (remaining > 0) {
      const depth = Math.min(maxChunkSize, remaining, 4490); // DataForSEO max depth = 4490
      chunks.push({ chunkIndex, depth });
      remaining -= depth;
      chunkIndex++;
    }
    
    return chunks;
  }

  // EXACT DATAFORSEO METHOD: Official probe + pull as per their documentation
  async createGoogleReviewsTaskDataForSEOOfficial(
    businessId: string, 
    businessName: string, 
    placeId?: string
  ): Promise<{ taskId: string; source: 'google' }> {
    try {
      console.log(`📊 EXACT DATAFORSEO METHOD: Following their official docs exactly`);
      
      if (!placeId) {
        throw new Error('place_id is required for DataForSEO probe + pull method');
      }
      
      // Step 1: PROBE (exactly as DataForSEO docs specify)
      console.log(`🔍 Step 1: Probe with depth=10, sort_by="newest"`);
      
      const probePayload = [{
        "place_id": placeId,
        "location_name": "Las Vegas,Nevada,United States",
        "language_name": "English", 
        "depth": 10,
        "sort_by": "newest"
      }];
      
      console.log(`📋 Probe payload:`, JSON.stringify(probePayload, null, 2));
      
      const probeResponse = await this.makeRequest('business_data/google/reviews/task_post', probePayload);
      
      if (!probeResponse.tasks || probeResponse.tasks.length === 0) {
        throw new Error('Failed to create DataForSEO probe task');
      }
      
      const probeTask = probeResponse.tasks[0];
      console.log(`✅ Probe task submitted: ${probeTask.id} (status: ${probeTask.status_code})`);
      
      if (probeTask.status_code !== 20100) {
        console.log(`❌ DataForSEO probe failed with status ${probeTask.status_code}: ${probeTask.status_message}`);
        console.log(`📋 Failed payload for DataForSEO support:`, JSON.stringify(probePayload, null, 2));
        throw new Error(`DataForSEO probe failed: ${probeTask.status_code} - ${probeTask.status_message}`);
      }
      
      // Step 2: Poll probe task (exactly as DataForSEO docs specify)
      console.log(`⏳ Step 2: Polling probe task for results...`);
      
      let totalReviews = 0;
      let probeItems: any[] = [];
      
      for (let attempts = 1; attempts <= 10; attempts++) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        const resultResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${probeTask.id}`);
        const task = resultResponse.tasks?.[0];
        
        if (task?.status_code === 20000 && task?.result) {
          const result = task.result[0];
          totalReviews = result?.reviews_count || 0;
          probeItems = result?.items || [];
          console.log(`✅ Probe complete: ${totalReviews} total reviews, ${probeItems.length} in probe`);
          break;
        }
        
        if (task?.status_code && ![20000, 40601, 40602].includes(task.status_code)) {
          console.log(`❌ Probe polling failed: ${task.status_code} - ${task.status_message}`);
          break;
        }
        
        console.log(`⏳ Probe polling attempt ${attempts}/10, status: ${task?.status_code || 'unknown'}`);
      }
      
      if (totalReviews === 0) {
        console.log(`❌ Probe failed to discover review count`);
        return { taskId: probeTask.id, source: 'google' };
      }
      
      // Step 3: Check if full pull needed (exactly as DataForSEO docs specify)
      console.log(`📊 Step 3: Deciding if full pull needed...`);
      
      const existingReviews = await storage.getExternalReviews(businessId, 'google');
      const savedReviewIds = new Set(existingReviews.map(r => r.sourceReviewId));
      const probeReviewIds = new Set(probeItems.map(item => item.review_id).filter(Boolean));
      
      console.log(`📈 Analysis: ${totalReviews} total, ${savedReviewIds.size} stored, ${probeReviewIds.size} in probe`);
      
      // Check for new reviews
      const newProbeReviews = Array.from(probeReviewIds).filter(id => !savedReviewIds.has(id));
      console.log(`🆕 New review IDs detected: ${newProbeReviews.length}`);
      
      if (totalReviews <= savedReviewIds.size && newProbeReviews.length === 0) {
        console.log(`✅ No full pull needed - no new reviews detected`);
        return { taskId: probeTask.id, source: 'google' };
      }
      
      // Step 4: Full pull (exactly as DataForSEO docs specify)
      console.log(`🚀 Step 4: Full pull needed - creating full task...`);
      
      // Round depth to nearest 10 for billing (DataForSEO requirement)
      const depth = Math.ceil(totalReviews / 10) * 10;
      console.log(`📊 Calculated depth: ${totalReviews} → ${depth} (rounded to nearest 10)`);
      
      const fullPayload = [{
        "place_id": placeId,
        "location_name": "Las Vegas,Nevada,United States",
        "language_name": "English",
        "depth": depth,
        "sort_by": "newest"
      }];
      
      console.log(`📋 Full payload:`, JSON.stringify(fullPayload, null, 2));
      
      const fullResponse = await this.makeRequest('business_data/google/reviews/task_post', fullPayload);
      
      if (!fullResponse.tasks || fullResponse.tasks.length === 0) {
        throw new Error('Failed to create DataForSEO full task');
      }
      
      const fullTask = fullResponse.tasks[0];
      console.log(`✅ Full task submitted: ${fullTask.id} (status: ${fullTask.status_code})`);
      
      if (fullTask.status_code !== 20100) {
        console.log(`❌ DataForSEO full task failed with status ${fullTask.status_code}: ${fullTask.status_message}`);
        console.log(`📋 Failed payload for DataForSEO support:`, JSON.stringify(fullPayload, null, 2));
        throw new Error(`DataForSEO full task failed: ${fullTask.status_code} - ${fullTask.status_message}`);
      }
      
      console.log(`🎉 EXACT DATAFORSEO METHOD COMPLETE: Task ${fullTask.id} will fetch ${depth} reviews`);
      return { taskId: fullTask.id, source: 'google' };
      
    } catch (error) {
      console.error(`💥 Error in exact DataForSEO method:`, error);
      throw error;
    }
  }
      
      for (let attempts = 1; attempts <= 15; attempts++) {
        await new Promise(resolve => setTimeout(resolve, 3000)); // 3s intervals
        
        try {
          const resultsResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${probeTask.id}`);
          const task = resultsResponse.tasks?.[0];
          
          if (task?.status_code === 20000 && task?.result) {
            const result = task.result[0];
            reviewsCount = result?.reviews_count || 0;
            console.log(`✅ Probe discovered ${reviewsCount} total reviews`);
            break;
          }
          
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40601 && task.status_code !== 40602) {
            console.log(`❌ Probe failed with status ${task.status_code}: ${task.status_message}`);
            break;
          }
          
          console.log(`⏳ Probe attempt ${attempts}, status: ${task?.status_code || 'unknown'}`);
        } catch (pollError) {
          console.log(`⚠️ Probe polling error attempt ${attempts}:`, pollError);
        }
      }
      
      if (reviewsCount === 0) {
        console.log(`🔄 Probe failed, attempting Google Places API for accurate count`);
        
        // Try Google Places API for accurate total
        if (placeId) {
          try {
            const googlePlacesService = await import('../services/google-places.js');
            const placeDetails = await googlePlacesService.googlePlacesService.getPlaceDetails(placeId);
            if (placeDetails?.totalReviews && placeDetails.totalReviews > 0) {
              reviewsCount = placeDetails.totalReviews;
              console.log(`✅ Google Places API: Found ${reviewsCount} total reviews`);
            }
          } catch (error) {
            console.log(`⚠️ Google Places API failed:`, error);
          }
        }
        
        // Final fallback: Use progressive chunking strategy
        if (reviewsCount === 0) {
          console.log(`🔄 Using progressive chunking strategy for complete coverage`);
          // Conservative estimate that ensures we get ALL reviews
          // We'll create multiple 1000-review chunks and let webhook handler dedupe
          reviewsCount = Math.max(2000, 5000); // Ensure comprehensive coverage
          console.log(`📊 Progressive strategy: Planning for ${reviewsCount} reviews with deduplication`);
        }
      }
      
      // Step 3: Create single task with exact depth = total review count
      console.log(`📦 SINGLE TASK STRATEGY: Creating 1 task with depth=${reviewsCount} (total review count)`);
      
      const taskTag = `biz:${businessId}|src:google|depth:${reviewsCount}`;
      
      const taskData = {
        ...(placeId ? { place_id: placeId } : { keyword: businessName }),
        location_name: "Las Vegas,Nevada,United States", // DataForSEO required format
        language_name: "English", // Required field
        depth: reviewsCount, // Set depth to exact total review count
        sort_by: "newest", // Required field
        tag: taskTag,
        postback_url: postbackUrl
      };
      
      console.log(`🚀 Submitting single Google task with depth=${reviewsCount}`);
      
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', [taskData]);
      
      if (!taskResponse.tasks || taskResponse.tasks.length === 0) {
        throw new Error('Failed to create Google Extended Reviews task');
      }
      
      const submittedTask = taskResponse.tasks[0];
      console.log(`✅ Task submitted: ${submittedTask.id} (status: ${submittedTask.status_code})`);
      
      console.log(`🎉 GOOGLE TASK CREATED: ${submittedTask.id}`);
      console.log(`📨 Results will be delivered to webhook (secret masked for security)`);
      console.log(`⏱️ Expected delivery time: 5-15 minutes for ${reviewsCount} total reviews`);
      
      // Return task ID for tracking
      return { taskId: submittedTask.id, source: 'google' };
      
    } catch (error) {
      console.error('💥 Error creating Google reviews task:', error);
      throw error;
    }
  }

  // LEGACY: DataForSEO OFFICIAL APPROACH: Extended Reviews with probe-then-chunk strategy
  async getGoogleReviewsComprehensive(
    businessId: string, 
    businessName: string, 
    placeId?: string, 
    location: string = 'United States',
    totalDesired: number = 2000
  ): Promise<InsertExternalReview[]> {
    try {
      console.log(`🎆 DATAFORSEO EXTENDED REVIEWS: Using official probe-then-chunk strategy`);
      
      // Step 1: Probe with small depth to get exact reviews_count
      console.log(`🔍 PROBE PHASE: Creating depth=10 probe to discover exact review count`);
      
      const domain = process.env.REPLIT_DEV_DOMAIN || 'https://your-domain.replit.app';
      const baseUrl = domain.startsWith('http') ? `${domain}/api/dataforseo/postback` : `https://${domain}/api/dataforseo/postback`;
      const webhookSecret = process.env.DATAFORSEO_WEBHOOK_SECRET || 'dev-fallback-secret';
      
      if (!process.env.DATAFORSEO_WEBHOOK_SECRET && process.env.NODE_ENV === 'production') {
        throw new Error('DATAFORSEO_WEBHOOK_SECRET environment variable is required for webhook-based sync in production');
      }
      
      const postbackUrl = `${baseUrl}?secret=${encodeURIComponent(webhookSecret)}`;
      
      // Create probe task using Extended Reviews endpoint
      const probeTag = `probe:${businessId}:${Date.now()}`;
      const probePayloadLegacy = {
        place_id: placeId,
        location_name: "Las Vegas,Nevada,United States", // DataForSEO format
        language_name: "English",
        depth: 10, // Small probe
        sort_by: "newest",
        tag: probeTag,
        postback_url: postbackUrl
      };
      
      console.log(`🎯 Submitting probe task (tag: ${probeTag})`);
      
      // Submit probe task
      const probeResponse = await this.makeRequest('business_data/google/reviews/task_post', [probePayloadLegacy]);
      
      if (!probeResponse.tasks || probeResponse.tasks.length === 0) {
        throw new Error('Failed to create DataForSEO probe task');
      }
      
      const probeTask = probeResponse.tasks[0];
      console.log(`✅ Probe task submitted: ${probeTask.id} (status: ${probeTask.status_code})`);
      
      // Step 2: Poll probe task to get reviews_count
      console.log(`⏳ Polling probe task for reviews_count...`);
      let reviewsCount = 0;
      
      for (let attempts = 1; attempts <= 15; attempts++) {
        await new Promise(resolve => setTimeout(resolve, 3000)); // 3s intervals
        
        try {
          const resultsResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${probeTask.id}`);
          const task = resultsResponse.tasks?.[0];
          
          if (task?.status_code === 20000 && task?.result) {
            const result = task.result[0];
            reviewsCount = result?.reviews_count || 0;
            console.log(`✅ Probe discovered ${reviewsCount} total reviews`);
            break;
          }
          
          if (task?.status_code && task.status_code !== 20000 && task.status_code !== 40601 && task.status_code !== 40602) {
            console.log(`❌ Probe failed with status ${task.status_code}: ${task.status_message}`);
            break;
          }
          
          console.log(`⏳ Probe attempt ${attempts}, status: ${task?.status_code || 'unknown'}`);
        } catch (pollError) {
          console.log(`⚠️ Probe polling error attempt ${attempts}:`, pollError);
        }
      }
      
      if (reviewsCount === 0) {
        console.log(`🔄 Probe failed, attempting Google Places API for accurate count`);
        
        // Try Google Places API for accurate total
        if (placeId) {
          try {
            const googlePlacesService = await import('../services/google-places.js');
            const placeDetails = await googlePlacesService.googlePlacesService.getPlaceDetails(placeId);
            if (placeDetails?.totalReviews && placeDetails.totalReviews > 0) {
              reviewsCount = placeDetails.totalReviews;
              console.log(`✅ Google Places API: Found ${reviewsCount} total reviews`);
            }
          } catch (error) {
            console.log(`⚠️ Google Places API failed:`, error);
          }
        }
        
        // Final fallback: Use progressive chunking strategy
        if (reviewsCount === 0) {
          console.log(`🔄 Using progressive chunking strategy for complete coverage`);
          // Conservative estimate that ensures we get ALL reviews
          // We'll create multiple 1000-review chunks and let webhook handler dedupe
          reviewsCount = Math.max(2000, 5000); // Ensure comprehensive coverage
          console.log(`📊 Progressive strategy: Planning for ${reviewsCount} reviews with deduplication`);
        }
      }
      
      // Step 3: Create single task with exact depth = total review count
      console.log(`📦 SINGLE TASK STRATEGY: Creating 1 task with depth=${reviewsCount} (total review count)`);
      
      const taskTag = `biz:${businessId}|src:google|depth:${reviewsCount}`;
      
      const taskData = {
        ...(placeId ? { place_id: placeId } : { keyword: businessName }),
        location_name: "Las Vegas,Nevada,United States", // DataForSEO required format
        language_name: "English", // Required field
        depth: reviewsCount, // Set depth to exact total review count
        sort_by: "newest", // Required field
        tag: taskTag,
        postback_url: postbackUrl
      };
      
      console.log(`🚀 Submitting single Google task with depth=${reviewsCount}`);
      
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', [taskData]);
      
      if (!taskResponse.tasks || taskResponse.tasks.length === 0) {
        throw new Error('Failed to create Google Extended Reviews task');
      }
      
      const submittedTask = taskResponse.tasks[0];
      console.log(`✅ Task submitted: ${submittedTask.id} (status: ${submittedTask.status_code})`);
      
      // Use new task creation method and return empty array for legacy compatibility
      const taskResult = await this.createGoogleReviewsTask(businessId, businessName, placeId, location, totalDesired);
      console.log(`🎉 GOOGLE COMPREHENSIVE SETUP COMPLETE: Task ${taskResult.taskId} submitted`);
      
      // Return empty array - reviews will be delivered via webhook
      return [];
      
    } catch (error) {
      console.error('💥 Error in Extended Reviews probe-then-chunk setup:', error);
      throw error;
    }
  }

  // DataForSEO chunk planning: multiples of 10, max 4490 per chunk
  private planExtendedReviewChunks(totalReviews: number, preferredChunk: number = 2000): Array<{ depth: number }> {
    const chunks: Array<{ depth: number }> = [];
    
    if (totalReviews <= 0) return chunks;
    
    // Preferred chunk size as multiple of 10 for billing efficiency
    const chunkSize = preferredChunk - (preferredChunk % 10);
    const maxDepth = 4490; // DataForSEO max depth
    
    let remaining = totalReviews;
    while (remaining > 0) {
      let depth = Math.min(chunkSize, remaining, maxDepth);
      
      // Round up to nearest 10 for billing optimization
      if (depth % 10 !== 0) {
        depth = depth + (10 - depth % 10);
      }
      
      depth = Math.min(depth, maxDepth);
      chunks.push({ depth });
      remaining -= depth;
    }
    
    return chunks;
  }

  // DAILY POLLING: Cost-efficient method for checking new reviews (1 billing unit)
  async getGoogleReviewsDaily(
    businessId: string, 
    businessName: string, 
    placeId?: string, 
    location: string = 'United States'
  ): Promise<InsertExternalReview[]> {
    try {
      console.log(`📋 DAILY POLL: Checking for new reviews (1 billing unit)`);
      
      // COST-OPTIMIZED: Only 10 reviews = 1 billing unit, sort by newest
      return await this.getGoogleReviewsBatch(
        businessId, 
        businessName, 
        placeId, 
        location, 
        10 // 1 billing unit - perfect for daily checks
      );
      
    } catch (error) {
      console.error(`💥 Error in daily polling:`, error);
      return [];
    }
  }

  // Production-ready pagination with proper 40601/40602 retry handling
  async getGoogleReviewsPaginated(
    businessId: string, 
    businessName: string, 
    placeId?: string, 
    location: string = 'United States',
    targetTotal: number = 300
  ): Promise<InsertExternalReview[]> {
    try {
      console.log(`📄 Starting paginated fetch: target ${targetTotal} reviews using depth=50 pages`);
      
      const pageSize = 50; // Architect-recommended batch size
      const allReviews: InsertExternalReview[] = [];
      const maxPages = Math.ceil(targetTotal / pageSize);
      
      for (let page = 1; page <= maxPages; page++) {
        console.log(`📖 Page ${page}/${maxPages}: Fetching ${pageSize} reviews...`);
        
        try {
          // Use enhanced batch method with 40601 retry logic
          const pageReviews = await this.getGoogleReviewsBatchWithProperRetry(
            businessId, businessName, placeId, location, pageSize, page
          );
          
          if (pageReviews.length === 0) {
            console.log(`🏁 Page ${page}: No more reviews available, stopping pagination`);
            break;
          }
          
          // Filter out duplicates by sourceReviewId
          const newReviews = pageReviews.filter(review => 
            !allReviews.some(existing => existing.sourceReviewId === review.sourceReviewId)
          );
          
          allReviews.push(...newReviews);
          console.log(`✅ Page ${page}: ${pageReviews.length} fetched, ${newReviews.length} new (total: ${allReviews.length})`);
          
          // Stop if we got fewer than requested (reached end)
          if (pageReviews.length < pageSize) {
            console.log(`🏁 Page ${page}: Partial results (${pageReviews.length} < ${pageSize}), end of data`);
            break;
          }
          
          // Inter-page delay to respect rate limits (architect recommendation: 10-30s)
          if (page < maxPages) {
            const delayMs = 15000; // 15 seconds between pages
            console.log(`⏳ Rate limiting: Waiting ${delayMs/1000}s before next page...`);
            await new Promise(resolve => setTimeout(resolve, delayMs));
          }
          
        } catch (pageError) {
          console.error(`❌ Error on page ${page}:`, pageError);
          // Continue to next page - partial results better than none
          
          // Add delay after error
          await new Promise(resolve => setTimeout(resolve, 20000));
        }
      }
      
      console.log(`🎉 Paginated fetch complete: ${allReviews.length} total reviews`);
      return allReviews;
      
    } catch (error) {
      console.error(`💥 Error in paginated Google Reviews fetch:`, error);
      return [];
    }
  }

  // Enhanced batch method with proper 40601/40602 handling (architect-recommended)
  async getGoogleReviewsBatchWithProperRetry(
    businessId: string, 
    businessName: string, 
    placeId?: string, 
    location: string = 'United States', 
    depth: number = 50,
    page: number = 1
  ): Promise<InsertExternalReview[]> {
    try {
      console.log(`🔄 Fetching ${depth} reviews (page ${page})`);
      
      // Create task with architect-recommended depth=50
      const taskData = [{
        location_name: location,

        ...(placeId ? { place_id: placeId } : { keyword: businessName }),
        depth: depth,

      }];

      console.log(`📤 Posting task with depth ${depth}:`, JSON.stringify(taskData, null, 2));
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', taskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('❌ Failed to create task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`📋 Created task ID: ${taskId}, polling for completion...`);
      
      // Architect-recommended polling: exponential backoff, treat 40601/40602 as retriable
      const maxAttempts = 30; // 10-12 minutes max
      let waitTime = 2000; // Start with 2 seconds
      
      for (let attempts = 1; attempts <= maxAttempts; attempts++) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
        
        try {
          console.log(`🔍 Polling attempt ${attempts}/${maxAttempts}...`);
          const resultsResponse = await this.makeGetRequest(`business_data/google/reviews/task_get/${taskId}`);
          
          const task = resultsResponse.tasks?.[0];
          
          // SUCCESS: Task completed
          if (task?.status_code === 20000 && task?.result) {
            const reviews: GoogleReviewResponse[] = task.result[0]?.items || [];
            console.log(`✅ Task completed: ${reviews.length} reviews (page ${page})`);
            
            const validReviews = reviews.filter(review => review.review_id);
            
            return validReviews.map((review): InsertExternalReview => ({
              businessId: businessId,
              source: 'google',
              sourceReviewId: review.review_id!,
              reviewerName: review.reviewer_name || 'Anonymous',
              reviewerAvatar: review.reviewer_image || null,
              rating: (review.rating as any)?.value || review.rating || 3,
              reviewText: review.review_text || '',
              reviewDate: review.review_datetime ? new Date(review.review_datetime) : new Date(),
              sourceUrl: review.source_url || null,
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment((review.rating as any)?.value || review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          }
          
          // RETRIABLE: Processing (40602) or Task Handed (40601) - architect-recommended
          if (task?.status_code === 40602 || task?.status_code === 40601) {
            console.log(`⏳ Retriable status ${task.status_code}: ${task.status_message || 'Processing'}, waiting ${waitTime/1000}s...`);
            
            // Exponential backoff with jitter (architect recommendation)
            if (attempts > 10) {
              waitTime = Math.min(waitTime * 1.3, 60000); // Cap at 60 seconds
            }
            continue;
          }
          
          // FAILURE: Other error codes
          if (task?.status_code && task.status_code !== 20000) {
            console.log(`❌ Task failed with status ${task.status_code}: ${task.status_message}`);
            return [];
          }
          
        } catch (getError) {
          console.log(`⚠️ Polling error attempt ${attempts}:`, getError);
          waitTime = Math.min(waitTime * 1.5, 30000);
        }
      }
      
      console.log(`⏰ Task polling timeout after ${maxAttempts} attempts (page ${page})`);
      return [];

    } catch (error) {
      console.error(`💥 Error in batch fetch (page ${page}):`, error);
      return [];
    }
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
      console.log(`Comprehensive Google sync for ${businessName} - using architect-recommended pagination strategy`);
      
      // Use single-task deep crawl approach (depth=300) to get all reviews in one task
      const allGoogleReviews = await this.getGoogleReviewsDeepCrawl(
        businessId, businessName, placeId, 'United States', 300 // Single task with depth=300
      );
      
      console.log(`Deep crawl sync completed: ${allGoogleReviews.length} total reviews fetched`);
      
      // Filter to only new reviews beyond previous count (incremental sync)
      const newGoogleReviews = allGoogleReviews.slice(previousCounts.google);
      
      // Enhance with Google My Business response URLs
      const enhancedGoogleReviews = await this.enhanceGoogleReviewsWithResponseUrls(newGoogleReviews, placeId);
      
      results.google = enhancedGoogleReviews;
      results.totalReviews += allGoogleReviews.length; // Total count including existing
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

  // NEW: Create TripAdvisor reviews tasks and return task IDs for tracking
  async createTripAdvisorReviewsTasks(
    businessId: string, 
    businessName: string, 
    tripAdvisorUrl?: string,
    location: string = 'United States',
    totalDesired: number = 500
  ): Promise<{ taskIds: string[]; source: 'tripadvisor' }> {
    try {
      console.log(`🎆 CREATING TRIPADVISOR TASKS: Using monthly date ranges`);
      
      // Step 1: Extract url_path from TripAdvisor URL (required for accuracy)
      let urlPath: string | undefined;
      if (tripAdvisorUrl) {
        urlPath = this.extractTripAdvisorUrlPath(tripAdvisorUrl);
        if (urlPath) {
          console.log(`📍 Extracted TripAdvisor url_path: ${urlPath}`);
        } else {
          throw new Error('Could not extract valid url_path from TripAdvisor URL - this is required for TripAdvisor API');
        }
      } else {
        throw new Error('TripAdvisor URL is required for accurate review targeting');
      }
      
      // Step 2: Create webhook setup
      const domain = process.env.REPLIT_DEV_DOMAIN || 'https://your-domain.replit.app';
      const baseUrl = domain.startsWith('http') ? `${domain}/api/dataforseo/postback` : `https://${domain}/api/dataforseo/postback`;
      const webhookSecret = process.env.DATAFORSEO_WEBHOOK_SECRET || 'dev-fallback-secret';
      
      if (!process.env.DATAFORSEO_WEBHOOK_SECRET && process.env.NODE_ENV === 'production') {
        throw new Error('DATAFORSEO_WEBHOOK_SECRET environment variable is required for webhook-based sync in production');
      }
      
      const postbackUrl = `${baseUrl}?secret=${encodeURIComponent(webhookSecret)}`;
      const tasks: any[] = [];
      
      // Step 3: Generate 12 monthly date ranges (last 12 months)
      const currentDate = new Date();
      
      console.log(`📅 CREATING 12 MONTHLY TASKS: Last 12 months for comprehensive coverage`);
      
      let taskCount = 0;
      
      for (let i = 0; i < 12; i++) {
        const date = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
        const year = date.getFullYear();
        const month = date.getMonth() + 1;
        
        // Calculate date range for this month
        const dateFrom = `${year}-${month.toString().padStart(2, '0')}-01`;
        const lastDay = new Date(year, month, 0).getDate(); // Last day of month
        const dateTo = `${year}-${month.toString().padStart(2, '0')}-${lastDay.toString().padStart(2, '0')}`;
        
        const tag = `ta:${businessId}:month:${month}:${businessId}`;
        
        const taskData: any = {
  
          date_from: dateFrom,
          date_to: dateTo,
  
          tag: tag,
          postback_url: postbackUrl,
          url_path: urlPath // Use extracted url_path for precise targeting
        };
        
        tasks.push(taskData);
        taskCount++;
        
        console.log(`📅 Task ${taskCount}: ${dateFrom} to ${dateTo}`);
      }
      
      console.log(`📊 TOTAL TASKS CREATED: ${taskCount} monthly date ranges`);
      console.log(`🚀 SUBMITTING ${taskCount} TRIPADVISOR TASKS`);
      
      // Submit tasks in batches of 10 to avoid payload limits
      const batchSize = 10;
      const batches = [];
      for (let i = 0; i < tasks.length; i += batchSize) {
        batches.push(tasks.slice(i, i + batchSize));
      }
      
      console.log(`📦 BATCHING: ${batches.length} batches of ${batchSize} tasks each`);
      
      let totalSubmitted = 0;
      const submittedTaskIds: string[] = [];
      
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        
        try {
          const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', batch);
          
          if (taskResponse.tasks && taskResponse.tasks.length > 0) {
            totalSubmitted += taskResponse.tasks.length;
            console.log(`✅ Batch ${batchIndex + 1}/${batches.length}: ${taskResponse.tasks.length} tasks submitted`);
            
            // Collect task IDs
            for (const task of taskResponse.tasks) {
              submittedTaskIds.push(task.id);
            }
            
            // Log status codes for first batch to verify success
            if (batchIndex === 0) {
              for (const task of taskResponse.tasks) {
                console.log(`📋 Task ${task.id}: status ${task.status_code}`);
              }
            }
          }
          
          // Small delay between batches to be respectful
          if (batchIndex < batches.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
          
        } catch (batchError) {
          console.error(`❌ Error in batch ${batchIndex + 1}:`, batchError);
          // Continue with next batch
        }
      }
      
      console.log(`🎉 TRIPADVISOR TASKS CREATED: ${submittedTaskIds.length} task IDs`);
      console.log(`📨 TripAdvisor results will be delivered to webhook (secret masked for security)`);
      console.log(`⏱️ Expected delivery time: 10-30 minutes for complete monthly data`);
      
      // Return task IDs for tracking
      return { taskIds: submittedTaskIds, source: 'tripadvisor' };
      
    } catch (error) {
      console.error('💥 Error creating TripAdvisor reviews tasks:', error);
      throw error;
    }
  }

  /**
   * LEGACY: Comprehensive TripAdvisor review sync using explicit date ranges (240 tasks for 20 years)
   * Uses proper date_from/date_to parameters instead of unsupported months array
   */
  async getTripAdvisorReviewsComprehensive(
    businessId: string, 
    businessName: string, 
    tripAdvisorUrl?: string,
    location: string = 'United States',
    totalDesired: number = 500
  ): Promise<InsertExternalReview[]> {
    try {
      console.log(`🎆 TRIPADVISOR EXPLICIT DATE SETUP: Using 240 monthly date ranges (20 years × 12 months)`);
      
      // Step 1: Extract url_path from TripAdvisor URL (required for accuracy)
      let urlPath: string | undefined;
      if (tripAdvisorUrl) {
        urlPath = this.extractTripAdvisorUrlPath(tripAdvisorUrl);
        if (urlPath) {
          console.log(`📍 Extracted TripAdvisor url_path: ${urlPath}`);
        } else {
          throw new Error('Could not extract valid url_path from TripAdvisor URL - this is required for TripAdvisor API');
        }
      } else {
        throw new Error('TripAdvisor URL is required for accurate review targeting');
      }
      
      // Step 2: Create webhook setup
      const domain = process.env.REPLIT_DEV_DOMAIN || 'https://your-domain.replit.app';
      const baseUrl = domain.startsWith('http') ? `${domain}/api/dataforseo/postback` : `https://${domain}/api/dataforseo/postback`;
      const webhookSecret = process.env.DATAFORSEO_WEBHOOK_SECRET || 'dev-fallback-secret';
      
      if (!process.env.DATAFORSEO_WEBHOOK_SECRET && process.env.NODE_ENV === 'production') {
        throw new Error('DATAFORSEO_WEBHOOK_SECRET environment variable is required for webhook-based sync in production');
      }
      
      const postbackUrl = `${baseUrl}?secret=${encodeURIComponent(webhookSecret)}`;
      const tasks: any[] = [];
      
      // Step 3: Generate 240 monthly date ranges (20 years back from current date)
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const startYear = currentYear - 20; // Go back 20 years
      
      console.log(`📅 CREATING 240 MONTHLY TASKS: ${startYear} to ${currentYear} (20 years × 12 months)`);
      
      let taskCount = 0;
      
      for (let year = startYear; year <= currentYear; year++) {
        for (let month = 1; month <= 12; month++) {
          // Skip future months in current year
          if (year === currentYear && month > currentDate.getMonth() + 1) {
            continue;
          }
          
          // Calculate date range for this month
          const dateFrom = `${year}-${month.toString().padStart(2, '0')}-01`;
          const lastDay = new Date(year, month, 0).getDate(); // Last day of month
          const dateTo = `${year}-${month.toString().padStart(2, '0')}-${lastDay.toString().padStart(2, '0')}`;
          
          const tag = `biz:${businessId}|src:ta|from:${dateFrom}|to:${dateTo}`;
          
          const taskData: any = {
    
            date_from: dateFrom,
            date_to: dateTo,
    
            tag: tag,
            postback_url: postbackUrl,
            url_path: urlPath // Use extracted url_path for precise targeting
          };
          
          tasks.push(taskData);
          taskCount++;
          
          if (taskCount <= 5 || taskCount % 50 === 0) { // Log first 5 and every 50th task
            console.log(`📅 Task ${taskCount}: ${dateFrom} to ${dateTo}`);
          }
        }
      }
      
      console.log(`📊 TOTAL TASKS CREATED: ${taskCount} monthly date ranges`);
      console.log(`🚀 SUBMITTING ${taskCount} TRIPADVISOR DATE-RANGE TASKS`);
      
      // Submit tasks in batches of 10 to avoid payload limits
      const batchSize = 10;
      const batches = [];
      for (let i = 0; i < tasks.length; i += batchSize) {
        batches.push(tasks.slice(i, i + batchSize));
      }
      
      console.log(`📦 BATCHING: ${batches.length} batches of ${batchSize} tasks each`);
      
      let totalSubmitted = 0;
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        
        try {
          const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', batch);
          
          if (taskResponse.tasks && taskResponse.tasks.length > 0) {
            totalSubmitted += taskResponse.tasks.length;
            console.log(`✅ Batch ${batchIndex + 1}/${batches.length}: ${taskResponse.tasks.length} tasks submitted`);
            
            // Log status codes for first batch to verify success
            if (batchIndex === 0) {
              for (const task of taskResponse.tasks) {
                console.log(`📋 Task ${task.id}: status ${task.status_code}`);
              }
            }
          }
          
          // Small delay between batches to be respectful
          if (batchIndex < batches.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
          
        } catch (batchError) {
          console.error(`❌ Error in batch ${batchIndex + 1}:`, batchError);
          // Continue with next batch
        }
      }
      
      // Use new task creation method and return empty array for legacy compatibility
      const taskResult = await this.createTripAdvisorReviewsTasks(businessId, businessName, tripAdvisorUrl, location, totalDesired);
      console.log(`🎉 TRIPADVISOR COMPREHENSIVE SETUP COMPLETE: ${taskResult.taskIds.length} tasks submitted`);
      
      // Return empty array - reviews will be delivered via webhook
      return [];
      
    } catch (error) {
      console.error('💥 Error in TripAdvisor explicit date range setup:', error);
      throw error;
    }
  }

  /**
   * Extract url_path from TripAdvisor URL for precise targeting
   * Example: https://www.tripadvisor.com/Hotel_Review-g123-d456-Reviews-Hotel_Name.html
   * Returns: Hotel_Review-g123-d456-Reviews-Hotel_Name.html
   */
  private extractTripAdvisorUrlPath(url: string): string | undefined {
    try {
      // Remove domain and protocol, keep just the path
      const urlObject = new URL(url);
      let path = urlObject.pathname;
      
      // Remove leading slash
      if (path.startsWith('/')) {
        path = path.substring(1);
      }
      
      // Validate it looks like a TripAdvisor path
      if (path.includes('Review') && (path.includes('-g') || path.includes('-d'))) {
        return path;
      }
      
      console.log(`⚠️ Could not extract valid TripAdvisor url_path from: ${url}`);
      return undefined;
    } catch (error) {
      console.log(`⚠️ Error parsing TripAdvisor URL: ${url}`, error);
      return undefined;
    }
  }


  /**
   * Get Google reviews using single-task deep crawl approach (depth=300) - LEGACY
   * Addresses pagination issue where DataForSEO returns same newest reviews per page
   */
  async getGoogleReviewsDeepCrawl(businessId: string, businessName: string, placeId?: string, location: string = 'United States', depth: number = 300): Promise<InsertExternalReview[]> {
    console.log(`🔍 Starting deep crawl: single task with depth=${depth} to get all reviews`);
    
    try {
      // Use the existing batch method but with increased depth for deep crawl
      const deepCrawlReviews = await this.getGoogleReviewsBatchWithProperRetry(
        businessId, businessName, placeId, location, depth, 1 // Single task with deep depth
      );
      
      console.log(`🎉 Deep crawl complete: ${deepCrawlReviews.length} total reviews fetched`);
      return deepCrawlReviews;
      
    } catch (error) {
      console.error(`💥 Error in deep crawl fetch:`, error);
      return [];
    }
  }
}

export const dataForSEOService = new DataForSEOService();