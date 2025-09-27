import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Star, TrendingUp, Users, Video, MessageSquare, ExternalLink, 
  BarChart3, Eye, Calendar, Globe, Clock, Loader2
} from "lucide-react";
import { Link } from "wouter";
import { BusinessSelector } from "@/components/BusinessSelector";
import type { Campaign, Testimonial, Business, ExternalReview } from "@shared/schema";

interface DashboardProps {
  businessId: string;
}

export default function Dashboard({ businessId }: DashboardProps) {
  // Fetch business data
  const { data: business } = useQuery<Business>({
    queryKey: ['/api/businesses', businessId],
  });

  // Fetch campaigns
  const { data: campaigns = [] } = useQuery<Campaign[]>({
    queryKey: ['/api/businesses', businessId, 'campaigns'],
  });

  // Fetch testimonials
  const { data: testimonials = [] } = useQuery<Testimonial[]>({
    queryKey: ['/api/businesses', businessId, 'testimonials'],
  });

  // Fetch external reviews
  const { data: externalReviewsData } = useQuery<{reviews: ExternalReview[], totalCount: number}>({
    queryKey: ['/api/businesses', businessId, 'external-reviews'],
    enabled: !!businessId
  });
  
  // Fetch sync status for available vs imported review counts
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
    refetchInterval: 10000, // Refresh every 10 seconds for real-time updates
  });
  
  const externalReviews = externalReviewsData?.reviews || [];
  const totalExternalReviews = externalReviewsData?.totalCount || 0;
  
  // Calculate available vs imported counts from sync status
  const googleSyncStatus = syncStatusData?.syncStatus?.google;
  const tripadvisorSyncStatus = syncStatusData?.syncStatus?.tripadvisor;
  
  const googleAvailable = googleSyncStatus?.reviewsFound || 0;
  const tripadvisorAvailable = tripadvisorSyncStatus?.reviewsFound || 0;
  const totalAvailable = googleAvailable + tripadvisorAvailable;
  
  // Check if any sync is currently running
  const isSyncing = Object.values(syncStatusData?.syncStatus || {}).some(
    status => status.status === 'running' || status.status === 'pending'
  );

  // Calculate comprehensive stats
  const totalTestimonials = testimonials.length;
  const totalCampaigns = campaigns.length;
  const activeCampaigns = campaigns.filter(c => c.isActive).length;
  
  // Review stats
  const googleReviews = externalReviews.filter(r => r.source === 'google');
  const tripadvisorReviews = externalReviews.filter(r => r.source === 'tripadvisor');
  const averageRating = externalReviews.length > 0 
    ? externalReviews.reduce((sum, review) => sum + review.rating, 0) / externalReviews.length 
    : 0;

  // Rating distribution
  const ratingDistribution = [5, 4, 3, 2, 1].map(rating => ({
    rating,
    count: externalReviews.filter(r => r.rating === rating).length,
    percentage: externalReviews.length > 0 
      ? (externalReviews.filter(r => r.rating === rating).length / externalReviews.length) * 100 
      : 0
  }));

  // Recent activity - Show more reviews for better dashboard insight
  const recentReviews = externalReviews
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 15);

  const recentTestimonials = testimonials
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 3);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <h1 className="text-2xl font-bold">Dashboard</h1>
              {business && (
                <Badge variant="outline" className="text-sm">
                  {business.name}
                </Badge>
              )}
            </div>
            <BusinessSelector />
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        {/* Overview Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card data-testid="card-total-reviews">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Review Status</CardTitle>
              {isSyncing ? (
                <Loader2 className="h-4 w-4 text-blue-500 animate-spin" data-testid="sync-spinner" />
              ) : (
                <Star className="h-4 w-4 text-muted-foreground" />
              )}
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3 mb-2">
                <div>
                  <div className="text-2xl font-bold" data-testid="text-total-reviews">{totalExternalReviews}</div>
                  <div className="text-xs text-muted-foreground">Imported</div>
                </div>
                {totalAvailable > 0 && (
                  <div className="text-muted-foreground">•</div>
                )}
                {totalAvailable > 0 && (
                  <div>
                    <div className="text-lg font-semibold text-blue-600" data-testid="text-available-reviews">{totalAvailable}</div>
                    <div className="text-xs text-muted-foreground">Available</div>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  {googleReviews.length} Google • {tripadvisorReviews.length} TripAdvisor
                </p>
                {(googleAvailable > 0 || tripadvisorAvailable > 0) && (
                  <p className="text-xs text-blue-600">
                    {googleAvailable > 0 && `${googleAvailable} Google`}
                    {googleAvailable > 0 && tripadvisorAvailable > 0 && ' • '}
                    {tripadvisorAvailable > 0 && `${tripadvisorAvailable} TripAdvisor`} available
                  </p>
                )}
                {isSyncing && (
                  <p className="text-xs text-blue-600 font-medium" data-testid="sync-status">Currently syncing...</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card data-testid="card-average-rating">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average Rating</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold flex items-center" data-testid="text-average-rating">
                {averageRating.toFixed(1)}
                <Star className="h-5 w-5 fill-yellow-400 text-yellow-400 ml-1" />
              </div>
              <p className="text-xs text-muted-foreground">
                Based on {externalReviews.length} imported reviews
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-video-testimonials">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Video Testimonials</CardTitle>
              <Video className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-video-testimonials">{totalTestimonials}</div>
              <p className="text-xs text-muted-foreground">
                From {activeCampaigns} active campaigns
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-campaigns">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Campaigns</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-active-campaigns">{activeCampaigns}</div>
              <p className="text-xs text-muted-foreground">
                {totalCampaigns} total campaigns
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* Rating Distribution */}
          <Card data-testid="card-rating-distribution">
            <CardHeader>
              <CardTitle className="flex items-center">
                <BarChart3 className="mr-2 h-5 w-5" />
                Rating Distribution
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {ratingDistribution.map(({ rating, count, percentage }) => (
                  <div key={rating} className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="text-sm font-medium">{rating}</span>
                      <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                    </div>
                    <div className="flex items-center space-x-3 flex-1 ml-4">
                      <div className="flex-1 bg-secondary rounded-full h-2">
                        <div 
                          className="bg-primary h-2 rounded-full transition-all" 
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                      <span className="text-sm text-muted-foreground w-12 text-right">
                        {count}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Data Sources Overview */}
          <Card data-testid="card-data-sources">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Globe className="mr-2 h-5 w-5" />
                Data Sources
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Globe className="h-4 w-4 text-blue-600" />
                    </div>
                    <div>
                      <div className="font-medium">Google Reviews</div>
                      <div className="text-sm text-muted-foreground">DataForSEO Integration</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{googleReviews.length}</div>
                    <div className="text-sm text-muted-foreground">imported</div>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                      <Globe className="h-4 w-4 text-green-600" />
                    </div>
                    <div>
                      <div className="font-medium">TripAdvisor Reviews</div>
                      <div className="text-sm text-muted-foreground">DataForSEO Integration</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{tripadvisorReviews.length}</div>
                    <div className="text-sm text-muted-foreground">imported</div>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                      <Video className="h-4 w-4 text-purple-600" />
                    </div>
                    <div>
                      <div className="font-medium">Video Testimonials</div>
                      <div className="text-sm text-muted-foreground">Campaign Collection</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{totalTestimonials}</div>
                    <div className="text-sm text-muted-foreground">collected</div>
                  </div>
                </div>

                {business?.lastSyncDate && (
                  <div className="pt-3 border-t">
                    <div className="flex items-center text-sm text-muted-foreground">
                      <Clock className="h-4 w-4 mr-2" />
                      Last sync: {new Date(business.lastSyncDate).toLocaleDateString()}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Recent Reviews */}
          <Card data-testid="card-recent-reviews">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center">
                <MessageSquare className="mr-2 h-5 w-5" />
                Recent Reviews
              </CardTitle>
              <Link href="/reviews">
                <button className="text-sm text-muted-foreground hover:text-foreground" data-testid="link-view-all-reviews">
                  View all →
                </button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="max-h-96 overflow-y-auto space-y-3">
                {recentReviews.length > 0 ? (
                  recentReviews.map((review) => (
                    <div key={review.id} className="flex space-x-3 p-3 border rounded-lg hover:bg-muted/20 transition-colors">
                      <Avatar className="h-8 w-8 flex-shrink-0">
                        <AvatarImage src={review.reviewerAvatar || undefined} />
                        <AvatarFallback>{review.reviewerName?.charAt(0) || 'U'}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="text-sm font-medium truncate">{review.reviewerName}</span>
                            <Badge variant={review.source === 'google' ? 'default' : 'secondary'} className="text-xs flex-shrink-0">
                              {review.source}
                            </Badge>
                          </div>
                          <div className="flex items-center flex-shrink-0">
                            {[...Array(5)].map((_, i) => (
                              <Star
                                key={i}
                                className={`h-3 w-3 ${
                                  i < review.rating
                                    ? 'fill-yellow-400 text-yellow-400'
                                    : 'text-gray-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
                          {review.reviewText}
                        </p>
                        <div className="flex items-center justify-between mt-2">
                          <p className="text-xs text-muted-foreground">
                            {review.reviewDate ? new Date(review.reviewDate).toLocaleDateString() : new Date(review.createdAt).toLocaleDateString()}
                          </p>
                          {review.sourceUrl && (
                            <a 
                              href={review.sourceUrl} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-xs text-primary hover:underline flex items-center"
                            >
                              <ExternalLink className="h-3 w-3 mr-1" />
                              View original
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No reviews imported yet</p>
                    <Link href="/reviews">
                      <button className="text-sm text-primary hover:underline mt-2" data-testid="button-import-reviews">
                        Import reviews →
                      </button>
                    </Link>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Recent Video Testimonials */}
          <Card data-testid="card-recent-testimonials">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center">
                <Video className="mr-2 h-5 w-5" />
                Recent Testimonials
              </CardTitle>
              <Link href="/collect">
                <button className="text-sm text-muted-foreground hover:text-foreground" data-testid="link-manage-campaigns">
                  Manage campaigns →
                </button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentTestimonials.length > 0 ? (
                  recentTestimonials.map((testimonial) => (
                    <div key={testimonial.id} className="flex space-x-3 p-3 border rounded-lg">
                      <Avatar className="h-8 w-8">
                        <AvatarFallback>{testimonial.customerName?.charAt(0) || 'U'}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{testimonial.customerName}</span>
                          <div className="flex items-center">
                            {[...Array(5)].map((_, i) => (
                              <Star
                                key={i}
                                className={`h-3 w-3 ${
                                  testimonial.rating && i < testimonial.rating
                                    ? 'fill-yellow-400 text-yellow-400'
                                    : 'text-gray-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {new Date(testimonial.createdAt).toLocaleDateString()}
                        </p>
                        <div className="flex items-center mt-2">
                          <Video className="h-3 w-3 mr-1 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">Video testimonial</span>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <Video className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No video testimonials yet</p>
                    <Link href="/collect">
                      <button className="text-sm text-primary hover:underline mt-2" data-testid="button-create-campaign">
                        Create campaign →
                      </button>
                    </Link>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Quick Actions */}
        <Card className="mt-8" data-testid="card-quick-actions">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Link href="/collect">
                <div className="p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors" data-testid="action-create-campaign">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Users className="h-5 w-5 text-blue-600" />
                    </div>
                    <div>
                      <div className="font-medium">Create Campaign</div>
                      <div className="text-sm text-muted-foreground">Start collecting testimonials</div>
                    </div>
                  </div>
                </div>
              </Link>

              <Link href="/reviews">
                <div className="p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors" data-testid="action-import-reviews">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                      <MessageSquare className="h-5 w-5 text-green-600" />
                    </div>
                    <div>
                      <div className="font-medium">Import Reviews</div>
                      <div className="text-sm text-muted-foreground">Sync from Google & TripAdvisor</div>
                    </div>
                  </div>
                </div>
              </Link>

              <Link href="/settings">
                <div className="p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors" data-testid="action-configure-integrations">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                      <Globe className="h-5 w-5 text-purple-600" />
                    </div>
                    <div>
                      <div className="font-medium">Configure Integrations</div>
                      <div className="text-sm text-muted-foreground">Connect platforms & APIs</div>
                    </div>
                  </div>
                </div>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}