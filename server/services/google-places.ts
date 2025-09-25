interface GooglePlaceResult {
  place_id: string;
  name: string;
  formatted_address: string;
  geometry: {
    location: {
      lat: number;
      lng: number;
    };
  };
  photos?: Array<{
    photo_reference: string;
    height: number;
    width: number;
  }>;
  rating?: number;
  user_ratings_total?: number;
  types: string[];
  url?: string;
  website?: string;
  formatted_phone_number?: string;
  opening_hours?: {
    open_now: boolean;
    weekday_text: string[];
  };
}

interface GooglePlaceDetails {
  place_id: string;
  name: string;
  formatted_address: string;
  geometry: {
    location: {
      lat: number;
      lng: number;
    };
  };
  url: string;
  website?: string;
  formatted_phone_number?: string;
  rating?: number;
  user_ratings_total?: number;
  photos?: Array<{
    photo_reference: string;
    height: number;
    width: number;
  }>;
  types: string[];
  opening_hours?: {
    open_now: boolean;
    weekday_text: string[];
  };
  reviews?: Array<{
    author_name: string;
    author_url: string;
    language: string;
    profile_photo_url: string;
    rating: number;
    relative_time_description: string;
    text: string;
    time: number;
  }>;
}

interface BusinessSearchResult {
  placeId: string;
  name: string;
  address: string;
  phone?: string;
  website?: string;
  rating?: number;
  totalReviews?: number;
  googleReviewUrl?: string;
  photoUrl?: string;
  types: string[];
  coordinates: {
    lat: number;
    lng: number;
  };
}

class GooglePlacesService {
  private apiKey: string;
  private baseUrl = 'https://maps.googleapis.com/maps/api/place';

  constructor() {
    this.apiKey = process.env.GOOGLE_PLACES_API_KEY || '';
    if (!this.apiKey) {
      console.warn('⚠️ GOOGLE_PLACES_API_KEY not configured - Google Places features disabled');
      return;
    }
  }

  /**
   * Search for businesses by text query
   */
  async searchBusinesses(query: string, location?: string): Promise<BusinessSearchResult[]> {
    try {
      const searchQuery = location ? `${query} ${location}` : query;
      const url = `${this.baseUrl}/textsearch/json?query=${encodeURIComponent(searchQuery)}&key=${this.apiKey}`;
      
      const response = await fetch(url);
      const data = await response.json();

      if (data.status !== 'OK') {
        console.error('Google Places API error:', data.status, data.error_message);
        return [];
      }

      return data.results.map((place: GooglePlaceResult) => this.formatBusinessResult(place));
    } catch (error) {
      console.error('Error searching businesses:', error);
      return [];
    }
  }

  /**
   * Get detailed information about a specific place
   */
  async getPlaceDetails(placeId: string): Promise<BusinessSearchResult | null> {
    try {
      const fields = [
        'place_id', 'name', 'formatted_address', 'geometry', 'url', 'website',
        'formatted_phone_number', 'rating', 'user_ratings_total', 'photos',
        'types', 'opening_hours', 'reviews'
      ].join(',');

      const url = `${this.baseUrl}/details/json?place_id=${placeId}&fields=${fields}&key=${this.apiKey}`;
      
      const response = await fetch(url);
      const data = await response.json();

      if (data.status !== 'OK') {
        console.error('Google Places API error:', data.status, data.error_message);
        return null;
      }

      return this.formatBusinessResult(data.result);
    } catch (error) {
      console.error('Error getting place details:', error);
      return null;
    }
  }

  /**
   * Find businesses near a specific location
   */
  async findNearbyBusinesses(
    lat: number, 
    lng: number, 
    radius: number = 1000, 
    type?: string
  ): Promise<BusinessSearchResult[]> {
    try {
      const url = `${this.baseUrl}/nearbysearch/json?location=${lat},${lng}&radius=${radius}&type=${type || 'establishment'}&key=${this.apiKey}`;
      
      const response = await fetch(url);
      const data = await response.json();

      if (data.status !== 'OK') {
        console.error('Google Places API error:', data.status, data.error_message);
        return [];
      }

      return data.results.map((place: GooglePlaceResult) => this.formatBusinessResult(place));
    } catch (error) {
      console.error('Error finding nearby businesses:', error);
      return [];
    }
  }

  /**
   * Get photo URL from photo reference
   */
  getPhotoUrl(photoReference: string, maxWidth: number = 400): string {
    return `${this.baseUrl}/photo?maxwidth=${maxWidth}&photo_reference=${photoReference}&key=${this.apiKey}`;
  }

  /**
   * Extract business types into service categories
   */
  private extractServiceTypes(types: string[]): string[] {
    const serviceMapping: { [key: string]: string } = {
      'restaurant': 'Restaurant',
      'food': 'Food & Beverage',
      'lodging': 'Hospitality',
      'tourist_attraction': 'Tourism',
      'amusement_park': 'Entertainment',
      'health': 'Healthcare',
      'spa': 'Wellness',
      'gym': 'Fitness',
      'beauty_salon': 'Beauty',
      'car_rental': 'Transportation',
      'store': 'Retail',
      'shopping_mall': 'Retail',
      'real_estate_agency': 'Real Estate',
      'lawyer': 'Legal',
      'dentist': 'Healthcare',
      'doctor': 'Healthcare',
      'veterinary_care': 'Pet Services',
      'school': 'Education',
      'university': 'Education'
    };

    const services = types
      .map(type => serviceMapping[type])
      .filter(Boolean);

    return services.length > 0 ? Array.from(new Set(services)) : ['Business'];
  }

  /**
   * Generate Google Review URL from place details
   */
  private generateGoogleReviewUrl(placeId: string): string {
    return `https://search.google.com/local/writereview?placeid=${placeId}`;
  }

  /**
   * Format Google Places result into our BusinessSearchResult format
   */
  private formatBusinessResult(place: GooglePlaceResult | GooglePlaceDetails): BusinessSearchResult {
    const photoUrl = place.photos && place.photos.length > 0 
      ? this.getPhotoUrl(place.photos[0].photo_reference)
      : undefined;

    return {
      placeId: place.place_id,
      name: place.name,
      address: place.formatted_address,
      phone: 'formatted_phone_number' in place ? place.formatted_phone_number : undefined,
      website: 'website' in place ? place.website : undefined,
      rating: place.rating,
      totalReviews: place.user_ratings_total,
      googleReviewUrl: this.generateGoogleReviewUrl(place.place_id),
      photoUrl,
      types: this.extractServiceTypes(place.types),
      coordinates: {
        lat: place.geometry.location.lat,
        lng: place.geometry.location.lng
      }
    };
  }
}

export const googlePlacesService = new GooglePlacesService();
export type { BusinessSearchResult };