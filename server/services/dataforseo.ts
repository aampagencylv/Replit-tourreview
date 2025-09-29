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
  
  /**
   * Simple logging utility with environment-based levels
   * Reduces console noise in production while keeping essential info
   */
  private log = {
    debug: (message: string, ...args: any[]) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[DEBUG] ${message}`, ...args);
      }
    },
    info: (message: string, ...args: any[]) => {
      console.log(`[INFO] ${message}`, ...args);
    },
    warn: (message: string, ...args: any[]) => {
      console.warn(`[WARN] ${message}`, ...args);
    },
    error: (message: string, ...args: any[]) => {
      console.error(`[ERROR] ${message}`, ...args);
    }
  };

  /**
   * PROTECTION: Validates that working review import methods are available
   * This prevents regressions by ensuring critical methods haven't been removed
   */
  validateCriticalMethods(): void {
    const criticalMethods = [
      'startGoogleReviewsSync',
      'startTripAdvisorReviewsSync',
      'getGoogleReviewsBatch'
    ];
    
    for (const method of criticalMethods) {
      if (typeof (this as any)[method] !== 'function') {
        throw new Error(`CRITICAL PROTECTION: Required method ${method} is missing from DataForSEOService. This indicates a dangerous regression that could break review importing.`);
      }
    }
    
    this.log.debug('All critical review import methods validated');
  }

  /**
   * CRITICAL: Validate configuration at startup to prevent runtime failures
   * This ensures webhook URLs will be valid and authentication will work
   */
  validateConfiguration(): void {
    const isDevelopment = process.env.NODE_ENV === 'development';
    
    if (!process.env.REPLIT_DOMAIN) {
      if (isDevelopment) {
        this.log.warn('REPLIT_DOMAIN not set - DataForSEO webhooks will not work (development mode)');
      } else {
        throw new Error('REPLIT_DOMAIN environment variable is required for DataForSEO webhooks in production.');
      }
    }
    
    if (!process.env.DATAFORSEO_WEBHOOK_SECRET) {
      if (isDevelopment) {
        this.log.warn('DATAFORSEO_WEBHOOK_SECRET not set - webhook authentication disabled (development mode)');
      } else {
        throw new Error('DATAFORSEO_WEBHOOK_SECRET environment variable is required for webhook authentication in production.');
      }
    }
    
    if (process.env.REPLIT_DOMAIN && process.env.DATAFORSEO_WEBHOOK_SECRET) {
      this.log.debug('DataForSEO webhook configuration validated');
    } else if (isDevelopment) {
      this.log.warn('DataForSEO running in development mode with limited functionality');
    }
  }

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
    
    // PROTECTION: Validate critical methods are available to prevent regressions
    // This will be checked during startup to ensure working methods haven't been removed
    try {
      this.validateCriticalMethods();
    } catch (error) {
      console.error('CRITICAL PROTECTION FAILURE:', error);
      // Still allow construction to continue for development, but log the error
    }
    
    // CRITICAL: Validate webhook configuration at startup (FAIL-FAST)
    this.validateConfiguration(); // Let this throw and stop startup if config is invalid
  }

  // ROBUST POLLING: Implements Python script polling logic with exponential backoff
  private async waitForTask(taskId: string, timeout: number = 900, searchEngine: 'google' | 'tripadvisor' = 'google'): Promise<any> {
    const start = Date.now();
    let attempt = 0;
    let interval = 1500; // 1.5 seconds initial (from Python script)
    const maxInterval = 10000; // 10 seconds max (from Python script)
    const jitter = 500; // 0.5 seconds jitter (from Python script)

    this.log.debug(`Starting robust polling for task ${taskId} (timeout: ${timeout}s, engine: ${searchEngine})`);

    while (true) {
      attempt++;
      try {
        // DataForSEO task_get requires GET method, not POST
        const response = await fetch(`https://api.dataforseo.com/v3/business_data/${searchEngine}/reviews/task_get/${taskId}`, {
          method: 'GET',
          headers: {
            'Authorization': `Basic ${Buffer.from(`${this.credentials.username}:${this.credentials.password}`).toString('base64')}`,
          },
        });
        
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        const task = data.tasks?.[0];
        const statusCode = task?.status_code || 0;

        if (statusCode === 20000) {
          this.log.info(`Task ${taskId} completed after ${attempt} attempts`);
          return task;
        } else if (statusCode === 20100 || statusCode === 40601 || statusCode === 40602 || statusCode === 40401 || (statusCode > 10000 && statusCode < 40000)) {
          // Still processing - valid processing states:
          // 20100: created
          // 40601: Task Handed (being processed)
          // 40602: Task In Queue (waiting to be processed)
          // 40401: Task Not Found (may be temporary during task processing)
          // Other 10000-40000 range: various processing states
          this.log.debug(`Task ${taskId} status ${statusCode} (attempt ${attempt}) - still processing`);
        } else {
          // Error status
          const errorMsg = task?.status_message || 'Unknown error';
          console.error(`❌ ROBUST POLLING: Task ${taskId} error status ${statusCode}: ${errorMsg}`);
          throw new Error(`DataForSEO task error: ${errorMsg}`);
        }
      } catch (error) {
        this.log.debug(`Polling attempt ${attempt} for task ${taskId} failed:`, error);
        // Don't throw on polling errors, continue trying
      }

      const elapsed = (Date.now() - start) / 1000;
      if (elapsed > timeout) {
        this.log.error(`Timeout waiting for task ${taskId} after ${elapsed}s`);
        throw new Error(`Task ${taskId} not ready after ${timeout} seconds`);
      }

      // Exponential backoff with jitter (from Python script)
      const jitterAmount = Math.random() * jitter;
      const sleepTime = Math.min(interval + jitterAmount, maxInterval);
      this.log.debug(`Sleeping ${sleepTime.toFixed(2)}ms before next poll`);
      await new Promise(resolve => setTimeout(resolve, sleepTime));
      
      // Exponential growth (1.8x like Python script)
      interval = Math.min(interval * 1.8, maxInterval);
    }
  }

  // COMPLETION-BASED: Wait for import to complete by polling database count vs expected count (no timeouts!)
  private async waitForImportCompletion(taskId: string, businessId: string, source: string, expectedCount: number): Promise<any> {
    const startTime = Date.now();
    const { storage } = await import('../storage');
    let attempts = 0;
    
    this.log.info(`🎯 Starting completion-based polling: expecting ${expectedCount} ${source} reviews for business ${businessId}`);
    
    while (true) {
      attempts++;
      const elapsed = Math.round((Date.now() - startTime) / 1000);
      
      try {
        // Check DataForSEO task status
        const endpoint = source === 'google' ? 'google/reviews' : 'tripadvisor/reviews';
        const taskResponse = await this.makeRequest(`business_data/${endpoint}/task_get/${taskId}`);
        const task = taskResponse?.tasks?.[0];
        
        if (!task) {
          throw new Error('Task not found');
        }
        
        this.log.debug(`Attempt ${attempts} (${elapsed}s): Task status = ${task.status_message}`);
        
        // Check if task failed
        if (task.status_message === 'Task Failed') {
          throw new Error(`DataForSEO task failed: ${task.status_message}`);
        }
        
        // Check our database import count (optimized for large datasets)
        const currentReviews = await storage.getExternalReviewsByBusiness(businessId);
        const importedCount = currentReviews.filter(r => r.source === source).length;
        
        this.log.debug(`📊 Database check: ${importedCount}/${expectedCount} ${source} reviews imported`);
        
        // SUCCESS: We've imported all expected reviews!
        if (importedCount >= expectedCount) {
          this.log.info(`🎉 Import complete! ${importedCount}/${expectedCount} ${source} reviews imported in ${elapsed}s`);
          return task;
        }
        
        // If DataForSEO task is completed, process its results
        if (task.status_message === 'Task Completed' && task.result?.[0]?.items) {
          this.log.info(`📥 DataForSEO task completed, processing ${task.result[0].items.length} reviews...`);
          const processedCount = await this.processTaskResults(task, businessId, source);
          
          // Check count again after processing
          const updatedReviews = await storage.getExternalReviewsByBusiness(businessId);
          const finalCount = updatedReviews.filter(r => r.source === source).length;
          
          if (finalCount >= expectedCount) {
            this.log.info(`🎉 Import complete after processing! ${finalCount}/${expectedCount} ${source} reviews`);
            return task;
          }
          
          this.log.info(`📊 Processed ${processedCount} reviews, now have ${finalCount}/${expectedCount} total`);
        }
        
        // Safety valve: If we've been trying for a very long time, log warning but continue
        if (elapsed > 3600) { // 1 hour
          this.log.warn(`⏰ Import has been running for ${Math.round(elapsed/60)} minutes. Still waiting for completion...`);
        }
        
      } catch (error: any) {
        this.log.error(`❌ Polling error (attempt ${attempts}):`, error);
        // More resilient for long-running imports - don't fail on temporary errors
        if (attempts > 50 && elapsed < 1800) { // 50 attempts within 30 min = likely persistent issue
          throw new Error(`Failed after ${attempts} attempts: ${error.message}`);
        } else if (attempts > 100) { // Absolute max for very long imports
          throw new Error(`Failed after ${attempts} attempts over ${Math.round(elapsed/60)} minutes: ${error.message}`);
        }
      }
      
      // Wait before next poll (exponential backoff with max)
      const delay = Math.min(30000, 5000 + (attempts * 1000)); // 5s to 30s max
      this.log.debug(`⏳ Waiting ${Math.round(delay/1000)}s before next check...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  // Helper method to process DataForSEO task results and save to database
  private async processTaskResults(task: any, businessId: string, source: string): Promise<number> {
    const { storage } = await import('../storage');
    const reviews = task.result?.[0]?.items || [];
    const existingReviewIds = new Set();
    
    // Get existing reviews to avoid duplicates
    const existingReviews = await storage.getExternalReviewsByBusiness(businessId);
    existingReviews.forEach(review => {
      if (review.source === source) {
        existingReviewIds.add(review.sourceReviewId);
      }
    });
    
    let newReviewsCount = 0;
    this.log.info(`📥 Processing ${reviews.length} reviews from DataForSEO task, ${existingReviewIds.size} already exist`);
    
    for (const review of reviews) {
      const reviewId = review.review_id || review.reviewId;
      if (!reviewId || existingReviewIds.has(reviewId)) {
        continue; // Skip duplicates
      }
      
      try {
        await storage.createExternalReview({
          businessId,
          source,
          sourceReviewId: reviewId,
          reviewerName: review.profile_name || 'Anonymous',
          reviewerAvatar: review.profile_image_url || null,
          rating: review.rating?.value || 0,
          reviewText: review.review_text || '',
          reviewDate: new Date(review.timestamp || Date.now()),
          sourceUrl: review.review_url || null,
        });
        
        existingReviewIds.add(reviewId);
        newReviewsCount++;
      } catch (error) {
        this.log.warn(`⚠️ Failed to save review ${reviewId}:`, error);
      }
    }
    
    this.log.info(`✅ Processed ${newReviewsCount} new reviews from DataForSEO task`);
    return newReviewsCount;
  }

  // Get location string for DataForSEO from place_id
  private async getLocationFromPlaceId(placeId: string): Promise<string> {
    try {
      if (!this.gmbCredentials.apiKey || !placeId) {
        return 'United States'; // Fallback for businesses without place_id
      }

      const response = await fetch(
        `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=address_components&key=${this.gmbCredentials.apiKey}`
      );
      const data = await response.json();

      if (data.result?.address_components) {
        const components = data.result.address_components;
        let city = '';
        let state = '';
        let country = '';

        components.forEach((component: any) => {
          if (component.types.includes('locality')) {
            city = component.long_name;
          }
          if (component.types.includes('administrative_area_level_1')) {
            state = component.long_name;
          }
          if (component.types.includes('country')) {
            country = component.long_name;
          }
        });

        // DataForSEO format: "City,State,Country"
        if (city && state && country) {
          return `${city},${state},${country}`;
        }
        if (state && country) {
          return `${state},${country}`;
        }
        if (country) {
          return country;
        }
      }
    } catch (error) {
      console.warn('Failed to get location from place_id:', error);
    }
    
    return 'United States'; // Fallback
  }

  /**
   * SHARED HELPER: Consolidates probe + full pull workflow for Google and TripAdvisor
   * Reduces code duplication across sync methods
   */
  private async executeProbeFullPullWorkflow(config: {
    businessId: string;
    source: 'google' | 'tripadvisor';
    taskData: any; // Base task configuration
    endpoint: string; // API endpoint (google/reviews or tripadvisor/reviews)
    synchronous?: boolean; // Use polling vs webhooks
    tag?: string; // Task tag for tracking
    maxDepth?: number; // Maximum depth for full pull
  }): Promise<{ success: boolean; jobId: string; taskId: string; reviewsImported?: number; error?: string }> {
    
    const { storage } = await import('../storage');
    
    try {
      // Create sync job for tracking
      const job = await storage.createReviewSyncJob({
        businessId: config.businessId,
        source: config.source,
        status: 'pending',
        requestedAt: new Date(),
        dataforSeoTaskId: null,
        taskDepth: 10, // Start with probe depth
        maxPollingMinutes: 45,
      });

      // STEP 1: Run probe with depth=10
      const probeTaskData = [{
        ...config.taskData,
        depth: 10,
        tag: config.tag || `probe_${config.businessId}`,
      }];

      this.log.debug(`Submitting ${config.source} probe task (depth=10)`);
      const probeResponse = await this.makeRequest(`business_data/${config.endpoint}/task_post`, probeTaskData);
      
      if (!probeResponse?.tasks?.[0]?.id) {
        throw new Error(`Failed to create ${config.source} probe task`);
      }

      const probeTaskId = probeResponse.tasks[0].id;
      this.log.debug(`Probe task created: ${probeTaskId}`);

      // Update job with probe task ID
      await storage.updateReviewSyncJob(job.id, {
        dataforSeoTaskId: probeTaskId,
        status: 'running',
        startedAt: new Date(),
      });

      if (!config.synchronous) {
        // Webhook-based: Return immediately, webhook will continue
        console.log(`🔗 WEBHOOK: ${config.source} probe ${probeTaskId} - will continue via webhook`);
        return { success: true, jobId: job.id, taskId: probeTaskId };
      }

      // STEP 2: Wait for probe to complete (synchronous mode)
      const probeTask = await this.waitForTask(probeTaskId, 120, config.source);
      const probeResult = probeTask.result?.[0];
      
      if (!probeResult) {
        throw new Error('Probe task completed but returned no result');
      }

      // Extract total reviews count
      const totalReviews = probeResult.reviews_count || probeResult.total_count || probeResult.items_count || probeResult.items?.length || 0;
      this.log.info(`Probe found ${totalReviews} total reviews`);

      // STEP 3: Calculate full depth and run full pull
      const maxDepth = config.maxDepth || (config.source === 'google' ? 1000 : 300);
      const fullDepth = Math.min(totalReviews, maxDepth);
      
      if (fullDepth <= 10) {
        this.log.info(`Only ${totalReviews} reviews found, using probe results`);
        // TODO: Process probe results and return count
        return { success: true, jobId: job.id, taskId: probeTaskId, reviewsImported: 0 };
      }

      // Create full task
      const fullTaskData = [{
        ...config.taskData,
        depth: fullDepth,
        tag: `full_${config.businessId}`,
      }];

      this.log.debug(`Creating full task (depth=${fullDepth})`);
      const fullResponse = await this.makeRequest(`business_data/${config.endpoint}/task_post`, fullTaskData);
      
      if (!fullResponse?.tasks?.[0]?.id) {
        throw new Error(`Failed to create ${config.source} full task`);
      }

      const fullTaskId = fullResponse.tasks[0].id;
      this.log.debug(`Full pull task created: ${fullTaskId}`);

      // Use completion-based approach (no arbitrary timeouts!)
      const expectedReviews = probeTask.result?.[0]?.items_count || probeTask.result?.[0]?.reviews_count || probeTask.result?.[0]?.total_count || 0;
      this.log.info(`🎯 Expected ${expectedReviews} reviews from probe, using completion-based polling`);
      
      // Wait for completion based on actual database import count
      const fullTask = await this.waitForImportCompletion(fullTaskId, businessId, config.source, expectedReviews);
      // TODO: Process full results and return count

      console.log(`🎉 PROBE+FULL COMPLETE: ${config.source} workflow finished`);
      return { success: true, jobId: job.id, taskId: fullTaskId, reviewsImported: 0 };

    } catch (error: any) {
      this.log.error(`Probe+full workflow failed (${config.source}):`, error);
      return { 
        success: false, 
        jobId: '', 
        taskId: '',
        reviewsImported: 0, 
        error: error.message 
      };
    }
  }

  // ROBUST SYNC: Synchronous probe → full-pull based on Python script (no webhooks needed)
  async startRobustGoogleReviewsSync(businessId: string, placeId: string): Promise<{ success: boolean; jobId: string; reviewsImported: number; error?: string }> {
    try {
      this.log.info(`Starting Google reviews sync for business ${businessId}`);
      
      // Create sync job for tracking
      const { storage } = await import('../storage');
      const job = await storage.createReviewSyncJob({
        businessId,
        source: 'google',
        status: 'pending',
        requestedAt: new Date(),
        dataforSeoTaskId: null,
        taskDepth: 10, // Start with probe depth
        maxPollingMinutes: 45, // Time budget like Python script
      });
      
      const locationName = await this.getLocationFromPlaceId(placeId);
      this.log.debug(`Location resolved: ${locationName}`);
      
      // STEP 1: Run probe with depth=10 (exactly like Python script)
      const probeTaskData = [{
        place_id: placeId,
        location_name: locationName,
        language_name: "English",
        depth: 10,
        sort_by: "newest",
        tag: `robust_probe_${businessId}`,
      }];
      
      this.log.debug(`Submitting probe task (depth=10)`);
      const probeResponse = await this.makeRequest('business_data/google/reviews/task_post', probeTaskData);
      
      if (!probeResponse?.tasks?.[0]?.id) {
        throw new Error('Failed to create probe task');
      }
      
      const probeTaskId = probeResponse.tasks[0].id;
      this.log.debug(`Probe task created: ${probeTaskId}`);
      
      // Update job with probe task ID
      await storage.updateReviewSyncJob(job.id, {
        dataforSeoTaskId: probeTaskId,
        status: 'running',
        startedAt: new Date(),
      });
      
      // STEP 2: Wait for probe to complete (robust polling like Python script)
      const probeTask = await this.waitForTask(probeTaskId, 120); // 2 min timeout for probe
      const probeResult = probeTask.result?.[0];
      
      if (!probeResult) {
        throw new Error('Probe task completed but returned no result');
      }
      
      // Extract total reviews count (like Python script)
      const totalReviews = probeResult.reviews_count || probeResult.total_count || probeResult.items_count || probeResult.items?.length || 0;
      this.log.info(`Probe found ${totalReviews} total reviews`);
      
      // STEP 3: Calculate full depth and run full pull (use all available reviews)
      const fullDepth = totalReviews; // Import all available reviews
      const roundedDepth = Math.ceil(fullDepth / 10) * 10; // Round up to billing unit (like Python)
      
      this.log.info(`Will pull ${roundedDepth} reviews (rounded for billing)`);
      
      const fullPullTaskData = [{
        place_id: placeId,
        location_name: locationName,
        language_name: "English",
        depth: roundedDepth,
        sort_by: "newest",
        tag: `robust_fullpull_${businessId}`,
      }];
      
      this.log.debug(`Submitting full-pull task (depth=${roundedDepth})`);
      const fullPullResponse = await this.makeRequest('business_data/google/reviews/task_post', fullPullTaskData);
      
      if (!fullPullResponse?.tasks?.[0]?.id) {
        throw new Error('Failed to create full-pull task');
      }
      
      const fullPullTaskId = fullPullResponse.tasks[0].id;
      this.log.debug(`Full-pull task created: ${fullPullTaskId}`);
      
      // STEP 4: Wait for completion based on actual database import count (no arbitrary timeouts)
      const expectedReviews = probeResult?.items_count || probeResult?.reviews_count || probeResult?.total_count || 0;
      this.log.info(`Expected ${expectedReviews} reviews to be imported, using completion-based polling`);
      
      // STEP 5: Wait for import completion - the completion polling handles all processing automatically!
      await this.waitForImportCompletion(fullPullTaskId, businessId, 'google', expectedReviews);
      
      // Get final count from database after completion
      const finalReviews = await storage.getExternalReviewsByBusiness(businessId);
      const finalCount = finalReviews.filter(r => r.source === 'google').length;
      
      // Update final job status
      await storage.updateReviewSyncJob(job.id, {
        status: 'completed',
        reviewsFound: expectedReviews,
        reviewsImported: finalCount,
        completedAt: new Date(),
      });
      
      this.log.info(`🎉 Robust Google sync complete: Job ${job.id} - ${finalCount} reviews imported`);
      return { 
        success: true, 
        jobId: job.id, 
        reviewsImported: finalCount 
      };
      
    } catch (error: any) {
      this.log.error('Robust sync failed:', error);
      return { 
        success: false, 
        jobId: '', 
        reviewsImported: 0, 
        error: error.message 
      };
    }
  }

  // DATAFORSEO PROBE → FULL-PULL: Official workflow as specified in their documentation
  async startGoogleReviewsSync(businessId: string, businessName: string, placeId?: string, depth: number = 50): Promise<{ jobId: string; taskId: string }> {
    try {
      this.log.info(`Starting DataForSEO probe-full-pull workflow for ${businessName}`);
      
      if (!placeId) {
        throw new Error('place_id is required for DataForSEO probe → full-pull workflow');
      }
      
      // Get dynamic location from place_id
      const locationName = await this.getLocationFromPlaceId(placeId);
      
      // STEP 1: PROBE with depth=10 (exactly as DataForSEO specified)
      const probeTag = `g_probe_${businessId}`;
      const probeTaskData = [{
        place_id: placeId,
        location_name: locationName,
        language_name: "English",
        depth: 10, // CRITICAL: depth=10 probe as DataForSEO specified
        sort_by: "newest",
        tag: probeTag, // $tag for tracking in webhook
        postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/postback?id={$id}&tag={$tag}&token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
      }];

      console.log(`🔍 STEP 1: Sending probe (depth=10) with tag: ${probeTag}`);
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', probeTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        throw new Error('Failed to create Google probe task');
      }

      const probeTaskId = taskResponse.tasks[0].id;
      
      // Create sync job for tracking probe → full-pull workflow
      const { storage } = await import('../storage');
      const syncJob = await storage.createReviewSyncJob({
        businessId,
        source: 'google',
        dataforSeoTaskId: probeTaskId,
        status: 'processing', // Will be updated when probe completes
        requestedAt: new Date(),
        metadata: JSON.stringify({
          approach: 'probe_fullpull',
          phase: 'probe',
          probeTaskId,
          placeId,
          businessName,
          locationName,
          requestedDepth: depth
        })
      });

      this.log.info(`Probe task ${probeTaskId} created, job ${syncJob.id} - webhook will trigger full-pull`);
      return { jobId: syncJob.id, taskId: probeTaskId };
      
    } catch (error) {
      console.error('Failed to start Google probe → full-pull:', error);
      throw error;
    }
  }

  // DATAFORSEO WORKFLOW: Continue to full-pull after probe completes (called by webhook)
  async continueGoogleFullPull(syncJob: any, probeResult: any): Promise<void> {
    try {
      const metadata = JSON.parse(syncJob.metadata || '{}');
      
      // CRITICAL FIX: Parse DataForSEO structure correctly
      // DataForSEO nests counts under result[0].reviews_count or total_count/items_count
      let totalReviews = 0;
      if (probeResult.reviews_count) {
        totalReviews = probeResult.reviews_count;
      } else if (probeResult.total_count) {
        totalReviews = probeResult.total_count;
      } else if (probeResult.items_count) {
        totalReviews = probeResult.items_count;
      } else if (probeResult.items && Array.isArray(probeResult.items)) {
        totalReviews = probeResult.items.length; // Fallback to actual items count
      }
      
      console.log(`🔍 PROBE RESULT STRUCTURE:`, {
        reviews_count: probeResult.reviews_count,
        total_count: probeResult.total_count,
        items_count: probeResult.items_count,
        items_length: probeResult.items?.length,
        calculated_total: totalReviews
      });
      
      const requestedDepth = metadata.requestedDepth || 50;
      
      // Calculate optimal depth (DataForSEO billing is per 10 reviews)
      const fullDepth = Math.min(totalReviews, requestedDepth);
      const roundedDepth = Math.ceil(fullDepth / 10) * 10; // Round up to billing unit
      
      console.log(`📊 PROBE RESULT: Found ${totalReviews} total reviews, pulling ${roundedDepth} (rounded for billing)`);
      
      // STEP 2: FULL-PULL with calculated depth (exactly as DataForSEO specified)
      const fullPullTag = `g_fullpull_${syncJob.businessId}`;
      const fullPullTaskData = [{
        place_id: metadata.placeId,
        location_name: metadata.locationName,
        language_name: "English",
        depth: roundedDepth, // Calculated from probe result
        sort_by: "newest",
        tag: fullPullTag, // $tag for tracking in webhook
        postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/postback?id={$id}&tag={$tag}&token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
      }];

      console.log(`⚡ STEP 2: Sending full-pull (depth=${roundedDepth}) with tag: ${fullPullTag}`);
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', fullPullTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        throw new Error('Failed to create Google full-pull task');
      }

      const fullPullTaskId = taskResponse.tasks[0].id;
      
      // Update sync job with full-pull task ID and metadata
      const { storage } = await import('../storage');
      await storage.updateReviewSyncJob(syncJob.id, {
        dataforSeoTaskId: fullPullTaskId, // Update to track full-pull task
        metadata: JSON.stringify({
          ...metadata,
          phase: 'fullpull',
          fullPullTaskId,
          totalReviewsFound: totalReviews,
          pullDepth: roundedDepth
        })
      });

      console.log(`✅ FULL-PULL TASK: ${fullPullTaskId} created - webhook will deliver all ${roundedDepth} reviews`);
      
    } catch (error) {
      console.error('Failed to continue Google full-pull:', error);
      throw error;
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
      
      // Get dynamic location from place_id
      const locationName = placeId ? await this.getLocationFromPlaceId(placeId) : 'United States';
      
      // DataForSEO Official Format: place_id + location_name + language_name + depth + sort_by + postback_url
      const reviewsTaskData = [{
        place_id: placeId,
        location_name: locationName, // Dynamic location based on business place_id
        language_name: "English",
        depth: depth, // Multiples of 10 for billing
        sort_by: "newest", // DataForSEO recommended sort
        postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/pingback?token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
      }];

      // Don't log postback_url with token for security
      const logData = reviewsTaskData.map(task => ({ ...task, postback_url: '[WEBHOOK_URL_WITH_AUTH]' }));
      console.log(`🚀 DataForSEO BATCH: depth=${depth} (optimized for multi-business platform)`, JSON.stringify(logData, null, 2));
      const taskResponse = await this.makeRequest('business_data/google/reviews/task_post', reviewsTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        console.log('Failed to create Google Reviews task');
        return [];
      }

      const taskId = taskResponse.tasks[0].id;
      console.log(`🎯 DataForSEO Task Created: ${taskId}, polling for ALL ${depth} reviews...`);
      
      // CRITICAL: Save sync job for webhook mapping
      const { storage } = await import('../storage');
      const syncJob = await storage.createReviewSyncJob({
        businessId,
        source: 'google',
        dataforSeoTaskId: taskId,
        status: 'pending',
        requestedAt: new Date()
      });
      this.log.debug(`Sync job created: ${syncJob.id} tracking task ${taskId}`);
      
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
              reviewerName: review.profile_name || 'Anonymous', // ✅ Fixed: Use profile_name
              reviewerAvatar: review.profile_image_url || null, // ✅ Fixed: Use profile_image_url
              rating: (review.rating as any)?.value || review.rating || 3,
              reviewText: review.review_text || '',
              reviewDate: review.timestamp ? new Date(review.timestamp) : new Date(), // ✅ Fixed: Use timestamp
              sourceUrl: review.review_url || null, // ✅ Fixed: Use review_url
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
      this.log.error(`DataForSEO API error (depth ${depth}):`, error);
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
      this.log.error(`Error in comprehensive Google review sync:`, error);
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
      this.log.error(`Error in background batch processing:`, error);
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

  // ASYNC CHUNKED: Start TripAdvisor reviews sync using DataForSEO's chunked approach
  async startTripAdvisorReviewsSync(businessId: string, businessName: string, tripadvisorUrl?: string, location: string = 'United States'): Promise<{ jobId: string; taskId: string }> {
    try {
      // CRITICAL: Require explicit TripAdvisor URL - no keyword fallback
      if (!tripadvisorUrl) {
        throw new Error('TripAdvisor URL is required for review sync. Please configure the TripAdvisor URL in business settings.');
      }
      
      console.log(`🚀 TRIPADVISOR CHUNKED: Starting sync for ${businessName} using TripAdvisor URL path`);
      
      // DataForSEO CHUNKED APPROACH: First create probe task (depth=10) to get total count
      const probeTaskData = [{
        url_path: this.extractTripAdvisorUrlPath(tripadvisorUrl),
        location_name: location,
        language_name: "English",
        depth: 10, // Probe to get reviews_count
        sort_by: "most_recent", // DataForSEO recommended for chunking
        tag: `ta_probe_${businessId}`,
        postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/pingback?token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
      }];

      const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', probeTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        throw new Error('Failed to create TripAdvisor probe task');
      }

      const taskId = taskResponse.tasks[0].id;
      
      // Create sync job for tracking with TripAdvisor chunked metadata
      const { storage } = await import('../storage');
      const syncJob = await storage.createReviewSyncJob({
        businessId,
        source: 'tripadvisor',
        dataforSeoTaskId: taskId,
        status: 'pending',
        requestedAt: new Date(),
        metadata: JSON.stringify({
          approach: 'chunked',
          phase: 'probe',
          tripadvisorUrl,
          businessName,
          location
        })
      });

      console.log(`✅ TRIPADVISOR PROBE: Task ${taskId} created, job ${syncJob.id} - chunked sync will auto-continue via webhook`);
      return { jobId: syncJob.id, taskId };
      
    } catch (error) {
      console.error('Failed to start TripAdvisor chunked sync:', error);
      throw error;
    }
  }

  // HELPER: Extract url_path from full TripAdvisor URL
  private extractTripAdvisorUrlPath(url: string): string {
    try {
      const urlObj = new URL(url);
      return urlObj.pathname.substring(1); // Remove leading slash
    } catch {
      // If not a full URL, assume it's already a url_path
      return url.startsWith('/') ? url.substring(1) : url;
    }
  }

  // TRIPADVISOR CHUNKED CONTINUATION: Handle chunked pull after probe completes
  async continueTripAdvisorChunkedSync(syncJob: any, probeResult: any): Promise<void> {
    try {
      const metadata = JSON.parse(syncJob.metadata || '{}');
      const totalReviews = probeResult.reviews_count || 0;
      const chunkSize = 100; // DataForSEO recommended chunk size
      const roundedChunkSize = Math.ceil(chunkSize / 10) * 10; // Round to billing units
      
      console.log(`📊 TRIPADVISOR CHUNKED: ${totalReviews} total reviews found, starting ${roundedChunkSize}-review chunks`);
      
      // 🚀 IMMEDIATE DASHBOARD UPDATE: Update reviewsFound as soon as probe completes
      const { storage } = await import('../storage');
      await storage.updateReviewSyncJob(syncJob.id, {
        reviewsFound: totalReviews,
      });
      console.log(`⚡ IMMEDIATE UPDATE: Dashboard now shows ${totalReviews} total available TripAdvisor reviews`);
      
      // Create first chunk task
      const chunkTaskData = [{
        url_path: this.extractTripAdvisorUrlPath(metadata.tripadvisorUrl),
        location_name: metadata.location,
        language_name: "English", 
        depth: roundedChunkSize,
        sort_by: "most_recent",
        tag: `ta_chunk_1_${syncJob.businessId}`,
        postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/pingback?token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
      }];

      const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', chunkTaskData);
      
      if (!taskResponse.tasks?.[0]?.id) {
        throw new Error('Failed to create TripAdvisor chunk task');
      }

      const chunkTaskId = taskResponse.tasks[0].id;
      
      // FIXED: Update sync job with chunked tracking AND record chunk task mapping
      await storage.updateReviewSyncJob(syncJob.id, {
        dataforSeoTaskId: chunkTaskId, // Track current chunk task
        metadata: JSON.stringify({
          ...metadata,
          phase: 'chunking',
          totalReviews,
          chunkSize: roundedChunkSize,
          chunkNumber: 1,
          collectedReviewIds: [],
          noNewInRow: 0,
          chunkTaskIds: [chunkTaskId] // Track all chunk task IDs for webhook correlation
        })
      });

      console.log(`🔄 TRIPADVISOR CHUNK 1: Task ${chunkTaskId} created for ${roundedChunkSize} reviews`);
      
    } catch (error) {
      console.error('Failed to continue TripAdvisor chunked sync:', error);
      throw error;
    }
  }

  // TRIPADVISOR CHUNKED PROCESSING: Handle chunk results and continue chunking
  async processTripAdvisorChunk(syncJob: any, chunkResult: any): Promise<void> {
    try {
      const metadata = JSON.parse(syncJob.metadata || '{}');
      const { storage } = await import('../storage');
      
      // Extract reviews and deduplicate by review_id
      const reviews: any[] = chunkResult.items || [];
      const existingReviewIds = new Set(metadata.collectedReviewIds || []);
      const newReviews = reviews.filter(review => 
        review.review_id && !existingReviewIds.has(review.review_id)
      );
      
      console.log(`📊 CHUNK ${metadata.chunkNumber}: ${reviews.length} reviews returned, ${newReviews.length} new (${existingReviewIds.size} already collected)`);
      
      // Process and save new reviews
      if (newReviews.length > 0) {
        const processedReviews = newReviews.map((review): InsertExternalReview => ({
          businessId: syncJob.businessId,
          source: 'tripadvisor',
          sourceReviewId: review.review_id,
          reviewerName: review.profile_name || 'Anonymous', // ✅ Fixed: Use profile_name
          reviewerAvatar: review.profile_image_url || null, // ✅ Fixed: Use profile_image_url
          rating: (review.rating as any)?.value || review.rating || 3,
          reviewText: review.review_text || '',
          reviewDate: review.timestamp ? new Date(review.timestamp) : new Date(), // ✅ Fixed: Use timestamp
          sourceUrl: review.review_url || null, // ✅ Fixed: Use review_url
          metadata: JSON.stringify(review)
        }));

        await storage.bulkCreateExternalReviews(processedReviews);
        
        // Update collected IDs
        newReviews.forEach(review => existingReviewIds.add(review.review_id));
      }
      
      // Update metadata with progress
      const newNoNewInRow = newReviews.length === 0 ? (metadata.noNewInRow || 0) + 1 : 0;
      const updatedMetadata = {
        ...metadata,
        collectedReviewIds: Array.from(existingReviewIds),
        noNewInRow: newNoNewInRow
      };
      
      // Check stopping conditions (DataForSEO chunked approach)
      const shouldContinue = existingReviewIds.size < metadata.totalReviews && newNoNewInRow < 2;
      
      if (shouldContinue) {
        // Create next chunk
        const nextChunkNumber = metadata.chunkNumber + 1;
        // CRITICAL: Require explicit TripAdvisor URL - no keyword fallback
        if (!metadata.tripadvisorUrl) {
          throw new Error('TripAdvisor URL is required for chunk continuation. No keyword fallback allowed.');
        }
        
        const nextChunkTaskData = [{
          url_path: this.extractTripAdvisorUrlPath(metadata.tripadvisorUrl),
          location_name: metadata.location,
          language_name: "English",
          depth: metadata.chunkSize,
          sort_by: "most_recent",
          tag: `ta_chunk_${nextChunkNumber}_${syncJob.businessId}`,
          postback_url: `https://${process.env.REPLIT_DOMAIN}/api/dataforseo/pingback?token=${encodeURIComponent(process.env.DATAFORSEO_WEBHOOK_SECRET || '')}`
        }];

        const taskResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', nextChunkTaskData);
        
        if (taskResponse.tasks?.[0]?.id) {
          const nextTaskId = taskResponse.tasks[0].id;
          
          // FIXED: Update job with new chunk task AND track all chunk IDs
          const chunkTaskIds = metadata.chunkTaskIds || [];
          chunkTaskIds.push(nextTaskId);
          
          await storage.updateReviewSyncJob(syncJob.id, {
            dataforSeoTaskId: nextTaskId,
            metadata: JSON.stringify({
              ...updatedMetadata,
              chunkNumber: nextChunkNumber,
              chunkTaskIds // Track all chunk task IDs for webhook correlation
            })
          });
          
          console.log(`🔄 TRIPADVISOR CHUNK ${nextChunkNumber}: Continuing chunked sync (${existingReviewIds.size}/${metadata.totalReviews} collected)`);
        } else {
          throw new Error('Failed to create next TripAdvisor chunk task');
        }
      } else {
        // Chunked sync complete
        await storage.updateReviewSyncJob(syncJob.id, {
          status: 'completed',
          completedAt: new Date(),
          reviewsFound: metadata.totalReviews,
          reviewsImported: existingReviewIds.size,
          metadata: JSON.stringify(updatedMetadata)
        });
        
        console.log(`✅ TRIPADVISOR CHUNKED COMPLETE: ${existingReviewIds.size}/${metadata.totalReviews} reviews imported via ${metadata.chunkNumber} chunks`);
      }
      
    } catch (error) {
      console.error('Failed to process TripAdvisor chunk:', error);
      throw error;
    }
  }

  // ROBUST POLLING: TripAdvisor reviews sync using direct polling (no webhooks)
  async startRobustTripAdvisorReviewsSync(businessId: string, businessName: string, tripadvisorUrl?: string, location: string = 'United States'): Promise<{ success: boolean; jobId: string; reviewsImported: number; error?: string }> {
    try {
      // CRITICAL: Require explicit TripAdvisor URL - no keyword fallback
      if (!tripadvisorUrl) {
        throw new Error('TripAdvisor URL is required for review sync. Please configure the TripAdvisor URL in business settings.');
      }
      
      console.log(`🔥 ROBUST TRIPADVISOR SYNC: Starting synchronous TripAdvisor reviews import for business ${businessId}`);
      
      // Create sync job for tracking
      const { storage } = await import('../storage');
      const job = await storage.createReviewSyncJob({
        businessId,
        source: 'tripadvisor',
        status: 'pending',
        requestedAt: new Date(),
        dataforSeoTaskId: null,
        taskDepth: 10, // Start with probe depth
        maxPollingMinutes: 45, // Time budget like Google implementation
      });
      
      // STEP 1: Run probe with depth=10 to get total count
      const probeTaskData = [{
        url_path: this.extractTripAdvisorUrlPath(tripadvisorUrl),
        location_name: location,
        language_name: "English",
        depth: 10, // Probe to get total count
        sort_by: "most_recent",
        tag: `robust_ta_probe_${businessId}`,
      }];
      
      console.log(`🔍 ROBUST TRIPADVISOR SYNC: Submitting probe task (depth=10)`);
      const probeResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', probeTaskData);
      
      if (!probeResponse?.tasks?.[0]?.id) {
        throw new Error('Failed to create TripAdvisor probe task');
      }
      
      const probeTaskId = probeResponse.tasks[0].id;
      console.log(`✅ ROBUST TRIPADVISOR SYNC: Probe task created: ${probeTaskId}`);
      
      // Update job with probe task ID
      await storage.updateReviewSyncJob(job.id, {
        dataforSeoTaskId: probeTaskId,
        status: 'running',
        startedAt: new Date(),
      });
      
      // STEP 2: Wait for probe to complete using robust polling
      const probeTask = await this.waitForTask(probeTaskId, 120, 'tripadvisor'); // 2 min timeout for probe
      const probeResult = probeTask.result?.[0];
      
      if (!probeResult) {
        throw new Error('Probe task completed but returned no result');
      }
      
      // Extract total reviews count
      const totalReviews = probeResult.reviews_count || probeResult.total_count || probeResult.items_count || probeResult.items?.length || 0;
      console.log(`📊 ROBUST TRIPADVISOR SYNC: Probe found ${totalReviews} total reviews`);
      
      // 🚀 IMMEDIATE DASHBOARD UPDATE: Update reviewsFound as soon as probe completes
      await storage.updateReviewSyncJob(job.id, {
        reviewsFound: totalReviews,
      });
      console.log(`⚡ IMMEDIATE UPDATE: Dashboard now shows ${totalReviews} total available TripAdvisor reviews`);
      
      // STEP 3: Calculate smart depth - only pull NEW reviews we don't have
      const existingReviews = await storage.getExternalReviewsBySource(businessId, 'tripadvisor');
      const existingCount = existingReviews.length;
      const newReviewsNeeded = Math.max(0, totalReviews - existingCount);
      
      console.log(`📋 SMART DEPTH: Already have ${existingCount} TripAdvisor reviews, need ${newReviewsNeeded} new ones`);
      
      if (newReviewsNeeded === 0) {
        console.log(`✅ SMART DEPTH: No new reviews needed, all ${totalReviews} reviews already imported`);
        
        await storage.updateReviewSyncJob(job.id, {
          status: 'completed',
          completedAt: new Date(),
          reviewsImported: 0,
          errorMessage: null
        });
        
        return { success: true, jobId: job.id, reviewsImported: 0 };
      }
      
      // Calculate efficient depth - round to billing units (multiples of 10), use DataForSEO max limit
      const smartDepth = Math.max(10, Math.min(Math.ceil(newReviewsNeeded / 10) * 10, 4490));
      
      if (newReviewsNeeded <= 10) {
        // For small deltas (1-10), use probe results directly
        console.log(`📋 SMALL DELTA: Only ${newReviewsNeeded} new reviews needed, using probe results`);
        
        const probeReviews = probeResult.items || [];
        if (probeReviews.length > 0) {
          const reviewData = this.transformTripAdvisorReviews(probeReviews, businessId);
          const savedReviews = await storage.upsertExternalReviews(reviewData);
          
          await storage.updateReviewSyncJob(job.id, {
            status: 'completed',
            completedAt: new Date(),
            reviewsImported: savedReviews.length,
            errorMessage: null
          });
          
          console.log(`✅ SMALL DELTA: Successfully imported ${savedReviews.length} reviews from probe`);
          return { success: true, jobId: job.id, reviewsImported: savedReviews.length };
        }
      }
      
      if (newReviewsNeeded > 10) {
        console.log(`🎯 ROBUST TRIPADVISOR SYNC: Starting smart pull for ${smartDepth} reviews (${newReviewsNeeded} new needed)`);
        
        const fullTaskData = [{
          url_path: this.extractTripAdvisorUrlPath(tripadvisorUrl),
          location_name: location,
          language_name: "English",
          depth: smartDepth,
          sort_by: "most_recent",
          tag: `robust_ta_full_${businessId}`,
        }];
        
        const fullResponse = await this.makeRequest('business_data/tripadvisor/reviews/task_post', fullTaskData);
        
        if (!fullResponse?.tasks?.[0]?.id) {
          throw new Error('Failed to create TripAdvisor full task');
        }
        
        const fullTaskId = fullResponse.tasks[0].id;
        console.log(`🚀 ROBUST TRIPADVISOR SYNC: Full task created: ${fullTaskId}`);
        
        // Update job to track full task
        await storage.updateReviewSyncJob(job.id, {
          dataforSeoTaskId: fullTaskId,
        });
        
        // STEP 4: Wait for full task to complete
        const fullTask = await this.waitForTask(fullTaskId, 600, 'tripadvisor'); // 10 min timeout for smart pull
        const fullResult = fullTask.result?.[0];
        
        if (fullResult?.items) {
          const reviews = fullResult.items;
          console.log(`📥 ROBUST TRIPADVISOR SYNC: Processing ${reviews.length} reviews (smart depth: ${smartDepth})`);
          
          // Process reviews with corrected field mappings
          const processedReviews = reviews
            .filter((review: any) => review.review_id)
            .map((review: any): InsertExternalReview => ({
              businessId: businessId,
              source: 'tripadvisor',
              sourceReviewId: review.review_id!,
              reviewerName: review.profile_name || 'Anonymous', // ✅ Fixed: Use profile_name
              reviewerAvatar: review.profile_image_url || null, // ✅ Fixed: Use profile_image_url
              rating: (review.rating as any)?.value || review.rating || 3,
              reviewText: review.review_text || '',
              reviewDate: review.timestamp ? new Date(review.timestamp) : new Date(), // ✅ Fixed: Use timestamp
              sourceUrl: review.review_url || null, // ✅ Fixed: Use review_url
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment((review.rating as any)?.value || review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          
          // Save reviews to database with deduplication
          const existingReviews = await storage.getExternalReviewsByBusiness(businessId);
          const existingIds = new Set(existingReviews.map(r => r.sourceReviewId));
          const newReviews = processedReviews.filter(r => !existingIds.has(r.sourceReviewId));
          
          console.log(`💾 ROBUST TRIPADVISOR SYNC: Processing ${reviews.length} reviews, ${newReviews.length} are new`);
          
          if (newReviews.length > 0) {
            await storage.bulkCreateExternalReviews(newReviews);
          }
          
          // Update business TripAdvisor review count
          const totalTripAdvisorReviews = await storage.getExternalReviewsBySource(businessId, 'tripadvisor');
          await storage.updateBusiness(businessId, {
            tripadvisorReviewCount: totalTripAdvisorReviews.length,
            lastSyncDate: new Date()
          });
          console.log(`📊 BUSINESS UPDATE: Updated TripAdvisor count to ${totalTripAdvisorReviews.length} reviews`);
          
          // Mark job as completed
          await storage.updateReviewSyncJob(job.id, {
            status: 'completed',
            reviewsFound: reviews.length,
            reviewsImported: newReviews.length,
            completedAt: new Date()
          });
          
          console.log(`🎉 ROBUST TRIPADVISOR SYNC COMPLETE: Job ${job.id} - Found ${reviews.length}, Imported ${newReviews.length} new reviews`);
          return { 
            success: true, 
            jobId: job.id, 
            reviewsImported: newReviews.length 
          };
        }
      } else {
        // Use probe results if total is small
        const reviews = probeResult.items || [];
        console.log(`📥 ROBUST TRIPADVISOR SYNC: Using probe results (${reviews.length} reviews)`);
        
        if (reviews.length > 0) {
          // Process reviews with corrected field mappings
          const processedReviews = reviews
            .filter((review: any) => review.review_id)
            .map((review: any): InsertExternalReview => ({
              businessId: businessId,
              source: 'tripadvisor',
              sourceReviewId: review.review_id!,
              reviewerName: review.profile_name || 'Anonymous', // ✅ Fixed: Use profile_name
              reviewerAvatar: review.profile_image_url || null, // ✅ Fixed: Use profile_image_url
              rating: (review.rating as any)?.value || review.rating || 3,
              reviewText: review.review_text || '',
              reviewDate: review.timestamp ? new Date(review.timestamp) : new Date(), // ✅ Fixed: Use timestamp
              sourceUrl: review.review_url || null, // ✅ Fixed: Use review_url
              isApproved: false,
              isPublished: false,
              tags: [],
              sentiment: this.determineSentiment((review.rating as any)?.value || review.rating || 3),
              response: null,
              responseDate: null,
              metadata: JSON.stringify(review)
            }));
          
          // Save reviews to database with deduplication
          const existingReviews = await storage.getExternalReviewsByBusiness(businessId);
          const existingIds = new Set(existingReviews.map(r => r.sourceReviewId));
          const newReviews = processedReviews.filter(r => !existingIds.has(r.sourceReviewId));
          
          if (newReviews.length > 0) {
            await storage.bulkCreateExternalReviews(newReviews);
          }
          
          // Update business TripAdvisor review count
          const totalTripAdvisorReviews = await storage.getExternalReviewsBySource(businessId, 'tripadvisor');
          await storage.updateBusiness(businessId, {
            tripadvisorReviewCount: totalTripAdvisorReviews.length,
            lastSyncDate: new Date()
          });
          console.log(`📊 BUSINESS UPDATE: Updated TripAdvisor count to ${totalTripAdvisorReviews.length} reviews`);
          
          // Mark job as completed
          await storage.updateReviewSyncJob(job.id, {
            status: 'completed',
            reviewsFound: reviews.length,
            reviewsImported: newReviews.length,
            completedAt: new Date()
          });
          
          console.log(`🎉 ROBUST TRIPADVISOR SYNC COMPLETE: Job ${job.id} - Found ${reviews.length}, Imported ${newReviews.length} new reviews`);
          return { 
            success: true, 
            jobId: job.id, 
            reviewsImported: newReviews.length 
          };
        }
      }
      
      // No reviews found case
      await storage.updateReviewSyncJob(job.id, {
        status: 'completed',
        reviewsFound: 0,
        reviewsImported: 0,
        completedAt: new Date()
      });
      
      console.log(`🎉 ROBUST TRIPADVISOR SYNC COMPLETE: Job ${job.id} - No reviews found`);
      return { 
        success: true, 
        jobId: job.id, 
        reviewsImported: 0 
      };
      
    } catch (error: any) {
      this.log.error('Robust TripAdvisor sync failed:', error);
      return { 
        success: false, 
        jobId: '', 
        reviewsImported: 0, 
        error: error.message 
      };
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
      this.log.error(`Error in metadata discovery:`, error);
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

}

export const dataForSEOService = new DataForSEOService();
