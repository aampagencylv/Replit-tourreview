import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Video, Plus, Link as LinkIcon, BarChart, Heart, Code, Share, Bell, 
  ArrowUp, Play, Download, Star, Users, MessageSquare, Settings
} from "lucide-react";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import CampaignForm from "@/components/campaign-form";
import VideoPlayer from "@/components/video-player";
import EmbedCodeGenerator from "@/components/embed-code-generator";
import { useToast } from "@/hooks/use-toast";
import { BusinessSelector } from "@/components/BusinessSelector";
import type { Campaign, Testimonial, ThankYouVideo, Business, ExternalReview } from "@shared/schema";

interface CollectPageProps {
  businessId: string;
}

export default function CollectPage({ businessId }: CollectPageProps) {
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

  // Fetch thank you videos
  const { data: thankYouVideos = [] } = useQuery<ThankYouVideo[]>({
    queryKey: ['/api/businesses', businessId, 'thank-you-videos'],
  });

  // Calculate stats
  const totalTestimonials = testimonials.length;
  const activeCampaigns = campaigns.filter(c => c.isActive).length;
  
  // Get testimonials by campaign for stats
  const testimonialsByCampaign = campaigns.map(campaign => ({
    campaign,
    testimonials: testimonials.filter(t => t.campaignId === campaign.id),
    count: testimonials.filter(t => t.campaignId === campaign.id).length
  }));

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

  // Archive campaign mutation
  const archiveCampaignMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      return apiRequest('PATCH', `/api/campaigns/${campaignId}`, { isActive: false });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'campaigns'] });
      toast({
        title: "Success",
        description: "Campaign archived successfully.",
      });
    },
  });

  // Toggle campaign status mutation
  const toggleCampaignMutation = useMutation({
    mutationFn: async ({ campaignId, isActive }: { campaignId: string; isActive: boolean }) => {
      return apiRequest('PATCH', `/api/campaigns/${campaignId}`, { isActive });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'campaigns'] });
    },
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <h1 className="text-2xl font-bold">Collect</h1>
              <Badge variant="outline" className="text-sm">
                Campaign Management
              </Badge>
            </div>
            <div className="flex items-center space-x-4">
              <BusinessSelector />
              <Button 
                onClick={() => setShowCampaignForm(true)}
                data-testid="button-create-campaign"
              >
                <Plus className="h-4 w-4 mr-2" />
                New Campaign
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        {/* Campaign Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card data-testid="card-total-campaigns">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Campaigns</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-total-campaigns">{campaigns.length}</div>
              <p className="text-xs text-muted-foreground">
                {activeCampaigns} active
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-total-testimonials">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Testimonials</CardTitle>
              <Video className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-total-testimonials">{totalTestimonials}</div>
              <p className="text-xs text-muted-foreground">
                Video testimonials collected
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-conversion-rate">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average per Campaign</CardTitle>
              <BarChart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-average-testimonials">
                {campaigns.length > 0 ? (totalTestimonials / campaigns.length).toFixed(1) : '0'}
              </div>
              <p className="text-xs text-muted-foreground">
                Testimonials per campaign
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-thank-you-videos">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Thank You Videos</CardTitle>
              <Heart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-thank-you-videos">{thankYouVideos.length}</div>
              <p className="text-xs text-muted-foreground">
                Custom responses
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Active Campaigns */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          <Card data-testid="card-active-campaigns">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center">
                <Users className="mr-2 h-5 w-5" />
                Active Campaigns
              </CardTitle>
              <Button 
                size="sm" 
                variant="outline"
                onClick={() => setShowCampaignForm(true)}
                data-testid="button-create-campaign-header"
              >
                <Plus className="h-4 w-4 mr-1" />
                New
              </Button>
            </CardHeader>
            <CardContent>
              {campaignsLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="animate-pulse">
                      <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
                      <div className="h-3 bg-muted rounded w-1/2"></div>
                    </div>
                  ))}
                </div>
              ) : campaigns.filter(c => c.isActive).length > 0 ? (
                <div className="space-y-4">
                  {campaigns
                    .filter(c => c.isActive)
                    .map((campaign) => {
                      const campaignTestimonials = testimonials.filter(t => t.campaignId === campaign.id);
                      return (
                        <div key={campaign.id} className="p-4 border rounded-lg" data-testid={`campaign-${campaign.id}`}>
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex-1">
                              <h3 className="font-semibold text-sm">{campaign.name}</h3>
                              <p className="text-xs text-muted-foreground mt-1">
                                {campaignTestimonials.length} testimonials collected
                              </p>
                            </div>
                            <div className="flex items-center space-x-2">
                              <Badge 
                                variant={campaign.isActive ? 'default' : 'secondary'}
                                className="text-xs"
                              >
                                {campaign.isActive ? 'active' : 'paused'}
                              </Badge>
                            </div>
                          </div>
                          
                          <div className="flex items-center space-x-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => copyLink(campaign.id)}
                              data-testid={`button-copy-link-${campaign.id}`}
                            >
                              <LinkIcon className="h-3 w-3 mr-1" />
                              Copy Link
                            </Button>
                            
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setShowEmbedCode(true)}
                              data-testid={`button-embed-${campaign.id}`}
                            >
                              <Code className="h-3 w-3 mr-1" />
                              Embed
                            </Button>

                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => toggleCampaignMutation.mutate({ 
                                campaignId: campaign.id, 
                                isActive: !campaign.isActive 
                              })}
                              data-testid={`button-toggle-${campaign.id}`}
                            >
                              {campaign.isActive ? 'Pause' : 'Resume'}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p className="mb-2">No active campaigns</p>
                  <Button 
                    size="sm"
                    onClick={() => setShowCampaignForm(true)}
                    data-testid="button-create-first-campaign"
                  >
                    Create your first campaign
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Testimonials */}
          <Card data-testid="card-recent-testimonials">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Video className="mr-2 h-5 w-5" />
                Recent Testimonials
              </CardTitle>
            </CardHeader>
            <CardContent>
              {testimonialsLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="animate-pulse flex space-x-3">
                      <div className="w-8 h-8 bg-muted rounded-full"></div>
                      <div className="flex-1">
                        <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
                        <div className="h-3 bg-muted rounded w-1/2"></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : testimonials.length > 0 ? (
                <div className="space-y-4">
                  {testimonials
                    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                    .slice(0, 5)
                    .map((testimonial) => (
                      <div key={testimonial.id} className="flex space-x-3" data-testid={`testimonial-${testimonial.id}`}>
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
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handlePlayTestimonial(testimonial)}
                              className="h-6 px-2 text-xs"
                              data-testid={`button-play-${testimonial.id}`}
                            >
                              <Play className="h-3 w-3 mr-1" />
                              Play
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Video className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No testimonials collected yet</p>
                  <p className="text-xs mt-1">Create a campaign to start collecting testimonials</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* All Campaigns */}
        <Card data-testid="card-all-campaigns">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center">
                <MessageSquare className="mr-2 h-5 w-5" />
                All Campaigns
              </div>
              <div className="text-sm text-muted-foreground">
                {campaigns.length} total
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {campaignsLoading ? (
              <div className="space-y-4">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="animate-pulse p-4 border rounded-lg">
                    <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
                    <div className="h-3 bg-muted rounded w-1/2 mb-3"></div>
                    <div className="flex space-x-2">
                      <div className="h-8 bg-muted rounded w-20"></div>
                      <div className="h-8 bg-muted rounded w-20"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : campaigns.length > 0 ? (
              <div className="space-y-4">
                {testimonialsByCampaign.map(({ campaign, count }) => (
                  <div key={campaign.id} className="p-4 border rounded-lg" data-testid={`campaign-full-${campaign.id}`}>
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1">
                        <h3 className="font-semibold">{campaign.name}</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          {count} testimonials • Created {new Date(campaign.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Badge 
                          variant={campaign.isActive ? 'default' : 'secondary'}
                        >
                          {campaign.isActive ? 'active' : 'paused'}
                        </Badge>
                      </div>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyLink(campaign.id)}
                        data-testid={`button-copy-link-full-${campaign.id}`}
                      >
                        <LinkIcon className="h-3 w-3 mr-1" />
                        Copy Link
                      </Button>
                      
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowEmbedCode(true)}
                        data-testid={`button-embed-full-${campaign.id}`}
                      >
                        <Code className="h-3 w-3 mr-1" />
                        Embed Code
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleCampaignMutation.mutate({ 
                          campaignId: campaign.id, 
                          isActive: !campaign.isActive 
                        })}
                        data-testid={`button-toggle-full-${campaign.id}`}
                      >
                        {campaign.isActive ? 'Pause' : 'Resume'}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => archiveCampaignMutation.mutate(campaign.id)}
                        data-testid={`button-archive-${campaign.id}`}
                      >
                        Archive
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12">
                <MessageSquare className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                <h3 className="text-lg font-semibold mb-2">No campaigns yet</h3>
                <p className="text-muted-foreground mb-4">
                  Create your first campaign to start collecting video testimonials from your customers.
                </p>
                <Button 
                  onClick={() => setShowCampaignForm(true)}
                  data-testid="button-create-first-campaign-empty"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Create Campaign
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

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