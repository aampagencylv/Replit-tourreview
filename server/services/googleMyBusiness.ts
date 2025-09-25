import type { InsertExternalReview } from '@shared/schema';

interface GoogleOAuthCredentials {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface GoogleBusinessAccount {
  accountId: string;
  name: string;
  role: string;
  state: {
    status: string;
  };
}

interface GoogleBusinessLocation {
  locationId: string;
  name: string;
  placeId: string;
  phoneNumber?: string;
  address?: {
    addressLines: string[];
    locality: string;
    administrativeArea: string;
    postalCode: string;
    regionCode: string;
  };
}

interface GoogleReviewReply {
  comment: string;
  updateTime: string;
}

interface GoogleBusinessReview {
  reviewId: string;
  reviewer: {
    profilePhotoUrl?: string;
    displayName?: string;
  };
  starRating: string;
  comment: string;
  createTime: string;
  updateTime: string;
  reviewReply?: GoogleReviewReply;
}

export class GoogleMyBusinessService {
  private credentials: GoogleOAuthCredentials;
  private baseUrl = 'https://mybusinessbusinessinformation.googleapis.com/v1';
  private accountsUrl = 'https://mybusinessaccountmanagement.googleapis.com/v1';
  private reviewsUrl = 'https://businessprofile.googleapis.com/v1';

  constructor() {
    this.credentials = {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || `${process.env.REPLIT_DEPLOYMENT_URL || 'http://localhost:5000'}/api/auth/google/callback`
    };

    if (!this.credentials.clientId || !this.credentials.clientSecret) {
      console.warn('Google My Business credentials not found in environment variables');
    }
  }

  /**
   * Generate OAuth 2.0 authorization URL for Google Business Profile API
   */
  getAuthorizationUrl(state?: string): string {
    const scopes = [
      'https://www.googleapis.com/auth/business.manage'
    ];

    const params = new URLSearchParams({
      client_id: this.credentials.clientId,
      redirect_uri: this.credentials.redirectUri,
      scope: scopes.join(' '),
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      ...(state && { state })
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForTokens(code: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresIn: number;
  }> {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: this.credentials.redirectUri,
      }),
    });

    if (!response.ok) {
      throw new Error(`OAuth token exchange failed: ${response.status} ${response.statusText}`);
    }

    const tokens = await response.json();
    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in
    };
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    expiresIn: number;
  }> {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      throw new Error(`Token refresh failed: ${response.status} ${response.statusText}`);
    }

    const tokens = await response.json();
    return {
      accessToken: tokens.access_token,
      expiresIn: tokens.expires_in
    };
  }

  /**
   * Get Google Business accounts for authenticated user
   */
  async getBusinessAccounts(accessToken: string): Promise<GoogleBusinessAccount[]> {
    const response = await fetch(`${this.accountsUrl}/accounts`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to get business accounts: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const accounts = data.accounts || [];
    
    // Parse account ID from name field (accounts/{accountId})
    return accounts.map((account: any) => ({
      ...account,
      accountId: account.name ? account.name.split('/').pop() : undefined
    }));
  }

  /**
   * Get business locations for a specific account
   */
  async getBusinessLocations(accessToken: string, accountId: string): Promise<GoogleBusinessLocation[]> {
    const locations: GoogleBusinessLocation[] = [];
    let nextPageToken: string | undefined;
    
    do {
      const params = new URLSearchParams({
        readMask: 'name,locationKey,metadata,placeId'
      });
      
      if (nextPageToken) {
        params.set('pageToken', nextPageToken);
      }
      
      const response = await fetch(`${this.baseUrl}/accounts/${accountId}/locations?${params}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Failed to get business locations: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      locations.push(...(data.locations || []));
      nextPageToken = data.nextPageToken;
    } while (nextPageToken);
    
    return locations;
  }

  /**
   * Find location by Place ID
   */
  async findLocationByPlaceId(accessToken: string, placeId: string): Promise<{
    accountId: string;
    locationId: string;
  } | null> {
    try {
      const accounts = await this.getBusinessAccounts(accessToken);
      
      for (const account of accounts) {
        const locations = await this.getBusinessLocations(accessToken, account.accountId);
        
        for (const location of locations) {
          // Check for Place ID in various possible locations in the response
          const locationData = location as any;
          const locationPlaceId = locationData.placeId || 
                                locationData.locationKey?.placeId || 
                                locationData.metadata?.placeId ||
                                locationData.place_id;
                                
          if (locationPlaceId === placeId) {
            // Extract location ID from the resource name (accounts/{accountId}/locations/{locationId})
            let locationId = locationData.locationId;
            if (!locationId && locationData.name) {
              const nameParts = locationData.name.split('/');
              locationId = nameParts[nameParts.length - 1];
            }
            
            return {
              accountId: account.accountId,
              locationId: locationId
            };
          }
        }
      }
      
      return null;
    } catch (error) {
      console.error('Error finding location by place ID:', error);
      return null;
    }
  }

  /**
   * Reply to a Google review
   */
  async replyToReview(
    accessToken: string,
    accountId: string,
    locationId: string,
    reviewId: string,
    replyText: string
  ): Promise<boolean> {
    try {
      const response = await fetch(
        `${this.reviewsUrl}/accounts/${accountId}/locations/${locationId}/reviews/${reviewId}:reply`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            comment: replyText
          }),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Failed to reply to review: ${response.status} ${response.statusText}`, errorText);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error replying to review:', error);
      return false;
    }
  }

  /**
   * Get the Google Business profile management URL for a location
   */
  getBusinessManagementUrl(locationId?: string): string {
    if (locationId) {
      return `https://business.google.com/reviews/l/${locationId}`;
    }
    return 'https://business.google.com/manage';
  }

  /**
   * Get review response URL for direct management
   */
  getReviewResponseUrl(locationId: string, reviewId?: string): string {
    const baseUrl = `https://business.google.com/reviews/l/${locationId}`;
    if (reviewId) {
      return `${baseUrl}?reviewId=${reviewId}`;
    }
    return baseUrl;
  }

  /**
   * Get valid access token for business, refreshing if needed
   */
  async getValidAccessToken(businessId: string, storage: any): Promise<string | null> {
    const token = await storage.getGoogleOAuthToken(businessId);
    if (!token) {
      return null;
    }

    // Check if token expires within 2 minutes
    const expiresIn2Minutes = new Date(Date.now() + 2 * 60 * 1000);
    if (token.expiresAt <= expiresIn2Minutes) {
      if (!token.refreshToken) {
        return null; // Cannot refresh, need re-authorization
      }

      try {
        // Refresh token
        const refreshedTokens = await this.refreshAccessToken(token.refreshToken);
        const newExpiresAt = new Date(Date.now() + refreshedTokens.expiresIn * 1000);
        
        await storage.updateGoogleOAuthToken(businessId, {
          accessToken: refreshedTokens.accessToken,
          expiresAt: newExpiresAt
        });
        
        return refreshedTokens.accessToken;
      } catch (error) {
        console.error('Token refresh failed:', error);
        return null;
      }
    }

    return token.accessToken;
  }

  /**
   * Validate if the service is properly configured
   */
  isConfigured(): boolean {
    return !!(this.credentials.clientId && this.credentials.clientSecret);
  }

  /**
   * Generate state parameter for OAuth flow to prevent CSRF attacks
   */
  generateOAuthState(businessId: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2);
    return Buffer.from(`${businessId}:${timestamp}:${random}`).toString('base64');
  }

  /**
   * Parse and validate OAuth state parameter
   */
  parseOAuthState(state: string): { businessId: string; timestamp: number; random: string } | null {
    try {
      const decoded = Buffer.from(state, 'base64').toString('utf8');
      const [businessId, timestampStr, random] = decoded.split(':');
      const timestamp = parseInt(timestampStr, 10);
      
      // Validate state is not older than 10 minutes
      if (Date.now() - timestamp > 10 * 60 * 1000) {
        return null;
      }
      
      return { businessId, timestamp, random };
    } catch (error) {
      return null;
    }
  }
}

export const googleMyBusinessService = new GoogleMyBusinessService();