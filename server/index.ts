import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { storage } from "./storage";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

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
