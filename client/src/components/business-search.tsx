import { useState, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { 
  Search, MapPin, Phone, Globe, Star, Building, 
  ExternalLink, Check, Loader2 
} from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';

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

interface BusinessSearchProps {
  onBusinessSelect: (business: BusinessSearchResult) => void;
  selectedBusiness?: BusinessSearchResult | null;
  className?: string;
}

export default function BusinessSearch({ 
  onBusinessSelect, 
  selectedBusiness, 
  className = '' 
}: BusinessSearchProps) {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [location, setLocation] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Search businesses
  const { 
    data: searchResults, 
    isLoading, 
    error,
    refetch 
  } = useQuery<{ businesses: BusinessSearchResult[]; count: number }>({
    queryKey: ['/api/business/search', debouncedQuery, location],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append('query', debouncedQuery);
      if (location) {
        params.append('location', location);
      }
      
      const response = await fetch(`/api/business/search?${params.toString()}`);
      if (!response.ok) {
        throw new Error('Failed to search businesses');
      }
      
      return response.json();
    },
    enabled: debouncedQuery.trim().length >= 3,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const handleSearch = useCallback(() => {
    if (searchQuery.trim().length >= 3) {
      refetch();
    }
  }, [searchQuery, refetch]);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const handleSelectBusiness = (business: BusinessSearchResult) => {
    onBusinessSelect(business);
    toast({
      title: 'Business Selected',
      description: `Selected ${business.name}`,
    });
  };

  const renderStars = (rating: number) => (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star 
          key={star} 
          className={`h-3 w-3 ${star <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`}
        />
      ))}
    </div>
  );

  return (
    <div className={`space-y-4 ${className}`}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Find Your Business
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Search Form */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Business Name *
              </label>
              <Input
                placeholder="Enter your business name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyPress={handleKeyPress}
                data-testid="input-business-name"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Location (optional)
              </label>
              <Input
                placeholder="City, State or Address..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                onKeyPress={handleKeyPress}
                data-testid="input-location"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              onClick={handleSearch}
              disabled={isLoading || searchQuery.trim().length < 3}
              className="flex-1 md:flex-none"
              data-testid="button-search"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Search className="h-4 w-4 mr-2" />
              )}
              Search Businesses
            </Button>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md">
              <p className="text-sm text-red-700">
                Failed to search businesses. Please try again.
              </p>
            </div>
          )}

          {/* Search Hint */}
          {searchQuery.trim().length > 0 && searchQuery.trim().length < 3 && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-md">
              <p className="text-sm text-blue-700">
                Please enter at least 3 characters to search
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Search Results */}
      {searchResults && searchResults.businesses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              Search Results ({searchResults.count} found)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {searchResults.businesses.map((business) => (
                <div
                  key={business.placeId}
                  className={`p-4 border rounded-lg cursor-pointer transition-all ${
                    selectedBusiness?.placeId === business.placeId
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800'
                  }`}
                  onClick={() => handleSelectBusiness(business)}
                  data-testid={`business-result-${business.placeId}`}
                >
                  <div className="flex items-start gap-4">
                    <Avatar className="h-12 w-12">
                      {business.photoUrl ? (
                        <AvatarImage src={business.photoUrl} alt={business.name} />
                      ) : (
                        <AvatarFallback>
                          <Building className="h-6 w-6" />
                        </AvatarFallback>
                      )}
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <h3 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                            {business.name}
                            {selectedBusiness?.placeId === business.placeId && (
                              <Check className="h-4 w-4 text-blue-600" />
                            )}
                          </h3>
                          
                          <div className="flex items-center gap-1 mt-1">
                            <MapPin className="h-4 w-4 text-gray-500" />
                            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
                              {business.address}
                            </p>
                          </div>

                          {business.rating && (
                            <div className="flex items-center gap-2 mt-2">
                              {renderStars(business.rating)}
                              <span className="text-sm text-gray-600">
                                {business.rating.toFixed(1)}
                              </span>
                              {business.totalReviews && (
                                <span className="text-sm text-gray-500">
                                  ({business.totalReviews} reviews)
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1 mt-2">
                            {business.types.slice(0, 3).map((type) => (
                              <Badge key={type} variant="secondary" className="text-xs">
                                {type}
                              </Badge>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1 text-right">
                          {business.phone && (
                            <div className="flex items-center gap-1 text-sm text-gray-600">
                              <Phone className="h-3 w-3" />
                              <span>{business.phone}</span>
                            </div>
                          )}
                          
                          {business.website && (
                            <div className="flex items-center gap-1 text-sm text-gray-600">
                              <Globe className="h-3 w-3" />
                              <a
                                href={business.website}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-blue-600"
                                onClick={(e) => e.stopPropagation()}
                              >
                                Website
                              </a>
                            </div>
                          )}
                          
                          {business.googleReviewUrl && (
                            <div className="flex items-center gap-1 text-sm text-gray-600">
                              <ExternalLink className="h-3 w-3" />
                              <a
                                href={business.googleReviewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-blue-600"
                                onClick={(e) => e.stopPropagation()}
                              >
                                Reviews
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* No Results */}
      {searchResults && searchResults.businesses.length === 0 && debouncedQuery.length >= 3 && (
        <Card>
          <CardContent className="p-8 text-center">
            <Search className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              No businesses found
            </h3>
            <p className="text-gray-600 dark:text-gray-400">
              Try adjusting your search terms or check the spelling.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Selected Business Summary */}
      {selectedBusiness && (
        <Card className="border-green-200 bg-green-50 dark:bg-green-950">
          <CardHeader>
            <CardTitle className="text-green-800 dark:text-green-200 flex items-center gap-2">
              <Check className="h-5 w-5" />
              Selected Business
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                {selectedBusiness.photoUrl ? (
                  <AvatarImage src={selectedBusiness.photoUrl} alt={selectedBusiness.name} />
                ) : (
                  <AvatarFallback>
                    <Building className="h-8 w-8" />
                  </AvatarFallback>
                )}
              </Avatar>
              
              <div className="flex-1">
                <h3 className="font-semibold text-green-900 dark:text-green-100">
                  {selectedBusiness.name}
                </h3>
                <p className="text-sm text-green-700 dark:text-green-300">
                  {selectedBusiness.address}
                </p>
                <div className="flex gap-2 mt-2">
                  {selectedBusiness.types.slice(0, 2).map((type) => (
                    <Badge key={type} variant="outline" className="text-xs border-green-300">
                      {type}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}