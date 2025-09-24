import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X, Video, Upload } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import VideoRecorder from "@/components/video-recorder";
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
    serviceType: "",
    requestVideoUrl: "",
    backgroundVideoUrl: "",
  });
  const [showVideoRecorder, setShowVideoRecorder] = useState(false);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);

  const handleVideoRecorded = async (blob: Blob) => {
    setIsUploadingVideo(true);
    try {
      // Create campaign first
      if (!formData.serviceType) {
        toast({
          title: "Error",
          description: "Please select a service type first",
          variant: "destructive",
        });
        setIsUploadingVideo(false);
        return;
      }

      // Create campaign without request video URL initially
      const tempCampaignData = {
        businessId,
        name: formData.name,
        description: formData.description || null,
        serviceType: formData.serviceType,
        requestVideoUrl: "temp", // Temporary value to satisfy schema
        backgroundVideoUrl: formData.backgroundVideoUrl || null,
        isActive: true,
        thankYouVideoUrl: null,
      };

      const response = await apiRequest("POST", "/api/campaigns", tempCampaignData);
      const newCampaign = await response.json();

      // Upload video for the new campaign
      const formDataUpload = new FormData();
      formDataUpload.append('video', blob, 'request-video.webm');

      const uploadResponse = await fetch(`/api/campaigns/${newCampaign.id}/request-video`, {
        method: 'POST',
        body: formDataUpload,
      });

      if (uploadResponse.ok) {
        const uploadResult = await uploadResponse.json();
        setFormData({ ...formData, requestVideoUrl: uploadResult.requestVideoUrl });
        setShowVideoRecorder(false);
        
        toast({
          title: "Campaign created!",
          description: "Your testimonial campaign has been created with video successfully.",
        });
        
        queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'campaigns'] });
        onClose();
      } else {
        throw new Error('Failed to upload video');
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to create campaign with video",
        variant: "destructive",
      });
    } finally {
      setIsUploadingVideo(false);
    }
  };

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
    
    if (!formData.serviceType || !formData.requestVideoUrl) {
      toast({
        title: "Error",
        description: "Service type and request video are required",
        variant: "destructive",
      });
      return;
    }

    createCampaignMutation.mutate({
      businessId,
      name: formData.name,
      description: formData.description || null,
      serviceType: formData.serviceType,
      requestVideoUrl: formData.requestVideoUrl,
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
                  <Label htmlFor="serviceType">Service Type *</Label>
                  <Select
                    onValueChange={(value) => setFormData({ ...formData, serviceType: value })}
                    value={formData.serviceType}
                    data-testid="select-campaign-service-type"
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select service type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Website Design">Website Design</SelectItem>
                      <SelectItem value="SEO">SEO</SelectItem>
                      <SelectItem value="Social Media Marketing">Social Media Marketing</SelectItem>
                      <SelectItem value="Logo Design">Logo Design</SelectItem>
                      <SelectItem value="Consulting">Consulting</SelectItem>
                      <SelectItem value="Photography">Photography</SelectItem>
                      <SelectItem value="Video Production">Video Production</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">
                    Choose the service this campaign represents
                  </p>
                </div>
                
                <div>
                  <Label>Request Video *</Label>
                  <div className="space-y-3">
                    {formData.requestVideoUrl ? (
                      <div className="flex items-center space-x-3 p-3 bg-muted rounded-lg">
                        <Video className="h-5 w-5 text-green-600" />
                        <span className="text-sm">Video recorded successfully</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setFormData({ ...formData, requestVideoUrl: "" });
                            setShowVideoRecorder(true);
                          }}
                          data-testid="button-re-record-video"
                        >
                          Re-record
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowVideoRecorder(true)}
                        className="w-full flex items-center space-x-2"
                        disabled={!formData.name || !formData.serviceType}
                        data-testid="button-record-request-video"
                      >
                        <Video className="h-4 w-4" />
                        <span>Record Request Video</span>
                      </Button>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Record your personal video asking customers for testimonials
                    </p>
                  </div>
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
                    disabled={createCampaignMutation.isPending || !formData.requestVideoUrl}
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
      
      {/* Video Recorder Modal */}
      {showVideoRecorder && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm">
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <div className="bg-background rounded-lg p-6 w-full max-w-2xl">
              <h3 className="text-lg font-semibold mb-4">Record Your Request Video</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Record a personal message asking your customers to leave a video testimonial for your {formData.serviceType} service.
              </p>
              <VideoRecorder 
                onVideoRecorded={handleVideoRecorded}
                onCancel={() => setShowVideoRecorder(false)}
              />
              {isUploadingVideo && (
                <div className="mt-4 text-center">
                  <p className="text-sm">Uploading video and creating campaign...</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
