import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { storage } from "./storage";

const app = express();

// Trust proxy in production for secure cookies behind reverse proxy
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(express.json({ limit: '200mb' })); // Increased for DataForSEO webhook payloads
app.use(express.urlencoded({ extended: false, limit: '200mb' }));

// Session management
const PgSession = connectPgSimple(session);

// Session store configuration with fallback
const sessionStore = process.env.DATABASE_URL 
  ? new PgSession({
      conString: process.env.DATABASE_URL,
      tableName: 'user_sessions',
      createTableIfMissing: true,
    })
  : new session.MemoryStore(); // Fallback for development without DB

if (!process.env.DATABASE_URL) {
  console.warn('DATABASE_URL not set - using in-memory session store (not recommended for production)');
}

app.use(session({
  store: sessionStore,
  secret: process.env.SESSION_SECRET || 'dev-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production', // Enable secure cookies in production
    httpOnly: true,
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    sameSite: 'strict', // CSRF protection
  },
}));


(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
    
    // Start nightly review sync scheduler (2:00 AM every day)
    startNightlyReviewScheduler();
  });
})();

// Nightly job scheduler for automatic review syncing
function startNightlyReviewScheduler() {
  log("Starting nightly review sync scheduler");
  
  // Calculate milliseconds until next 2:00 AM
  function getTimeUntilNextSync(): number {
    const now = new Date();
    const nextSync = new Date();
    
    // Set to 2:00 AM today
    nextSync.setHours(2, 0, 0, 0);
    
    // If it's already past 2 AM today, schedule for tomorrow
    if (now.getTime() > nextSync.getTime()) {
      nextSync.setDate(nextSync.getDate() + 1);
    }
    
    return nextSync.getTime() - now.getTime();
  }
  
  // Schedule first sync
  const initialDelay = getTimeUntilNextSync();
  log(`Next nightly sync scheduled in ${Math.round(initialDelay / 1000 / 60)} minutes`);
  
  setTimeout(() => {
    // Run the first sync and then set up daily interval
    runNightlySync();
    
    // Schedule recurring daily syncs (24 hours = 24 * 60 * 60 * 1000 ms)
    setInterval(() => {
      runNightlySync();
    }, 24 * 60 * 60 * 1000);
    
  }, initialDelay);

  // Background polling system for async DataForSEO task completion
  log("Starting background DataForSEO task polling");
  setInterval(async () => {
    try {
      // Check for pending sync jobs with time budget monitoring
      const pendingSyncJobs = await storage.getReviewSyncJobs();
      const pendingTasks = pendingSyncJobs.filter((job: any) => 
        job.status === 'running' && 
        job.dataforSeoTaskId && 
        job.pollingStartedAt &&
        job.maxPollingMinutes
      );

      if (pendingTasks.length > 0) {
        log(`Background polling: Checking ${pendingTasks.length} pending DataForSEO tasks`);

        for (const job of pendingTasks) {
          const pollingDurationMinutes = Math.floor(
            (new Date().getTime() - new Date(job.pollingStartedAt!).getTime()) / (1000 * 60)
          );

          // Check if job has exceeded time budget
          if (pollingDurationMinutes > (job.maxPollingMinutes || 45)) {
            log(`Task ${job.dataforSeoTaskId} exceeded time budget (${pollingDurationMinutes}m)`);
            await storage.updateReviewSyncJob(job.id, {
              status: 'queued_timeout',
              errorMessage: `Task exceeded ${job.maxPollingMinutes}m time budget`,
              completedAt: new Date()
            });
          } else {
            // ACTIVE FALLBACK POLLING: Check DataForSEO task status directly
            try {
              // Import DataForSEO service for active polling
              const { dataForSEOService } = await import('./services/dataforseo');
              
              const resultsResponse = await dataForSEOService.makeGetRequest(
                `business_data/google/reviews/task_get/${job.dataforSeoTaskId}`
              );
              
              const task = resultsResponse.tasks?.[0];
              
              if (task?.status_code === 20000 && task?.result) {
                // Task completed - process reviews immediately (fallback for missed pingbacks)
                const reviews = task.result[0]?.items || [];
                log(`Active polling: Task ${job.dataforSeoTaskId} completed with ${reviews.length} reviews`);
                
                const processedReviews = reviews
                  .filter((review: any) => review.review_id)
                  .map((review: any) => ({
                    businessId: job.businessId,
                    source: job.source as 'google' | 'tripadvisor',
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
                    sentiment: 'neutral' as const,
                    response: null,
                    responseDate: null,
                    metadata: JSON.stringify(review)
                  }));

                const importedReviews = await storage.bulkCreateExternalReviews(processedReviews);
                
                await storage.updateReviewSyncJob(job.id, {
                  status: 'completed',
                  reviewsFound: reviews.length,
                  reviewsImported: importedReviews.length,
                  completedAt: new Date()
                });

                log(`🎉 Active polling complete: ${importedReviews.length} reviews imported for business ${job.businessId}`);

              } else if (task?.status_code && task.status_code !== 40601 && task.status_code !== 40602) {
                // Task failed with non-retriable error
                const errorMessage = `DataForSEO task failed with status ${task.status_code}: ${task.status_message}`;
                await storage.updateReviewSyncJob(job.id, {
                  status: 'failed',
                  errorMessage,
                  completedAt: new Date()
                });
                log(`❌ Active polling: ${errorMessage}`);
              }
              // For 40601/40602 (retriable), keep monitoring

              // Update last polled timestamp
              await storage.updateReviewSyncJob(job.id, {
                lastPolledAt: new Date()
              });

            } catch (taskError) {
              log(`⚠️ Active polling error for task ${job.dataforSeoTaskId}: ${taskError}`);
            }
          }
        }
      }

    } catch (error) {
      log(`💥 Background polling error: ${error}`);
    }
  }, 60000); // Poll every 60 seconds
}

// Execute nightly comprehensive review sync for all businesses
async function runNightlySync() {
  log("🌙 Starting nightly comprehensive review sync for all businesses");
  
  try {
    // Get all businesses from storage
    const businesses = await storage.getAllBusinesses();
    log(`Found ${businesses.length} businesses to sync`);
    
    // Process each business sequentially to avoid overwhelming APIs
    for (const business of businesses) {
      try {
        log(`🔄 Syncing reviews for ${business.name}...`);
        
        // Sync Google reviews if configured
        if (business.googleReviewUrl) {
          await syncBusinessReviews(business.id, 'google');
        }
        
        // Sync TripAdvisor reviews if configured  
        if (business.tripadvisorReviewUrl) {
          await syncBusinessReviews(business.id, 'tripadvisor');
        }
        
        // Add delay between businesses to be respectful to APIs
        await new Promise(resolve => setTimeout(resolve, 5000)); // 5 second delay
        
      } catch (error) {
        log(`❌ Error syncing ${business.name}: ${error}`);
        // Continue with next business even if one fails
      }
    }
    
    log("✅ Nightly comprehensive review sync completed");
    
  } catch (error) {
    log(`💥 Fatal error in nightly sync: ${error}`);
  }
}

// Helper function to sync reviews for a specific business
async function syncBusinessReviews(businessId: string, source: 'google' | 'tripadvisor') {
  try {
    const response = await fetch(`http://localhost:${parseInt(process.env.PORT || '5000', 10)}/api/businesses/${businessId}/sync-reviews/comprehensive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ source })
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const result = await response.json();
    log(`✅ ${source} sync complete: ${result.newReviewsImported} new reviews imported for business ${businessId}`);
    
  } catch (error) {
    log(`❌ Failed to sync ${source} reviews for business ${businessId}: ${error}`);
    throw error;
  }
}
