import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { X } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { InsertCampaign } from "@shared/schema";

interface CampaignFormProps {
  businessId: string;
  onClose: () => void;
}

export default function CampaignForm({ businessId, onClose }: CampaignFormProps) {
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    questions: "",
    webhookUrl: "",
    googleReviewUrl: "",
    backgroundVideoUrl: "",
  });

  const createCampaignMutation = useMutation({
    mutationFn: async (data: InsertCampaign) => {
      const response = await apiRequest("POST", "/api/campaigns", data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Campaign created!",
        description: "Your testimonial campaign has been created successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'campaigns'] });
      onClose();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create campaign",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const questions = formData.questions
      .split('\n')
      .map(q => q.trim())
      .filter(q => q.length > 0);

    createCampaignMutation.mutate({
      businessId,
      name: formData.name,
      description: formData.description || null,
      questions: questions.length > 0 ? questions : null,
      webhookUrl: formData.webhookUrl || null,
      googleReviewUrl: formData.googleReviewUrl || null,
      backgroundVideoUrl: formData.backgroundVideoUrl || null,
      isActive: true,
      thankYouVideoUrl: null,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm">
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Create New Campaign</CardTitle>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={onClose}
                  data-testid="button-close-campaign-form"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="name">Campaign Name *</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Enter campaign name"
                    required
                    data-testid="input-campaign-name"
                  />
                </div>
                
                <div>
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Describe your campaign"
                    rows={3}
                    data-testid="input-campaign-description"
                  />
                </div>
                
                <div>
                  <Label htmlFor="questions">Questions for Customers</Label>
                  <Textarea
                    id="questions"
                    value={formData.questions}
                    onChange={(e) => setFormData({ ...formData, questions: e.target.value })}
                    placeholder="Enter questions (one per line)"
                    rows={3}
                    data-testid="input-campaign-questions"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Enter one question per line
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="webhookUrl">Webhook URL (Optional)</Label>
                  <Input
                    id="webhookUrl"
                    type="url"
                    value={formData.webhookUrl}
                    onChange={(e) => setFormData({ ...formData, webhookUrl: e.target.value })}
                    placeholder="https://your-webhook-url.com"
                    data-testid="input-campaign-webhook"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    For Zapier integration and SMS campaigns
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="googleReviewUrl">Google Review Link (Optional)</Label>
                  <Input
                    id="googleReviewUrl"
                    type="url"
                    value={formData.googleReviewUrl}
                    onChange={(e) => setFormData({ ...formData, googleReviewUrl: e.target.value })}
                    placeholder="https://g.page/r/CTGoKI6yd4tvEBM/review"
                    data-testid="input-campaign-google-review"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Direct customers to leave Google reviews
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="backgroundVideoUrl">Background Video URL (Optional)</Label>
                  <Input
                    id="backgroundVideoUrl"
                    type="url"
                    value={formData.backgroundVideoUrl}
                    onChange={(e) => setFormData({ ...formData, backgroundVideoUrl: e.target.value })}
                    placeholder="https://your-video-url.com/welcome.mp4"
                    data-testid="input-campaign-background-video"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Video to play before testimonial choices
                  </p>
                </div>
                
                <div className="flex space-x-3 pt-4">
                  <Button 
                    type="submit" 
                    className="flex-1"
                    disabled={createCampaignMutation.isPending}
                    data-testid="button-create-campaign-submit"
                  >
                    {createCampaignMutation.isPending ? "Creating..." : "Create Campaign"}
                  </Button>
                  <Button 
                    type="button"
                    variant="outline" 
                    onClick={onClose}
                    data-testid="button-cancel-campaign"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
