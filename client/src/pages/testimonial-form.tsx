import { useState } from "react";
import { useRoute } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Video, CheckCircle, ExternalLink, Camera, Star } from "lucide-react";
import VideoRecorder from "@/components/video-recorder";
import EmojiRating from "@/components/EmojiRating";
import StarRating from "@/components/StarRating";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Campaign, Business } from "@shared/schema";

type Step = 
  | "experience-rating"
  | "good-options" 
  | "video-recording"
  | "contact-collection"
  | "feedback-form"
  | "thank-you";

export default function TestimonialForm() {
  const [match, params] = useRoute("/testimonial/:campaignId");
  const [step, setStep] = useState<Step>("experience-rating");
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [experienceType, setExperienceType] = useState<"good" | "bad" | null>(null);
  const [rating, setRating] = useState<number>(0);

  const { data: campaign, isLoading: campaignLoading } = useQuery<Campaign>({
    queryKey: ['/api/campaigns', params?.campaignId],
    enabled: !!params?.campaignId,
  });

  const { data: business, isLoading: businessLoading } = useQuery<Business>({
    queryKey: ['/api/businesses', campaign?.businessId],
    enabled: !!campaign?.businessId,
  });

  const videoTestimonialMutation = useMutation({
    mutationFn: async (videoFile: Blob) => {
      const formData = new FormData();
      formData.append('video', videoFile, 'testimonial.webm');
      formData.append('campaignId', params!.campaignId);
      formData.append('customerName', customerName);
      formData.append('customerEmail', customerEmail);
      formData.append('rating', String(rating));

      const response = await fetch('/api/testimonials', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/campaigns', params?.campaignId] });
      setStep("thank-you");
    }
  });

  if (!match || !params?.campaignId) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">Invalid testimonial link</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (campaignLoading || businessLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <div className="animate-pulse">
              <p className="text-muted-foreground">Loading...</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleExperienceSelect = (experience: "good" | "bad") => {
    setExperienceType(experience);
    setStep(experience === "good" ? "good-options" : "feedback-form");
  };

  const handleStarRating = (starRating: number) => {
    setRating(starRating);
    const threshold = business?.ratingThreshold || 4;
    const experience = starRating >= threshold ? "good" : "bad";
    handleExperienceSelect(experience);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800">
      <div className="container mx-auto px-4 py-8">
        <Card className="max-w-4xl mx-auto">
          <CardContent className="p-8">
            
            {/* Experience Rating - First Screen */}
            {step === "experience-rating" && (
              <div className="text-center space-y-8">
                {/* Campaign Branding */}
                {campaign?.requestVideoUrl && (
                  <div className="mb-8">
                    <video 
                      className="w-full max-w-2xl mx-auto rounded-xl shadow-lg"
                      controls
                      autoPlay
                      muted
                      src={campaign.requestVideoUrl}
                    />
                  </div>
                )}

                <div className="space-y-6">
                  <h2 className="text-4xl font-bold text-gray-800 dark:text-gray-200">
                    How was your experience?
                  </h2>
                  <p className="text-xl text-gray-600 dark:text-gray-400">
                    Let us know your thoughts
                  </p>
                </div>

                {/* Dynamic Rating Interface */}
                {business?.ratingStyle === "stars" ? (
                  <StarRating onRatingSelect={handleStarRating} className="mt-12" />
                ) : (
                  <EmojiRating onExperienceSelect={handleExperienceSelect} className="mt-12" />
                )}
              </div>
            )}

            {/* Good Experience Options */}
            {step === "good-options" && (
              <div className="text-center space-y-8">
                <div className="space-y-4">
                  <h2 className="text-3xl font-bold text-gray-800 dark:text-gray-200">
                    Your feedback is appreciated
                  </h2>
                  <p className="text-xl text-gray-600 dark:text-gray-400">
                    Please could you leave us a review?
                  </p>
                </div>

                <div className="grid md:grid-cols-3 gap-6 max-w-4xl mx-auto">
                  <Button 
                    onClick={() => setStep("video-recording")}
                    className="flex flex-col items-center p-8 bg-white hover:bg-blue-50 border-2 border-gray-200 hover:border-blue-300 rounded-2xl transition-all shadow-md hover:shadow-lg h-auto"
                    data-testid="button-video-testimonial"
                  >
                    <Video className="h-16 w-16 text-blue-600 mb-4" />
                    <span className="text-xl font-semibold text-gray-800 mb-2">Video Testimonial</span>
                    <span className="text-gray-600 text-center text-sm">Record a short video sharing your experience</span>
                  </Button>
                  
                  {business?.googleReviewUrl && (
                    <Button 
                      onClick={() => {
                        window.open(business.googleReviewUrl!, '_blank');
                        setStep("thank-you");
                      }}
                      className="flex flex-col items-center p-8 bg-white hover:bg-gray-50 border-2 border-gray-200 hover:border-gray-300 rounded-2xl transition-all shadow-md hover:shadow-lg h-auto"
                      data-testid="button-google-review-direct"
                    >
                      <div className="w-16 h-16 mb-4 flex items-center justify-center">
                        <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center">
                          <span className="text-white font-bold text-xl">G</span>
                        </div>
                      </div>
                      <span className="text-xl font-semibold text-gray-800 mb-2">Google</span>
                      <span className="text-gray-600 text-center text-sm">Leave a review on Google</span>
                    </Button>
                  )}
                  
                  {business?.tripadvisorReviewUrl && (
                    <Button 
                      onClick={() => {
                        window.open(business.tripadvisorReviewUrl!, '_blank');
                        setStep("thank-you");
                      }}
                      className="flex flex-col items-center p-8 bg-white hover:bg-gray-50 border-2 border-gray-200 hover:border-gray-300 rounded-2xl transition-all shadow-md hover:shadow-lg h-auto"
                      data-testid="button-tripadvisor-review-direct"
                    >
                      <div className="w-16 h-16 mb-4 flex items-center justify-center">
                        <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center">
                          <span className="text-white font-bold text-lg">TA</span>
                        </div>
                      </div>
                      <span className="text-xl font-semibold text-gray-800 mb-2">TripAdvisor</span>
                      <span className="text-gray-600 text-center text-sm">Leave a TripAdvisor review</span>
                    </Button>
                  )}
                </div>

                <div className="text-center pt-8">
                  <p className="text-gray-500 text-sm mb-2">Wasn't the best experience? We can help!</p>
                  <Button 
                    variant="link"
                    onClick={() => setStep("feedback-form")}
                    className="text-blue-500 hover:text-blue-600 p-0 h-auto"
                    data-testid="button-tell-us-about-it"
                  >
                    tell us about it
                  </Button>
                </div>
              </div>
            )}

            {/* Video Recording */}
            {step === "video-recording" && (
              <div className="space-y-6">
                <div className="text-center space-y-4">
                  <h2 className="text-3xl font-bold text-gray-800 dark:text-gray-200">
                    Record Your Video Testimonial
                  </h2>
                  <p className="text-gray-600 dark:text-gray-400">
                    Share your experience in your own words
                  </p>
                </div>

                <VideoRecorder 
                  onVideoRecorded={setVideoBlob} 
                  onCancel={() => setStep("good-options")}
                />

                {videoBlob && (
                  <div className="text-center">
                    <Button
                      onClick={() => setStep("contact-collection")}
                      className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl"
                      data-testid="button-continue-to-contact"
                    >
                      Continue
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Contact Collection */}
            {step === "contact-collection" && (
              <div className="space-y-6">
                <div className="text-center space-y-4">
                  <h2 className="text-3xl font-bold text-gray-800 dark:text-gray-200">
                    Almost done!
                  </h2>
                  <p className="text-gray-600 dark:text-gray-400">
                    Help us know who this wonderful testimonial is from
                  </p>
                </div>

                <div className="max-w-md mx-auto space-y-4">
                  <div>
                    <Label htmlFor="customerName">Your name *</Label>
                    <Input
                      id="customerName"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="mt-2"
                      required
                      data-testid="input-customer-name"
                    />
                  </div>
                  
                  <div>
                    <Label htmlFor="customerEmail">Your email (optional)</Label>
                    <Input
                      id="customerEmail"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="your@email.com"
                      className="mt-2"
                      data-testid="input-customer-email"
                    />
                  </div>
                  
                  <Button 
                    onClick={() => {
                      if (videoBlob) {
                        videoTestimonialMutation.mutate(videoBlob);
                      }
                    }}
                    disabled={!customerName || videoTestimonialMutation.isPending}
                    className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-xl"
                    data-testid="button-submit-testimonial"
                  >
                    {videoTestimonialMutation.isPending ? 'Submitting...' : 'Submit Testimonial'}
                  </Button>
                </div>
              </div>
            )}

            {/* Feedback Form */}
            {step === "feedback-form" && (
              <div className="space-y-6">
                <div className="text-center space-y-4">
                  <h2 className="text-3xl font-bold text-gray-800 dark:text-gray-200">
                    What do you think about us?
                  </h2>
                  
                  <div className="flex justify-center space-x-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star key={star} className="h-8 w-8 text-gray-300 fill-current" />
                    ))}
                  </div>
                </div>
                
                <div className="max-w-2xl mx-auto space-y-6">
                  <Textarea
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                    placeholder="Enter your review here"
                    className="min-h-32 text-base"
                    data-testid="textarea-feedback"
                  />
                  
                  <div className="text-center">
                    <p className="text-sm text-gray-600 mb-4">A picture is worth a thousand words</p>
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 mb-6">
                      <Camera className="h-12 w-12 mx-auto text-gray-400 mb-2" />
                      <p className="text-gray-600">Choose photos</p>
                    </div>
                  </div>
                  
                  <div>
                    <Label htmlFor="reviewerName">Enter your name *</Label>
                    <Input
                      id="reviewerName"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your name"
                      className="mt-2"
                      data-testid="input-reviewer-name"
                    />
                  </div>
                  
                  <Button 
                    onClick={() => setStep("thank-you")}
                    className="w-full h-12 bg-green-600 hover:bg-green-700 text-white text-lg font-semibold rounded-lg"
                    data-testid="button-submit-review"
                  >
                    Submit Review
                  </Button>
                </div>
              </div>
            )}

            {/* Thank You */}
            {step === "thank-you" && (
              <div className="text-center space-y-6">
                <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle className="h-8 w-8 text-green-600" />
                </div>
                <div>
                  <h2 className="text-3xl font-bold text-gray-800 dark:text-gray-200 mb-2">Thank You!</h2>
                  <p className="text-xl text-gray-600 dark:text-gray-400 mb-6">
                    Your feedback has been submitted successfully. We really appreciate you taking the time to share your experience!
                  </p>
                </div>
                <Button 
                  onClick={() => {
                    if (window.opener) {
                      window.close();
                    } else {
                      alert("Thank you! You can now close this tab.");
                    }
                  }}
                  className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl"
                  data-testid="button-close"
                >
                  {window.opener ? 'Close' : 'Done - Close Tab'}
                </Button>
              </div>
            )}

          </CardContent>
        </Card>
      </div>
    </div>
  );
}