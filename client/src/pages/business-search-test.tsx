import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import BusinessSearch from '@/components/business-search';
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

export default function BusinessSearchTest() {
  const { toast } = useToast();
  const [selectedBusiness, setSelectedBusiness] = useState<BusinessSearchResult | null>(null);
  const [isCreatingBusiness, setIsCreatingBusiness] = useState(false);

  const handleBusinessSelect = (business: BusinessSearchResult) => {
    setSelectedBusiness(business);
  };

  const createBusinessFromPlace = async () => {
    if (!selectedBusiness) return;

    setIsCreatingBusiness(true);
    try {
      const response = await apiRequest('POST', '/api/businesses/from-place', {
        placeId: selectedBusiness.placeId,
        email: 'test@example.com',
        additionalData: {
          ratingThreshold: 4,
          ratingStyle: 'emoji'
        }
      });

      toast({
        title: 'Success!',
        description: `Business "${selectedBusiness.name}" created successfully!`,
      });

      console.log('Created business:', response);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to create business',
        variant: 'destructive',
      });
    } finally {
      setIsCreatingBusiness(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Google Places API Test</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-gray-600 dark:text-gray-400 mb-4">
            Test the Google Places API integration by searching for businesses.
            This will help verify that the API credentials are working correctly.
          </p>
        </CardContent>
      </Card>

      <BusinessSearch
        onBusinessSelect={handleBusinessSelect}
        selectedBusiness={selectedBusiness}
      />

      {selectedBusiness && (
        <Card>
          <CardHeader>
            <CardTitle>Test Business Creation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-gray-600 dark:text-gray-400">
              Test creating a business from the selected Google Place data:
            </p>
            
            <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
              <pre className="text-sm overflow-x-auto">
                {JSON.stringify(selectedBusiness, null, 2)}
              </pre>
            </div>

            <Button
              onClick={createBusinessFromPlace}
              disabled={isCreatingBusiness}
              data-testid="button-create-business"
            >
              {isCreatingBusiness ? 'Creating...' : 'Create Business from Place'}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}