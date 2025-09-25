import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Video, Plus, Link, BarChart, Heart, Code, Share, Bell, ArrowUp, Play, Download, Star } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import CampaignForm from "@/components/campaign-form";
import VideoPlayer from "@/components/video-player";
import EmbedCodeGenerator from "@/components/embed-code-generator";
import { useToast } from "@/hooks/use-toast";
import type { Campaign, Testimonial, ThankYouVideo, Business } from "@shared/schema";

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

  // Calculate stats
  const totalTestimonials = testimonials.length;
  const activeCampaigns = campaigns.filter((c: Campaign) => c.isActive).length;
  const thisMonth = testimonials.filter((t: Testimonial) => 
    new Date(t.createdAt).getMonth() === new Date().getMonth()
  ).length;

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

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Testimonials</p>
                  <p className="text-2xl font-bold text-foreground">{totalTestimonials}</p>
                </div>
                <div className="h-12 w-12 bg-primary/10 rounded-lg flex items-center justify-center">
                  <Video className="h-6 w-6 text-primary" />
                </div>
              </div>
              <p className="text-xs text-accent mt-2 flex items-center">
                <ArrowUp className="h-3 w-3 mr-1" />
                +12% from last month
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Active Campaigns</p>
                  <p className="text-2xl font-bold text-foreground">{activeCampaigns}</p>
                </div>
                <div className="h-12 w-12 bg-accent/10 rounded-lg flex items-center justify-center">
                  <BarChart className="h-6 w-6 text-accent" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">2 ending this week</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Response Rate</p>
                  <p className="text-2xl font-bold text-foreground">73%</p>
                </div>
                <div className="h-12 w-12 bg-yellow-500/10 rounded-lg flex items-center justify-center">
                  <BarChart className="h-6 w-6 text-yellow-600" />
                </div>
              </div>
              <p className="text-xs text-accent mt-2 flex items-center">
                <ArrowUp className="h-3 w-3 mr-1" />
                +5% improvement
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Reviews</p>
                  <p className="text-2xl font-bold text-foreground" data-testid="text-dashboard-total-reviews">
                    {business ? (business.googleReviewCount || 0) + (business.tripadvisorReviewCount || 0) : 0}
                  </p>
                </div>
                <div className="h-12 w-12 bg-green-500/10 rounded-lg flex items-center justify-center">
                  <Star className="h-6 w-6 text-green-600" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">Google + TripAdvisor reviews</p>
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
                              <Link className="h-4 w-4" />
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
                            {testimonial.customerName.split(' ').map(n => n[0]).join('')}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{testimonial.customerName}</p>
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
