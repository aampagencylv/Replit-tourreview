import { googlePlacesService } from './google-places.js';

export interface BusinessVerificationResult {
  verified: boolean;
  business?: {
    name: string;
    placeId: string;
    address: string;
    phone?: string;
    website?: string;
    googleReviewUrl?: string;
    totalReviews: number;
    averageRating: number;
  };
  error?: string;
}

export class BusinessVerificationService {
  private googlePlaces = googlePlacesService;

  /**
   * Verify a business using Google Places API
   * Users can provide business name + address, or Google My Business URL
   */
  async verifyBusiness(query: {
    businessName?: string;
    address?: string;
    googleMyBusinessUrl?: string;
    phone?: string;
  }): Promise<BusinessVerificationResult> {
    try {
      console.log('🔍 Verifying business:', query);

      let searchQuery = '';
      let extractedPlaceId: string | undefined;

      // Extract Place ID from Google My Business URL if provided
      if (query.googleMyBusinessUrl) {
        extractedPlaceId = this.extractPlaceIdFromUrl(query.googleMyBusinessUrl);
        if (extractedPlaceId) {
          console.log(`📍 Extracted Place ID from URL: ${extractedPlaceId}`);
        }
      }

      // Build search query for Google Places
      if (query.businessName && query.address) {
        searchQuery = `${query.businessName} ${query.address}`;
      } else if (query.businessName) {
        searchQuery = query.businessName;
      } else {
        return {
          verified: false,
          error: 'Please provide either business name or Google My Business URL'
        };
      }

      // First try to get business details if we have a Place ID
      if (extractedPlaceId) {
        try {
          const businessDetails = await this.googlePlaces.getPlaceDetails(extractedPlaceId);
          if (businessDetails) {
            return {
              verified: true,
              business: {
                name: businessDetails.name,
                placeId: extractedPlaceId,
                address: businessDetails.address,
                phone: businessDetails.phone,
                website: businessDetails.website,
                googleReviewUrl: `https://www.google.com/maps/place/?q=place_id:${extractedPlaceId}`,
                totalReviews: businessDetails.totalReviews || 0,
                averageRating: businessDetails.rating || 0
              }
            };
          }
        } catch (error) {
          console.log('⚠️ Failed to get details for extracted Place ID, falling back to search');
        }
      }

      // Search for business using text search
      console.log(`🔍 Searching for business: "${searchQuery}"`);
      const searchResults = await this.googlePlaces.searchBusinesses(searchQuery);

      if (!searchResults || searchResults.length === 0) {
        return {
          verified: false,
          error: 'Business not found in Google Places. Please check the business name and address.'
        };
      }

      // Use the first result (most relevant)
      const business = searchResults[0];
      console.log(`✅ Found business: ${business.name} (${business.placeId})`);

      // Get detailed information
      const businessDetails = await this.googlePlaces.getPlaceDetails(business.placeId);

      return {
        verified: true,
        business: {
          name: business.name,
          placeId: business.placeId,
          address: businessDetails?.address || '',
          phone: businessDetails?.phone,
          website: businessDetails?.website,
          googleReviewUrl: `https://www.google.com/maps/place/?q=place_id:${business.placeId}`,
          totalReviews: businessDetails?.totalReviews || 0,
          averageRating: businessDetails?.rating || 0
        }
      };

    } catch (error) {
      console.error('💥 Business verification failed:', error);
      return {
        verified: false,
        error: `Verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Extract Place ID from various Google URL formats
   */
  public extractPlaceIdFromUrl(url: string): string | undefined {
    try {
      // Handle various Google URL formats
      const patterns = [
        /place_id[=:]([A-Za-z0-9_-]+)/,  // ?place_id=ChIJ...
        /g\.page\/r\/([A-Za-z0-9_-]+)/,  // g.page/r/ChIJ... format
        /place\/[^\/]+\/[^\/]*@[^\/]*\/data=.*!3m1!4b1!4m[^!]*!3m[^!]*!1s([A-Za-z0-9_-]+)/,  // Maps URLs
        /maps\/place\/[^\/]+\/@[^\/]*\/data=.*!1s([A-Za-z0-9_-]+)/,  // Alternative maps format
        /cid[=:](\d+)/,  // CID format (less reliable)
      ];

      for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
          return match[1];
        }
      }

      console.log('⚠️ Could not extract Place ID from URL:', url);
      return undefined;
    } catch (error) {
      console.error('💥 Error extracting Place ID:', error);
      return undefined;
    }
  }

  /**
   * Verify TripAdvisor business URL and extract business information
   */
  async verifyTripAdvisorBusiness(tripAdvisorUrl: string): Promise<{
    verified: boolean;
    businessId?: string;
    businessName?: string;
    error?: string;
  }> {
    try {
      // Extract TripAdvisor business ID from URL
      // TripAdvisor URLs typically look like:
      // https://www.tripadvisor.com/Restaurant_Review-g45963-d123456-Reviews-Business_Name-Las_Vegas_Nevada.html
      
      const patterns = [
        /-d(\d+)-/,  // Standard format with -d followed by numbers
        /\/(\d{6,})/,  // Fallback for direct ID in URL
      ];

      let businessId: string | undefined;
      for (const pattern of patterns) {
        const match = tripAdvisorUrl.match(pattern);
        if (match && match[1]) {
          businessId = match[1];
          break;
        }
      }

      if (!businessId) {
        return {
          verified: false,
          error: 'Could not extract business ID from TripAdvisor URL. Please check the URL format.'
        };
      }

      // Extract business name from URL for display
      const nameMatch = tripAdvisorUrl.match(/Reviews-([^-]+)-/);
      const businessName = nameMatch ? nameMatch[1].replace(/_/g, ' ') : 'TripAdvisor Business';

      console.log(`✅ Verified TripAdvisor business: ${businessName} (ID: ${businessId})`);

      return {
        verified: true,
        businessId,
        businessName
      };

    } catch (error) {
      console.error('💥 TripAdvisor verification failed:', error);
      return {
        verified: false,
        error: `TripAdvisor verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }
}