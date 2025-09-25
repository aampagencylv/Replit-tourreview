import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Bell } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Link } from 'wouter';
import BusinessSearch from '@/components/business-search';
import { BusinessSelector } from '@/components/BusinessSelector';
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
    <div className="min-h-screen bg-background text-foreground">
      {/* Header Navigation */}
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16">
          <div className="flex items-center justify-between h-full">
            <div className="flex items-center space-x-4">
              <Link href="/" className="flex items-center space-x-2 hover:text-primary transition-colors" data-testid="link-back-to-dashboard">
                <ArrowLeft className="h-5 w-5" />
                <span className="font-medium">Back to Dashboard</span>
              </Link>
            </div>
            
            <nav className="hidden md:flex items-center space-x-8">
              <Link href="/" className="text-muted-foreground hover:text-primary transition-colors">Dashboard</Link>
              <Link href="/reviews" className="text-muted-foreground hover:text-primary transition-colors">Reviews</Link>
              <a href="/contacts" className="text-muted-foreground hover:text-primary transition-colors">Contacts</a>
              <Link href="/test-business-search" className="text-foreground hover:text-primary transition-colors">Test API</Link>
              <a href="#" className="text-muted-foreground hover:text-primary transition-colors">Analytics</a>
              <Link href="/settings" className="text-muted-foreground hover:text-primary transition-colors">Settings</Link>
            </nav>

            <div className="flex items-center space-x-4">
              <BusinessSelector />
              <Button variant="ghost" size="sm">
                <Bell className="h-4 w-4" />
              </Button>
              <div className="flex items-center space-x-2">
                <Avatar className="h-8 w-8">
                  <AvatarImage src="https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?ixlib=rb-4.0.3&auto=format&fit=crop&w=40&h=40" />
                  <AvatarFallback>JD</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium text-foreground">John Doe</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-6">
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
      </main>
    </div>
  );
}