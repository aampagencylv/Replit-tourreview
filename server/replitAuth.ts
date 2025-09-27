// Replit Auth integration - adapted from blueprint:javascript_log_in_with_replit
import * as client from "openid-client";
import { Strategy, type VerifyFunction } from "openid-client/passport";

import passport from "passport";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import memoize from "memoizee";
import connectPg from "connect-pg-simple";
import { storage } from "./storage";

// Note: REPLIT_DOMAINS may not be available in development, we'll handle this gracefully
const getOidcConfig = memoize(
  async () => {
    return await client.discovery(
      new URL(process.env.ISSUER_URL ?? "https://replit.com/oidc"),
      process.env.REPL_ID!
    );
  },
  { maxAge: 3600 * 1000 }
);

export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: false,
    ttl: sessionTtl,
    tableName: "user_sessions", // Use existing sessions table
  });
  return session({
    secret: process.env.SESSION_SECRET!,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // Only secure in production
      maxAge: sessionTtl,
    },
  });
}

function updateUserSession(
  user: any,
  tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers
) {
  user.claims = tokens.claims();
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = user.claims?.exp;
}

async function upsertUser(claims: any) {
  const user = await storage.upsertUser({
    id: claims["sub"],
    email: claims["email"],
    firstName: claims["first_name"],
    lastName: claims["last_name"],
    profileImageUrl: claims["profile_image_url"],
  });
  
  // Ensure OAuth user has at least one business (for app compatibility)
  const businesses = await storage.getBusinessesByUser(user.id);
  if (businesses.length === 0) {
    await storage.createBusiness({
      userId: user.id,
      name: `${user.firstName || 'User'}'s Business`,
      email: user.email || `user-${user.id}@example.com`,
      ratingThreshold: 4,
      ratingStyle: 'emoji',
      googleReviewCount: 0,
      tripadvisorReviewCount: 0,
      lastGoogleSyncCount: 0,
      lastTripAdvisorSyncCount: 0,
    });
  }
  
  return user;
}

export async function setupReplitAuth(app: Express) {
  // Only setup if we have the required environment variables
  if (!process.env.REPL_ID) {
    console.log('[DEBUG] Replit Auth not configured - REPL_ID not found');
    return;
  }

  const domains = process.env.REPLIT_DOMAINS?.split(",") || [process.env.REPLIT_DOMAIN || 'localhost'];
  
  app.set("trust proxy", 1);
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  const config = await getOidcConfig();

  const verify: VerifyFunction = async (
    tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers,
    verified: passport.AuthenticateCallback
  ) => {
    const user = {};
    updateUserSession(user, tokens);
    
    // Upsert user and ensure business context
    const dbUser = await upsertUser(tokens.claims());
    
    // Get user's businesses for session context
    const businesses = await storage.getBusinessesByUser(dbUser.id);
    const defaultBusiness = businesses[0];
    
    // Store business context in user object for session setup
    (user as any).businessId = defaultBusiness?.id;
    (user as any).userId = dbUser.id;
    
    verified(null, user);
  };

  for (const domain of domains) {
    const strategy = new Strategy(
      {
        name: `replitauth:${domain}`,
        config,
        scope: "openid email profile offline_access",
        callbackURL: `https://${domain}/api/auth/replit/callback`,
      },
      verify,
    );
    passport.use(strategy);
  }

  passport.serializeUser((user: Express.User, cb) => cb(null, user));
  passport.deserializeUser((user: Express.User, cb) => cb(null, user));

  // Replit Auth routes - using /api/auth/replit prefix to avoid conflicts
  app.get("/api/auth/replit/login", (req, res, next) => {
    const strategy = `replitauth:${req.hostname}`;
    passport.authenticate(strategy, {
      prompt: "login consent",
      scope: ["openid", "email", "profile", "offline_access"],
    })(req, res, next);
  });

  app.get("/api/auth/replit/callback", (req, res, next) => {
    const strategy = `replitauth:${req.hostname}`;
    passport.authenticate(strategy, (err: any, user: any) => {
      if (err) {
        console.error('OAuth authentication error:', err);
        return res.redirect('/login?error=oauth_error');
      }
      
      if (!user) {
        console.error('OAuth authentication failed - no user returned');
        return res.redirect('/login?error=oauth_failed');
      }
      
      // Log in the user and set up session
      req.logIn(user, (loginErr: any) => {
        if (loginErr) {
          console.error('Session login error:', loginErr);
          return res.redirect('/login?error=session_error');
        }
        
        // Ensure session has userId and businessId for compatibility
        (req.session as any).userId = user.userId;
        if (user.businessId) {
          (req.session as any).businessId = user.businessId;
        }
        
        console.log('OAuth login successful, redirecting to dashboard');
        // Redirect to dashboard after successful authentication
        return res.redirect('/dashboard');
      });
    })(req, res, next);
  });

  app.get("/api/auth/replit/logout", (req, res) => {
    req.logout(() => {
      res.redirect(
        client.buildEndSessionUrl(config, {
          client_id: process.env.REPL_ID!,
          post_logout_redirect_uri: `${req.protocol}://${req.hostname}`,
        }).href
      );
    });
  });

  console.log('[DEBUG] Replit Auth configured for domains:', domains);
}

export const isReplitAuthenticated: RequestHandler = async (req, res, next) => {
  const user = req.user as any;

  if (!req.isAuthenticated() || !user?.expires_at) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const now = Math.floor(Date.now() / 1000);
  if (now <= user.expires_at) {
    return next();
  }

  const refreshToken = user.refresh_token;
  if (!refreshToken) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  try {
    const config = await getOidcConfig();
    const tokenResponse = await client.refreshTokenGrant(config, refreshToken);
    updateUserSession(user, tokenResponse);
    return next();
  } catch (error) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
};