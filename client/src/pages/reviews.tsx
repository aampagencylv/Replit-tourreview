import { useState } from 'react';
import React from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { 
  Star, Search, Filter, Plus, Import, MessageSquare, ExternalLink, 
  Check, X, Eye, EyeOff, MoreHorizontal, Calendar, Globe, MapPin, Code,
  ArrowLeft, Bell, Video, Reply, Settings, AlertCircle, CheckCircle, Link as LinkIcon
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from 'wouter';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import ReviewWidgetGenerator from '@/components/review-widget-generator';
import { BusinessSelector } from '@/components/BusinessSelector';
import type { ExternalReview, Business } from '@shared/schema';

interface ReviewsPageProps {
  businessId: string;
}

export default function ReviewsPage({ businessId }: ReviewsPageProps) {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [selectedRating, setSelectedRating] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('date-desc');
  const [showVideoReviews, setShowVideoReviews] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyingToReview, setReplyingToReview] = useState<string | null>(null);

  const { data: business } = useQuery<Business>({
    queryKey: ['/api/businesses', businessId],
  });

  const reviewsQuery = useQuery<{reviews: ExternalReview[], totalCount: number, hasMore: boolean}>({
    queryKey: ['/api/businesses', businessId, 'external-reviews'],
  });

  // Fetch video testimonials for video toggle
  const { data: testimonials = [] } = useQuery<any[]>({
    queryKey: ['/api/businesses', businessId, 'testimonials'],
  });

  const syncReviewsMutation = useMutation({
    mutationFn: async (source: string) => {
      return apiRequest('POST', `/api/businesses/${businessId}/sync-reviews`, { source });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'external-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId] });
      toast({
        title: 'Success',
        description: 'Reviews synced successfully!',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to sync reviews. Please try again.',
        variant: 'destructive',
      });
    },
  });

  const updateReviewMutation = useMutation({
    mutationFn: async ({ reviewId, updates }: { reviewId: string; updates: Partial<ExternalReview> }) => {
      return apiRequest('PATCH', `/api/external-reviews/${reviewId}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'external-reviews'] });
    },
  });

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

  // Reply to Google review
  const replyToReviewMutation = useMutation({
    mutationFn: async ({ reviewId, replyText }: { reviewId: string; replyText: string }) => {
      return apiRequest('POST', `/api/businesses/${businessId}/reviews/${reviewId}/reply`, {
        replyText
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'external-reviews'] });
      setReplyingToReview(null);
      setReplyText('');
      toast({
        title: 'Success',
        description: 'Reply posted successfully to Google My Business.',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to reply to review. Please try again.',
        variant: 'destructive',
      });
    },
  });

  const handleApproveReview = (reviewId: string, approved: boolean) => {
    updateReviewMutation.mutate({
      reviewId,
      updates: { isApproved: approved }
    });
  };

  const handlePublishReview = (reviewId: string, published: boolean) => {
    updateReviewMutation.mutate({
      reviewId,
      updates: { isPublished: published }
    });
  };

  const handleReplyToReview = (reviewId: string) => {
    if (!replyText.trim()) {
      toast({
        title: 'Error',
        description: 'Please enter a reply message.',
        variant: 'destructive',
      });
      return;
    }

    replyToReviewMutation.mutate({
      reviewId,
      replyText: replyText.trim()
    });
  };

  const handleConnectGoogle = () => {
    connectGoogleMutation.mutate();
  };

  const handleDisconnectGoogle = () => {
    disconnectGoogleMutation.mutate();
  };

  const reviewsData = reviewsQuery.data || { reviews: [], totalCount: 0, hasMore: false };
  const reviews = reviewsData.reviews || [];
  const isLoading = reviewsQuery.isLoading;

  // Filtering and sorting logic
  const filteredAndSortedReviews = reviews
    .filter((review: ExternalReview) => {
      const matchesSearch = review.reviewerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           review.reviewText.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesSource = selectedSource === 'all' || review.source === selectedSource;
      const matchesRating = selectedRating === 'all' || review.rating.toString() === selectedRating;
      
      return matchesSearch && matchesSource && matchesRating;
    })
    .sort((a: ExternalReview, b: ExternalReview) => {
      switch (sortBy) {
        case 'date-desc':
          return new Date(b.reviewDate).getTime() - new Date(a.reviewDate).getTime();
        case 'date-asc':
          return new Date(a.reviewDate).getTime() - new Date(b.reviewDate).getTime();
        case 'rating-desc':
          return b.rating - a.rating;
        case 'rating-asc':
          return a.rating - b.rating;
        case 'name-asc':
          return a.reviewerName.localeCompare(b.reviewerName);
        case 'name-desc':
          return b.reviewerName.localeCompare(a.reviewerName);
        default:
          return 0;
      }
    });

  const renderStars = (rating: number) => (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star 
          key={star} 
          className={`h-4 w-4 ${star <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`}
        />
      ))}
    </div>
  );

  const getSourceBadgeColor = (source: string) => {
    switch (source) {
      case 'google': return 'bg-blue-100 text-blue-800';
      case 'tripadvisor': return 'bg-green-100 text-green-800';
      case 'yelp': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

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
              <Link href="/reviews" className="text-foreground hover:text-primary transition-colors">Reviews</Link>
              <a href="/contacts" className="text-muted-foreground hover:text-primary transition-colors">Contacts</a>
              <a href="/test-business-search" className="text-muted-foreground hover:text-primary transition-colors">Test API</a>
              <a href="#" className="text-muted-foreground hover:text-primary transition-colors">Analytics</a>
              <a href="/settings" className="text-muted-foreground hover:text-primary transition-colors">Settings</a>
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

      <main className="container mx-auto px-4 py-8">
        <div className="space-y-6">
          {/* Page Header */}
          <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Reviews</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Manage reviews from Google, TripAdvisor, and other platforms
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => syncReviewsMutation.mutate('google')}
            disabled={syncReviewsMutation.isPending}
            className="bg-blue-600 hover:bg-blue-700"
            data-testid="button-sync-google"
          >
            <Globe className="h-4 w-4 mr-2" />
            Sync Google
          </Button>
          <Button
            onClick={() => syncReviewsMutation.mutate('tripadvisor')}
            disabled={syncReviewsMutation.isPending}
            className="bg-green-600 hover:bg-green-700"
            data-testid="button-sync-tripadvisor"
          >
            <MapPin className="h-4 w-4 mr-2" />
            Sync TripAdvisor
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="reviews" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="reviews">Review Management</TabsTrigger>
          <TabsTrigger value="widgets">Website Widgets</TabsTrigger>
        </TabsList>
        
        <TabsContent value="reviews" className="space-y-6 mt-6">
          {/* Rest of the reviews content goes here */}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Total Available</p>
                <p className="text-2xl font-bold text-blue-600" data-testid="text-total-reviews">
                  {(business?.googleReviewCount || 0) + (business?.tripadvisorReviewCount || 0)}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Google: {business?.googleReviewCount || 0} • TripAdvisor: {business?.tripadvisorReviewCount || 0}
                </p>
              </div>
              <Globe className="h-8 w-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Imported</p>
                <p className="text-2xl font-bold text-green-600" data-testid="text-imported-reviews">
                  {reviews.length}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {reviews.filter(r => r.isApproved).length} approved • {reviews.filter(r => r.isPublished).length} published
                </p>
              </div>
              <MessageSquare className="h-8 w-8 text-green-600" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Avg Rating</p>
                <p className="text-2xl font-bold text-yellow-600" data-testid="text-avg-rating">
                  {reviews.length > 0 ? 
                    (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1) : 
                    '0.0'
                  }
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  From {reviews.length} imported reviews
                </p>
              </div>
              <Star className="h-8 w-8 text-yellow-600" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Last Sync</p>
                <p className="text-lg font-bold text-purple-600" data-testid="text-last-sync">
                  {business?.lastSyncDate ? 
                    new Date(business.lastSyncDate).toLocaleDateString('en-US', { 
                      month: 'short', 
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    }) : 
                    'Never'
                  }
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {business?.lastSyncDate ? 'Automated nightly sync' : 'Click sync to start'}
                </p>
              </div>
              <Calendar className="h-8 w-8 text-purple-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Google My Business Connection Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-blue-600" />
            Google My Business Integration
          </CardTitle>
        </CardHeader>
        <CardContent>
          {googleStatus ? (
            <div className="space-y-4">
              {googleStatus.connected ? (
                <div className="flex items-start justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="h-5 w-5 text-green-600" />
                      <span className="font-medium text-green-700">Connected to Google My Business</span>
                    </div>
                    <div className="space-y-1 text-sm text-gray-600">
                      <p>✓ Can reply to Google reviews directly from this platform</p>
                      <p>✓ Location verified: {googleStatus.hasLocation ? 'Yes' : 'No'}</p>
                      {googleStatus.expiresAt && (
                        <p>• Access expires: {new Date(googleStatus.expiresAt).toLocaleDateString()}</p>
                      )}
                      {googleStatus.isExpired && (
                        <Alert className="mt-2">
                          <AlertCircle className="h-4 w-4" />
                          <AlertDescription>
                            Your Google authorization has expired. {googleStatus.canRefresh ? 'It will be refreshed automatically when needed.' : 'Please reconnect your account.'}
                          </AlertDescription>
                        </Alert>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {googleStatus.businessManagementUrl && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => window.open(googleStatus.businessManagementUrl, '_blank')}
                        data-testid="button-open-google-business"
                      >
                        <LinkIcon className="h-4 w-4 mr-1" />
                        Manage on Google
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleDisconnectGoogle}
                      disabled={disconnectGoogleMutation.isPending}
                      data-testid="button-disconnect-google"
                    >
                      <X className="h-4 w-4 mr-1" />
                      Disconnect
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-5 w-5 text-orange-600" />
                      <span className="font-medium text-orange-700">Not connected to Google My Business</span>
                    </div>
                    <div className="space-y-1 text-sm text-gray-600">
                      <p>• Connect to reply to Google reviews from this platform</p>
                      <p>• Streamline your review management workflow</p>
                      <p>• Respond faster to customer feedback</p>
                    </div>
                    {!googleStatus.canConnect && (
                      <Alert className="mt-2">
                        <AlertCircle className="h-4 w-4" />
                        <AlertDescription>
                          Google My Business integration is not configured. Please contact support to enable this feature.
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                  <Button
                    onClick={googleStatus.canConnect ? handleConnectGoogle : () => {
                      toast({
                        title: 'Configuration Required',
                        description: 'Google My Business integration is not configured. Please contact support to enable this feature.',
                        variant: 'destructive',
                      });
                    }}
                    disabled={connectGoogleMutation.isPending || !googleStatus.canConnect}
                    className={googleStatus.canConnect ? "bg-blue-600 hover:bg-blue-700" : "bg-gray-400"}
                    data-testid="button-connect-google"
                  >
                    <LinkIcon className="h-4 w-4 mr-1" />
                    {googleStatus.canConnect ? 'Connect Google My Business' : 'Configuration Required'}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
              <span className="text-sm text-gray-600">Checking Google connection status...</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters and Controls */}
      <Card>
        <CardContent className="p-4">
          <div className="space-y-4">
            {/* Video/External Reviews Toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <Button
                  variant={!showVideoReviews ? "default" : "outline"}
                  onClick={() => setShowVideoReviews(false)}
                  className="flex items-center space-x-2"
                  data-testid="button-external-reviews"
                >
                  <Globe className="h-4 w-4" />
                  <span>External Reviews ({reviews.length})</span>
                </Button>
                <Button
                  variant={showVideoReviews ? "default" : "outline"}
                  onClick={() => setShowVideoReviews(true)}
                  className="flex items-center space-x-2"
                  data-testid="button-video-reviews"
                >
                  <Video className="h-4 w-4" />
                  <span>Video Testimonials ({testimonials.length})</span>
                </Button>
              </div>
            </div>

            {/* Search and Filters Row */}
            {!showVideoReviews && (
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                    <Input
                      placeholder="Search reviews by name or content..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                      data-testid="input-search-reviews"
                    />
                  </div>
                </div>
                
                <select 
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-3 py-2 border rounded-md bg-background"
                  data-testid="select-sort-by"
                >
                  <option value="date-desc">Newest First</option>
                  <option value="date-asc">Oldest First</option>
                  <option value="rating-desc">Highest Rating</option>
                  <option value="rating-asc">Lowest Rating</option>
                  <option value="name-asc">Name A-Z</option>
                  <option value="name-desc">Name Z-A</option>
                </select>
                
                <select 
                  value={selectedSource}
                  onChange={(e) => setSelectedSource(e.target.value)}
                  className="px-3 py-2 border rounded-md bg-background"
                  data-testid="select-source-filter"
                >
                  <option value="all">All Sources</option>
                  <option value="google">Google</option>
                  <option value="tripadvisor">TripAdvisor</option>
                </select>
                
                <select 
                  value={selectedRating}
                  onChange={(e) => setSelectedRating(e.target.value)}
                  className="px-3 py-2 border rounded-md bg-background"
                  data-testid="select-rating-filter"
                >
                  <option value="all">All Ratings</option>
                  <option value="5">5 Stars</option>
                  <option value="4">4 Stars</option>
                  <option value="3">3 Stars</option>
                  <option value="2">2 Stars</option>
                  <option value="1">1 Star</option>
                </select>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Reviews List */}
      <div className="space-y-4">
        {!showVideoReviews && (
          <>
            {filteredAndSortedReviews.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <MessageSquare className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                    No reviews found
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400">
                    Try syncing reviews from Google or TripAdvisor to get started.
                  </p>
                </CardContent>
              </Card>
            ) : (
              filteredAndSortedReviews.map((review) => (
            <Card key={review.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-3">
                      {review.reviewerAvatar && (
                        <img 
                          src={review.reviewerAvatar} 
                          alt={review.reviewerName}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-semibold text-gray-900 dark:text-white">
                            {review.reviewerName}
                          </h4>
                          <Badge className={getSourceBadgeColor(review.source)}>
                            {review.source.charAt(0).toUpperCase() + review.source.slice(1)}
                          </Badge>
                          {review.isApproved && (
                            <Badge className="bg-green-100 text-green-800">
                              <Check className="h-3 w-3 mr-1" />
                              Approved
                            </Badge>
                          )}
                          {review.isPublished && (
                            <Badge className="bg-purple-100 text-purple-800">
                              <Eye className="h-3 w-3 mr-1" />
                              Published
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {renderStars(review.rating)}
                          <span className="text-sm text-gray-500">
                            {new Date(review.reviewDate).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
                    
                    <p className="text-gray-700 dark:text-gray-300 mb-4 leading-relaxed">
                      {review.reviewText}
                    </p>
                    
                    <div className="flex items-center gap-2">
                      {!review.isApproved ? (
                        <Button
                          size="sm"
                          onClick={() => handleApproveReview(review.id, true)}
                          className="bg-green-600 hover:bg-green-700"
                          data-testid={`button-approve-${review.id}`}
                        >
                          <Check className="h-4 w-4 mr-1" />
                          Approve
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleApproveReview(review.id, false)}
                          data-testid={`button-unapprove-${review.id}`}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Unapprove
                        </Button>
                      )}
                      
                      {!review.isPublished ? (
                        <Button
                          size="sm"
                          onClick={() => handlePublishReview(review.id, true)}
                          className="bg-purple-600 hover:bg-purple-700"
                          data-testid={`button-publish-${review.id}`}
                        >
                          <Eye className="h-4 w-4 mr-1" />
                          Publish
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePublishReview(review.id, false)}
                          data-testid={`button-unpublish-${review.id}`}
                        >
                          <EyeOff className="h-4 w-4 mr-1" />
                          Unpublish
                        </Button>
                      )}
                      
                      {review.sourceUrl && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(review.sourceUrl!, '_blank')}
                          data-testid={`button-view-original-${review.id}`}
                        >
                          <ExternalLink className="h-4 w-4 mr-1" />
                          View Original
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
              ))
            )}
          </>
        )}
        
        {showVideoReviews && (
          <div className="space-y-4">
            {testimonials.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center" data-testid="video-testimonials-empty-state">
                  <Video className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                    No video testimonials found
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400">
                    Create a testimonial campaign to start collecting video reviews.
                  </p>
                </CardContent>
              </Card>
            ) : (
              testimonials.map((testimonial: any) => (
                <Card key={testimonial.id} className="hover:shadow-md transition-shadow" data-testid={`video-testimonial-${testimonial.id}`}>
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-3">
                          <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-primary/10 text-primary">
                              {testimonial.customerName ? testimonial.customerName.charAt(0).toUpperCase() : 'A'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <h4 className="font-semibold text-gray-900 dark:text-white">
                              {testimonial.customerName || 'Anonymous'}
                            </h4>
                            {testimonial.rating && (
                              <div className="flex items-center gap-2 mt-1">
                                {renderStars(testimonial.rating)}
                                <span className="text-sm text-gray-500">
                                  {new Date(testimonial.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                        
                        {testimonial.testimonialText && (
                          <p className="text-gray-700 dark:text-gray-300 mb-4 leading-relaxed">
                            {testimonial.testimonialText}
                          </p>
                        )}
                        
                        {testimonial.videoUrl && (
                          <div className="flex items-center gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                            <Video className="h-5 w-5 text-blue-600" />
                            <span className="text-sm text-blue-600 font-medium">Video testimonial available</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}
      </div>
        </TabsContent>
        
        <TabsContent value="widgets" className="space-y-6 mt-6">
          <ReviewWidgetGenerator businessId={businessId} />
        </TabsContent>
      </Tabs>
        </div>
      </main>
    </div>
  );
}