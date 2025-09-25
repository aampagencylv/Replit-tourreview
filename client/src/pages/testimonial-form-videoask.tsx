import { useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Video, Star, Heart, Frown, VideoIcon, MessageSquare, ExternalLink } from 'lucide-react';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';
import type { Campaign, Business } from '@shared/schema';

type RatingValue = 1 | 2 | 3 | 4 | 5;
type FlowStep = 'rating' | 'review-options' | 'feedback-form' | 'thank-you';

export function TestimonialFormVideoAsk() {
  const { campaignId } = useParams();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  
  const [currentStep, setCurrentStep] = useState<FlowStep>('rating');
  const [rating, setRating] = useState<RatingValue | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  const { data: campaign, isLoading: campaignLoading } = useQuery<Campaign>({
    queryKey: ['/api/campaigns', campaignId],
    enabled: !!campaignId,
  });

  const { data: business, isLoading: businessLoading } = useQuery<Business>({
    queryKey: ['/api/businesses', campaign?.businessId],
    enabled: !!campaign?.businessId,
  });

  const submitFeedback = useMutation({
    mutationFn: async (data: { rating: number; feedback?: string }) => {
      return apiRequest('POST', `/api/campaigns/${campaignId}/testimonials`, {
        customerName: 'Anonymous',
        rating: data.rating,
        testimonialText: data.feedback || '',
        type: 'feedback'
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/campaigns', campaignId, 'testimonials'] });
      setCurrentStep('thank-you');
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to submit feedback. Please try again.',
        variant: 'destructive',
      });
    },
  });

  const handleRatingSubmit = (selectedRating: RatingValue) => {
    setRating(selectedRating);
    const threshold = business?.ratingThreshold || 4;
    
    if (selectedRating >= threshold) {
      setCurrentStep('review-options');
    } else {
      setCurrentStep('feedback-form');
    }
  };

  const handleFeedbackSubmit = async () => {
    if (!rating) return;
    setIsSubmitting(true);
    
    try {
      await submitFeedback.mutateAsync({ rating, feedback });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewRedirect = (url: string) => {
    window.open(url, '_blank');
    setCurrentStep('thank-you');
  };

  if (campaignLoading || businessLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!campaign || !business) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center">
        <Card className="max-w-md mx-auto">
          <CardContent className="p-6 text-center">
            <h2 className="text-xl font-semibold mb-2">Campaign Not Found</h2>
            <p className="text-gray-600 dark:text-gray-400">
              Sorry, we couldn't find this campaign.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800">
      {/* VideoAsk-style Layout */}
      <div className="flex flex-col lg:flex-row min-h-screen">
        
        {/* Video Section - Takes full width on mobile, left side on desktop */}
        <div className="flex-1 lg:flex-[3] relative bg-black">
          {/* Video Placeholder - In real VideoAsk, this would be the actual business owner video */}
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-blue-600 to-purple-700">
            <div className="text-center text-white p-8">
              <Video className="h-24 w-24 mx-auto mb-6 opacity-90" />
              <h2 className="text-2xl lg:text-3xl font-bold mb-4">{business.name}</h2>
              <p className="text-lg lg:text-xl opacity-90 max-w-md">
                How was your experience with our {campaign.serviceType}?
              </p>
            </div>
          </div>
          
          {/* Mobile: Video controls overlay */}
          <div className="absolute bottom-4 left-4 lg:hidden">
            <div className="bg-black/50 rounded-full p-2">
              <Video className="h-6 w-6 text-white" />
            </div>
          </div>
        </div>

        {/* Response Section - Bottom on mobile, right side on desktop */}
        <div className="flex-1 lg:flex-[2] bg-white dark:bg-gray-900 flex flex-col">
          
          {currentStep === 'rating' && (
            <div className="flex-1 flex flex-col justify-center p-6 lg:p-8">
              <div className="max-w-md mx-auto w-full">
                <h3 className="text-xl lg:text-2xl font-bold text-center mb-8 text-gray-900 dark:text-white">
                  Rate your experience
                </h3>
                
                {business.ratingStyle === 'emoji' ? (
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <Button
                      onClick={() => handleRatingSubmit(5)}
                      className="h-24 bg-green-100 hover:bg-green-200 border-2 border-green-300 text-green-800 flex flex-col gap-2"
                      variant="outline"
                      data-testid="rating-happy"
                    >
                      <Heart className="h-8 w-8" />
                      <span className="font-semibold">Great!</span>
                    </Button>
                    <Button
                      onClick={() => handleRatingSubmit(2)}
                      className="h-24 bg-red-100 hover:bg-red-200 border-2 border-red-300 text-red-800 flex flex-col gap-2"
                      variant="outline"
                      data-testid="rating-sad"
                    >
                      <Frown className="h-8 w-8" />
                      <span className="font-semibold">Could be better</span>
                    </Button>
                  </div>
                ) : (
                  <div className="flex justify-center gap-3 mb-6">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Button
                        key={star}
                        onClick={() => handleRatingSubmit(star as RatingValue)}
                        className="p-3 h-auto"
                        variant="ghost"
                        data-testid={`rating-star-${star}`}
                      >
                        <Star className="h-8 w-8 text-yellow-400 hover:text-yellow-500 fill-current" />
                      </Button>
                    ))}
                  </div>
                )}
                
                <p className="text-center text-sm text-gray-600 dark:text-gray-400">
                  Tap to rate your experience
                </p>
              </div>
            </div>
          )}

          {currentStep === 'review-options' && (
            <div className="flex-1 flex flex-col justify-center p-6 lg:p-8">
              <div className="max-w-md mx-auto w-full">
                <h3 className="text-xl lg:text-2xl font-bold text-center mb-2 text-gray-900 dark:text-white">
                  Thank you! 🎉
                </h3>
                <p className="text-center text-gray-600 dark:text-gray-400 mb-8">
                  Help others discover {business.name}
                </p>
                
                <div className="space-y-4">
                  <Button
                    onClick={() => setLocation(`/testimonial/${campaignId}/video`)}
                    className="w-full h-16 bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-3 text-lg"
                    data-testid="button-video-testimonial"
                  >
                    <VideoIcon className="h-6 w-6" />
                    I'll send a video testimonial
                  </Button>
                  
                  {business.googleReviewUrl && (
                    <Button
                      onClick={() => handleReviewRedirect(business.googleReviewUrl!)}
                      className="w-full h-16 bg-white hover:bg-gray-50 text-gray-900 border-2 border-gray-200 flex items-center gap-3 text-lg"
                      variant="outline"
                      data-testid="button-google-review"
                    >
                      <ExternalLink className="h-5 w-5" />
                      Leave a Google Review
                    </Button>
                  )}
                  
                  {business.tripadvisorReviewUrl && (
                    <Button
                      onClick={() => handleReviewRedirect(business.tripadvisorReviewUrl!)}
                      className="w-full h-16 bg-white hover:bg-gray-50 text-gray-900 border-2 border-gray-200 flex items-center gap-3 text-lg"
                      variant="outline"
                      data-testid="button-tripadvisor-review"
                    >
                      <ExternalLink className="h-5 w-5" />
                      Leave a TripAdvisor Review
                    </Button>
                  )}
                  
                  <Button
                    onClick={() => setCurrentStep('thank-you')}
                    className="w-full h-12 bg-gray-100 hover:bg-gray-200 text-gray-700"
                    variant="ghost"
                    data-testid="button-skip"
                  >
                    I'll do this later
                  </Button>
                </div>
              </div>
            </div>
          )}

          {currentStep === 'feedback-form' && (
            <div className="flex-1 flex flex-col justify-center p-6 lg:p-8">
              <div className="max-w-md mx-auto w-full">
                <h3 className="text-xl lg:text-2xl font-bold text-center mb-2 text-gray-900 dark:text-white">
                  Help us improve
                </h3>
                <p className="text-center text-gray-600 dark:text-gray-400 mb-8">
                  Your feedback helps us provide better service
                </p>
                
                <div className="space-y-4">
                  <div>
                    <textarea
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="What could we have done better?"
                      className="w-full h-32 p-4 border-2 border-gray-200 rounded-lg resize-none focus:border-blue-500 focus:outline-none"
                      data-testid="textarea-feedback"
                    />
                  </div>
                  
                  <Button
                    onClick={handleFeedbackSubmit}
                    disabled={isSubmitting}
                    className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white"
                    data-testid="button-submit-feedback"
                  >
                    {isSubmitting ? (
                      <div className="flex items-center gap-2">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                        Submitting...
                      </div>
                    ) : (
                      <>
                        <MessageSquare className="h-5 w-5 mr-2" />
                        Submit Feedback
                      </>
                    )}
                  </Button>
                  
                  <Button
                    onClick={() => setCurrentStep('thank-you')}
                    className="w-full h-12 bg-gray-100 hover:bg-gray-200 text-gray-700"
                    variant="ghost"
                    data-testid="button-skip-feedback"
                  >
                    Skip for now
                  </Button>
                </div>
              </div>
            </div>
          )}

          {currentStep === 'thank-you' && (
            <div className="flex-1 flex flex-col justify-center p-6 lg:p-8">
              <div className="max-w-md mx-auto w-full text-center">
                <div className="mb-6">
                  <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Heart className="h-8 w-8 text-green-600" />
                  </div>
                  <h3 className="text-2xl font-bold mb-2 text-gray-900 dark:text-white">
                    Thank you!
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400">
                    We appreciate your time and feedback.
                  </p>
                </div>
              </div>
            </div>
          )}
          
        </div>
      </div>
    </div>
  );
}