import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { 
  X, Plus, ArrowLeft, Bell, Settings, Globe, CheckCircle, AlertCircle, 
  ExternalLink, Zap, Database, Shield, Webhook, Search, MapPin, Loader2
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Business } from "@shared/schema";
import { BusinessSelector } from "@/components/BusinessSelector";

interface SettingsPageProps {
  businessId: string;
}

export default function SettingsPage({ businessId }: SettingsPageProps) {
  const { toast } = useToast();
  const [newServiceType, setNewServiceType] = useState("");
  const [tripAdvisorUrl, setTripAdvisorUrl] = useState("");
  const [businessSearchQuery, setBusinessSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Fetch business data
  const { data: business, isLoading } = useQuery({
    queryKey: ['/api/businesses', businessId],
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/businesses/${businessId}`);
      return response.json() as Promise<Business>;
    }
  });

  // Initialize TripAdvisor URL when business data loads
  useEffect(() => {
    if (business?.tripadvisorReviewUrl) {
      setTripAdvisorUrl(business.tripadvisorReviewUrl);
    }
  }, [business?.tripadvisorReviewUrl]);

  // Fetch Google My Business connection status
  const { data: googleStatus } = useQuery<{
    connected: boolean;
    isExpired: boolean;
    canRefresh: boolean;
    hasLocation: boolean;
    expiresAt: string;
    scope: string;
    businessManagementUrl?: string;
    canConnect: boolean;
  }>({
    queryKey: ['/api/businesses', businessId, 'google-status'],
  });

  // Fetch sync status for real-time sync indicators
  const { data: syncStatusData } = useQuery<{
    syncStatus: Record<string, {
      status: string;
      reviewsFound: number;
      reviewsImported: number;
      startedAt?: string;
      completedAt?: string;
      errorMessage?: string;
      lastUpdated: string;
    }>;
    lastRefresh: string;
  }>({
    queryKey: ['/api/businesses', businessId, 'review-sync-status'],
    enabled: !!businessId,
    refetchInterval: 5000, // Refresh every 5 seconds for real-time updates
  });
  
  // Check if syncs are currently running
  const isGoogleSyncing = syncStatusData?.syncStatus?.google?.status === 'running' || syncStatusData?.syncStatus?.google?.status === 'pending';
  const isTripAdvisorSyncing = syncStatusData?.syncStatus?.tripadvisor?.status === 'running' || syncStatusData?.syncStatus?.tripadvisor?.status === 'pending';

  // Update business mutation
  const updateBusinessMutation = useMutation({
    mutationFn: async (updates: Partial<Business & { _autoSyncTripAdvisor?: boolean }>) => {
      // Remove internal flags before sending to API
      const { _autoSyncTripAdvisor, ...businessUpdates } = updates;
      const response = await apiRequest("PATCH", `/api/businesses/${businessId}`, businessUpdates);
      return { data: await response.json(), shouldAutoSync: _autoSyncTripAdvisor, tripadvisorUrl: businessUpdates.tripadvisorReviewUrl };
    },
    onSuccess: (result) => {
      if (result.shouldAutoSync && result.tripadvisorUrl) {
        toast({
          title: "TripAdvisor URL saved!",
          description: "Starting automatic review sync...",
        });
        // Automatically trigger TripAdvisor review sync with the known URL
        triggerTripAdvisorSyncMutation.mutate(result.tripadvisorUrl);
      } else {
        toast({
          title: "Settings updated!",
          description: "Your business settings have been saved successfully.",
        });
      }
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update settings",
        variant: "destructive",
      });
    },
  });

  // Connect to Google My Business
  const connectGoogleMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('POST', `/api/businesses/${businessId}/connect-google`);
    },
    onSuccess: (data: any) => {
      // Redirect to Google OAuth flow
      window.location.href = data.authUrl;
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to initiate Google connection. Please try again.',
        variant: 'destructive',
      });
    },
  });

  // Disconnect Google My Business
  const disconnectGoogleMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('DELETE', `/api/businesses/${businessId}/disconnect-google`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'google-status'] });
      toast({
        title: 'Success',
        description: 'Google My Business disconnected successfully.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to disconnect Google My Business. Please try again.',
        variant: 'destructive',
      });
    },
  });

  // Business search functionality
  const searchBusinessMutation = useMutation({
    mutationFn: async (query: string) => {
      const response = await apiRequest('GET', `/api/business/search?query=${encodeURIComponent(query)}`);
      return response.json();
    },
    onSuccess: (data) => {
      setSearchResults(data.businesses || []);
      setIsSearching(false);
    },
    onError: () => {
      toast({
        title: 'Search Error',
        description: 'Failed to search for businesses. Please try again.',
        variant: 'destructive',
      });
      setIsSearching(false);
    },
  });

  // Set Place ID
  const setPlaceIdMutation = useMutation({
    mutationFn: async (placeId: string) => {
      const response = await apiRequest('PATCH', `/api/businesses/${businessId}`, { placeId });
      return { data: await response.json(), placeId };
    },
    onSuccess: (result) => {
      toast({
        title: 'Success!',
        description: 'Google Place ID set successfully. Starting automatic review sync...',
      });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId] });
      setSearchResults([]);
      setBusinessSearchQuery('');
      
      // Automatically trigger Google review sync with the known Place ID
      triggerGoogleSyncMutation.mutate(result.placeId);
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: 'Failed to update Place ID. Please try again.',
        variant: 'destructive',
      });
    },
  });

  // Automatic Google review sync after Place ID is set
  const triggerGoogleSyncMutation = useMutation({
    mutationFn: async (placeId: string) => {
      // Use the working robust sync endpoint that requires place_id
      if (!placeId) {
        throw new Error('Place ID is required for Google review sync');
      }
      return apiRequest('POST', `/api/businesses/${businessId}/reviews/google/sync-robust`, { place_id: placeId });
    },
    onSuccess: () => {
      toast({
        title: 'Google Reviews Syncing',
        description: 'Your Google reviews are being imported using the robust sync method.',
      });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'external-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId] });
    },
    onError: (error: any) => {
      toast({
        title: 'Sync Error',
        description: error?.message || 'Failed to start Google review sync. Please try again.',
        variant: 'destructive',
      });
    },
  });

  // Automatic TripAdvisor review sync after URL is set
  const triggerTripAdvisorSyncMutation = useMutation({
    mutationFn: async (tripadvisorUrl: string) => {
      // Use the working robust sync endpoint that requires tripadvisorUrl
      if (!tripadvisorUrl) {
        throw new Error('TripAdvisor URL is required for TripAdvisor review sync');
      }
      return apiRequest('POST', `/api/businesses/${businessId}/reviews/tripadvisor/sync-robust`, { tripadvisorUrl });
    },
    onSuccess: () => {
      toast({
        title: 'TripAdvisor Reviews Syncing',
        description: 'Your TripAdvisor reviews are being imported using the robust sync method.',
      });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'external-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId] });
    },
    onError: (error: any) => {
      toast({
        title: 'Sync Error',
        description: error?.message || 'Failed to start TripAdvisor review sync. Please try again.',
        variant: 'destructive',
      });
    },
  });

  const handleAddServiceType = () => {
    if (!newServiceType.trim() || !business) return;
    
    const updatedServiceTypes = [...(business.serviceTypes || []), newServiceType.trim()];
    updateBusinessMutation.mutate({ serviceTypes: updatedServiceTypes });
    setNewServiceType("");
  };

  const handleRemoveServiceType = (serviceType: string) => {
    if (!business || !business.serviceTypes) return;
    
    const updatedServiceTypes = business.serviceTypes.filter(st => st !== serviceType);
    updateBusinessMutation.mutate({ serviceTypes: updatedServiceTypes });
  };

  const handleUpdateWebhookUrl = (webhookUrl: string) => {
    updateBusinessMutation.mutate({ webhookUrl: webhookUrl || null });
  };

  const handleUpdateGoogleReviewUrl = (googleReviewUrl: string) => {
    updateBusinessMutation.mutate({ googleReviewUrl: googleReviewUrl || null });
  };

  const handleUpdateTripAdvisorReviewUrl = (tripadvisorReviewUrl: string) => {
    // Check if this is a new URL (not just re-saving the same URL)
    const isNewUrl = !!(tripadvisorReviewUrl && tripadvisorReviewUrl !== business?.tripadvisorReviewUrl);
    
    updateBusinessMutation.mutate({ 
      tripadvisorReviewUrl: tripadvisorReviewUrl || null,
      _autoSyncTripAdvisor: isNewUrl // Internal flag to trigger auto-sync
    });
  };

  const handleConnectGoogle = () => {
    if (!googleStatus?.canConnect) {
      toast({
        title: 'Configuration Required',
        description: 'Google My Business integration is not configured. Please contact support to enable this feature.',
        variant: 'destructive',
      });
      return;
    }
    connectGoogleMutation.mutate();
  };

  const handleSearchBusiness = () => {
    if (!businessSearchQuery.trim()) return;
    setIsSearching(true);
    setSearchResults([]);
    searchBusinessMutation.mutate(businessSearchQuery);
  };

  const handleSelectBusiness = (result: any) => {
    const placeId = result.place_id || result.placeId;
    if (!placeId) {
      toast({
        title: 'Error',
        description: 'Place ID not found in search result',
        variant: 'destructive',
      });
      return;
    }
    setPlaceIdMutation.mutate(placeId);
  };

  if (isLoading) {
    return <div className="p-8">Loading settings...</div>;
  }

  if (!business) {
    return <div className="p-8">Business not found</div>;
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <h1 className="text-2xl font-bold">Settings</h1>
              <Badge variant="outline" className="text-sm">
                Business Configuration
              </Badge>
            </div>
            <BusinessSelector />
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8 space-y-8">
        {/* Business Information */}
        <Card data-testid="card-business-info">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Settings className="mr-2 h-5 w-5" />
              Business Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="business-name">Business Name</Label>
                <Input
                  id="business-name"
                  value={business.name}
                  onChange={(e) => updateBusinessMutation.mutate({ name: e.target.value })}
                  data-testid="input-business-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="business-email">Business Email</Label>
                <Input
                  id="business-email"
                  type="email"
                  value={business.email}
                  onChange={(e) => updateBusinessMutation.mutate({ email: e.target.value })}
                  data-testid="input-business-email"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Service Types</Label>
              <div className="flex flex-wrap gap-2 mb-3">
                {business.serviceTypes?.map((serviceType, index) => (
                  <Badge key={index} variant="secondary" className="flex items-center gap-1">
                    {serviceType}
                    <X
                      className="h-3 w-3 cursor-pointer hover:text-destructive"
                      onClick={() => handleRemoveServiceType(serviceType)}
                    />
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="Add service type"
                  value={newServiceType}
                  onChange={(e) => setNewServiceType(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAddServiceType()}
                  data-testid="input-service-type"
                />
                <Button onClick={handleAddServiceType} data-testid="button-add-service-type">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label>Rating Threshold</Label>
                <Select 
                  value={business.ratingThreshold?.toString()} 
                  onValueChange={(value) => updateBusinessMutation.mutate({ ratingThreshold: parseInt(value) })}
                >
                  <SelectTrigger data-testid="select-rating-threshold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">3 Stars</SelectItem>
                    <SelectItem value="4">4 Stars</SelectItem>
                    <SelectItem value="5">5 Stars</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Rating Style</Label>
                <Select 
                  value={business.ratingStyle} 
                  onValueChange={(value) => updateBusinessMutation.mutate({ ratingStyle: value })}
                >
                  <SelectTrigger data-testid="select-rating-style">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emoji">Emoji</SelectItem>
                    <SelectItem value="stars">Stars</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Google My Business Integration */}
        <Card data-testid="card-google-integration">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Globe className="mr-2 h-5 w-5" />
              Google My Business Integration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {!googleStatus?.canConnect && (
              <Alert data-testid="alert-google-config">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Google My Business integration is not configured. OAuth credentials are required.
                </AlertDescription>
              </Alert>
            )}

            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center space-x-3">
                <div className={`w-3 h-3 rounded-full ${googleStatus?.connected ? 'bg-green-500' : 'bg-orange-500'}`} />
                <div>
                  <div className="font-medium">
                    {googleStatus?.connected ? 'Connected to Google My Business' : 'Not connected to Google My Business'}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {googleStatus?.connected 
                      ? 'You can respond to Google reviews directly from the platform'
                      : 'Connect to enable review response functionality'
                    }
                  </div>
                  {isGoogleSyncing && (
                    <div className="flex items-center gap-2 mt-2 text-sm text-blue-600">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span className="font-medium" data-testid="google-sync-status">Currently syncing Google reviews...</span>
                    </div>
                  )}
                  {googleStatus?.connected && googleStatus.expiresAt && (
                    <div className="text-xs text-muted-foreground mt-1">
                      Access expires: {new Date(googleStatus.expiresAt).toLocaleDateString()}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center space-x-2">
                {googleStatus?.connected ? (
                  <>
                    {googleStatus.businessManagementUrl && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => window.open(googleStatus.businessManagementUrl, '_blank')}
                        data-testid="button-manage-google"
                      >
                        <ExternalLink className="h-4 w-4 mr-1" />
                        Manage
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => disconnectGoogleMutation.mutate()}
                      disabled={disconnectGoogleMutation.isPending}
                      data-testid="button-disconnect-google"
                    >
                      Disconnect
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={handleConnectGoogle}
                    disabled={!googleStatus?.canConnect || connectGoogleMutation.isPending}
                    data-testid="button-connect-google"
                  >
                    {!googleStatus?.canConnect ? 'Configuration Required' : 'Connect Google My Business'}
                  </Button>
                )}
              </div>
            </div>

            {/* Business Search Section */}
            {!business.placeId && (
              <div className="space-y-4 p-4 border rounded-lg bg-muted/50">
                <div className="space-y-2">
                  <Label htmlFor="business-search">Find Your Business</Label>
                  <div className="flex gap-2">
                    <Input
                      id="business-search"
                      placeholder="Search for your business name (e.g. Vegas Jeep Tours)"
                      value={businessSearchQuery}
                      onChange={(e) => setBusinessSearchQuery(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearchBusiness()}
                      data-testid="input-business-search"
                    />
                    <Button
                      onClick={handleSearchBusiness}
                      disabled={isSearching || !businessSearchQuery.trim()}
                      data-testid="button-search-business"
                    >
                      {isSearching ? 'Searching...' : 'Search'}
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Search for your business to automatically set the Google Place ID for enhanced integration
                  </p>
                </div>

                {/* Search Results */}
                {searchResults.length > 0 && (
                  <div className="space-y-2">
                    <Label>Search Results</Label>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {searchResults.map((result, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between p-3 border rounded cursor-pointer hover:bg-background"
                          onClick={() => handleSelectBusiness(result)}
                          data-testid={`result-business-${index}`}
                        >
                          <div>
                            <div className="font-medium">{result.name}</div>
                            <div className="text-sm text-muted-foreground">{result.address}</div>
                            {result.rating && (
                              <div className="text-xs text-muted-foreground">
                                Rating: {result.rating} ⭐ ({result.total_ratings} reviews)
                              </div>
                            )}
                          </div>
                          <Button size="sm" variant="outline">
                            Select
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="google-review-url">Google Review Collection URL</Label>
              <Input
                id="google-review-url"
                placeholder="https://g.page/r/YOUR_BUSINESS_ID/review"
                value={business.googleReviewUrl || ""}
                onChange={(e) => handleUpdateGoogleReviewUrl(e.target.value)}
                data-testid="input-google-review-url"
              />
              <p className="text-sm text-muted-foreground">
                Your Google Business Profile review collection link
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Google Reviews */}
        <Card data-testid="card-google-reviews">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Search className="mr-2 h-5 w-5" />
              Google Reviews
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center space-x-3">
                <div className="w-3 h-3 rounded-full bg-green-500" />
                <div>
                  <div className="font-medium">Google Integration Active</div>
                  <div className="text-sm text-muted-foreground">
                    Automatically imports reviews from Google
                  </div>
                  {business.lastSyncDate && (
                    <div className="text-xs text-muted-foreground mt-1">
                      Last sync: {new Date(business.lastSyncDate).toLocaleDateString()}
                    </div>
                  )}
                </div>
              </div>
              <Badge variant="secondary">Active</Badge>
            </div>

            <div className="space-y-2">
              <Label>Google Reviews</Label>
              <div className="text-2xl font-bold">{business.googleReviewCount || 0}</div>
              <p className="text-sm text-muted-foreground">Total available reviews</p>
            </div>

            {business.placeId && (
              <div className="space-y-2">
                <Label>Google Place ID</Label>
                <div className="font-mono text-sm bg-muted p-2 rounded">
                  {business.placeId}
                </div>
                <p className="text-sm text-muted-foreground">
                  Used for enhanced Google integration
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* TripAdvisor Reviews */}
        <Card data-testid="card-tripadvisor-reviews">
          <CardHeader>
            <CardTitle className="flex items-center">
              <MapPin className="mr-2 h-5 w-5" />
              TripAdvisor Reviews
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center space-x-3">
                <div className={`w-3 h-3 rounded-full ${business.tripadvisorReviewUrl ? 'bg-green-500' : 'bg-gray-400'}`} />
                <div>
                  <div className="font-medium">
                    {business.tripadvisorReviewUrl ? 'TripAdvisor Integration Active' : 'TripAdvisor Not Configured'}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Automatically imports reviews from TripAdvisor
                  </div>
                  {isTripAdvisorSyncing && (
                    <div className="flex items-center gap-2 mt-2 text-sm text-blue-600">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span className="font-medium" data-testid="tripadvisor-sync-status">Currently syncing TripAdvisor reviews...</span>
                    </div>
                  )}
                </div>
              </div>
              {business.tripadvisorReviewUrl && <Badge variant="secondary">Active</Badge>}
            </div>

            <div className="space-y-2">
              <Label>TripAdvisor Reviews</Label>
              <div className="text-2xl font-bold">{business.tripadvisorReviewCount || 0}</div>
              <p className="text-sm text-muted-foreground">Total available reviews</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="tripadvisor-review-url">TripAdvisor Review Collection URL</Label>
              <div className="flex gap-2">
                <Input
                  id="tripadvisor-review-url"
                  placeholder="https://www.tripadvisor.com/UserReviewEdit-..."
                  value={tripAdvisorUrl}
                  onChange={(e) => setTripAdvisorUrl(e.target.value)}
                  data-testid="input-tripadvisor-review-url"
                />
                <Button
                  onClick={() => handleUpdateTripAdvisorReviewUrl(tripAdvisorUrl)}
                  disabled={updateBusinessMutation.isPending}
                  data-testid="button-save-tripadvisor"
                >
                  {updateBusinessMutation.isPending ? 'Saving...' : 'Save'}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Your TripAdvisor review collection link
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Zapier Integration */}
        <Card data-testid="card-zapier-integration">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Zap className="mr-2 h-5 w-5" />
              Zapier Integration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center space-x-3">
                <div className={`w-3 h-3 rounded-full ${business.webhookUrl ? 'bg-green-500' : 'bg-gray-400'}`} />
                <div>
                  <div className="font-medium">
                    {business.webhookUrl ? 'Webhook Configured' : 'No Webhook Configured'}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Connect to Zapier for automated workflows
                  </div>
                </div>
              </div>
              {business.webhookUrl && <Badge variant="secondary">Active</Badge>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="webhook-url">Webhook URL</Label>
              <Input
                id="webhook-url"
                placeholder="https://hooks.zapier.com/hooks/catch/..."
                value={business.webhookUrl || ""}
                onChange={(e) => handleUpdateWebhookUrl(e.target.value)}
                data-testid="input-webhook-url"
              />
              <p className="text-sm text-muted-foreground">
                Zapier webhook URL for automated integrations
              </p>
            </div>

            <Alert>
              <Webhook className="h-4 w-4" />
              <AlertDescription>
                Configure this webhook in Zapier to receive notifications when new testimonials are submitted,
                reviews are imported, or other events occur in your review management platform.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        {/* API & Security */}
        <Card data-testid="card-api-security">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Shield className="mr-2 h-5 w-5" />
              API & Security
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label>Business ID</Label>
                <div className="font-mono text-sm bg-muted p-2 rounded">
                  {business.id}
                </div>
                <p className="text-sm text-muted-foreground">
                  Use this ID for API integrations
                </p>
              </div>
              <div className="space-y-2">
                <Label>Created Date</Label>
                <div className="text-sm">
                  {new Date(business.createdAt).toLocaleDateString()}
                </div>
                <p className="text-sm text-muted-foreground">
                  Account creation date
                </p>
              </div>
            </div>

            <Alert>
              <Shield className="h-4 w-4" />
              <AlertDescription>
                All integrations use secure OAuth 2.0 or API key authentication. 
                Your credentials are encrypted and stored securely.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        {/* Save Button */}
        <div className="flex justify-end">
          <Button
            disabled={updateBusinessMutation.isPending}
            data-testid="button-save-settings"
          >
            {updateBusinessMutation.isPending ? 'Saving...' : 'Settings Auto-Save'}
          </Button>
        </div>
      </div>
    </div>
  );
}