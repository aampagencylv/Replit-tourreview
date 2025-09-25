import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X, Plus, ArrowLeft, Bell } from "lucide-react";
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

  // Fetch business data
  const { data: business, isLoading } = useQuery({
    queryKey: ['/api/businesses', businessId],
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/businesses/${businessId}`);
      return response.json() as Promise<Business>;
    }
  });

  // Update business mutation
  const updateBusinessMutation = useMutation({
    mutationFn: async (updates: Partial<Business>) => {
      const response = await apiRequest("PATCH", `/api/businesses/${businessId}`, updates);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Settings updated!",
        description: "Your business settings have been saved successfully.",
      });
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

  const handleUpdateRatingThreshold = (ratingThreshold: number) => {
    updateBusinessMutation.mutate({ ratingThreshold: ratingThreshold || 4 });
  };

  const handleUpdateTripAdvisorUrl = (tripadvisorReviewUrl: string) => {
    updateBusinessMutation.mutate({ tripadvisorReviewUrl: tripadvisorReviewUrl || null });
  };

  const handleUpdateRatingStyle = (ratingStyle: string) => {
    updateBusinessMutation.mutate({ ratingStyle: ratingStyle || "emoji" });
  };

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-muted rounded w-1/3"></div>
          <div className="h-32 bg-muted rounded"></div>
          <div className="h-32 bg-muted rounded"></div>
        </div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="p-6">
        <div className="text-center py-8">
          <p className="text-muted-foreground">Business not found</p>
        </div>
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
              <Link href="/reviews" className="text-muted-foreground hover:text-primary transition-colors">Reviews</Link>
              <a href="/contacts" className="text-muted-foreground hover:text-primary transition-colors">Contacts</a>
              <a href="/test-business-search" className="text-muted-foreground hover:text-primary transition-colors">Test API</a>
              <a href="#" className="text-muted-foreground hover:text-primary transition-colors">Analytics</a>
              <Link href="/settings" className="text-foreground hover:text-primary transition-colors">Settings</Link>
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

      <main className="p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Business Settings</h1>
          <p className="text-muted-foreground mt-2">
            Manage your business configuration and service types
          </p>
        </div>

      <Separator />

      {/* Service Types Section */}
      <Card>
        <CardHeader>
          <CardTitle>Service Types</CardTitle>
          <p className="text-sm text-muted-foreground">
            Define the services your business offers. These will be used when creating campaigns and organizing contacts.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Current Service Types */}
          <div className="space-y-2">
            <Label>Current Services</Label>
            {!business.serviceTypes || business.serviceTypes.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 border-2 border-dashed rounded-lg text-center">
                No service types defined yet. Add your first service below.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {business.serviceTypes.map((serviceType, index) => (
                  <div 
                    key={index} 
                    className="flex items-center gap-2 bg-muted px-3 py-1 rounded-md text-sm"
                    data-testid={`service-type-${index}`}
                  >
                    <span>{serviceType}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveServiceType(serviceType)}
                      className="h-4 w-4 p-0 hover:bg-destructive hover:text-destructive-foreground"
                      data-testid={`button-remove-service-${index}`}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New Service Type */}
          <div className="space-y-2">
            <Label htmlFor="newServiceType">Add New Service</Label>
            <div className="flex gap-2">
              <Input
                id="newServiceType"
                value={newServiceType}
                onChange={(e) => setNewServiceType(e.target.value)}
                placeholder="e.g., Website Design, Plumbing, Lawn Care"
                onKeyPress={(e) => e.key === 'Enter' && handleAddServiceType()}
                data-testid="input-new-service-type"
              />
              <Button 
                onClick={handleAddServiceType}
                disabled={!newServiceType.trim() || updateBusinessMutation.isPending}
                data-testid="button-add-service-type"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Integration Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Integration Settings</CardTitle>
          <p className="text-sm text-muted-foreground">
            Configure external integrations for automation and reviews.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="webhookUrl">Webhook URL (Zapier Integration)</Label>
            <Input
              id="webhookUrl"
              type="url"
              defaultValue={business.webhookUrl || ''}
              placeholder="https://hooks.zapier.com/hooks/catch/..."
              onBlur={(e) => handleUpdateWebhookUrl(e.target.value)}
              data-testid="input-webhook-url"
            />
            <p className="text-xs text-muted-foreground">
              Zapier webhook URL for automated SMS campaigns and notifications
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="googleReviewUrl">Google Review URL</Label>
            <Input
              id="googleReviewUrl"
              type="url"
              defaultValue={business.googleReviewUrl || ''}
              placeholder="https://g.page/r/YOUR_BUSINESS_REVIEW_URL/review"
              onBlur={(e) => handleUpdateGoogleReviewUrl(e.target.value)}
              data-testid="input-google-review-url"
            />
            <p className="text-xs text-muted-foreground">
              Direct customers to leave Google reviews after positive testimonials
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tripadvisorReviewUrl">TripAdvisor Review URL</Label>
            <Input
              id="tripadvisorReviewUrl"
              type="url"
              defaultValue={business.tripadvisorReviewUrl || ''}
              placeholder="https://www.tripadvisor.com/UserReviewEdit-g45963-d25183621-..."
              onBlur={(e) => handleUpdateTripAdvisorUrl(e.target.value)}
              data-testid="input-tripadvisor-review-url"
            />
            <p className="text-xs text-muted-foreground">
              Direct customers to leave TripAdvisor reviews (great for hospitality and travel businesses)
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ratingStyle">Customer Rating Style</Label>
            <Select 
              value={business.ratingStyle || "emoji"} 
              onValueChange={handleUpdateRatingStyle}
            >
              <SelectTrigger data-testid="select-rating-style">
                <SelectValue placeholder="Choose rating style" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="emoji">Happy/Sad Face</SelectItem>
                <SelectItem value="stars">5-Star Rating</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              How customers will rate their experience: emoji faces or traditional star ratings
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ratingThreshold">Rating Threshold for Reviews</Label>
            <Input
              id="ratingThreshold"
              type="number"
              min="1"
              max="5"
              defaultValue={business.ratingThreshold || 4}
              onBlur={(e) => handleUpdateRatingThreshold(parseInt(e.target.value) || 4)}
              data-testid="input-rating-threshold"
            />
            <p className="text-xs text-muted-foreground">
              Only customers who rate their experience at or above this threshold will be asked to leave public reviews (1-5 stars)
            </p>
          </div>
        </CardContent>
      </Card>
      </main>
    </div>
  );
}