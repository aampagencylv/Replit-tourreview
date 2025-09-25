import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Video, Plus, Link as LinkIcon, BarChart, Heart, Code, Share, Bell, ArrowUp, Play, Download, Star } from "lucide-react";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import CampaignForm from "@/components/campaign-form";
import VideoPlayer from "@/components/video-player";
import EmbedCodeGenerator from "@/components/embed-code-generator";
import { useToast } from "@/hooks/use-toast";
import { BusinessSelector } from "@/components/BusinessSelector";
import type { Campaign, Testimonial, ThankYouVideo, Business, ExternalReview } from "@shared/schema";

interface DashboardProps {
  businessId: string;
}

export default function Dashboard({ businessId }: DashboardProps) {
  const { toast } = useToast();
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [showVideoPlayer, setShowVideoPlayer] = useState(false);
  const [showEmbedCode, setShowEmbedCode] = useState(false);
  const [selectedTestimonial, setSelectedTestimonial] = useState<Testimonial | null>(null);

  // Fetch business data
  const { data: business } = useQuery<Business>({
    queryKey: ['/api/businesses', businessId],
  });

  // Fetch campaigns
  const { data: campaigns = [], isLoading: campaignsLoading } = useQuery<Campaign[]>({
    queryKey: ['/api/businesses', businessId, 'campaigns'],
  });

  // Fetch testimonials
  const { data: testimonials = [], isLoading: testimonialsLoading } = useQuery<Testimonial[]>({
    queryKey: ['/api/businesses', businessId, 'testimonials'],
  });

  // Fetch external reviews for recent reviews section
  const { data: externalReviewsData } = useQuery<{reviews: ExternalReview[], totalCount: number}>({
    queryKey: ['/api/businesses', businessId, 'external-reviews'],
    enabled: !!businessId
  });
  
  const externalReviews = externalReviewsData?.reviews || [];

  // Calculate stats
  const totalTestimonials = testimonials.length;
  
  // Get recent reviews (latest 10) sorted by date
  const recentReviews = externalReviews
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 10);

  const handlePlayTestimonial = (testimonial: Testimonial) => {
    setSelectedTestimonial(testimonial);
    setShowVideoPlayer(true);
  };

  const copyLink = (campaignId: string) => {
    const link = `${window.location.origin}/testimonial/${campaignId}`;
    navigator.clipboard.writeText(link);
    toast({
      title: "Link copied!",
      description: "Testimonial collection link copied to clipboard.",
    });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
                  <Video className="h-4 w-4 text-primary-foreground" />
                </div>
                <span className="text-xl font-bold text-foreground">TestiMonial Pro</span>
              </div>
            </div>
            
            <nav className="hidden md:flex items-center space-x-8">
              <a href="/" className="text-foreground hover:text-primary transition-colors">Dashboard</a>
              <a href="/contacts" className="text-muted-foreground hover:text-primary transition-colors">Contacts</a>
              <a href="/reviews" className="text-muted-foreground hover:text-primary transition-colors">Reviews</a>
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

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Dashboard</h1>
          <p className="text-muted-foreground">Manage your video testimonial campaigns</p>
        </div>

        {/* Review Analytics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Reviews</p>
                  <p className="text-2xl font-bold text-foreground" data-testid="text-dashboard-total-reviews">
                    {business ? (business.googleReviewCount || 0) + (business.tripadvisorReviewCount || 0) + totalTestimonials : totalTestimonials}
                  </p>
                </div>
                <div className="h-12 w-12 bg-blue-500/10 rounded-lg flex items-center justify-center">
                  <Star className="h-6 w-6 text-blue-600" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">All platforms combined</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Google Reviews</p>
                  <p className="text-2xl font-bold text-foreground" data-testid="text-dashboard-google-reviews">
                    {business?.googleReviewCount || 0}
                  </p>
                </div>
                <div className="h-12 w-12 bg-red-500/10 rounded-lg flex items-center justify-center">
                  <svg className="h-6 w-6 text-red-600" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">From Google My Business</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">TripAdvisor Reviews</p>
                  <p className="text-2xl font-bold text-foreground" data-testid="text-dashboard-tripadvisor-reviews">
                    {business?.tripadvisorReviewCount || 0}
                  </p>
                </div>
                <div className="h-12 w-12 bg-green-500/10 rounded-lg flex items-center justify-center">
                  <svg className="h-6 w-6 text-green-600" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12.006 4.295c-2.67 0-5.338 1.847-5.338 5.505 0 3.357 2.24 6.142 5.338 6.142 3.098 0 5.338-2.785 5.338-6.142 0-3.658-2.668-5.505-5.338-5.505zM12.006 14.23c-2.434 0-3.626-2.434-3.626-4.43 0-2.434 1.192-3.626 3.626-3.626s3.626 1.192 3.626 3.626c0 1.996-1.192 4.43-3.626 4.43z"/>
                    <circle cx="7.787" cy="9.42" r="2.235"/>
                    <circle cx="16.213" cy="9.42" r="2.235"/>
                  </svg>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">From TripAdvisor</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Video Reviews</p>
                  <p className="text-2xl font-bold text-foreground" data-testid="text-dashboard-video-reviews">
                    {totalTestimonials}
                  </p>
                </div>
                <div className="h-12 w-12 bg-purple-500/10 rounded-lg flex items-center justify-center">
                  <Video className="h-6 w-6 text-purple-600" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">Video testimonials</p>
            </CardContent>
          </Card>
        </div>

        {/* Recent Reviews Section */}
        <div className="mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Reviews</CardTitle>
                <p className="text-sm text-muted-foreground">Latest reviews from all platforms</p>
              </div>
              <Link href={`/reviews/${businessId}`}>
                <Button variant="outline" size="sm" data-testid="button-view-all-reviews">
                  View All Reviews
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {recentReviews.length === 0 ? (
                <div className="text-center py-8">
                  <div className="h-12 w-12 mx-auto mb-4 bg-muted rounded-full flex items-center justify-center">
                    <Star className="h-6 w-6 text-muted-foreground" />
                  </div>
                  <p className="text-muted-foreground">No reviews yet</p>
                  <p className="text-sm text-muted-foreground">Sync your Google or TripAdvisor reviews to see them here!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {recentReviews.map((review) => (
                    <div key={review.id} className="border border-border rounded-lg p-4 hover:bg-muted/50 transition-colors" data-testid={`card-review-${review.id}`}>
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center space-x-3">
                          <Avatar className="h-10 w-10">
                            <AvatarImage src={review.reviewerAvatar || undefined} alt={review.reviewerName} />
                            <AvatarFallback className="bg-primary/10 text-primary">
                              {review.reviewerName.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium text-sm" data-testid={`text-reviewer-name-${review.id}`}>
                              {review.reviewerName}
                            </p>
                            <div className="flex items-center space-x-2">
                              <div className="flex items-center">
                                {[...Array(5)].map((_, i) => (
                                  <Star
                                    key={i}
                                    className={`h-3.5 w-3.5 ${
                                      i < Math.round(review.rating) 
                                        ? 'text-yellow-400 fill-current' 
                                        : 'text-gray-200'
                                    }`}
                                  />
                                ))}
                                <span className="ml-2 text-sm font-medium" data-testid={`text-rating-${review.id}`}>
                                  {review.rating}
                                </span>
                              </div>
                              <Badge 
                                variant="outline" 
                                className={`text-xs ${
                                  review.source === 'google' 
                                    ? 'border-red-200 text-red-700 bg-red-50' 
                                    : 'border-green-200 text-green-700 bg-green-50'
                                }`}
                                data-testid={`badge-source-${review.id}`}
                              >
                                {review.source === 'google' ? 'Google' : 'TripAdvisor'}
                              </Badge>
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground" data-testid={`text-date-${review.id}`}>
                          {new Date(review.reviewDate).toLocaleDateString()}
                        </p>
                      </div>
                      
                      <div className="space-y-3">
                        <p className="text-sm text-foreground leading-relaxed" data-testid={`text-review-content-${review.id}`}>
                          {review.reviewText}
                        </p>
                        
                        {review.response && (
                          <div className="bg-muted/50 border-l-4 border-primary pl-4 py-3 rounded-r-md" data-testid={`card-response-${review.id}`}>
                            <div className="flex items-center space-x-2 mb-2">
                              <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center">
                                <span className="text-xs font-medium text-primary-foreground">
                                  {business?.name?.charAt(0)?.toUpperCase() || 'B'}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-muted-foreground">Business Response</p>
                              {review.responseDate && (
                                <p className="text-xs text-muted-foreground">
                                  • {new Date(review.responseDate).toLocaleDateString()}
                                </p>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground italic leading-relaxed" data-testid={`text-response-content-${review.id}`}>
                              {review.response}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Campaign Manager */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Testimonial Campaigns</CardTitle>
                  <Button 
                    onClick={() => setShowCampaignForm(true)}
                    className="flex items-center space-x-2"
                    data-testid="button-create-campaign"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create Campaign</span>
                  </Button>
                </div>
              </CardHeader>
              
              <CardContent>
                {campaignsLoading ? (
                  <div className="space-y-4">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="border border-border rounded-lg p-4 animate-pulse">
                        <div className="h-4 bg-muted rounded w-1/3 mb-2"></div>
                        <div className="h-3 bg-muted rounded w-2/3"></div>
                      </div>
                    ))}
                  </div>
                ) : campaigns.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground">No campaigns yet. Create your first campaign to get started!</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {campaigns.map((campaign: Campaign) => (
                      <div key={campaign.id} className="border border-border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h3 className="font-medium text-foreground">{campaign.name}</h3>
                            <p className="text-sm text-muted-foreground mt-1">{campaign.description}</p>
                            <div className="flex items-center space-x-4 mt-3">
                              <Badge variant={campaign.isActive ? "default" : "secondary"}>
                                {campaign.isActive ? "Active" : "Paused"}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {campaign.responseCount} responses
                              </span>
                              <span className="text-xs text-muted-foreground">
                                Created {new Date(campaign.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center space-x-2 ml-4">
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => copyLink(campaign.id)}
                              data-testid={`button-copy-link-${campaign.id}`}
                            >
                              <LinkIcon className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm">
                              <BarChart className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Recent Testimonials & Quick Actions */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Recent Testimonials</CardTitle>
              </CardHeader>
              <CardContent>
                {testimonialsLoading ? (
                  <div className="space-y-4">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="flex items-start space-x-3">
                        <div className="h-10 w-10 bg-muted rounded-full"></div>
                        <div className="flex-1">
                          <div className="h-4 bg-muted rounded w-1/2 mb-1"></div>
                          <div className="h-3 bg-muted rounded w-1/3"></div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : testimonials.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground text-sm">No testimonials yet. Share your campaign links to start collecting testimonials!</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {testimonials.slice(0, 3).map((testimonial: Testimonial) => (
                      <div key={testimonial.id} className="flex items-start space-x-3">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback>
                            {testimonial.customerName ? testimonial.customerName.split(' ').map(n => n[0]).join('') : 'A'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{testimonial.customerName || 'Anonymous'}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(testimonial.createdAt).toLocaleString()}
                          </p>
                          <div className="flex items-center space-x-2 mt-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handlePlayTestimonial(testimonial)}
                              className="text-xs text-primary hover:text-primary/80 h-auto p-0"
                              data-testid={`button-play-testimonial-${testimonial.id}`}
                            >
                              <Play className="h-3 w-3 mr-1" />
                              Watch
                            </Button>
                            <Button variant="ghost" size="sm" className="text-xs h-auto p-0">
                              <Download className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                    <Button variant="ghost" className="w-full text-sm text-primary">
                      View all testimonials
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Quick Actions */}
            <Card>
              <CardHeader>
                <CardTitle>Quick Actions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <Button 
                    variant="ghost" 
                    className="w-full justify-start h-auto p-3"
                    data-testid="button-upload-thank-you"
                  >
                    <div className="h-10 w-10 bg-accent/10 rounded-lg flex items-center justify-center mr-3">
                      <Heart className="h-5 w-5 text-accent" />
                    </div>
                    <div className="text-left">
                      <p className="font-medium">Upload Thank You Video</p>
                      <p className="text-xs text-muted-foreground">Personalize customer experience</p>
                    </div>
                  </Button>
                  
                  <Button 
                    variant="ghost" 
                    className="w-full justify-start h-auto p-3"
                    onClick={() => setShowEmbedCode(true)}
                    data-testid="button-generate-embed"
                  >
                    <div className="h-10 w-10 bg-primary/10 rounded-lg flex items-center justify-center mr-3">
                      <Code className="h-5 w-5 text-primary" />
                    </div>
                    <div className="text-left">
                      <p className="font-medium">Generate Embed Code</p>
                      <p className="text-xs text-muted-foreground">Add to your website</p>
                    </div>
                  </Button>
                  
                  <Button 
                    variant="ghost" 
                    className="w-full justify-start h-auto p-3"
                    data-testid="button-share-social"
                  >
                    <div className="h-10 w-10 bg-yellow-500/10 rounded-lg flex items-center justify-center mr-3">
                      <Share className="h-5 w-5 text-yellow-600" />
                    </div>
                    <div className="text-left">
                      <p className="font-medium">Share on Social</p>
                      <p className="text-xs text-muted-foreground">Boost your reach</p>
                    </div>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {/* Modals */}
      {showCampaignForm && (
        <CampaignForm 
          businessId={businessId}
          onClose={() => setShowCampaignForm(false)}
        />
      )}
      
      {showVideoPlayer && selectedTestimonial && (
        <VideoPlayer 
          testimonial={selectedTestimonial}
          onClose={() => setShowVideoPlayer(false)}
        />
      )}

      {showEmbedCode && (
        <EmbedCodeGenerator 
          businessId={businessId}
          onClose={() => setShowEmbedCode(false)}
        />
      )}
    </div>
  );
}
